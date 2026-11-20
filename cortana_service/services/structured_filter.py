"""Deterministic slices for LLM (ТЗ шаг 6)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from cortana_service.schemas.retrieval import FactRef, FilteredContext, RouterResult, TextBlock
from cortana_service.services.sputnik_schema import SCHEMA_SHORT

MSK = timezone(timedelta(hours=3))

# Week/day emission caps (prompt bloat guard): focus months ±1 + top-N.
_MAX_WEEKS_PER_GOAL = 6
_MAX_DAYS_PER_WEEK = 7
_MAX_DAY_LINES_TOTAL = 48
_WEEK_DAY_HINTS = (
    "недел",
    "день",
    "дневн",
    "сегодня",
    "завтра",
    "daily",
    "weekly",
    "на недел",
)


def _wants_week_days(message: str) -> bool:
    low = (message or "").lower()
    return any(h in low for h in _WEEK_DAY_HINTS)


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


def _clip(text: str, limit: int = 180) -> str:
    t = " ".join((text or "").split())
    return t if len(t) <= limit else t[: limit - 1] + "…"


def _sphere_name(sphere: dict[str, Any]) -> str:
    return str(sphere.get("name") or sphere.get("id") or "Сфера")


def _month_titles(sphere: dict[str, Any], month_key: str) -> list[str]:
    months = sphere.get("months") or {}
    if not isinstance(months, dict):
        return []
    md = months.get(month_key) or {}
    goals = md.get("goals") if isinstance(md, dict) else []
    if not isinstance(goals, list):
        return []
    titles: list[str] = []
    for g in goals:
        if not isinstance(g, dict):
            continue
        text = (g.get("text") or g.get("title") or "").strip()
        if text:
            titles.append(_clip(text, 80))
    return titles


def _match_sphere(sphere: dict[str, Any], hint: str | None) -> bool:
    if not hint:
        return True
    name = _sphere_name(sphere).lower()
    sid = str(sphere.get("id") or "").lower()
    h = hint.lower()
    return h in name or name in h or h == sid


class StructuredFilter:
    def build(
        self,
        message: str,
        entities: list[str] | RouterResult,
        context: dict[str, Any] | None,
        *,
        now: datetime | None = None,
    ) -> FilteredContext:
        ctx = context if isinstance(context, dict) else {}
        if isinstance(entities, RouterResult):
            routed = entities
        else:
            routed = RouterResult(entities=list(entities), sphere_hint=None, mode="slice")

        now = now or datetime.now(MSK)
        refs: list[FactRef] = []
        blocks: list[TextBlock] = []
        want = set(routed.entities)

        if "meta_schema" in want or routed.mode == "schema":
            blocks.append(TextBlock(entity="meta_schema", text=f"## Schema\n{SCHEMA_SHORT}"))

        if "objectives" in want:
            blocks.append(
                TextBlock(
                    entity="objectives",
                    text=self._objectives(ctx, routed, now, refs, message=message),
                )
            )
        if "path" in want:
            blocks.append(TextBlock(entity="path", text=self._path(ctx, routed, refs)))
        if "biometrics" in want:
            blocks.append(TextBlock(entity="biometrics", text=self._habits(ctx, refs)))
        if "dreams" in want:
            blocks.append(TextBlock(entity="dreams", text=self._dreams(ctx, refs)))
        if "temporal" in want:
            blocks.append(TextBlock(entity="temporal", text=self._temporal(ctx, refs)))
        if "coach_notes" in want:
            blocks.append(TextBlock(entity="coach_notes", text=self._notes(ctx, refs)))

        counts = []
        for sphere in ctx.get("objectives") or []:
            if isinstance(sphere, dict):
                counts.append(_sphere_name(sphere))
        extra = ""
        if routed.sphere_hint and routed.mode == "slice":
            extra = (
                f"Узкий срез сферы «{routed.sphere_hint}». "
                f"Другие сферы только счётчиком: {', '.join(counts) or 'нет'}."
            )
        elif routed.mode == "coach":
            extra = (
                "Режим коуча: цели сфер для рассуждения о приоритетах. "
                "Календарь не включать в ответ, если человек его не просил."
            )
        elif routed.mode == "overview":
            extra = "Обзор: заголовки всех сфер + деталь текущего месяца."
        elif routed.mode == "burnout":
            extra = "Срез срыва: привычки + сегодня календарь + месячные цели."

        return FilteredContext(
            entities_included=list(routed.entities),
            text_blocks=blocks,
            facts_refs=refs,
            coverage_notes=extra,
            mode=routed.mode,
        )

    def _objectives(
        self,
        ctx: dict[str, Any],
        routed: RouterResult,
        now: datetime,
        refs: list[FactRef],
        *,
        message: str = "",
    ) -> str:
        lines = ["## Objectives"]
        year = str(now.year)
        cur = _month_key(now)
        focus = {_shift_month(cur, d) for d in (-1, 0, 1)}
        spheres = [s for s in (ctx.get("objectives") or []) if isinstance(s, dict)]
        if not spheres:
            lines.append("(пусто)")
            return "\n".join(lines)

        narrow = bool(routed.sphere_hint) and routed.mode in ("slice", "coach")
        detailed = [s for s in spheres if _match_sphere(s, routed.sphere_hint)] if narrow else spheres
        if narrow and not detailed:
            detailed = []

        if narrow:
            others = [s for s in spheres if s not in detailed]
            if routed.mode == "coach" and others:
                lines.append("Другие сферы — только названия месячных целей, чтобы сравнить нагрузку:")
                for sphere in others:
                    titles = _month_titles(sphere, cur)[:3]
                    if titles:
                        lines.append(f"  {_sphere_name(sphere)}: " + "; ".join(titles))
                    else:
                        lines.append(f"  {_sphere_name(sphere)}: нет месячных целей")
            elif others:
                lines.append(
                    "Счётчик прочих сфер: "
                    + ", ".join(_sphere_name(s) for s in others)
                    + "."
                )

        overview = routed.mode == "overview" and not routed.sphere_hint
        # General objectives route + week/day hints: emit weeks and day tasks.
        include_week_days = (not overview) or _wants_week_days(message)
        day_lines_left = _MAX_DAY_LINES_TOTAL

        for sphere in detailed:
            name = _sphere_name(sphere)
            sid = str(sphere.get("id") or name)
            lines.append(f"### Сфера: {name}")
            refs.append(FactRef(type="sphere", id=sid, label=name))

            yarr = sphere.get("yearlyGoalsArray") or {}
            items = yarr.get(year) if isinstance(yarr, dict) else []
            if isinstance(items, list) and items and not overview:
                lines.append(f"  Год {year}:")
                for it in items[:8]:
                    if not isinstance(it, dict):
                        continue
                    text = (it.get("text") or it.get("title") or "").strip()
                    if not text:
                        continue
                    gid = str(it.get("id") or text)
                    lines.append(f"    • {_clip(text)}")
                    refs.append(FactRef(type="yearly", id=gid, label=text))
            elif overview and isinstance(items, list) and items:
                lines.append(f"  Годовых: {len(items)}")

            months = sphere.get("months") or {}
            if not isinstance(months, dict):
                continue
            keys = [m for m in sorted(months) if m in focus] if not overview else [cur]
            if overview:
                keys = [cur] if cur in months else list(sorted(months))[:1]
            for mk in keys:
                md = months.get(mk) or {}
                goals = md.get("goals") if isinstance(md, dict) else []
                if not isinstance(goals, list):
                    continue
                lines.append(f"  Месяц {mk}:")
                for g in goals[:12]:
                    if not isinstance(g, dict):
                        continue
                    text = (g.get("text") or g.get("title") or "").strip()
                    if not text:
                        continue
                    gid = str(g.get("id") or text)
                    lines.append(f"    • {_clip(text)}")
                    refs.append(FactRef(type="monthly", id=gid, label=text))
                    if not include_week_days:
                        continue
                    weeks = g.get("weeks") or []
                    if not isinstance(weeks, list):
                        continue
                    for w in weeks[:_MAX_WEEKS_PER_GOAL]:
                        if not isinstance(w, dict):
                            continue
                        wt = (w.get("text") or w.get("label") or "").strip()
                        wid = str(w.get("id") or wt or f"{gid}-w")
                        if wt:
                            lines.append(f"      неделя: {_clip(wt, 120)}")
                            refs.append(FactRef(type="week", id=wid, label=wt))
                        days = w.get("days") or []
                        if not isinstance(days, list) or day_lines_left <= 0:
                            continue
                        for d in days[:_MAX_DAYS_PER_WEEK]:
                            if day_lines_left <= 0:
                                break
                            if not isinstance(d, dict):
                                continue
                            dt = (
                                d.get("text") or d.get("label") or d.get("title") or ""
                            ).strip()
                            if not dt:
                                continue
                            done = bool(d.get("done"))
                            mark = "x" if done else " "
                            did = str(d.get("id") or dt)
                            # Shape: сфера > месяц > неделя > день: … [x| ]
                            lines.append(f"        день: {_clip(dt, 100)} [{mark}]")
                            refs.append(FactRef(type="day", id=did, label=dt))
                            day_lines_left -= 1
        if narrow and not detailed:
            lines.append(f"(сфера «{routed.sphere_hint}» в sync не найдена)")
        return "\n".join(lines)

    def _path(self, ctx: dict[str, Any], routed: RouterResult, refs: list[FactRef]) -> str:
        lines = ["## Path"]
        path = ctx.get("path") if isinstance(ctx.get("path"), dict) else {}
        milestones = path.get("milestones") if isinstance(path, dict) else ctx.get("milestones")
        if not isinstance(milestones, dict):
            milestones = {}
        hint = (routed.sphere_hint or "").lower()
        any_line = False
        for age, node in list(milestones.items())[:12]:
            if not isinstance(node, dict):
                continue
            sp = node.get("spherePaths") or {}
            if not isinstance(sp, dict):
                continue
            for sid, text in sp.items():
                if not isinstance(text, str) or not text.strip():
                    continue
                if hint and hint not in str(sid).lower() and hint not in text.lower():
                    # keep if hint matches sphere name later — still include if no exact, skip unrelated when narrow
                    if routed.mode == "slice" and routed.sphere_hint:
                        continue
                lines.append(f"  Age {age} / {sid}: {_clip(text)}")
                refs.append(FactRef(type="path", id=f"{age}:{sid}", label=text.strip()))
                any_line = True
        if not any_line:
            lines.append("(нет заполненных вех в срезе)")
        return "\n".join(lines)

    def _habits(self, ctx: dict[str, Any], refs: list[FactRef]) -> str:
        lines = ["## Biometrics"]
        habits = ctx.get("biometrics") or []
        if not isinstance(habits, list) or not habits:
            lines.append("(привычек нет)")
            return "\n".join(lines)
        for h in habits[:20]:
            if not isinstance(h, dict):
                continue
            name = str(h.get("name") or h.get("id") or "—")
            hid = str(h.get("id") or name)
            lines.append(f"  • {name}")
            refs.append(FactRef(type="habit", id=hid, label=name))
        return "\n".join(lines)

    def _dreams(self, ctx: dict[str, Any], refs: list[FactRef]) -> str:
        lines = ["## Dreams"]
        path = ctx.get("path") if isinstance(ctx.get("path"), dict) else {}
        dreams = path.get("dreams") if isinstance(path, dict) else None
        if dreams is None:
            dreams = ctx.get("dreams") or []
        if not isinstance(dreams, list) or not dreams:
            lines.append("(мечт нет)")
            return "\n".join(lines)
        for d in dreams[:10]:
            if isinstance(d, dict):
                t = str(d.get("text") or d.get("title") or d.get("name") or "").strip()
                did = str(d.get("id") or t)
            else:
                t = str(d).strip()
                did = t
            if t:
                lines.append(f"  • {_clip(t)}")
                refs.append(FactRef(type="dream", id=did, label=t))
        return "\n".join(lines)

    def _temporal(self, ctx: dict[str, Any], refs: list[FactRef]) -> str:
        lines = ["## Temporal"]
        # Prefer internal Sputnik calendar (C-124); also surface GCal if present
        internal = ctx.get("calendar_events") or []
        if not isinstance(internal, list):
            internal = []
        if internal:
            lines.append("### Internal calendar (calendar_events)")
            now = datetime.now(MSK)
            week_end = now + timedelta(days=7)
            shown = 0
            for ev in internal:
                if not isinstance(ev, dict) or shown >= 15:
                    continue
                start_raw = str(ev.get("start") or "")
                try:
                    start_dt = datetime.fromisoformat(start_raw.replace("Z", "+00:00"))
                    if start_dt.tzinfo is None:
                        start_dt = start_dt.replace(tzinfo=MSK)
                    else:
                        start_dt = start_dt.astimezone(MSK)
                    if start_dt > week_end or start_dt < now - timedelta(days=1):
                        continue
                except ValueError:
                    pass
                title = str(ev.get("title") or "—")
                kind = str(ev.get("kind") or "?")
                eid = str(ev.get("id") or title)
                end_raw = str(ev.get("end") or "?")
                lines.append(f"  • [{kind}] {start_raw}–{end_raw}: {title} (id={eid})")
                refs.append(FactRef(type="event", id=eid, label=title))
                shown += 1
            if shown == 0:
                lines.append("  (нет внутренних событий на ближайшую неделю)")

        events = ctx.get("gcal_events") or []
        if isinstance(events, list) and events:
            lines.append("### Google Calendar")
            for ev in events[:15]:
                if not isinstance(ev, dict):
                    continue
                title = str(ev.get("summary") or "—")
                start = (ev.get("start") or {}).get("dateTime") or (ev.get("start") or {}).get("date") or "?"
                eid = str(ev.get("id") or title)
                lines.append(f"  • {start}: {title}")
                refs.append(FactRef(type="event", id=eid, label=title))
        elif not internal:
            lines.append("(событий в срезе нет)")
        return "\n".join(lines)

    def _notes(self, ctx: dict[str, Any], refs: list[FactRef]) -> str:
        lines = ["## Coach notes"]
        notes = ctx.get("coach_notes") or []
        if not isinstance(notes, list) or not notes:
            lines.append("(заметок нет)")
            return "\n".join(lines)
        for n in notes[:8]:
            if not isinstance(n, dict):
                continue
            topic = str(n.get("topic") or "заметка")
            text = str(n.get("insightText") or n.get("insight_text") or "")
            nid = str(n.get("id") or topic)
            lines.append(f"  • {topic}: {_clip(text)}")
            refs.append(FactRef(type="note", id=nid, label=topic))
        return "\n".join(lines)
