"""Read and update a bounded planning window using existing Sputnik records."""

import re
from copy import deepcopy
from datetime import date, datetime, time, timedelta
from uuid import uuid4

from cortana_service.services.human_voice import MSK
from cortana_service.work_plan import find, require_title, timestamp

SECTIONS = ("spheres", "calendar_events")
WORD = re.compile(r"[^\W_]+(?:[-’'][^\W_]+)*")


def short_title(raw):
    title = require_title(raw)
    if not 1 <= len(WORD.findall(title)) <= 6:
        raise ValueError("Название дневной задачи должно содержать от одного до шести слов.")
    return title


def window(first, last):
    start, end = date.fromisoformat(first), date.fromisoformat(last)
    if not 0 <= (end - start).days < 7:
        raise ValueError("Укажи период от одного до семи дней.")
    return datetime.combine(start, time(), MSK), datetime.combine(end + timedelta(days=1), time(), MSK)


def interval(event):
    try:
        start = datetime.fromisoformat(event["start"])
        raw_end = event.get("end")
        if raw_end:
            end = datetime.fromisoformat(raw_end)
        elif event.get("allDay") or len(event["start"]) == 10:
            end = start + timedelta(days=1)
        else:
            end = start + timedelta(microseconds=1)
    except (KeyError, ValueError, TypeError):
        return None
    return tuple(value.replace(tzinfo=MSK) if value.tzinfo is None else value.astimezone(MSK)
                 for value in (start, end))


def calendar_in_window(events, lower, upper):
    return [event for event in events if isinstance(event, dict)
            and (times := interval(event)) and times[0] < upper and times[1] > lower]


def months_in_window(lower, upper):
    return {lower.strftime("%Y-%m"), (upper - timedelta(days=1)).strftime("%Y-%m")}


def snapshot(dump, lower, upper):
    months = months_in_window(lower, upper)
    return {
        "revision": dump["syncRevision"],
        "goals": [
            {"sphere_id": sphere["id"], "sphere": sphere["name"], "month": month, "goal": goal}
            for sphere in dump["spheres"]
            for month, entries in (sphere.get("months") or {}).items() if month in months
            for goal in entries.get("goals", [])
        ],
        "events": calendar_in_window(dump["calendar_events"], lower, upper),
    }


def slot(events, row, lower, upper, links=None):
    title = require_title(row["title"])
    start, end = timestamp(row["start"]), timestamp(row["end"])
    if not lower <= start < end <= upper:
        raise ValueError("Слот должен целиком находиться внутри заданного периода.")
    same = [event for event in events if event.get("title") == title and interval(event) == (start, end)]
    if len(same) > 1:
        raise ValueError(f"Найдено несколько одинаковых слотов: {title}.")
    if row.get("event_id"):
        event = find(events, row["event_id"], "календарный слот")
        if not same or event is not same[0]:
            raise ValueError(f"Слот уже изменился: {title}.")
    else:
        event = same[0] if same else None
    if event is not None:
        if not links:
            return event["id"]
        if event.get("kind") == "habit" or any(
            event.get(key) and event[key] != value for key, value in links.items()
        ):
            raise ValueError(f"У слота уже есть другая привязка: {title}.")
        if event.get("kind") != "task" or any(event.get(key) != value for key, value in links.items()):
            event.update(links, kind="task", updatedAt=datetime.now(MSK).isoformat())
        return event["id"]

    clashes = calendar_in_window(events, start, end)
    if clashes:
        raise ValueError(f"Слот пересекается с «{clashes[0]['title']}»: {title}.")
    event = {
        "id": str(uuid4()), "title": title, "kind": "task" if links else "event",
        "status": "not_started", "start": start.isoformat(), "end": end.isoformat(),
        "updatedAt": datetime.now(MSK).isoformat(),
        **(links or {}),
    }
    events.append(event)
    return event["id"]


def save_plan(api, request, *, review=False, adjust=False):
    lower, upper = window(request["first"], request["last"])
    groups, commitments = request.get("goals", []), request.get("commitments", [])
    if len(groups) > 60 or len(commitments) + sum(len(group["tasks"]) for group in groups) > 100:
        raise ValueError("Слишком много записей в одном недельном плане.")
    dump = api._request("GET", "/api/sync")
    if type(request["revision"]) is not int or request["revision"] != dump["syncRevision"]:
        raise ValueError("План изменился. Получи свежий снимок недели перед записью.")
    original = deepcopy({section: dump[section] for section in SECTIONS})
    events = dump["calendar_events"]
    reviewed = apply_day_review(dump, request, lower, upper) if review else {}
    adjustments = adjust_calendar(dump, request, lower, upper) if adjust else {}
    for row in commitments:
        slot(events, row, lower, upper)

    assignments = []
    for group in groups:
        month = group["month"]
        if month not in months_in_window(lower, upper):
            raise ValueError("Месяц цели не входит в период.")
        sphere = find(dump["spheres"], group["sphere_id"], "сфера")
        goal = find((sphere["months"].get(month) or {}).get("goals", []), group["goal_id"], "месячная цель")
        weeks = goal.setdefault("weeks", [])
        if group.get("week_id"):
            week = find(weeks, group["week_id"], "недельная задача")
        else:
            label = require_title(group["label"])
            matches = [item for item in weeks if item.get("label") == label]
            if len(matches) > 1:
                raise ValueError(f"Есть несколько недельных задач с названием «{label}».")
            week = matches[0] if matches else {"id": str(uuid4()), "label": label, "progress": 0, "days": []}
            if not matches:
                weeks.append(week)
        days = week.setdefault("days", [])
        for row in group["tasks"]:
            timed = "start" in row or "end" in row
            if timed and not ("start" in row and "end" in row):
                raise ValueError("Передай время начала и окончания вместе.")
            if not timed and row.get("event_id"):
                raise ValueError("Календарный слот требует времени начала и окончания.")
            if timed and timestamp(row["start"]).strftime("%Y-%m") != month:
                raise ValueError("Дата дневной задачи должна относиться к месяцу её цели.")
            title = require_title(row["title"])
            matches = [day for day in days if day.get("text") == title]
            if row.get("task_id"):
                task = find(days, row["task_id"], "дневная задача")
            elif len(matches) > 1:
                raise ValueError(f"Есть несколько дневных задач с названием «{title}».")
            elif matches:
                task = matches[0]
            else:
                task = {"id": str(uuid4()), "text": short_title(title), "done": False}
                days.append(task)
            if "description" in row:
                description = row["description"]
                if not isinstance(description, str) or len(description) > 4_000:
                    raise ValueError("Описание дневной задачи должно быть текстом до 4 000 символов.")
                append_detail(task, description.strip())
            links = {"sphereId": sphere["id"], "monthlyGoalId": goal["id"],
                     "weekId": week["id"], "dayTaskId": task["id"]}
            if goal.get("yearlyGoalId"):
                links["yearlyGoalId"] = goal["yearlyGoalId"]
            event_id = slot(events, row, lower, upper, links) if timed else None
            assignments.append({"week_id": week["id"], "task_id": task["id"], "event_id": event_id})

    if review or adjust:
        changed_ids = {move["id"] for move in request.get("carry" if review else "moves", [])}
        changed_ids.update(item["event_id"] for item in assignments if item["event_id"])
        validate_buffers(events, changed_ids)
    saved = save_changes(api, dump, original)
    return {"status": "saved-and-read-back" if saved else "already-present",
            "assignments": assignments, **reviewed, **adjustments}


def adjust_calendar(dump, request, lower, upper):
    events = dump["calendar_events"]
    now = datetime.now(MSK)
    moves = request.get("moves", [])
    clear_completed = request.get("clear_completed", [])
    edits = [*moves, *clear_completed]
    if len(edits) > 100 or len(edits) != len({row["id"] for row in edits}):
        raise ValueError("Укажи до ста различных записей для правки.")
    for row in edits:
        event = find(events, row["id"], "будущий календарный слот")
        times = interval(event)
        if (not times or not lower <= times[0] < upper or times[0] <= now
                or event.get("allDay") or event.get("kind") not in {"task", "event"}
                or (event["start"], event["end"]) != (row["old_start"], row["old_end"])):
            raise ValueError("Запись изменилась или её время уже наступило.")
    for row in clear_completed:
        event = find(events, row["id"], "выполненная дневная задача")
        tasks = [task for sphere in dump["spheres"] for month in (sphere.get("months") or {}).values()
                 for goal in month.get("goals", []) for week in goal.get("weeks", [])
                 for task in week.get("days", [])]
        if event.get("kind") != "task" or not event.get("dayTaskId"):
            raise ValueError("Для снятия блока у записи должна быть дневная задача в «Целях».")
        find(tasks, event["dayTaskId"], "выполненная дневная задача")["done"] = True
        events.remove(event)
    for row in moves:
        event = find(events, row["id"], "переносимый календарный слот")
        start, end = timestamp(row["start"]), timestamp(row["end"])
        if not lower <= start < end <= upper or start <= now or event.get("status") == "done":
            raise ValueError("Выбери будущее время внутри указанного периода.")
        event.update(start=start.isoformat(), end=end.isoformat(), updatedAt=now.isoformat())
    return {"moved": len(moves), "cleared_completed": len(clear_completed)}


def apply_day_review(dump, request, lower, upper):
    cutoff = lower + timedelta(days=1)
    if upper != cutoff + timedelta(days=1):
        raise ValueError("Для разбора нужны два соседних дня.")
    done = request.get("done", [])
    incomplete = request.get("incomplete", [])
    carry = request.get("carry", [])
    ids = [*done, *incomplete, *(move["id"] for move in carry)]
    if len(ids) > 100 or len(ids) != len(set(ids)):
        raise ValueError("Укажи до ста различных записей.")
    events = dump["calendar_events"]
    now = datetime.now(MSK)
    completed_tasks = set()
    for event_ids, status in ((done, "done"), (incomplete, "incomplete")):
        for event_id in event_ids:
            event = find(events, event_id, "запись прошлого дня")
            times = interval(event)
            if not times or not lower <= times[0] < cutoff or times[1] > now:
                raise ValueError("Статус можно подтвердить для прошедшей записи первого дня.")
            if status == "incomplete" and event.get("status") == "done":
                raise ValueError("Запись уже отмечена выполненной. Перечитай расписание.")
            if event.get("status") != status:
                event.update(status=status, updatedAt=now.isoformat())
            if status == "done" and event.get("dayTaskId"):
                completed_tasks.add(event["dayTaskId"])
    for sphere in dump["spheres"]:
        for month in (sphere.get("months") or {}).values():
            for goal in month.get("goals", []):
                for week in goal.get("weeks", []):
                    for task in week.get("days", []):
                        if task.get("id") in completed_tasks:
                            task["done"] = True
    for move in carry:
        event = find(events, move["id"], "переносимая запись")
        times = interval(event)
        if (not times or not lower <= times[0] < cutoff or event.get("allDay")
                or event.get("kind") not in {"task", "event"} or event.get("status") == "done"):
            raise ValueError("Перенос возможен для невыполненной записи первого дня.")
        start, end = timestamp(move["start"]), timestamp(move["end"])
        if not (cutoff <= start < end <= upper and start > now and end - start == times[1] - times[0]):
            raise ValueError("Выбери свободное будущее время второго дня той же длительности.")
        event.update(start=start.isoformat(), end=end.isoformat(), updatedAt=now.isoformat())
    return {"confirmed": len(done), "incomplete": len(incomplete), "carried": len(carry)}


def save_changes(api, dump, original):
    changes = {section: dump[section] for section in SECTIONS if dump[section] != original[section]}
    if changes:
        result = api._request("PUT", "/api/sync", json={
            **changes, "baseRevision": dump["syncRevision"],
            "baseSectionVersions": {section: dump["sectionVersions"][section] for section in changes},
        })
        if result.get("success") is not True:
            raise ValueError("Сервер не подтвердил сохранение.")
        actual = api._request("GET", "/api/sync")
        if any(actual[section] != values for section, values in changes.items()):
            raise ValueError("Не удалось подтвердить состояние после записи. Перечитай неделю.")
    return bool(changes)


def append_detail(record, detail):
    description = record.get("description") or ""
    if detail and detail not in description:
        record["description"] = f"{description}\n\n{detail}" if description else detail


def title_records(dump, first):
    lower = datetime.combine(first, time(), MSK)
    events = [event for event in dump["calendar_events"] if event.get("kind") == "task"]
    future = [event for event in events if (times := interval(event)) and times[0] >= lower]
    scheduled_ids = {event.get("dayTaskId") for event in events}
    future_ids = {event.get("dayTaskId") for event in future}
    for event in future:
        yield {"kind": "event", "title": event.get("title", ""), "id": event["id"],
               "task_id": event.get("dayTaskId"), "date": interval(event)[0].date().isoformat()}, event, "title"
    first_month = first.strftime("%Y-%m")
    for sphere in dump["spheres"]:
        for month, entries in (sphere.get("months") or {}).items():
            for goal in entries.get("goals", []):
                for week in goal.get("weeks", []):
                    for task in week.get("days", []):
                        task_id = task.get("id")
                        if not task_id:
                            continue
                        task_date = task.get("date") or ""
                        active = month >= first_month and (not task_date or str(task_date)[:10] >= first.isoformat())
                        if task_id in future_ids or (active and task_id not in scheduled_ids and not task.get("done")):
                            yield {"kind": "task", "title": task.get("text", ""), "id": task_id,
                                   "month": month, "week": week.get("label", "")}, task, "text"


def title_audit(dump, first):
    rows = [row for row, _, _ in title_records(dump, first)]
    return {"revision": dump["syncRevision"], "scanned": len(rows),
            "records": [row for row in rows if len(WORD.findall(row["title"])) > 6]}


def rename_titles(api, request):
    first = date.fromisoformat(request["first"])
    updates = request["updates"]
    if not isinstance(updates, list) or not 1 <= len(updates) <= 200:
        raise ValueError("Укажи от 1 до 200 заголовков.")
    dump = api._request("GET", "/api/sync")
    if type(request["revision"]) is not int or request["revision"] != dump["syncRevision"]:
        raise ValueError("План изменился. Перечитай названия перед записью.")
    original = deepcopy({section: dump[section] for section in SECTIONS})
    records = list(title_records(dump, first))
    for update in updates:
        matches = [(record, field) for row, record, field in records
                   if (row["kind"], row["id"]) == (update["kind"], update["id"])]
        if len(matches) != 1:
            raise ValueError("Запись отсутствует в выбранном периоде или её ID неоднозначен.")
        record, field = matches[0]
        old = record[field]
        if old != update["old_title"] or len(WORD.findall(old)) <= 6:
            raise ValueError("Исходное название изменилось или уже укладывается в шесть слов.")
        title = short_title(update["title"])
        append_detail(record, old)
        record[field] = title
        if field == "title":
            record["updatedAt"] = datetime.now(MSK).isoformat()
    save_changes(api, dump, original)
    return {"status": "saved-and-read-back", "updated": len(updates)}


def calendar_plan(dump, first):
    lower = datetime.combine(first, time(), MSK)
    return {"revision": dump["syncRevision"], "events": [
        event for event in dump["calendar_events"] if not event.get("allDay")
        and (times := interval(event)) and times[1] > lower
    ]}


def reschedule_tasks(api, request):
    moves = request["moves"]
    if not isinstance(moves, list) or not 1 <= len(moves) <= 100:
        raise ValueError("Укажи от 1 до 100 переносов.")
    dump = api._request("GET", "/api/sync")
    if type(request["revision"]) is not int or request["revision"] != dump["syncRevision"]:
        raise ValueError("Расписание изменилось. Перечитай календарь перед записью.")
    original = deepcopy({section: dump[section] for section in SECTIONS})
    events = dump["calendar_events"]
    now = datetime.now(MSK)
    changed = set()
    for move in moves:
        event = find(events, move["id"], "слот дневной задачи")
        if (event["id"] in changed or event.get("kind") != "task" or event.get("allDay")
                or event.get("status") == "done" or event.get("start") != move["old_start"]
                or event.get("end") != move["old_end"]):
            raise ValueError("Слот изменился или недоступен для переноса.")
        old_start, old_end = interval(event)
        start, end = timestamp(move["start"]), timestamp(move["end"])
        if (min(start, old_start) <= now or start.date() != old_start.date()
                or end.date() != old_end.date() or end - start != old_end - old_start):
            raise ValueError("Перенос должен сохранить дату и длительность будущей задачи.")
        for field, value in (("start", start), ("end", end)):
            if datetime.fromisoformat(event[field]).tzinfo is None:
                value = value.replace(tzinfo=None)
            event[field] = value.isoformat()
        event["updatedAt"] = now.isoformat()
        changed.add(event["id"])
    validate_buffers(events, changed)
    save_changes(api, dump, original)
    return {"status": "saved-and-read-back", "updated": len(changed)}


def validate_buffers(events, changed):
    gap = timedelta(minutes=15)
    for event in events:
        if event["id"] not in changed:
            continue
        start, end = interval(event)
        for neighbor in calendar_in_window(events, start - gap, end + gap):
            if neighbor["id"] != event["id"] and not neighbor.get("allDay"):
                raise ValueError(f"Меньше 15 минут между «{event['title']}» и «{neighbor['title']}».")
