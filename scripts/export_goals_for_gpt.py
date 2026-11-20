#!/usr/bin/env python3
"""Export Sputnik goals/tasks into a GPT-friendly archive (MD + compact JSON + zip)."""

from __future__ import annotations

import json
import re
import zipfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / ".tmp-sync-export.json"
OUT_DIR = ROOT / "exports" / "gpt-goals-archive-2026-10-18"
ZIP_PATH = ROOT / "exports" / "Sputnik_Goals_for_GPT_2026-10-18.zip"

MONTH_NAMES = {
    1: "Январь",
    2: "Февраль",
    3: "Март",
    4: "Апрель",
    5: "Май",
    6: "Июнь",
    7: "Июль",
    8: "Август",
    9: "Сентябрь",
    10: "Октябрь",
    11: "Ноябрь",
    12: "Декабрь",
}


def clean(s) -> str:
    if s is None:
        return ""
    return re.sub(r"\s+", " ", str(s)).strip()


def strip_images(obj):
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k in ("image", "imageUrl", "bgDataUrl") and isinstance(v, str) and (
                v.startswith("data:") or len(v) > 500
            ):
                out[k] = "[image omitted]"
            elif k == "media" and isinstance(v, dict):
                out[k] = {
                    mk: (
                        "[image omitted]"
                        if isinstance(mv, str) and (mv.startswith("data:") or len(mv) > 500)
                        else mv
                    )
                    for mk, mv in v.items()
                }
            else:
                out[k] = strip_images(v)
        return out
    if isinstance(obj, list):
        return [strip_images(x) for x in obj]
    return obj


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"Missing sync dump: {SRC}")

    d = json.loads(SRC.read_text(encoding="utf-8"))
    spheres = d.get("spheres") or []
    habits = d.get("habits") or []
    dreams = d.get("dreams") or []
    milestones = d.get("milestones") or {}
    cal = d.get("calendar_events") or []

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    lines: list[str] = []
    lines.append("# Архив целей и задач — Sputnik Life OS")
    lines.append("")
    lines.append(f"Дата выгрузки: {datetime.now().strftime('%Y-%m-%d %H:%M')}")
    lines.append(f"Источник: VPS sync API (revision {d.get('syncRevision')})")
    lines.append("")
    lines.append(
        "Полный снимок целей, привычек, мечтаний, вех Path и событий календаря. "
        "Можно обсуждать голосом с GPT."
    )
    lines.append("")

    # --- OBJECTIVES ---
    lines.append("---")
    lines.append("")
    lines.append("## 1. Цели по сферам (Objectives)")
    lines.append("")

    for sp in spheres:
        name = clean(sp.get("name") or sp.get("id") or "Сфера")
        lines.append(f"### Сфера: {name}")
        lines.append("")
        yga = sp.get("yearlyGoalsArray") or {}
        months = sp.get("months") or {}
        years = sorted(yga.keys(), key=lambda x: int(x) if str(x).isdigit() else 0)
        if not years and not months:
            lines.append("_Пока нет годовых/месячных целей._")
            lines.append("")
            continue

        all_yg_ids = {yg.get("id") for year in years for yg in (yga.get(year) or [])}

        for year in years:
            ylist = yga.get(year) or []
            lines.append(f"#### Год {year}")
            lines.append("")
            if not ylist:
                lines.append("_Нет годовых целей._")
                lines.append("")
            for yg in ylist:
                ytext = clean(yg.get("text") or yg.get("title") or "Годовая цель")
                ypct = yg.get("progress")
                yid = yg.get("id")
                pct_s = f" — {ypct}%" if ypct is not None else ""
                lines.append(f"**Годовая:** {ytext}{pct_s}")
                lines.append("")
                any_m = False
                for mk in sorted(months.keys()):
                    try:
                        y, m = mk.split("-")
                        mi = int(m)
                    except Exception:
                        continue
                    goals = (months.get(mk) or {}).get("goals") or []
                    linked = [
                        g
                        for g in goals
                        if (not g.get("yearlyGoalId")) or g.get("yearlyGoalId") == yid
                    ]
                    # only orphan-less for active yearly: show goals that match this yearly
                    linked = [g for g in goals if g.get("yearlyGoalId") == yid]
                    if not linked:
                        continue
                    any_m = True
                    mname = MONTH_NAMES.get(mi, mk)
                    lines.append(f"- **{mname} {y}**")
                    for g in linked:
                        gtext = clean(g.get("text") or g.get("title") or "Месячная цель")
                        gp = g.get("progress")
                        gp_s = f" ({gp}%)" if gp is not None else ""
                        lines.append(f"  - Месячная: {gtext}{gp_s}")
                        for w in g.get("weeks") or []:
                            wlabel = clean(w.get("label") or w.get("text") or "Неделя")
                            wp = w.get("progress")
                            wp_s = f" ({wp}%)" if wp is not None else ""
                            lines.append(f"    - Неделя: {wlabel}{wp_s}")
                            for day in w.get("days") or []:
                                done = "✓" if day.get("done") else "○"
                                dtext = clean(day.get("text") or "задача")
                                lines.append(f"      - {done} {dtext}")
                    lines.append("")
                if not any_m:
                    lines.append("_Месячных целей под этой годовой нет._")
                    lines.append("")

        orphan_shown = False
        for mk, data in sorted(months.items()):
            goals = (data or {}).get("goals") or []
            orphans = [
                g
                for g in goals
                if (not g.get("yearlyGoalId")) or (g.get("yearlyGoalId") not in all_yg_ids)
            ]
            if not orphans:
                continue
            if not orphan_shown:
                lines.append("#### Прочие месячные (без привязки / неизвестная годовая)")
                lines.append("")
                orphan_shown = True
            try:
                y, m = mk.split("-")
                title = f"{MONTH_NAMES.get(int(m), mk)} {y}"
            except Exception:
                title = mk
            lines.append(f"- **{title}**")
            for g in orphans:
                lines.append(f"  - {clean(g.get('text') or 'Месячная цель')}")
            lines.append("")

    # --- HABITS ---
    lines.append("---")
    lines.append("")
    lines.append("## 2. Привычки (Biometrics)")
    lines.append("")
    if not habits:
        lines.append("_Привычек нет._")
        lines.append("")
    else:
        for h in habits:
            name = clean(h.get("name") or "Привычка")
            streak = h.get("bestStreak")
            journal = clean(h.get("journal") or "")
            days = h.get("completedDays") or {}
            done_n = sum(1 for v in days.values() if v)
            lines.append(f"### {name}")
            lines.append(f"- Лучший стрик: {streak if streak is not None else '—'}")
            lines.append(f"- Отмеченных дней (всего в истории): {done_n}")
            if journal:
                lines.append(f"- Журнал: {journal[:2000]}")
            lines.append("")

    # --- DREAMS ---
    lines.append("---")
    lines.append("")
    lines.append("## 3. Мечты (Dreams)")
    lines.append("")
    if not dreams:
        lines.append("_Мечтаний нет._")
        lines.append("")
    else:
        for dream in dreams:
            title = clean(dream.get("title") or "Мечта")
            lines.append(f"### {title}")
            for field, label in [
                ("description", "Описание"),
                ("details", "Детали"),
                ("materials", "Материалы"),
            ]:
                val = clean(dream.get(field) or "")
                if val:
                    lines.append(f"- **{label}:** {val}")
            for t in dream.get("tabs") or []:
                lab = clean(t.get("label") or "Вкладка")
                body = clean(t.get("body") or "")
                if body:
                    lines.append(f"- **{lab}:** {body[:3000]}")
            lines.append("")

    # --- PATH ---
    lines.append("---")
    lines.append("")
    lines.append("## 4. Path — вехи по возрастам")
    lines.append("")
    if not milestones:
        lines.append("_Вех нет._")
        lines.append("")
    else:
        sid_name = {
            sp.get("id"): clean(sp.get("name") or sp.get("id")) for sp in spheres
        }
        for age in sorted(milestones.keys(), key=lambda x: int(x) if str(x).isdigit() else 0):
            block = milestones[age] or {}
            lines.append(f"### Возраст {age}")
            lines.append("")
            paths = block.get("spherePaths") or {}
            titles = block.get("sphereTitles") or {}
            if not paths and not titles:
                lines.append("_Пусто._")
                lines.append("")
                continue
            for sid, text in paths.items():
                sname = sid_name.get(sid, sid)
                title = clean((titles or {}).get(sid) or "")
                body = clean(text or "")
                if title:
                    lines.append(f"- **{sname} — {title}**")
                else:
                    lines.append(f"- **{sname}**")
                if body:
                    lines.append(f"  {body[:2500]}")
            lines.append("")

    # --- CALENDAR ---
    lines.append("---")
    lines.append("")
    lines.append("## 5. Календарь (все события)")
    lines.append("")
    if not cal:
        lines.append("_Событий нет._")
        lines.append("")
    else:
        for ev in sorted(cal, key=lambda e: e.get("start") or ""):
            title = clean(ev.get("title") or "Событие")
            kind = ev.get("kind") or "event"
            start = ev.get("start") or "—"
            end = ev.get("end") or ""
            status = ev.get("status") or ""
            desc = clean(ev.get("description") or "")
            lines.append(f"- **[{kind}] {title}**")
            lines.append(f"  - Время: {start}" + (f" → {end}" if end else ""))
            if status:
                lines.append(f"  - Статус: {status}")
            if desc:
                lines.append(f"  - Описание: {desc[:1500]}")
            for it in ev.get("checklist") or []:
                mark = "✓" if it.get("done") else "○"
                lines.append(f"  - {mark} {clean(it.get('text') or '')}")
        lines.append("")

    lines.append("---")
    lines.append("")
    lines.append("## Как пользоваться с GPT")
    lines.append("")
    lines.append("1. Загрузите этот файл (или весь zip) в чат GPT.")
    lines.append(
        "2. Скажите: «Это мой архив целей из Sputnik. Давай обсудим голосом приоритеты / неделю / блокеры»."
    )
    lines.append(
        "3. Можно попросить: план на неделю, что отложить, где перегруз, какие месячные цели провисают."
    )
    lines.append("")

    md_path = OUT_DIR / "SPUTNIK_GOALS_AND_TASKS.md"
    md_text = "\n".join(lines)
    md_path.write_text(md_text, encoding="utf-8")

    compact = {
        "exportedAt": datetime.now().isoformat(timespec="seconds"),
        "syncRevision": d.get("syncRevision"),
        "spheres": spheres,
        "habits": [{k: v for k, v in h.items() if k != "archive"} for h in habits],
        "dreams": dreams,
        "milestones": milestones,
        "calendar_events": cal,
    }
    compact = strip_images(compact)
    json_path = OUT_DIR / "sputnik_goals_compact.json"
    json_path.write_text(json.dumps(compact, ensure_ascii=False, indent=2), encoding="utf-8")

    (OUT_DIR / "README.txt").write_text(
        "Архив целей Sputnik для GPT\n\n"
        "1) SPUTNIK_GOALS_AND_TASKS.md — читаемый текст (лучше всего для чата/голоса)\n"
        "2) sputnik_goals_compact.json — структурированные данные без тяжёлых картинок\n\n"
        "Откройте MD в ChatGPT / загрузите zip и говорите голосом.\n",
        encoding="utf-8",
    )

    with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as z:
        for f in OUT_DIR.iterdir():
            z.write(f, arcname=f.name)

    print("MD_CHARS", len(md_text))
    print("MD_PATH", md_path)
    print("ZIP", ZIP_PATH, ZIP_PATH.stat().st_size)
    print("SPHERES", len(spheres), "HABITS", len(habits), "DREAMS", len(dreams), "CAL", len(cal))
    print("SPHERE_NAMES", [clean(s.get("name")) for s in spheres])
    print("HABIT_NAMES", [clean(h.get("name")) for h in habits])


if __name__ == "__main__":
    main()
