"""Compress Sputnik sync context into an LLM-readable digest (C-29)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any


from cortana_service.services.sputnik_schema import SCHEMA_SHORT, count_goal_nodes


MSK = timezone(timedelta(hours=3))
DEFAULT_MAX_CHARS = 7000


def _month_key(now: datetime | None = None) -> str:
    now = now or datetime.now(MSK)
    return now.strftime("%Y-%m")


def _shift_month(ym: str, delta: int) -> str:
    y, m = map(int, ym.split("-"))
    m += delta
    while m < 1:
        m += 12
        y -= 1
    while m > 12:
        m -= 12
        y += 1
    return f"{y:04d}-{m:02d}"


def _clip(text: str, limit: int = 220) -> str:
    t = " ".join((text or "").split())
    if len(t) <= limit:
        return t
    return t[: limit - 1] + "…"


def build_sputnik_digest(
    context: dict[str, Any] | None,
    *,
    now: datetime | None = None,
    max_chars: int = DEFAULT_MAX_CHARS,
) -> str:
    """Human + LLM digest of objectives, path milestones, habits, dreams."""
    ctx = context if isinstance(context, dict) else {}
    now = now or datetime.now(MSK)
    cur = _month_key(now)
    focus_months = {_shift_month(cur, d) for d in (-1, 0, 1)}
    year = str(now.year)

    lines: list[str] = [
        "SPUTNIK_CONTEXT (факты из приложения; не выдумывай сверх этого):",
        SCHEMA_SHORT,
        f"Сегодня: {now.strftime('%Y-%m-%d')} (Europe/Moscow).",
    ]
    counts = count_goal_nodes(ctx)
    lines.append(
        "Счётчики: "
        f"годовых={counts['yearly']}, месячных={counts['monthly']}, "
        f"недель={counts['weeks']}, дней={counts['days']}, "
        f"path={counts['path_milestones']}, привычек={counts['habits']}."
    )

    objectives = ctx.get("objectives") or []
    if not isinstance(objectives, list):
        objectives = []

    lines.append("")
    lines.append("## Objectives (сферы и цели)")
    if not objectives:
        lines.append("(пусто — в sync нет сфер)")
    for sphere in objectives:
        if not isinstance(sphere, dict):
            continue
        sname = str(sphere.get("name") or sphere.get("id") or "Сфера")
        lines.append(f"### Сфера: {sname}")

        # Yearly goals (array preferred)
        yarr = sphere.get("yearlyGoalsArray") or {}
        if isinstance(yarr, dict):
            items = yarr.get(year) or []
            if isinstance(items, list) and items:
                lines.append(f"  Год {year}:")
                for it in items[:8]:
                    if not isinstance(it, dict):
                        continue
                    text = (it.get("text") or it.get("title") or "").strip()
                    if text:
                        lines.append(f"    • {_clip(text)}")

        months = sphere.get("months") or {}
        if not isinstance(months, dict):
            months = {}
        # Focus months first, then any other with goals (capped)
        month_keys = [m for m in sorted(months.keys()) if m in focus_months]
        extra = [m for m in sorted(months.keys()) if m not in focus_months]
        for mk in month_keys + extra[:3]:
            md = months.get(mk) or {}
            if not isinstance(md, dict):
                continue
            goals = md.get("goals") or []
            if not isinstance(goals, list) or not goals:
                continue
            lines.append(f"  Месяц {mk}:")
            for g in goals[:12]:
                if not isinstance(g, dict):
                    continue
                text = (g.get("text") or "").strip()
                if not text:
                    continue
                prog = g.get("progress")
                note = (g.get("note") or "").strip()
                suffix = f" [{prog}%]" if prog is not None and str(prog) != "" else ""
                yg = (g.get("yearlyGoalId") or "").strip()
                link = f" ← yearly:{yg}" if yg else ""
                lines.append(f"    • {_clip(text)}{suffix}{link}")
                if note:
                    lines.append(f"      заметка: {_clip(note, 160)}")
                wlist = g.get("weeks") or []
                if isinstance(wlist, list) and wlist:
                    for w in wlist[:6]:
                        if not isinstance(w, dict):
                            continue
                        wname = (w.get("text") or w.get("label") or "неделя").strip()
                        days = w.get("days") or []
                        done = 0
                        n = 0
                        if isinstance(days, list):
                            n = len(days)
                            done = sum(1 for d in days if isinstance(d, dict) and d.get("done"))
                        lines.append(f"      ▸ {wname}: {done}/{n} дней")
                        if isinstance(days, list):
                            for d in days[:7]:
                                if not isinstance(d, dict):
                                    continue
                                dt = (
                                    d.get("text")
                                    or d.get("label")
                                    or d.get("title")
                                    or ""
                                ).strip()
                                if not dt:
                                    continue
                                mark = "x" if d.get("done") else " "
                                lines.append(f"        день: {_clip(dt, 120)} [{mark}]")

    path = ctx.get("path") or {}
    if not isinstance(path, dict):
        path = {}
    milestones = path.get("milestones") or {}
    if not isinstance(milestones, dict):
        milestones = {}
    lines.append("")
    lines.append("## Path (вехи по возрасту)")
    any_path = False
    for age in sorted(milestones.keys(), key=lambda x: int(x) if str(x).isdigit() else 0):
        raw = milestones.get(age) or {}
        if not isinstance(raw, dict):
            continue
        sphere_paths = raw.get("spherePaths") or {}
        if not isinstance(sphere_paths, dict):
            continue
        non_empty = {
            k: v for k, v in sphere_paths.items() if isinstance(v, str) and v.strip()
        }
        if not non_empty:
            continue
        any_path = True
        lines.append(f"  Age {age}:")
        for sid, text in list(non_empty.items())[:10]:
            lines.append(f"    • [{sid}] {_clip(text, 280)}")
    if not any_path:
        lines.append("(нет заполненных spherePaths)")

    dreams = path.get("dreams") or ctx.get("dreams") or []
    if isinstance(dreams, list) and dreams:
        lines.append("")
        lines.append("## Dreams")
        for d in dreams[:10]:
            if isinstance(d, dict):
                t = d.get("text") or d.get("title") or d.get("name") or ""
                if t:
                    lines.append(f"  • {_clip(str(t))}")
            elif isinstance(d, str) and d.strip():
                lines.append(f"  • {_clip(d)}")

    habits = ctx.get("biometrics") or []
    if not isinstance(habits, list):
        habits = []
    lines.append("")
    lines.append("## Biometrics (привычки)")
    if not habits:
        lines.append("(пусто)")
    else:
        for h in habits[:20]:
            if not isinstance(h, dict):
                continue
            name = h.get("name") or h.get("id") or "—"
            lines.append(f"  • {name}")

    # Internal calendar (C-124) — upcoming week, distinct from Google Calendar
    cal_events = ctx.get("calendar_events") or []
    if not isinstance(cal_events, list):
        cal_events = []
    week_end = now + timedelta(days=7)
    lines.append("")
    lines.append("## Internal calendar (calendar_events, ближайшая неделя)")
    upcoming: list[dict[str, Any]] = []
    for ev in cal_events:
        if not isinstance(ev, dict):
            continue
        start_raw = str(ev.get("start") or "")
        if not start_raw:
            continue
        try:
            start_dt = datetime.fromisoformat(start_raw.replace("Z", "+00:00"))
            if start_dt.tzinfo is None:
                start_dt = start_dt.replace(tzinfo=MSK)
            else:
                start_dt = start_dt.astimezone(MSK)
        except ValueError:
            continue
        if now - timedelta(hours=1) <= start_dt <= week_end:
            upcoming.append(ev)
    upcoming.sort(key=lambda e: str(e.get("start") or ""))
    if not upcoming:
        lines.append("(нет событий на ближайшие 7 дней)")
    else:
        for ev in upcoming[:20]:
            title = str(ev.get("title") or "—")
            kind = str(ev.get("kind") or "?")
            eid = str(ev.get("id") or "")
            start_s = str(ev.get("start") or "?")
            end_s = str(ev.get("end") or "?")
            lines.append(f"  • [{kind}] {start_s}–{end_s}: {title} (id={eid})")

    text = "\n".join(lines)
    if len(text) > max_chars:
        text = text[: max_chars - 20] + "\n…(digest truncated)"
    return text


def coaching_prompt_blocks(message: str, context: dict[str, Any]) -> tuple[str, str]:
    """Return (system_extra_hint, user_prompt) from filter-first context."""
    from cortana_service.schemas.retrieval import ANTI_HALLUCINATION_BLOCK
    from cortana_service.services.context_router import route_context
    from cortana_service.services.structured_filter import StructuredFilter

    routed = route_context(message, context)
    filtered = StructuredFilter().build(message, routed, context)
    system_hint = (
        "Отвечай только по FILTERED_CONTEXT / VECTOR_HITS. "
        "Различай годовую / месячную / неделю / день. "
        + ANTI_HALLUCINATION_BLOCK
    )
    user_prompt = (
        f"SPUTNIK_CONTEXT\n{filtered.prompt_text()}\n\n"
        f"Сообщение пользователя:\n{message}\n\n"
        "Если данных достаточно — живой ответ боевой подруги по фактам фильтра. "
        "Если нет — JSON need_vector_search, без выдумок. "
        "Не пиши ISO. Не утверждай, что уже записала."
    )
    return system_hint, user_prompt
