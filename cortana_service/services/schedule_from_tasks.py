"""C-117/C-119: build GCal schedule from Sputnik week/day tasks + user constraints."""

from __future__ import annotations

import calendar
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from cortana_service.agent.gcal_tools import gcal_create_event
from cortana_service.agent.tools import build_proposal
from cortana_service.schemas.proposals import ProposePlanChangesInput
from cortana_service.services.brief import extract_week_day_tasks

MSK = timezone(timedelta(hours=3))

DEFAULT_DURATION_MIN = 60
WORK_START_HOUR = 8
# Protocol hard cutoff 18:30 (C-164 / C-166) — no work slots after this.
WORK_END_HOUR = 18
WORK_END_MINUTE = 30


def enrich_schedule_constraints(
    user_constraints: str,
    *,
    dialog_recent: str = "",
    portrait_text: str | None = None,
) -> str:
    """
    Merge user free-text with psych portrait, recent dialog, and hard protocol rules
    so the packer respects evening cutoff and personal context.
    """
    parts: list[str] = []
    user = (user_constraints or "").strip()
    if user:
        parts.append(f"Ограничения Алика: {user}")

    portrait = portrait_text
    if portrait is None:
        try:
            from cortana_service.services.psych_portrait import load_portrait

            portrait = (load_portrait().get("text") or "").strip()
        except Exception:
            portrait = ""
    if portrait:
        parts.append(f"Психпортрет (учитывать темп/нагрузку): {portrait[:900]}")

    dialog = (dialog_recent or "").strip()
    if dialog:
        parts.append(f"Недавний диалог:\n{dialog[-1200:]}")

    parts.append(
        "PROTOCOL: рабочий день до 18:30; после 18:30 нельзя ставить рабочие слоты "
        "(занят с 18:30 до 23:59). Утро 07:30–11:30 предпочтительно под One Big Thing / сложную работу. "
        "Множитель 1.5x — не уплотняй слоты впритык."
    )
    return "\n\n".join(parts)


def format_task_event_title(week_label: str, day_text: str) -> str:
    """Event title: `{week} — {day}` (em dash). Falls back to day-only if week empty."""
    week = (week_label or "").strip()
    day = (day_text or "").strip()
    if week and day:
        return f"{week} — {day}"
    return day or week or "Задача"


def _month_key(now: datetime | None = None) -> str:
    now = now or datetime.now(MSK)
    return now.strftime("%Y-%m")


def month_horizon_days(now: datetime | None = None) -> int:
    """Days from today through last day of current month (MSK), inclusive."""
    now = now or datetime.now(MSK)
    last = calendar.monthrange(now.year, now.month)[1]
    return max(1, last - now.day + 1)


def collect_schedule_tasks(
    context: dict[str, Any],
    *,
    now: datetime | None = None,
    include_done: bool = False,
) -> list[dict[str, str]]:
    """
    Load week+day tasks for the current month focus.
    Prefer open (undone) day tasks; if none — return all with titles.
    """
    objectives = context.get("objectives") or []
    if not isinstance(objectives, list):
        return []
    month = _month_key(now)
    raw = extract_week_day_tasks(objectives, month)
    if not include_done:
        open_tasks = [t for t in raw if t.get("done") != "1"]
        if open_tasks:
            return open_tasks
    return [t for t in raw if (t.get("text") or "").strip()]


def parse_blocked_windows(constraints: str) -> list[tuple[int, int]]:
    """
    Parse busy/blocked intervals from free text into (start_minute, end_minute) of day.
    Examples: «занят с 12 до 15», «нельзя 14:00-16:00», «busy 12-14», «в 14».
    """
    text = (constraints or "").lower()
    windows: list[tuple[int, int]] = []

    def _mins(h: str, m: str | None) -> int:
        return int(h) * 60 + int(m or 0)

    range_re = re.compile(
        r"(?:с|from)?\s*(\d{1,2})(?::(\d{2}))?\s*(?:до|[-–—]|to)\s*(\d{1,2})(?::(\d{2}))?",
        re.I,
    )
    for m in range_re.finditer(text):
        start = _mins(m.group(1), m.group(2))
        end = _mins(m.group(3), m.group(4))
        if end <= start:
            end = start + 60
        windows.append((start, end))

    # Single clock: «нельзя в 14», «занят 19:00», «busy at 14»
    single_re = re.compile(
        r"(?:нельзя|занят|busy|блок)\s+(?:в\s+|at\s+)?(\d{1,2})(?::(\d{2}))?"
        r"(?!\s*(?:до|[-–—]|to|\d))",
        re.I,
    )
    for m in single_re.finditer(text):
        start = _mins(m.group(1), m.group(2))
        if any(abs(start - w[0]) < 1 for w in windows):
            continue
        windows.append((start, start + 60))

    # Deduplicate
    uniq: list[tuple[int, int]] = []
    for w in sorted(windows):
        if not uniq or uniq[-1] != w:
            uniq.append(w)
    return uniq


def _overlaps(start_min: int, end_min: int, blocked: list[tuple[int, int]]) -> bool:
    for b0, b1 in blocked:
        if start_min < b1 and end_min > b0:
            return True
    return False


def pack_tasks_into_slots(
    tasks: list[dict[str, str]],
    constraints: str = "",
    *,
    now: datetime | None = None,
    duration_minutes: int = DEFAULT_DURATION_MIN,
    work_start_hour: int = WORK_START_HOUR,
    work_end_hour: int = WORK_END_HOUR,
    horizon_days: int | None = None,
) -> list[tuple[str, str, str]]:
    """
    Heuristic scheduler: place each task in work window (default until 18:30 MSK),
    skip blocked windows from constraints (+ protocol evening cutoff),
    spread across remaining days of the month.
    Multiple slots per day allowed. Returns (title, start_iso, end_iso).
    """
    now = now or datetime.now(MSK)
    blocked = parse_blocked_windows(constraints)
    # Always block after hard cutoff 18:30 even if user forgot to say so
    hard_end = WORK_END_HOUR * 60 + WORK_END_MINUTE
    if not any(b0 >= hard_end for b0, _ in blocked):
        blocked = list(blocked) + [(hard_end, 24 * 60)]
    duration = max(30, min(90, int(duration_minutes)))
    work_start = work_start_hour * 60
    work_end = min(work_end_hour * 60 + (WORK_END_MINUTE if work_end_hour == WORK_END_HOUR else 0), hard_end)
    if horizon_days is None:
        horizon = month_horizon_days(now)
    else:
        horizon = max(1, int(horizon_days))

    # Start from today if still room in work window, else tomorrow
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if now.hour * 60 + now.minute >= work_end:
        day0 = day0 + timedelta(days=1)

    # Cap packing so we never spill past last day of current month (MSK)
    last_day_num = calendar.monthrange(now.year, now.month)[1]
    month_end = now.replace(
        day=last_day_num, hour=0, minute=0, second=0, microsecond=0
    )

    slots: list[tuple[str, str, str]] = []
    task_i = 0
    day_offset = 0
    cursor_min = work_start

    # If starting today and already past work_start, begin after now (ceil to hour)
    if day_offset == 0 and now.date() == day0.date():
        mins_now = now.hour * 60 + now.minute
        if mins_now > cursor_min:
            # round up to next hour boundary for clean slots
            cursor_min = ((mins_now + 59) // 60) * 60

    while task_i < len(tasks) and day_offset < horizon:
        day = day0 + timedelta(days=day_offset)
        if day.date() > month_end.date():
            break
        if cursor_min + duration > work_end:
            day_offset += 1
            cursor_min = work_start
            continue
        if _overlaps(cursor_min, cursor_min + duration, blocked):
            cursor_min += 60
            continue

        task = tasks[task_i]
        title = format_task_event_title(task.get("week") or "", task.get("text") or "")
        start_dt = day.replace(
            hour=cursor_min // 60,
            minute=cursor_min % 60,
            second=0,
            microsecond=0,
        )
        end_dt = start_dt + timedelta(minutes=duration)
        slots.append((title, start_dt.isoformat(), end_dt.isoformat()))
        task_i += 1
        cursor_min += duration  # next slot after this one; may bump day on next loop

        # Soft spread: after placing one, jump to next hour start if mid-hour
        if cursor_min % 60:
            cursor_min = ((cursor_min + 59) // 60) * 60

    return slots


def build_schedule_proposal_from_tasks(
    constraints: str,
    context: dict[str, Any],
    *,
    now: datetime | None = None,
) -> ProposePlanChangesInput | None:
    """
    Build gcal_create_event proposal from real Sputnik week/day titles
    across the rest of the current month. Returns None if no tasks available.
    """
    now = now or datetime.now(MSK)
    tasks = collect_schedule_tasks(context, now=now)
    if not tasks:
        return None
    slots = pack_tasks_into_slots(
        tasks,
        constraints,
        now=now,
        horizon_days=month_horizon_days(now),
    )
    if not slots:
        return None
    ops = [gcal_create_event(title, start, end) for title, start, end in slots]
    preview = ", ".join(f"«{t}»" for t, _, _ in slots[:4])
    more = f" и ещё {len(slots) - 4}" if len(slots) > 4 else ""
    return build_proposal(
        reason=f"Сформировать расписание из задач Спутника ({len(ops)} слотов): {preview}{more}",
        gcal_operations=ops,
    )


def schedule_review_message(slot_count: int) -> str:
    """TG copy after successful auto-apply (C-119) — no ✅ required for first write."""
    n = max(0, int(slot_count))
    return (
        f"Сформировала календарь, посмотри в Google Calendar ({n} слотов). "
        "Напиши что поправить или что всё ок."
    )


def clarify_no_tasks() -> str:
    return (
        "В текущем месяце не вижу недельных/дневных задач в Спутнике, "
        "из которых собрать расписание. Добавь day-задачи в цели — "
        "или напиши слоты вручную («собери расписание: … 10:00, … 14:00»)."
    )


def clarify_apply_failed(detail: str = "") -> str:
    extra = f" ({detail})" if (detail or "").strip() else ""
    return (
        f"Собрала слоты, но не смогла записать их в Google Calendar{extra}. "
        "Календарь не меняла — попробуй ещё раз или напиши слоты вручную."
    )


def ask_constraints_prompt() -> str:
    return (
        "Ок, соберу расписание из недельных и дневных задач Спутника "
        "до конца текущего месяца и сразу поставлю в Google Calendar.\n\n"
        "Учту психпортрет, недавний разговор и правило: рабочие слоты только до 18:30.\n\n"
        "Напиши или надиктуй ограничения: когда нельзя ставить встречи "
        "(например: «занят с 12 до 15, нельзя в 19»).\n"
        "Если ограничений нет — напиши «без ограничений» или «ок»."
    )
