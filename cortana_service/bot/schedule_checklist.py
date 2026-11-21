"""Telegram day cards backed by the internal Sputnik calendar."""

from datetime import date, datetime, time, timezone
from hashlib import sha256

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

from cortana_service.clients.sputnik_api import SputnikApiClient, SputnikApiError
from cortana_service.services.day_plan import DayPlan, _slot, read_day_plan
from cortana_service.services.human_voice import MSK, format_day_heading

PAGE_SIZE = 8


def event_key(event_id: str) -> str:
    return sha256(event_id.encode()).hexdigest()[:24]


def load_schedule(api: SputnikApiClient | None = None) -> DayPlan:
    return read_day_plan(api or SputnikApiClient(), datetime.now(MSK).date(), include_google=False)


def task_key(row: dict[str, str]) -> str:
    ids = [row[field] for field in ("sphere_id", "goal_id", "week_id", "id")]
    return event_key("\0".join(ids)) if all(ids) else ""


def render_schedule(plan: DayPlan, page: int = 0, *, brief: bool = False):
    heading = format_day_heading(datetime.combine(plan.day, time(), MSK))
    lines = [f"{'Твой бриф' if brief else 'Твой план'} на сегодня — {heading}."]
    if plan.unavailable:
        return "\n".join([*lines, "", "Не удалось загрузить план. Попробуй ещё раз чуть позже."]), None
    entries = [
        ("В календаре", slot.done, slot.label(), slot.project, "event", event_key(slot.event_id) if slot.event_id else "")
        for slot in plan.slots
    ]
    if brief:
        entries += [
            ("Задачи недели без даты", row["done"] == "1", row["text"],
             " / ".join(filter(None, (row["sphere"], row["goal"]))), "task", task_key(row))
            for row in plan.task_rows
        ]
    if not entries:
        return "\n".join([*lines, "", "На сегодня в календаре ничего нет."]), None
    pages = (len(entries) + PAGE_SIZE - 1) // PAGE_SIZE
    page = min(max(0, page), pages - 1)
    lines += [f"Готово {sum(entry[1] for entry in entries)} из {len(entries)}."]
    rows = []
    prefix = f"day-check:{plan.day.isoformat()}:{int(brief)}"
    previous_section = ""
    for section, done, title, detail, source, key in entries[page * PAGE_SIZE:(page + 1) * PAGE_SIZE]:
        if section != previous_section:
            lines += ["", section]
            previous_section = section
        mark = "✅" if done else "☐"
        label = " ".join(title.split())[:220]
        project = f" · {' '.join(detail.split())[:100]}" if detail else ""
        if not key:
            lines.append(f"{mark} {label}{project}")
        else:
            action = ("untask" if done else "task") if source == "task" else ("undo" if done else "done")
            button_label = f"{label}{project}"
            rows.append([InlineKeyboardButton(text=f"{mark} {button_label}",
                                              callback_data=f"{prefix}:{page}:{action}:{key}")])
    if pages > 1:
        rows.append([
            InlineKeyboardButton(text=label, callback_data=f"{prefix}:{destination}:page:-")
            for destination, label in ((page - 1, "← Назад"), (page + 1, "Дальше →"))
            if 0 <= destination < pages
        ])
        lines.append(f"Страница {page + 1} из {pages}.")
    if rows and page == 0:
        lines += ["", "Нажми на пункт, чтобы поставить или снять галочку."]
    return "\n".join(lines), InlineKeyboardMarkup(inline_keyboard=rows) if rows else None


def _find_task(spheres, day, key):
    candidates = []
    for sphere in spheres:
        if not isinstance(sphere, dict):
            continue
        month = (sphere.get("months") or {}).get(day.strftime("%Y-%m")) or {}
        if not isinstance(month, dict):
            continue
        for goal in month.get("goals") or []:
            if not isinstance(goal, dict):
                continue
            for week in goal.get("weeks") or []:
                if not isinstance(week, dict):
                    continue
                for task in week.get("days") or []:
                    if not isinstance(task, dict):
                        continue
                    ids = [str(item.get("id") or "") for item in (sphere, goal, week, task)]
                    if all(ids) and event_key("\0".join(ids)) == key:
                        candidates.append((goal, week, task))
    if len(candidates) != 1:
        raise ValueError("Этого пункта уже нет в «Спутнике».")
    return candidates[0]


def set_completion(api: SputnikApiClient, key: str, day: date, done: bool, *, task: bool = False) -> None:
    if day != datetime.now(MSK).date():
        raise ValueError("Этот список уже за прошлый день. Открой /schedule.")
    section = "spheres" if task else "calendar_events"
    for attempt in range(3):
        snapshot = api._request("GET", "/api/sync")
        events = snapshot.get(section)
        revision = snapshot.get("syncRevision")
        version = (snapshot.get("sectionVersions") or {}).get(section)
        if not isinstance(events, list) or type(revision) is not int or not isinstance(version, str):
            raise ValueError("Не смогла получить актуальную версию списка.")
        if task:
            goal, week, item = _find_task(events, day, key)
            if bool(item.get("done")) == done:
                return
            item["done"] = done
            if done:
                item["cortanaCompletedOn"] = day.isoformat()
            else:
                item.pop("cortanaCompletedOn", None)
            days = [entry for entry in week["days"] if isinstance(entry, dict)]
            week["progress"] = int(100 * sum(bool(entry.get("done")) for entry in days) / len(days) + .5)
            weeks = [entry for entry in goal["weeks"] if isinstance(entry, dict)]
            goal["progress"] = int(sum((entry.get("progress") or 0) for entry in weeks) / len(weeks) + .5)
        else:
            matches = [
                event for event in events if isinstance(event, dict)
                and isinstance(event.get("id"), str) and event_key(event["id"]) == key
            ]
            slot = _slot(matches[0], google=False) if len(matches) == 1 else None
            day_start = datetime.combine(day, time(), MSK)
            if not slot or slot.start.date() > day or (
                slot.end <= day_start if slot.end else slot.start < day_start
            ):
                raise ValueError("Этого пункта уже нет в сегодняшнем расписании.")
            if slot.done == done:
                return
            event = matches[0]
            event["status"] = "done" if done else "not_started"
            event["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
        try:
            result = api._request("PUT", "/api/sync", json={
                section: events, "baseRevision": revision,
                "baseSectionVersions": {section: version},
            })
        except SputnikApiError as exc:
            if exc.status_code == 409 and attempt < 2:
                continue
            raise
        if result.get("success") is not True:
            raise ValueError("«Спутник» не подтвердил сохранение.")
        return
