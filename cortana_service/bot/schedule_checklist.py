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


def render_schedule(plan: DayPlan, page: int = 0, *, brief: bool = False):
    heading = format_day_heading(datetime.combine(plan.day, time(), MSK))
    lines = [f"{'Твой бриф' if brief else 'Твоё расписание'} на {heading}."]
    if plan.unavailable:
        return "\n".join([*lines, "", "Не удалось загрузить календарь. Попробуй ещё раз чуть позже."]), None
    if not plan.slots:
        lines += ["", "На сегодня в календаре пусто."]
    else:
        pages = (len(plan.slots) + PAGE_SIZE - 1) // PAGE_SIZE
        page = min(max(0, page), pages - 1)
        lines += [f"Готово {sum(slot.done for slot in plan.slots)} из {len(plan.slots)}."]
    rows = []
    prefix = f"day-check:{plan.day.isoformat()}:{int(brief)}"
    for slot in plan.slots[page * PAGE_SIZE:(page + 1) * PAGE_SIZE]:
        mark = "✅" if slot.done else "☐"
        label = " ".join(slot.label().split())[:220]
        project = f" · {' '.join(slot.project.split())[:80]}" if slot.project else ""
        lines.append(f"{mark} {label}{project}")
        if slot.event_id:
            action = "undo" if slot.done else "done"
            rows.append([InlineKeyboardButton(
                text=f"{mark} {label[:49]}",
                callback_data=f"{prefix}:{page}:{action}:{event_key(slot.event_id)}",
            )])
    if plan.slots and pages > 1:
        nav = []
        for destination, label in ((page - 1, "← Назад"), (page + 1, "Дальше →")):
            if 0 <= destination < pages:
                nav.append(InlineKeyboardButton(text=label, callback_data=f"{prefix}:{destination}:page:-"))
        rows.append(nav)
        lines.append(f"Страница {page + 1} из {pages}.")
    if brief and plan.undated and page == 0:
        lines += ["", "Без времени", *["• " + " ".join(item.split())[:135] for item in plan.undated[:5]]]
        if len(plan.undated) > 5:
            lines.append(f"Ещё {len(plan.undated) - 5} в «Спутнике».")
    if rows and page == 0 and plan.slots:
        lines += ["", "Нажми на пункт, чтобы отметить его или снять галочку."]
    return "\n".join(lines), InlineKeyboardMarkup(inline_keyboard=rows) if rows else None


def set_completion(api: SputnikApiClient, key: str, day: date, done: bool) -> None:
    if day != datetime.now(MSK).date():
        raise ValueError("Этот список уже за прошлый день. Открой /schedule.")
    for attempt in range(3):
        snapshot = api._request("GET", "/api/sync")
        events = snapshot.get("calendar_events")
        revision = snapshot.get("syncRevision")
        version = (snapshot.get("sectionVersions") or {}).get("calendar_events")
        if not isinstance(events, list) or type(revision) is not int or not isinstance(version, str):
            raise ValueError("Не смогла получить актуальную версию календаря.")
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
                "calendar_events": events, "baseRevision": revision,
                "baseSectionVersions": {"calendar_events": version},
            })
        except SputnikApiError as exc:
            if exc.status_code == 409 and attempt < 2:
                continue
            raise
        if result.get("success") is not True:
            raise ValueError("«Спутник» не подтвердил сохранение.")
        return
