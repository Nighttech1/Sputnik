"""Day brief (Sputnik tasks), schedule (GCal), and combined cron brief."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from cortana_service.agent.prompts import SYSTEM_PROMPT
from cortana_service.clients.sputnik_api import SputnikApiClient
from cortana_service.services.human_voice import (
    format_clock,
    format_day_heading,
    greeting,
)


MSK = timezone(timedelta(hours=3))


def _msk_today_bounds() -> tuple[str, str]:
    now = datetime.now(MSK)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    end = start + timedelta(days=1)
    return start.isoformat(), end.isoformat()


def _today_key(now: datetime | None = None) -> str:
    now = now or datetime.now(MSK)
    return now.strftime("%Y-%m-%d")


def _month_key(now: datetime | None = None) -> str:
    now = now or datetime.now(MSK)
    return now.strftime("%Y-%m")


def _habit_done_today(habit: dict[str, Any], day: str) -> bool:
    if habit.get("completed") is True:
        return True
    days = habit.get("completedDays") or {}
    if isinstance(days, dict):
        return bool(days.get(day))
    return False


def extract_month_goals(objectives: list[dict[str, Any]], month: str) -> list[dict[str, str]]:
    """Flatten sphere month goals for the given YYYY-MM."""
    out: list[dict[str, str]] = []
    for sphere in objectives:
        if not isinstance(sphere, dict):
            continue
        sname = str(sphere.get("name") or sphere.get("id") or "Сфера")
        months = sphere.get("months") or {}
        if not isinstance(months, dict):
            continue
        md = months.get(month) or {}
        if not isinstance(md, dict):
            continue
        goals = md.get("goals") or []
        if not isinstance(goals, list):
            continue
        for g in goals:
            if not isinstance(g, dict):
                continue
            text = (g.get("text") or "").strip()
            if not text:
                continue
            prog = g.get("progress")
            out.append(
                {
                    "sphere": sname,
                    "text": text,
                    "progress": str(prog) if prog is not None else "",
                }
            )
    return out


def _day_title(d: dict[str, Any]) -> str:
    return (d.get("text") or d.get("label") or d.get("title") or "").strip()


def _pick_current_week(weeks: list[Any]) -> dict[str, Any] | None:
    """Best-effort current week: first with an open day, else first with any days."""
    candidates = [w for w in weeks if isinstance(w, dict)]
    for w in candidates:
        days = w.get("days") or []
        if isinstance(days, list) and any(
            isinstance(d, dict) and _day_title(d) and not d.get("done")
            for d in days
        ):
            return w
    for w in candidates:
        days = w.get("days") or []
        if isinstance(days, list) and any(
            isinstance(d, dict) and _day_title(d) for d in days
        ):
            return w
    return candidates[0] if candidates else None


def extract_week_day_tasks(
    objectives: list[dict[str, Any]], month: str, *, checklist_day: str | None = None
) -> list[dict[str, str]]:
    """Flatten day tasks from the best-effort current week of each month goal."""
    out: list[dict[str, str]] = []
    for sphere in objectives:
        if not isinstance(sphere, dict):
            continue
        sname = str(sphere.get("name") or sphere.get("id") or "Сфера")
        months = sphere.get("months") or {}
        if not isinstance(months, dict):
            continue
        md = months.get(month) or {}
        if not isinstance(md, dict):
            continue
        goals = md.get("goals") or []
        if not isinstance(goals, list):
            continue
        for g in goals:
            if not isinstance(g, dict):
                continue
            gtext = (g.get("text") or "").strip()
            weeks = g.get("weeks") or []
            if not isinstance(weeks, list) or not weeks:
                continue
            week = next((
                candidate for candidate in weeks if isinstance(candidate, dict)
                and checklist_day and any(isinstance(item, dict) and item.get("cortanaCompletedOn") == checklist_day
                                          for item in (candidate.get("days") or []))
            ), None) or _pick_current_week(weeks)
            if not week:
                continue
            wtext = (week.get("text") or week.get("label") or "").strip()
            days = week.get("days") or []
            if not isinstance(days, list):
                continue
            for d in days:
                if not isinstance(d, dict):
                    continue
                dtext = _day_title(d)
                if not dtext:
                    continue
                out.append(
                    {
                        "sphere": sname,
                        "goal": gtext,
                        "week": wtext,
                        "text": dtext,
                        "id": str(d.get("id") or ""),
                        "sphere_id": str(sphere.get("id") or ""),
                        "goal_id": str(g.get("id") or ""),
                        "week_id": str(week.get("id") or ""),
                        "done": "1" if d.get("done") else "0",
                    }
                )
    return out


def build_schedule(api: SputnikApiClient | None = None) -> str:
    """Только Google Calendar на сегодня."""
    api = api or SputnikApiClient()
    time_min, time_max = _msk_today_bounds()
    try:
        from cortana_service.services.user_settings import get_gcal_calendar_id

        calendar_id = get_gcal_calendar_id()
        events = api.list_gcal_events(
            time_min=time_min, time_max=time_max, calendar_id=calendar_id
        )
    except Exception as exc:
        return f"Не достучалась до календаря: {exc}"

    now = datetime.now(MSK)
    lines = [
        f"{greeting(now)}. Расписание на {format_day_heading(now)}.",
        "",
    ]
    if not events:
        lines.append("На сегодня слотов нет — день свободный.")
    else:
        for ev in events[:20]:
            title = ev.get("summary") or "Без названия"
            start_raw = (ev.get("start") or {}).get("dateTime") or (ev.get("start") or {}).get(
                "date"
            )
            end_raw = (ev.get("end") or {}).get("dateTime") or (ev.get("end") or {}).get("date")
            start_h = format_clock(start_raw)
            end_h = format_clock(end_raw) if end_raw and len(str(end_raw)) > 10 else ""
            if start_h == "весь день":
                lines.append(f"• весь день — {title}")
            elif end_h and end_h != "—":
                lines.append(f"• {start_h}–{end_h} — {title}")
            else:
                lines.append(f"• {start_h} — {title}")
    lines.append("")
    lines.append(f"Всего: {len(events)}. Правки — напиши текстом, пришлю на ✅.")
    return "\n".join(lines)


def build_sputnik_day_brief(api: SputnikApiClient | None = None) -> str:
    """Задачи/фокус из Спутника: дневные задачи текущей недели, иначе месячные цели."""
    api = api or SputnikApiClient()
    try:
        ctx = api.get_context()
    except Exception as exc:
        return f"Не достучалась до Спутника: {exc}"

    now = datetime.now(MSK)
    day = _today_key(now)
    month = _month_key(now)
    objectives = ctx.get("objectives") or []
    habits = ctx.get("biometrics") or []
    if not isinstance(objectives, list):
        objectives = []
    if not isinstance(habits, list):
        habits = []

    day_tasks = extract_week_day_tasks(objectives, month)
    goals = extract_month_goals(objectives, month)

    lines = [
        f"{greeting(now)}. Я собрала тебе день на {format_day_heading(now)} — коротко и по делу, без сухих таблиц.",
        "",
        "🎯 На что смотреть сегодня",
    ]
    if day_tasks:
        lines.append("Беру дневные задачи текущей недели из Objectives — без домыслов.")
        for t in day_tasks[:30]:
            mark = "✅" if t.get("done") == "1" else "○"
            week = t.get("week") or ""
            week_bit = f" / {week}" if week else ""
            lines.append(f"  {mark} [{t['sphere']}{week_bit}] {t['text']}")
    elif not goals:
        lines.append(
            "Пока нет целей на этот месяц в Objectives. "
            "Когда разобьёшь месячные цели на недели и дни — здесь будет дневной список."
        )
    else:
        lines.append(
            "Дневной разбивки ещё нет, поэтому беру то, что висит на этот месяц — как напоминание, не как допрос."
        )
        for g in goals[:25]:
            prog = g.get("progress")
            suffix = f" — {prog}%" if prog not in ("", None) else ""
            lines.append(f"• [{g['sphere']}] {g['text']}{suffix}")

    lines.append("")
    done = sum(1 for h in habits if isinstance(h, dict) and _habit_done_today(h, day))
    lines.append(f"✨ Привычки: сегодня закрыто {done} из {len(habits)} — без давления, просто чтобы видеть.")
    for h in habits[:12]:
        if not isinstance(h, dict):
            continue
        name = h.get("name") or h.get("id") or "—"
        mark = "✅" if _habit_done_today(h, day) else "○"
        lines.append(f"  {mark} {name}")

    path = ctx.get("path") or {}
    milestones = path.get("milestones") if isinstance(path, dict) else {}
    if isinstance(milestones, dict) and milestones:
        filled = []
        for age, raw in milestones.items():
            if not isinstance(raw, dict):
                continue
            sp = raw.get("spherePaths") or {}
            if isinstance(sp, dict) and any(isinstance(v, str) and v.strip() for v in sp.values()):
                filled.append(str(age))
        if filled:
            lines.append("")
            lines.append(
                "🛤 Path: заполнены вехи age "
                + ", ".join(sorted(filled, key=lambda x: int(x) if x.isdigit() else 0)[:8])
                + ". Спроси «что на age N» — разверну."
            )

    return "\n".join(lines)


def build_prompt_card() -> str:
    """Показать активный system prompt персоны."""
    from cortana_service.services.psych_portrait import load_portrait

    body = SYSTEM_PROMPT.strip()
    portrait = load_portrait()
    has_p = bool((portrait.get("text") or "").strip())
    portrait_line = (
        "Психпортрет загружен — учитываю его в ответах."
        if has_p
        else "Психпортрет пуст — загрузи через «🪞 Портрет» или `загрузи портрет: …`."
    )
    return (
        "🧠 Активный промт Кортаны\n\n"
        "Роли: боевая подруга + наставник + бережный психолог "
        "(не клинический терапевт).\n"
        f"{portrait_line}\n\n"
        f"{body}\n\n"
        "Календарь и метрики меняю только через ✅. "
        "Хочешь поменять тон или портрет — скажи."
    )


def build_brief(api: SputnikApiClient | None = None) -> str:
    """Build the same day plan for /brief and scheduled delivery."""
    from cortana_service.services.day_plan import read_day_plan

    return read_day_plan(api or SputnikApiClient(), datetime.now(MSK).date()).brief()
