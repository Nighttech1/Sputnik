"""Entity index separate from dialog Chroma (ТЗ шаг 8).

Local token-vectors (no network). Optional file upsert on each context load.
Does not write sputnik_data.db.
"""

from __future__ import annotations

import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_TOKEN = re.compile(r"[a-zA-Zа-яА-ЯёЁ0-9]{2,}")


def _tokens(text: str) -> dict[str, float]:
    bag: dict[str, float] = {}
    for raw in _TOKEN.findall((text or "").lower()):
        bag[raw] = bag.get(raw, 0.0) + 1.0
    return bag


def _cosine(a: dict[str, float], b: dict[str, float]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(a.get(k, 0.0) * b[k] for k in b)
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def chunks_from_context(context: dict[str, Any] | None) -> list[dict[str, Any]]:
    ctx = context if isinstance(context, dict) else {}
    now = datetime.now(timezone.utc).isoformat()
    out: list[dict[str, Any]] = []

    for sphere in ctx.get("objectives") or []:
        if not isinstance(sphere, dict):
            continue
        sname = str(sphere.get("name") or sphere.get("id") or "")
        yarr = sphere.get("yearlyGoalsArray") or {}
        if isinstance(yarr, dict):
            for year, items in yarr.items():
                if not isinstance(items, list):
                    continue
                for it in items:
                    if not isinstance(it, dict):
                        continue
                    text = str(it.get("text") or it.get("title") or "").strip()
                    if not text:
                        continue
                    out.append(
                        {
                            "id": f"yearly:{it.get('id') or text}",
                            "entity_type": "yearly",
                            "sphere": sname,
                            "month_key": str(year),
                            "label": text,
                            "text": f"Сфера {sname}. Год {year}. {text}",
                            "updated_at": now,
                        }
                    )
        months = sphere.get("months") or {}
        if isinstance(months, dict):
            for mk, md in months.items():
                goals = (md or {}).get("goals") if isinstance(md, dict) else []
                if not isinstance(goals, list):
                    continue
                for g in goals:
                    if not isinstance(g, dict):
                        continue
                    text = str(g.get("text") or "").strip()
                    if not text:
                        continue
                    out.append(
                        {
                            "id": f"monthly:{g.get('id') or text}",
                            "entity_type": "monthly",
                            "sphere": sname,
                            "month_key": str(mk),
                            "label": text,
                            "text": f"Сфера {sname}. Месяц {mk}. {text}",
                            "updated_at": now,
                        }
                    )
                    weeks = g.get("weeks") or []
                    if not isinstance(weeks, list):
                        continue
                    gid = str(g.get("id") or text)
                    for w in weeks:
                        if not isinstance(w, dict):
                            continue
                        wt = str(w.get("text") or w.get("label") or "").strip()
                        wid = str(w.get("id") or wt or f"{gid}-w")
                        if wt:
                            out.append(
                                {
                                    "id": f"week:{wid}",
                                    "entity_type": "week",
                                    "sphere": sname,
                                    "month_key": str(mk),
                                    "goal_id": gid,
                                    "week_id": wid,
                                    "label": wt,
                                    "text": (
                                        f"Сфера {sname}. Месяц {mk}. "
                                        f"Цель {text}. Неделя: {wt}"
                                    ),
                                    "updated_at": now,
                                }
                            )
                        days = w.get("days") or []
                        if not isinstance(days, list):
                            continue
                        for d in days:
                            if not isinstance(d, dict):
                                continue
                            dt = str(
                                d.get("text") or d.get("label") or d.get("title") or ""
                            ).strip()
                            if not dt:
                                continue
                            did = str(d.get("id") or dt)
                            done = bool(d.get("done"))
                            mark = "x" if done else " "
                            out.append(
                                {
                                    "id": f"day:{did}",
                                    "entity_type": "day",
                                    "sphere": sname,
                                    "month_key": str(mk),
                                    "goal_id": gid,
                                    "week_id": wid,
                                    "day_id": did,
                                    "done": done,
                                    "label": dt,
                                    "text": (
                                        f"Сфера {sname}. Месяц {mk}. "
                                        f"Цель {text}. Неделя {wt or wid}. "
                                        f"День: {dt} [{mark}]"
                                    ),
                                    "updated_at": now,
                                }
                            )

    path = ctx.get("path") if isinstance(ctx.get("path"), dict) else {}
    milestones = path.get("milestones") if isinstance(path, dict) else {}
    if isinstance(milestones, dict):
        for age, node in milestones.items():
            sp = (node or {}).get("spherePaths") if isinstance(node, dict) else {}
            if not isinstance(sp, dict):
                continue
            for sid, text in sp.items():
                if not isinstance(text, str) or not text.strip():
                    continue
                out.append(
                    {
                        "id": f"path:{age}:{sid}",
                        "entity_type": "path",
                        "sphere": str(sid),
                        "month_key": "",
                        "label": text.strip(),
                        "text": f"Path age {age} {sid}: {text.strip()}",
                        "updated_at": now,
                    }
                )

    for h in ctx.get("biometrics") or []:
        if not isinstance(h, dict):
            continue
        name = str(h.get("name") or h.get("id") or "").strip()
        if not name:
            continue
        out.append(
            {
                "id": f"habit:{h.get('id') or name}",
                "entity_type": "habit",
                "sphere": "",
                "month_key": "",
                "label": name,
                "text": f"Привычка {name}",
                "updated_at": now,
            }
        )

    dreams = path.get("dreams") if isinstance(path, dict) else ctx.get("dreams") or []
    if isinstance(dreams, list):
        for d in dreams:
            text = d.get("text") if isinstance(d, dict) else str(d)
            text = str(text or "").strip()
            if text:
                out.append(
                    {
                        "id": f"dream:{text[:40]}",
                        "entity_type": "dream",
                        "sphere": "",
                        "month_key": "",
                        "label": text,
                        "text": f"Мечта {text}",
                        "updated_at": now,
                    }
                )

    for n in ctx.get("coach_notes") or []:
        if not isinstance(n, dict):
            continue
        topic = str(n.get("topic") or "заметка")
        insight = str(n.get("insightText") or n.get("insight_text") or "")
        out.append(
            {
                "id": f"note:{n.get('id') or topic}",
                "entity_type": "coach_notes",
                "sphere": "",
                "month_key": "",
                "label": topic,
                "text": f"{topic}. {insight}",
                "updated_at": now,
            }
        )

    for ev in ctx.get("calendar_events") or []:
        if not isinstance(ev, dict):
            continue
        title = str(ev.get("title") or "").strip()
        eid = str(ev.get("id") or title)
        if not title and not eid:
            continue
        kind = str(ev.get("kind") or "")
        start = str(ev.get("start") or "")
        end = str(ev.get("end") or "")
        out.append(
            {
                "id": f"calendar:{eid}",
                "entity_type": "temporal",
                "sphere": "",
                "month_key": "",
                "label": title or eid,
                "text": f"Календарь {kind}: {title} {start}–{end} id={eid}",
                "updated_at": now,
            }
        )
    return out


class EntityVectorIndex:
    def __init__(self, path: Path | None = None):
        self.path = path or (
            Path(__file__).resolve().parents[1] / "data" / "entity_index.json"
        )

    def upsert_from_context(self, context: dict[str, Any] | None) -> int:
        chunks = chunks_from_context(context)
        if not chunks:
            return 0
        self.path.parent.mkdir(parents=True, exist_ok=True)
        by_id = {str(c.get("id")): c for c in self._load() if isinstance(c, dict)}
        for ch in chunks:
            by_id[str(ch.get("id"))] = ch
        payload = {"chunks": list(by_id.values())}
        self.path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        return len(chunks)

    def _load(self) -> list[dict[str, Any]]:
        if not self.path.is_file():
            return []
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            return []
        chunks = data.get("chunks") if isinstance(data, dict) else None
        return chunks if isinstance(chunks, list) else []

    def search(
        self,
        query: str,
        *,
        missing_entities: list[str] | None = None,
        missing_hints: list[str] | None = None,
        exclude_ids: set[str] | None = None,
        top_k: int = 12,
    ) -> list[dict[str, Any]]:
        q = " ".join([query or "", " ".join(missing_hints or [])])
        want = set(missing_entities or [])
        type_map = {
            "objectives": {"yearly", "monthly", "week", "day"},
            "path": {"path"},
            "biometrics": {"habit"},
            "dreams": {"dream"},
            "coach_notes": {"coach_notes"},
            "temporal": {"event"},
        }
        allowed = set()
        for code in want:
            allowed |= type_map.get(code, set())
        qv = _tokens(q)
        scored: list[tuple[float, dict[str, Any]]] = []
        exclude = exclude_ids or set()
        loaded = self._load()
        # If query/hints name a known sphere, do not leak other spheres' weeks/days.
        known_spheres = {
            str(ch.get("sphere") or "").strip().lower()
            for ch in loaded
            if isinstance(ch, dict) and str(ch.get("sphere") or "").strip()
        }
        q_low = q.lower()
        focus_spheres = {sn for sn in known_spheres if sn and sn in q_low}
        for ch in loaded:
            if not isinstance(ch, dict):
                continue
            cid = str(ch.get("id") or "")
            if cid in exclude:
                continue
            et = str(ch.get("entity_type") or "")
            if allowed and et not in allowed:
                continue
            sphere = str(ch.get("sphere") or "").strip().lower()
            if focus_spheres and et in {"yearly", "monthly", "week", "day", "path"}:
                if sphere and sphere not in focus_spheres:
                    continue
            score = _cosine(qv, _tokens(str(ch.get("text") or "")))
            # substring boost so exact sphere words win
            blob = str(ch.get("text") or "").lower()
            if query and query.lower()[:24] in blob:
                score += 0.15
            if focus_spheres and sphere in focus_spheres:
                score += 0.2
            if score <= 0:
                continue
            scored.append((score, ch))
        scored.sort(key=lambda x: x[0], reverse=True)
        hits = []
        for score, ch in scored[:top_k]:
            hits.append({**ch, "score": round(score, 4)})
        return hits


def format_vector_hits(hits: list[dict[str, Any]]) -> str:
    if not hits:
        return "VECTOR_HITS: (пусто)"
    lines = ["VECTOR_HITS:"]
    for h in hits:
        lines.append(
            f"- [{h.get('entity_type')}] {h.get('sphere') or ''} {h.get('label') or h.get('text')}"
        )
    return "\n".join(lines)
