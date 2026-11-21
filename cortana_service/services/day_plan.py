"""Read the persisted day plan without interpreting it as a new schedule."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Any

from cortana_service.clients.sputnik_api import SputnikApiClient
from cortana_service.services.human_voice import MSK, format_clock, format_day_heading
from cortana_service.services.user_settings import get_gcal_calendar_id

logger = logging.getLogger(__name__)


def wants_next_step(text: str) -> bool:
    text = text.lower().strip(" .!?")
    text = re.sub(r"^(?:кортана|картана)[, ]+", "", text)
    return bool(re.fullmatch(
        r"(?:что (?:мне )?(?:делать дальше|дальше делать|дальше(?: по плану)?)"
        r"|какой (?:у меня )?следующий шаг|что (?:у меня )?следующее по плану)", text
    ))


def requested_plan_day(text: str, today: date) -> date | None:
    text = text.lower().strip(" .!?")
    text = re.sub(r"^(?:(?:привет|кортана|картана)[,!. ]+)+", "", text)
    if (
        re.search(r"\b(?:сегодня|на (?:этот )?день)\b", text)
        and re.search(r"\b(?:задач\w*|дела|дел)\b", text)
        and re.search(r"\b(?:остал\w*|сделать|покажи|скажи|каки[ея]|какая|список)\b", text)
        and not re.search(r"\b(?:добавь|удали(?:ть)?|убери|убрать|перенеси|создай|отметь)\b", text)
    ):
        return today
    whole_day = re.fullmatch(
        r"(?:(?:покажи|скажи) |какое у меня )?расписание(?: у меня)?"
        r"(?: (?:на )?(сегодня|завтра))?(?: на (?:весь|целый) день)?", text,
    )
    if whole_day:
        return today + timedelta(days=int(whole_day[1] == "завтра"))
    if not re.fullmatch(
        r"(?:(?:какие у меня |покажи )?задачи"
        r"|(?:покажи |какой у меня )?план"
        r"|что у меня)(?: (?:на )?(?:сегодня|завтра))?", text
    ):
        return None
    return today + timedelta(days=int(text.endswith("завтра")))


def _local_datetime(raw: str) -> datetime:
    value = datetime.fromisoformat(raw)
    if value.tzinfo is None:
        value = value.replace(tzinfo=MSK)
    return value.astimezone(MSK)


@dataclass
class Slot:
    title: str
    start: datetime
    end: datetime | None
    all_day: bool
    task: bool = False
    done: bool = False
    task_id: str = ""
    checklist: list[str] = field(default_factory=list)
    event_id: str = ""
    project: str = ""

    def label(self) -> str:
        if self.all_day:
            return f"Весь день — {self.title}"
        hours = format_clock(self.start.isoformat())
        if self.end:
            hours += "–" + format_clock(self.end.isoformat())
        return f"{hours} — {self.title}"


@dataclass
class DayPlan:
    day: date
    slots: list[Slot]
    undated: list[str]
    unavailable: list[str]
    task_rows: list[dict[str, str]] = field(default_factory=list)

    def brief(self, *, include_undated: bool = True) -> str:
        heading = format_day_heading(datetime.combine(self.day, time(), MSK))
        lines = [f"План на {heading}", "", "📅 Расписание"]
        events = [slot.label() for slot in self.slots if not slot.task]
        lines.extend(f"• {event}" for event in events)
        if not events:
            lines.append("Нет событий в доступных календарях.")
        lines += ["", "🎯 Задачи на день"]
        tasks = [slot for slot in self.slots if slot.task]
        for task in tasks:
            mark = "✅" if task.done else "○"
            lines.append(f"{mark} {task.label()}")
            lines.extend(f"  {item}" for item in task.checklist)
        if not tasks:
            lines.append("В «Спутнике» нет задач на эту дату." if "Спутник" not in self.unavailable
                         else "Список задач сейчас недоступен.")
        if include_undated and self.undated:
            lines += ["", "Задачи из плана без даты", *(f"• {title}" for title in self.undated)]
        if self.unavailable:
            lines += ["", self.source_notice()]
        return "\n".join(lines)

    def source_notice(self) -> str:
        return f"Не удалось прочитать: {', '.join(self.unavailable)}."

    def next_step(self, now: datetime) -> str:
        pending = [
            slot for slot in self.slots
            if not slot.done and not slot.all_day
            and (slot.start >= now or (slot.end and now < slot.end))
        ]
        lines = []
        if pending:
            slot = pending[0]
            lead = "Сейчас по плану" if slot.start <= now else "Дальше по плану"
            lines.append(f"{lead} — {slot.label()}.")
            if unfinished := next((item[2:] for item in slot.checklist if item.startswith("○ ")), None):
                lines.append(f"Открытая подзадача — {unfinished}.")
        elif self.undated:
            lines.append("В доступном плане порядок следующих шагов не задан. Есть задачи без даты: "
                         + ", ".join(self.undated[:3]) + ".")
        else:
            lines.append("В доступном плане на сегодня больше нет шагов с указанным временем.")
        if self.unavailable:
            lines.append(self.source_notice())
        return " ".join(lines)


def _slot(raw: dict[str, Any], *, google: bool) -> Slot | None:
    if google:
        if raw.get("status") == "cancelled":
            return None
        start_data = raw.get("start") or {}
        end_data = raw.get("end") or {}
        start = start_data.get("dateTime") or start_data.get("date")
        end = end_data.get("dateTime") or end_data.get("date")
        title = raw.get("summary")
    else:
        start, end, title = raw.get("start"), raw.get("end"), raw.get("title")
    if not isinstance(start, str) or not isinstance(title, str) or not title.strip():
        return None
    try:
        start_dt = _local_datetime(start)
        end_dt = _local_datetime(end) if end else None
    except (TypeError, ValueError):
        return None
    checklist = [
        f"{'✅' if item.get('done') else '○'} {item['text']}"
        for item in (raw.get("checklist") or [])
        if isinstance(item, dict) and isinstance(item.get("text"), str) and item["text"].strip()
    ] if not google else []
    return Slot(
        title.strip(), start_dt, end_dt, len(start) == 10 or bool(raw.get("allDay")),
        task=not google and raw.get("kind") == "task",
        done=not google and raw.get("status") == "done",
        task_id=str(raw.get("dayTaskId") or "") if not google else "",
        checklist=checklist,
        event_id=str(raw.get("id") or "") if not google else "",
    )


def read_day_plan(api: SputnikApiClient, day: date, *, include_google: bool = True) -> DayPlan:
    from cortana_service.services.brief import extract_week_day_tasks

    start = datetime.combine(day, time(), MSK)
    end = start + timedelta(days=1)
    unavailable: list[str] = []
    slots: list[Slot] = []
    context: dict[str, Any] = {}
    try:
        context = api.get_context()
        spheres = {
            str(sphere["id"]): str(sphere["name"])
            for sphere in (context.get("objectives") or [])
            if isinstance(sphere, dict) and sphere.get("id") and sphere.get("name")
        }
        for raw in context.get("calendar_events") or []:
            slot = _slot(raw, google=False) if isinstance(raw, dict) else None
            if slot:
                slot.project = str(raw.get("projectName") or spheres.get(str(raw.get("sphereId")), ""))
                slots.append(slot)
    except Exception as exc:
        logger.warning("Sputnik day plan unavailable (%s)", type(exc).__name__)
        unavailable.append("Спутник")
    if include_google:
        try:
            events = api.list_gcal_events(
                time_min=start.isoformat(), time_max=end.isoformat(),
                calendar_id=get_gcal_calendar_id(),
            )
            slots.extend(
                slot for raw in events if isinstance(raw, dict) and (slot := _slot(raw, google=True))
            )
        except Exception as exc:
            logger.warning("Google Calendar unavailable (%s)", type(exc).__name__)
            unavailable.append("Google Calendar")

    assigned = {slot.task_id for slot in slots if slot.task_id}
    tasks = [
        row for row in extract_week_day_tasks(
            context.get("objectives") or [], day.strftime("%Y-%m"), checklist_day=day.isoformat()
        )
        if row["id"] not in assigned
    ]
    undated = [row["text"] for row in tasks if row["done"] != "1"]
    slots = [slot for slot in slots if (slot.end or slot.start + timedelta(microseconds=1)) > start
             and slot.start < end]
    slots.sort(key=lambda slot: (not slot.all_day, slot.start))
    return DayPlan(day, slots, undated, unavailable, tasks)
