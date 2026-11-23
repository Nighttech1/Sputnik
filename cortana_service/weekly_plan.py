"""Read and update a bounded planning window using existing Sputnik records."""

from copy import deepcopy
from datetime import date, datetime, time, timedelta
from uuid import uuid4

from cortana_service.services.human_voice import MSK
from cortana_service.work_plan import find, require_title, timestamp

SECTIONS = ("spheres", "calendar_events")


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


def save_plan(api, request):
    lower, upper = window(request["first"], request["last"])
    groups, commitments = request.get("goals", []), request.get("commitments", [])
    if len(groups) > 60 or len(commitments) + sum(len(group["tasks"]) for group in groups) > 100:
        raise ValueError("Слишком много записей в одном недельном плане.")
    dump = api._request("GET", "/api/sync")
    if type(request["revision"]) is not int or request["revision"] != dump["syncRevision"]:
        raise ValueError("План изменился. Получи свежий снимок недели перед записью.")
    original = deepcopy({section: dump[section] for section in SECTIONS})
    events = dump["calendar_events"]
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
            if timestamp(row["start"]).strftime("%Y-%m") != month:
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
                task = {"id": str(uuid4()), "text": title, "done": False}
                days.append(task)
            links = {"sphereId": sphere["id"], "monthlyGoalId": goal["id"],
                     "weekId": week["id"], "dayTaskId": task["id"]}
            if goal.get("yearlyGoalId"):
                links["yearlyGoalId"] = goal["yearlyGoalId"]
            event_id = slot(events, row, lower, upper, links)
            assignments.append({"week_id": week["id"], "task_id": task["id"], "event_id": event_id})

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
    return {"status": "saved-and-read-back" if changes else "already-present", "assignments": assignments}
