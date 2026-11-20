"""Resolve calendar events by title substring (RU-friendly)."""

from __future__ import annotations

from typing import Any


def _norm(s: str) -> str:
    return " ".join((s or "").casefold().split())


def _stem_token(tok: str) -> str:
    t = tok
    for suf in ("ями", "ами", "ов", "ев", "ую", "ая", "ое", "ые", "ии", "ой", "ей", "ом", "ем", "у", "а", "е", "ы", "и", "ю", "я"):
        if len(t) > 4 and t.endswith(suf):
            return t[: -len(suf)]
    return t


def resolve_event(query: str, events: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Return best matching event by summary/title substring, or None."""
    q = _norm(query)
    if not q or not events:
        return None
    q_stems = {_stem_token(t) for t in q.split() if len(_stem_token(t)) >= 3}
    scored: list[tuple[int, dict[str, Any]]] = []
    for ev in events:
        title = _norm(str(ev.get("summary") or ev.get("title") or ""))
        if not title:
            continue
        if q in title or title in q:
            scored.append((100 + len(title), ev))
            continue
        t_stems = {_stem_token(t) for t in title.split() if len(_stem_token(t)) >= 3}
        overlap = len(q_stems & t_stems)
        if overlap:
            scored.append((overlap * 20, ev))
            continue
        # prefix stem match (трениров / тренировка)
        for qs in q_stems:
            if any(ts.startswith(qs) or qs.startswith(ts) for ts in t_stems if min(len(qs), len(ts)) >= 4):
                scored.append((15, ev))
                break
    if not scored:
        return None
    scored.sort(key=lambda x: x[0], reverse=True)
    return scored[0][1]


def internal_to_advice_shape(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Map calendar_events rows to gcal-like shape for advice formatting."""
    out: list[dict[str, Any]] = []
    for ev in events:
        if not isinstance(ev, dict):
            continue
        start = ev.get("start")
        out.append(
            {
                "id": ev.get("id"),
                "summary": ev.get("title") or ev.get("summary"),
                "title": ev.get("title"),
                "kind": ev.get("kind"),
                "start": {"dateTime": start} if isinstance(start, str) else (ev.get("start") or {}),
                "end": ev.get("end"),
                "_source": "internal",
            }
        )
    return out


def format_events_advice(events: list[dict[str, Any]], *, limit: int = 10) -> str:
    from cortana_service.services.human_voice import format_clock

    if not events:
        return (
            "На выбранное окно слотов нет — день относительно свободный. "
            "Могу предложить, куда вставить блок, если скажешь задачу и желаемое время."
        )
    lines = ["Вот как выглядит день:"]
    for ev in events[:limit]:
        title = ev.get("summary") or ev.get("title") or "Без названия"
        start = (ev.get("start") or {}).get("dateTime") or (ev.get("start") or {}).get("date")
        if not start and isinstance(ev.get("start"), str):
            start = ev.get("start")
        lines.append(f"• {format_clock(start)} — {title}")
    lines.append("")
    lines.append(
        "Если нужно сдвинуть или добавить — напиши, например "
        "«перенеси Next day plan на 20:00» или «добавь английский в 23:00 на полчаса»."
    )
    return "\n".join(lines)
