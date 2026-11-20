"""Rule-based multi-entity router (ТЗ шаг 5)."""

from __future__ import annotations

from typing import Any

from cortana_service.schemas.retrieval import RouterResult

_OVERVIEW = ("все цели", "обзор целей", "мои цели", "какие цели", "что у меня по", "что у меня в")
_COACH = (
    "поправ",
    "подскаж",
    "поскаж",
    "как можно",
    "как лучше",
    "не будет времени",
    "не хватает времени",
    "оставить",
    "приоритет",
    "урезать",
    "сократ",
    "что выбрать",
    "из других сфер",
)
_SCHEMA = ("как устроен", "иерарх", "схема цел", "как устроены цели")
_BURNOUT = ("устал", "выгор", "не успе", "сорвал", "пропустил", "срыв")
_PATH = ("path", "вех", "куда иду", "milestone", "майлстоун", "на age", "age ")
_HABIT = ("привыч", "тренир", "биометр", "streak", "привычк")
_DREAM = ("мечт", "dream", "vision")
_CAL = ("календар", "расписан", "встреч", "перенес", "созвон", "слот", "сегодня в", "завтра в")
_NOTES = ("инсайт", "заметк коуч", "coach note", "рефлекс")
_OBJ = (
    "цел",
    "сфер",
    "прогресс",
    "месяц",
    "год",
    "канбан",
    "задач",
    "недел",
    "дневн",
    "daily",
    "weekly",
)


def _has(text: str, words: tuple[str, ...]) -> bool:
    return any(w in text for w in words)


def _sphere_hint(message: str, context: dict[str, Any] | None) -> str | None:
    ctx = context or {}
    spheres = ctx.get("objectives") or []
    if not isinstance(spheres, list):
        return None
    low = message.lower()
    for sphere in spheres:
        if not isinstance(sphere, dict):
            continue
        name = str(sphere.get("name") or "").strip()
        if not name:
            continue
        low_name = name.lower()
        if low_name in low or (len(low_name) >= 4 and low_name[:4] in low):
            return name
    return None


def route_context(message: str, context: dict[str, Any] | None = None) -> RouterResult:
    text = (message or "").lower()
    entities: list[str] = []
    mode = "slice"

    if _has(text, _SCHEMA):
        mode = "schema"
        entities.append("meta_schema")

    if _has(text, _COACH):
        mode = "coach"
        entities.extend(["objectives", "path"])

    if _has(text, _OVERVIEW) and not _sphere_hint(message, context) and mode != "coach":
        mode = "overview"
        entities.extend(["objectives", "path"])

    if _has(text, _BURNOUT):
        mode = "burnout"
        entities.extend(["biometrics", "temporal", "objectives"])

    if _has(text, _PATH):
        entities.append("path")
    if _has(text, _HABIT):
        entities.append("biometrics")
    if _has(text, _DREAM):
        entities.append("dreams")
    asked_calendar = _has(text, _CAL) or any(w in text for w in ("календар", "расписан", "встреч"))
    if asked_calendar and mode != "coach":
        mode = "calendar" if mode == "slice" and not _has(text, _BURNOUT) else mode
        entities.append("temporal")
    if _has(text, _NOTES):
        entities.append("coach_notes")
    if _has(text, _OBJ) or _sphere_hint(message, context):
        entities.append("objectives")

    # burnout always keeps temporal+habits even if calendar words also present
    if mode == "burnout":
        for code in ("biometrics", "temporal", "objectives"):
            if code not in entities:
                entities.append(code)

    if not entities:
        entities = ["objectives", "meta_schema"]
        mode = "overview"

    # unique preserve order
    uniq: list[str] = []
    for code in entities:
        if code not in uniq:
            uniq.append(code)

    return RouterResult(
        entities=uniq,
        sphere_hint=_sphere_hint(message, context),
        mode=mode,  # type: ignore[arg-type]
        rationale=f"mode={mode}",
    )
