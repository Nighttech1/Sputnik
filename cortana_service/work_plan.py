"""Read and apply a single reviewed change through the Sputnik sync API."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import date, datetime
from uuid import uuid4

import httpx

from cortana_service.clients.sputnik_api import SputnikApiClient, SputnikApiError
from cortana_service.services.day_plan import read_day_plan
from cortana_service.services.human_voice import MSK


def find(items, item_id: str, label: str):
    matches = [item for item in items if isinstance(item, dict) and item.get("id") == item_id]
    if len(matches) != 1:
        raise ValueError(f"Не удалось однозначно найти: {label}.")
    return matches[0]


def catalog(spheres: list[dict], year: int, month: str) -> list[dict]:
    return [
        {
            "id": sphere["id"],
            "name": sphere.get("name"),
            "year_goals": (sphere.get("yearlyGoalsArray") or {}).get(str(year), []),
            "month_goals": [
                {
                    "id": goal["id"], "text": goal.get("text"),
                    "weeks": [
                        {"id": week["id"], "label": week.get("label") or week.get("text")}
                        for week in goal.get("weeks", []) if isinstance(week, dict) and "id" in week
                    ],
                }
                for goal in (sphere.get("months") or {}).get(month, {}).get("goals", [])
                if isinstance(goal, dict) and "id" in goal
            ],
        }
        for sphere in spheres if isinstance(sphere, dict) and "id" in sphere
    ]


def timestamp(raw: str) -> datetime:
    value = datetime.fromisoformat(raw)
    if value.tzinfo is None or "T" not in raw:
        raise ValueError("Укажи дату, время и часовой пояс, например 2026-11-21T17:00:00+03:00.")
    return value.astimezone(MSK)


def require_title(raw: str) -> str:
    value = raw.strip()
    if not 0 < len(value) <= 300:
        raise ValueError("Название должно содержать от 1 до 300 символов.")
    return value


def apply_operation(dump: dict, command: str, fields: list[str], new_id: str) -> tuple[str, str]:
    if command in ("add-event", "move-event"):
        target, raw_start, raw_end = fields
        start, end = timestamp(raw_start), timestamp(raw_end)
        if end <= start:
            raise ValueError("Окончание должно быть позже начала.")
        events = dump["calendar_events"]
        if command == "add-event":
            title = require_title(target)
            if any(event.get("title") == title and event.get("start") == start.isoformat() for event in events):
                raise ValueError("Такая запись уже есть.")
            event = {"id": new_id, "kind": "event", "title": title, "status": "not_started"}
            events.append(event)
            action = f"Добавить «{title}»"
        else:
            event = find(events, target, "событие")
            action = f"Перенести «{event['title']}» с {event['start']}"
        event.update(start=start.isoformat(), end=end.isoformat(), updatedAt=datetime.now(MSK).isoformat())
        return "calendar_events", f"{action} на {start:%d.%m.%Y %H:%M}–{end:%d.%m.%Y %H:%M} МСК"

    sphere_id, period, *target = fields
    sphere = find(dump["spheres"], sphere_id, "сфера")
    if command == "add-task":
        month = date.fromisoformat(period + "-01").strftime("%Y-%m")
        parent_id, week_id, title = target
        title = require_title(title)
        goals = (sphere.get("months") or {}).get(month, {}).get("goals", [])
        goal = find(goals, parent_id, "месячная цель")
        week = find(goal.get("weeks") or [], week_id, "неделя")
        tasks = week.setdefault("days", [])
        if any(task.get("text") == title for task in tasks):
            raise ValueError("Такая задача уже есть в этой неделе.")
        tasks.append({"id": new_id, "text": title, "done": False})
        return "spheres", f"Добавить задачу «{title}» в «{goal['text']}», {month}, {week.get('label') or week_id}"

    year = str(int(period))
    if len(year) != 4:
        raise ValueError("Укажи год четырьмя цифрами.")
    goals = sphere.setdefault("yearlyGoalsArray", {}).setdefault(year, [])
    value = target[0]
    if command == "add-goal":
        title = require_title(value)
        if any(goal.get("text") == title for goal in goals):
            raise ValueError("Такая цель уже есть в этом году.")
        goals.append({"id": new_id, "text": title, "progress": 0})
        return "spheres", f"Добавить годовую цель «{title}» в сферу «{sphere.get('name')}», {year}"
    goal = find(goals, value, "годовая цель")
    if command == "rename-goal":
        title = require_title(target[1])
        old_title = goal["text"]
        goal["text"] = title
        return "spheres", f"Изменить годовую цель «{old_title}» на «{title}»"
    months = (sphere.get("months") or {}).values()
    if any(child.get("yearlyGoalId") == value for month in months for child in month.get("goals", [])):
        raise ValueError("С этой целью связаны месячные цели. Сначала перенеси их на другую годовую цель.")
    goals.remove(goal)
    return "spheres", f"Удалить годовую цель «{goal['text']}» из сферы «{sphere.get('name')}», {year}"


OPERATIONS = {
    "add-event": ("title", "start", "end"),
    "move-event": ("event_id", "start", "end"),
    "add-task": ("sphere_id", "month", "month_goal_id", "week_id", "title"),
    "add-goal": ("sphere_id", "year", "title"),
    "remove-goal": ("sphere_id", "year", "goal_id"),
    "rename-goal": ("sphere_id", "year", "goal_id", "title"),
}


def change(api: SputnikApiClient, command: str, fields: list[str], confirmation: str | None) -> str:
    dump = api._request("GET", "/api/sync")
    revision = dump.get("syncRevision")
    versions = dump.get("sectionVersions")
    if not isinstance(revision, int) or not isinstance(versions, dict):
        raise ValueError("Сервер не вернул версию плана. Запись отменена.")
    preview = hashlib.sha256(json.dumps([revision, command, fields], ensure_ascii=False).encode()).hexdigest()
    if confirmation is not None and confirmation != preview:
        raise ValueError("План изменился или параметры отличаются. Проверь новый предпросмотр.")
    section, summary = apply_operation(dump, command, fields, str(uuid4()))
    if confirmation is None:
        return f"{summary}.\nКод предпросмотра: {preview}"
    if section not in versions:
        raise ValueError("Сервер не вернул версию раздела. Запись отменена.")
    result = api._request("PUT", "/api/sync", json={
        section: dump[section],
        "baseRevision": revision,
        "baseSectionVersions": {section: versions[section]},
    })
    if result.get("success") is not True:
        raise ValueError("Сервер не подтвердил сохранение.")
    return f"Сохранено. {summary}."


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    now = datetime.now(MSK)
    plan = commands.add_parser("day")
    plan.add_argument("day", nargs="?", type=date.fromisoformat, default=now.date())
    commands.add_parser("next")
    events = commands.add_parser("events")
    events.add_argument("day", nargs="?", type=date.fromisoformat, default=now.date())
    yearly = commands.add_parser("catalog")
    yearly.add_argument("month", nargs="?", type=lambda value: date.fromisoformat(value + "-01"), default=now.date())
    for command, fields in OPERATIONS.items():
        action = commands.add_parser(command)
        for name in fields:
            action.add_argument(name)
        action.add_argument("--confirm", metavar="КОД")
    args = parser.parse_args()

    if not os.getenv("SPUTNIK_API_URL") or not os.getenv("SPUTNIK_API_PASSWORD"):
        parser.exit(2, "Требуется настроенное приватное окружение Спутника.\n")
    api = SputnikApiClient()
    try:
        unauthenticated = SputnikApiClient(api.base_url, api_password=str(uuid4()))
        try:
            unauthenticated._request("GET", "/api/cortana/context")
        except SputnikApiError as exc:
            if exc.status_code not in (401, 403):
                raise
        else:
            raise ValueError("API принимает неверный пароль. Сначала настрой защиту рабочего сервера.")
        if args.command == "day":
            print(read_day_plan(api, args.day, include_google=False).brief())
        elif args.command == "next":
            print(read_day_plan(api, now.date(), include_google=False).next_step(now))
        elif args.command == "events":
            rows = [
                {"id": event["id"], "title": event.get("title"), "start": event["start"], "end": event.get("end")}
                for event in api.get_context().get("calendar_events", [])
                if event.get("id") and event.get("start", "").startswith(args.day.isoformat())
            ]
            print(json.dumps(rows, ensure_ascii=False))
        elif args.command == "catalog":
            context = api.get_context()
            print(json.dumps(catalog(context.get("objectives") or [], args.month.year, args.month.strftime("%Y-%m")), ensure_ascii=False))
        else:
            fields = [getattr(args, name) for name in OPERATIONS[args.command]]
            print(change(api, args.command, fields, args.confirm))
    except SputnikApiError as exc:
        hint = "План изменился. Подготовь новый предпросмотр." if exc.status_code == 409 else "API Спутника не подтвердил операцию."
        sys.exit(hint)
    except httpx.RequestError:
        sys.exit("Не получилось связаться с API Спутника.")
    except ValueError as exc:
        sys.exit(str(exc))


if __name__ == "__main__":
    main()
