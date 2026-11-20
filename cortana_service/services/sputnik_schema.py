"""Canonical Sputnik data hierarchy for Cortana prompts (C-31)."""

from __future__ import annotations

from typing import Any


SCHEMA_SHORT = (
    "Иерархия Спутника: Сфера -> годовая цель (yearlyGoalsArray) -> "
    "месячная цель (months[YYYY-MM].goals, yearlyGoalId) -> "
    "неделя (weeks) -> день (days.done). Path: milestones[age].spherePaths. "
    "Привычки: biometrics/habits."
)

SCHEMA_FOR_LLM = """SPUTNIK_SCHEMA (как устроены данные, не выдумывай поля):
- Sphere: id, name, yearlyGoalsArray, months
- YearlyGoalItem: id, text, progress, notes  (ключ года "2026")
- Monthly Goal: id, text, progress, note, yearlyGoalId, weeks[]
- WeekTask: id, text, days[]  (progress = % days.done)
- DayTask: id, text, done
- Path: milestones[age].spherePaths[sphereId] = текст вехи
- Habits: name + completedDays
Связь месячной с годовой только через yearlyGoalId.
Нет записи в контексте - скажи, что в Спутнике этого нет.
"""


def schema_block() -> str:
    return SCHEMA_FOR_LLM


def count_goal_nodes(context: dict[str, Any] | None) -> dict[str, int]:
    ctx = context if isinstance(context, dict) else {}
    objectives = ctx.get("objectives") or []
    yearly = monthly = weeks = days = 0
    if isinstance(objectives, list):
        for sphere in objectives:
            if not isinstance(sphere, dict):
                continue
            yarr = sphere.get("yearlyGoalsArray") or {}
            if isinstance(yarr, dict):
                for items in yarr.values():
                    if isinstance(items, list):
                        yearly += len(items)
            months = sphere.get("months") or {}
            if not isinstance(months, dict):
                continue
            for md in months.values():
                if not isinstance(md, dict):
                    continue
                goals = md.get("goals") or []
                if not isinstance(goals, list):
                    continue
                monthly += len(goals)
                for g in goals:
                    if not isinstance(g, dict):
                        continue
                    wlist = g.get("weeks") or []
                    if not isinstance(wlist, list):
                        continue
                    weeks += len(wlist)
                    for w in wlist:
                        if isinstance(w, dict) and isinstance(w.get("days"), list):
                            days += len(w["days"])
    path = ctx.get("path") or {}
    milestones = path.get("milestones") if isinstance(path, dict) else {}
    path_filled = 0
    if isinstance(milestones, dict):
        for raw in milestones.values():
            if not isinstance(raw, dict):
                continue
            sp = raw.get("spherePaths") or {}
            if isinstance(sp, dict) and any(isinstance(v, str) and v.strip() for v in sp.values()):
                path_filled += 1
    habits = ctx.get("biometrics") or []
    return {
        "yearly": yearly,
        "monthly": monthly,
        "weeks": weeks,
        "days": days,
        "path_milestones": path_filled,
        "habits": len(habits) if isinstance(habits, list) else 0,
    }
