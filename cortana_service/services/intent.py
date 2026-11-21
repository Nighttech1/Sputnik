from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal

from cortana_service.agent.gcal_tools import gcal_create_event, gcal_delete_event, gcal_patch_event
from cortana_service.agent.calendar_tools import calendar_delete, calendar_move
from cortana_service.agent.tools import build_proposal, toggle_habit
from cortana_service.schemas.proposals import ProposePlanChangesInput
from cortana_service.services.event_resolve import (
    format_events_advice,
    internal_to_advice_shape,
    resolve_event,
)
from cortana_service.services.human_voice import format_clock, format_day_heading
from cortana_service.services.user_settings import mask_calendar_id

IntentKind = Literal["reschedule", "create", "schedule_batch", "delete", "advise", "habit", "none"]

MSK = timezone(timedelta(hours=3))


def _lower(text: str) -> str:
    return re.sub(r"^(?:кортана|картана)[, ]+", "", text.lower().strip())


def wants_custom_schedule(text: str) -> bool:
    """True when user asks to assemble a multi-slot schedule into GCal (C-112)."""
    t = _lower(text)
    clocks = re.findall(r"\d{1,2}\s*[:\.\-]\s*\d{2}", re.sub(_ISO_DAY, "", t))
    verbs = ("собери", "состав", "накинь", "запланир", "построй", "сделай расписан")
    if "расписан" in t and any(w in t for w in verbs + ("кастомн",)):
        return True
    if len(clocks) >= 2 and any(w in t for w in verbs):
        return True
    return False


def wants_calendar_day(text: str) -> bool:
    """True only when the user asked to see or place something on the calendar."""
    t = _lower(text)
    return any(
        w in t
        for w in (
            "расписан",
            "что в расписа",
            "что сегодня в календ",
            "что у меня в календ",
            "как выглядит день",
            "свободн",
            "куда вставить",
            "что у меня сегодня",
            "что у меня завтра",
            "покажи день",
            "покажи календар",
        )
    )


def is_coach_question(text: str) -> bool:
    """Mentor / gentle-psych / life-coach reasoning — not a secretary schedule dump."""
    t = _lower(text)
    return any(
        w in t
        for w in (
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
            "перегруз",
            "лайф",
            "выгор",
            "сферах",
            "из других сфер",
            # C-161 mentor / psychologist
            "чувств",
            "ощущен",
            "тревог",
            "тревож",
            "страш",
            "страх",
            "мотивац",
            "смысл",
            "устал",
            "усталост",
            "одиноч",
            "мне тяжело",
            "мне плохо",
            "как я",
            "наставн",
            "психолог",
            "выгора",
            "выгор",
            "поддерж",
            "не тяну",
            "размазан",
            "прокрастин",
            "саботаж",
        )
    )


def classify_intent(text: str) -> IntentKind:
    t = _lower(text)
    if any(w in t for w in ("перенес", "сдвинь")):
        return "reschedule"
    if any(w in t for w in ("удали", "отмени событ", "убери из календар")):
        return "delete"
    if wants_custom_schedule(text):
        return "schedule_batch"
    if any(w in t for w in ("создай", "добавь", "поставь", "запиши", "новое событ")):
        return "create"
    if any(w in t for w in ("занятие", "урок", "созвон", "митинг")) and _has_clock(t):
        return "create"
    if wants_calendar_day(t):
        return "advise"
    if is_coach_question(t):
        return "none"
    if any(w in t for w in ("привыч", "трениров", "не успел", "сорвал", "устал", "выгор")):
        return "habit"
    return "none"


def wants_reschedule(text: str) -> bool:
    return classify_intent(text) == "reschedule"


def wants_habit_help(text: str) -> bool:
    return classify_intent(text) == "habit"


def _has_clock(text: str) -> bool:
    return bool(re.search(r"\d{1,2}\s*[:\.\-]\s*\d{2}", text) or re.search(r"\b\d{1,2}\s*час", text))


def extract_duration_minutes(text: str, default: int = 60) -> int:
    t = _lower(text)
    if "полчас" in t or "30 мин" in t or "на полчаса" in t:
        return 30
    if "полтора" in t:
        return 90
    m = re.search(r"(\d+)\s*мин", t)
    if m:
        return max(5, int(m.group(1)))
    # «на 2 часа», «на 2 час», «2 часа», «на час»
    m_h = re.search(r"(?:на\s+)?(\d+)\s*час", t)
    if m_h:
        return max(30, int(m_h.group(1)) * 60)
    if "на час" in t:
        return 60
    return default


_ISO_DAY = r"(?<![0-9])\d{4}-\d{2}-\d{2}(?![0-9])"


def has_explicit_event_day(text: str) -> bool:
    return bool(re.search(r"\b(?:сегодня|завтра)\b|" + _ISO_DAY, _lower(text)))


def extract_time_iso(text: str, default_hour: int = 18) -> tuple[str, str] | None:
    explicit_date = re.search(_ISO_DAY, text)
    without_date = re.sub(_ISO_DAY, "", text)
    m = re.search(r"(\d{1,2})\s*[:\.\-]\s*(\d{2})", without_date)
    if m:
        hour, minute = int(m.group(1)), int(m.group(2))
    else:
        m2 = re.search(r"(\d{1,2})\s*час", without_date)
        if not m2:
            return None
        hour, minute = int(m2.group(1)), 0
    if hour > 23 or minute > 59:
        return None

    now = datetime.now(MSK)
    start = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if explicit_date:
        try:
            start = datetime.combine(date.fromisoformat(explicit_date[0]), start.timetz())
        except ValueError:
            return None
    elif re.search(r"\bзавтра\b", _lower(text)):
        if start.date() <= now.date():
            start = start + timedelta(days=1)
    elif start < now and not re.search(r"\bсегодня\b", _lower(text)):
        start = start + timedelta(days=1)

    duration = extract_duration_minutes(text, default=60)
    end = start + timedelta(minutes=duration)
    return start.isoformat(), end.isoformat()


def _title_from_create(text: str) -> str:
    low = text.lower()
    # common subjects / social patterns first
    if "английск" in low:
        return "Английский"
    if "йог" in low:
        return "Йога"
    if "трениров" in low:
        return "Тренировка"
    if "созвон" in low:
        return "Созвон"
    m_with = re.search(
        r"(?:встреч\w*|ужин|кофе|обед|созвон)\s+с\s+([а-яёa-z0-9\- ]{2,40})",
        low,
        flags=re.I,
    )
    if m_with:
        whom = m_with.group(1).strip()
        whom = re.split(r"\s+на\s+\d|\s+в\s+\d|\s+на\s+пол", whom)[0].strip(" .,")
        if whom:
            return f"Встреча с {whom}"
    if "с подруг" in low:
        return "Встреча с подругой"
    if "с друзь" in low or "с другом" in low:
        return "Встреча с друзьями"

    t = re.sub(r"^(?:кортана|картана)[, ]+", "", text.strip(), flags=re.I)
    t = re.sub(r"^(создай|добавь|поставь|запиши)\s+(мне\s+)?", "", t, flags=re.I)
    t = re.sub(r"\bмне\b", " ", t, flags=re.I)
    t = re.sub(r"(?:\bна\s+)?" + _ISO_DAY, " ", t)
    t = re.sub(r"\b(сегодня|завтра)\b", " ", t, flags=re.I)
    t = re.sub(r"\bна\s+\d{1,2}\s*[:\.\-]\s*\d{2}\b", " ", t, flags=re.I)
    t = re.sub(r"\bв\s+\d{1,2}\s*[:\.\-]\s*\d{2}\b", " ", t, flags=re.I)
    t = re.sub(r"\bна\s+полчаса\b", " ", t, flags=re.I)
    t = re.sub(r"\bна\s+\d+\s*мин(ут)?\b", " ", t, flags=re.I)
    t = re.sub(r"\bна\s+\d+\s*час(а|ов)?\b", " ", t, flags=re.I)
    t = re.sub(r"\bна\s+час\b", " ", t, flags=re.I)
    t = re.sub(r"\b(встречу|событие|созвон|занятие|урок)\s*(по\s+)?", " ", t, flags=re.I)
    t = re.sub(r"\s+", " ", t).strip(" «»\"'.,")
    if not t:
        return "Встреча"
    if t.lower().startswith("по "):
        t = t[3:].strip()
    if t.lower().startswith("с "):
        return "Встреча " + t
    return t[0].upper() + t[1:]


def _query_for_event(text: str) -> str:
    t = text
    for w in (
        "перенеси",
        "перенести",
        "сдвинь",
        "удали",
        "отмени",
        "убери",
        "встречу",
        "событие",
        "на завтра",
        "пожалуйста",
    ):
        t = re.sub(rf"\b{w}\b", " ", t, flags=re.I)
    t = re.sub(r"\d{1,2}\s*[:\.\-]\s*\d{2}", " ", t)
    t = re.sub(r"\s+на\s+\d{1,2}.*$", " ", t, flags=re.I)
    return " ".join(t.split()).strip()


def _event_start_dt(ev: dict[str, Any]) -> datetime | None:
    start = ev.get("start") or {}
    raw = start.get("dateTime") or start.get("date")
    if not raw:
        return None
    try:
        if len(raw) == 10:
            return datetime.fromisoformat(raw).replace(tzinfo=MSK)
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def _parse_after_time_today(text: str) -> datetime | None:
    m = re.search(r"после\s+(\d{1,2})\s*[:\.\-]\s*(\d{2})", text, flags=re.I)
    if not m:
        m2 = re.search(r"после\s+(\d{1,2})\b", text, flags=re.I)
        if not m2:
            return None
        hour, minute = int(m2.group(1)), 0
    else:
        hour, minute = int(m.group(1)), int(m.group(2))
    if hour > 23 or minute > 59:
        return None
    now = datetime.now(MSK)
    return now.replace(hour=hour, minute=minute, second=0, microsecond=0)


def _slot_title(chunk: str) -> str:
    """Title for one schedule chunk; reuse create heuristics when possible."""
    cleaned = chunk.strip()
    cleaned = re.sub(r"\b(сегодня|завтра)\b", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\bв\s+\d{1,2}\s*[:\.\-]\s*\d{2}\b", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\bна\s+\d{1,2}\s*[:\.\-]\s*\d{2}\b", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\d{1,2}\s*[:\.\-]\s*\d{2}", " ", cleaned)
    cleaned = re.sub(r"\bна\s+\d+\s*(мин(ут)?|час(а|ов)?)\b", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\bна\s+полчаса\b", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\bна\s+час\b", " ", cleaned, flags=re.I)
    cleaned = re.sub(
        r"^(собери|состав[ьи]|накинь|запланируй|сделай|построй)\s+"
        r"(мне\s+)?(кастомное\s+)?(расписание\s*)?(:|-)?\s*",
        "",
        cleaned,
        flags=re.I,
    )
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ,.;:—\-")
    if not cleaned:
        return "Слот"
    return _title_from_create(f"добавь {cleaned}")


def parse_schedule_slots(text: str) -> list[tuple[str, str, str]]:
    """
    Parse multi-event schedule into (title, start_iso, end_iso) tuples.
    Splits on commas / semicolons / newlines / «и» between clocked chunks.
    """
    raw = (text or "").strip()
    if not raw:
        return []

    parts = re.split(r"[,;\n]+|\s+и\s+(?=[^,;\n]*\d{1,2}\s*[:\.\-]\s*\d{2})", raw)
    parts = [p.strip() for p in parts if p and p.strip()]

    if len(parts) < 2:
        clocks = list(re.finditer(r"\d{1,2}\s*[:\.\-]\s*\d{2}", raw))
        if len(clocks) >= 2:
            parts = []
            for i, m in enumerate(clocks):
                left = clocks[i - 1].end() if i else 0
                right = clocks[i + 1].start() if i + 1 < len(clocks) else len(raw)
                # title words live between previous clock and this one; include this clock
                prefix = raw[left : m.start()].strip(" ,.;:—\-и")
                body = raw[m.start() : right].strip(" ,.;:—\-")
                chunk = f"{prefix} {body}".strip() if prefix else body
                parts.append(chunk)

    slots: list[tuple[str, str, str]] = []
    for part in parts:
        times = extract_time_iso(part)
        if not times:
            continue
        start_iso, end_iso = times
        title = _slot_title(part)
        slots.append((title, start_iso, end_iso))
    return slots


def _bulk_delete_ops(text: str, events: list[dict[str, Any]]) -> list | None:
    t = _lower(text)
    if not any(w in t for w in ("все", "всё", "всех")):
        return None
    after = _parse_after_time_today(text)
    if after is None:
        return None
    day = after.date()
    ops = []
    for ev in events:
        eid = ev.get("id")
        if not eid:
            continue
        start = _event_start_dt(ev)
        if start is None:
            continue
        local = start.astimezone(MSK)
        if local.date() == day and local >= after:
            ops.append(gcal_delete_event(str(eid)))
    return ops


def _internal_events(context: dict[str, Any]) -> list[dict[str, Any]]:
    events = context.get("calendar_events") or []
    return events if isinstance(events, list) else []


def _event_duration_minutes(ev: dict[str, Any], default: int = 60) -> int:
    start_raw = ev.get("start")
    end_raw = ev.get("end")
    if isinstance(start_raw, dict):
        start_raw = start_raw.get("dateTime") or start_raw.get("date")
    if isinstance(end_raw, dict):
        end_raw = end_raw.get("dateTime") or end_raw.get("date")
    if not isinstance(start_raw, str) or not isinstance(end_raw, str):
        return default
    try:
        start_dt = datetime.fromisoformat(start_raw.replace("Z", "+00:00"))
        end_dt = datetime.fromisoformat(end_raw.replace("Z", "+00:00"))
        mins = int((end_dt - start_dt).total_seconds() // 60)
        return mins if mins > 0 else default
    except ValueError:
        return default


def build_proposal_from_message(
    text: str, context: dict[str, Any]
) -> ProposePlanChangesInput | None:
    kind = classify_intent(text)
    events = context.get("gcal_events") or []
    if not isinstance(events, list):
        events = []
    internal = _internal_events(context)

    if kind == "advise":
        return None

    if kind == "reschedule":
        times = extract_time_iso(text)
        if not times:
            return None
        start_iso, end_iso = times
        query = _query_for_event(text)
        # Prefer internal calendar (C-124/C-125) over Google Calendar
        matched_internal = resolve_event(query, internal) if query else None
        if matched_internal is not None and matched_internal.get("id"):
            duration = _event_duration_minutes(matched_internal, default=60)
            # Recompute end from start + original duration if user only gave a clock
            start_dt = datetime.fromisoformat(start_iso)
            end_dt = start_dt + timedelta(minutes=duration)
            end_iso = end_dt.isoformat()
            return build_proposal(
                reason="Перенос записи внутреннего календаря",
                sputnik_operations=[
                    calendar_move(str(matched_internal["id"]), start_iso, end_iso)
                ],
            )
        matched = resolve_event(query, events) if query else None
        if matched is None:
            return None
        return build_proposal(
            reason="Перенос встречи по запросу",
            gcal_operations=[
                gcal_patch_event(str(matched["id"]), start_iso=start_iso, end_iso=end_iso)
            ],
        )

    if kind == "schedule_batch":
        slots = parse_schedule_slots(text)
        if len(slots) < 2:
            # fall through to single create if only one timed item
            if len(slots) == 1:
                title, start_iso, end_iso = slots[0]
                return build_proposal(
                    reason=f"Добавить «{title}» {format_clock(start_iso)}–{format_clock(end_iso)}",
                    gcal_operations=[gcal_create_event(title, start_iso, end_iso)],
                )
            return None
        ops = [gcal_create_event(title, start_iso, end_iso) for title, start_iso, end_iso in slots]
        summary = ", ".join(f"«{t}» {format_clock(s)}" for t, s, _ in slots[:6])
        return build_proposal(
            reason=f"Собрать расписание ({len(ops)} слотов): {summary}",
            gcal_operations=ops,
        )

    if kind == "create":
        # Multi-clock create message → batch into configured calendar
        multi = [] if re.search(_ISO_DAY, text) else parse_schedule_slots(text)
        if len(multi) >= 2:
            ops = [gcal_create_event(title, start_iso, end_iso) for title, start_iso, end_iso in multi]
            summary = ", ".join(f"«{t}» {format_clock(s)}" for t, s, _ in multi[:6])
            return build_proposal(
                reason=f"Собрать расписание ({len(ops)} слотов): {summary}",
                gcal_operations=ops,
            )
        times = extract_time_iso(text)
        if not times:
            return None
        start_iso, end_iso = times
        title = _title_from_create(text)
        day = format_day_heading(datetime.fromisoformat(start_iso))
        clock = format_clock(start_iso)
        end_clock = format_clock(end_iso)
        operation = gcal_create_event(title, start_iso, end_iso)
        calendar = operation.params.get("calendar_id")
        target = f"Google Calendar ({mask_calendar_id(calendar)})" if calendar else "основной Google Calendar"
        return build_proposal(
            reason=f"Добавить «{title}» — {day}, {clock}–{end_clock}, {target}",
            gcal_operations=[operation],
        )

    if kind == "delete":
        bulk = _bulk_delete_ops(text, events)
        if bulk is not None:
            if not bulk:
                return None
            return build_proposal(
                reason="Удаление событий после указанного времени",
                gcal_operations=bulk,
            )
        query = _query_for_event(text)
        query = re.sub(
            r"\b(все|всё|сегодня|календар|календаря|из|после)\b",
            " ",
            query,
            flags=re.I,
        )
        query = " ".join(query.split()).strip()
        matched_internal = resolve_event(query, internal) if query else None
        if matched_internal is not None and matched_internal.get("id"):
            return build_proposal(
                reason="Удаление записи внутреннего календаря",
                sputnik_operations=[calendar_delete(str(matched_internal["id"]))],
            )
        matched = resolve_event(query, events) if query else None
        if matched is None:
            return None
        return build_proposal(
            reason="Удаление события по запросу",
            gcal_operations=[gcal_delete_event(str(matched["id"]))],
        )

    if kind == "habit":
        habits = context.get("biometrics") or []
        if habits:
            target = habits[0]
            name = target.get("name") or target.get("id") or "привычка"
            completed = bool(target.get("completed"))
            return build_proposal(
                reason="Отметить привычку",
                sputnik_operations=[toggle_habit(name, not completed)],
            )
    return None


def advice_text(text: str, context: dict[str, Any]) -> str | None:
    if not wants_calendar_day(text):
        return None
    internal = _internal_events(context)
    gcal = context.get("gcal_events") or []
    if not isinstance(gcal, list):
        gcal = []
    # Prefer internal calendar listing when present (C-124)
    if internal:
        return format_events_advice(internal_to_advice_shape(internal))
    return format_events_advice(gcal)


def clarify_reschedule(text: str, context: dict[str, Any]) -> str | None:
    if classify_intent(text) != "reschedule":
        return None
    if not extract_time_iso(text):
        return "Напиши время, например «перенеси тренировку на 19:00» — оформлю карточку."
    query = _query_for_event(text)
    internal = _internal_events(context)
    events = context.get("gcal_events") or []
    if query and resolve_event(query, internal) is None and resolve_event(query, events) is None:
        names = [
            str(e.get("title") or e.get("summary") or "")
            for e in (internal + (events if isinstance(events, list) else []))[:8]
            if (e.get("title") or e.get("summary"))
        ]
        listed = ", ".join(f"«{n}»" for n in names) if names else "пока пусто"
        return f"Не нашла «{query}». Сейчас в календаре: {listed}. Уточни название?"
    return None


def clarify_delete(text: str, context: dict[str, Any]) -> str | None:
    if classify_intent(text) != "delete":
        return None
    events = context.get("gcal_events") or []
    if not isinstance(events, list):
        events = []
    internal = _internal_events(context)
    bulk = _bulk_delete_ops(text, events)
    if bulk is not None and len(bulk) == 0:
        return "После этого времени на сегодня ничего нет — удалять нечего."
    if bulk is not None:
        return None
    query = _query_for_event(text)
    query = re.sub(
        r"\b(все|всё|сегодня|календар|календаря|из|после)\b",
        " ",
        query,
        flags=re.I,
    )
    query = " ".join(query.split()).strip()
    if (
        query
        and resolve_event(query, internal) is None
        and resolve_event(query, events) is None
    ):
        return f"Не вижу «{query}» в календаре. Напиши точное название или «удали все после 21:00»."
    if not query and bulk is None:
        return "Что удаляем — конкретное название или все после какого времени?"
    return None


def clarify_create(text: str, context: dict[str, Any]) -> str | None:
    kind = classify_intent(text)
    if kind == "schedule_batch":
        slots = parse_schedule_slots(text)
        if len(slots) < 2:
            return (
                "Ок, соберу расписание в выбранный календарь. "
                "Перечисли слоты с временем — например: "
                "«собери расписание: тренировка 10:00, английский 14:00, созвон 18:00»."
            )
        return None
    if kind != "create":
        return None
    if not extract_time_iso(text):
        return (
            "Поняла, что нужно добавить. Напиши время и длительность — "
            "например «сегодня в 23:00 на полчаса, английский»."
        )
    return None
