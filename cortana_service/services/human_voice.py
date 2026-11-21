"""Human-facing copy for Cortana (fallback without LLM) — боевая подруга."""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any


MSK = timezone(timedelta(hours=3))


def format_clock(iso_or_date: str | None) -> str:
    if not iso_or_date or iso_or_date == "?":
        return "—"
    raw = iso_or_date
    try:
        if len(raw) == 10:
            return "весь день"
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(MSK)
        return dt.strftime("%H:%M")
    except ValueError:
        return raw


def format_day_heading(now: datetime | None = None) -> str:
    now = now or datetime.now(MSK)
    months = (
        "января",
        "февраля",
        "марта",
        "апреля",
        "мая",
        "июня",
        "июля",
        "августа",
        "сентября",
        "октября",
        "ноября",
        "декабря",
    )
    weekdays = (
        "понедельник",
        "вторник",
        "среда",
        "четверг",
        "пятница",
        "суббота",
        "воскресенье",
    )
    return f"{weekdays[now.weekday()]}, {now.day} {months[now.month - 1]}"


_MACHINE_MARKERS = (
    "FILTERED_CONTEXT",
    "VECTOR_HITS",
    "context_sufficient",
    "need_vector_search",
    "Смотрю только то, что нашла",
    "facts_refs",
)


def _looks_like_dump(text: str) -> bool:
    if any(m in text for m in _MACHINE_MARKERS):
        return True
    stripped = text.lstrip()
    return stripped.startswith("{") or stripped.startswith("[")


def _facts_from_dump(text: str) -> list[str]:
    facts = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line.startswith("• ") or any(marker.lower() in line.lower() for marker in _MACHINE_MARKERS):
            continue
        line = re.sub(r"\s*\(id=[^)]*\)", "", line[2:])
        line = re.sub(r"^\[[^\]]+\]\s*", "", line)
        if line and line not in facts:
            facts.append(line)
    return facts


def speak_as_friend(raw: str, user_message: str = "") -> str:
    """Keep genuine conversational replies and keep serialized data out of Telegram."""
    text = (raw or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.I).strip()
    if text.startswith(("{", "[")):
        try:
            payload = json.loads(text)
        except ValueError:
            payload = None
        answer = payload.get("answer") if isinstance(payload, dict) else None
        text = answer.strip() if isinstance(answer, str) else ""
        if text.startswith(("{", "[")):
            text = ""
    if _looks_like_dump(text):
        facts = _facts_from_dump(text)
        if len(facts) == 1:
            return f"В «Спутнике» записано: {facts[0]}."
        if facts:
            return "Вот что у тебя записано:\n" + "\n".join(f"• {fact}" for fact in facts)
        return "В «Спутнике» по этому запросу пока нет записей."
    if "в данных спутника" in text.lower() and "нет" in text.lower():
        return "В «Спутнике» по этому запросу пока нет записей."
    return text or "Не получилось подготовить ответ. Попробуй спросить ещё раз."


def greeting(now: datetime | None = None) -> str:
    now = now or datetime.now(MSK)
    h = now.hour
    if h < 5:
        return "Эй, ещё не спишь?"
    if h < 12:
        return "Доброе утро"
    if h < 18:
        return "Привет"
    return "Добрый вечер"


# Пользователь — Алик (м). Шаблоны ниже обращаются только в мужском роде.
USER_NAME = "Алик"


def human_coaching(message: str, context: dict[str, Any] | None = None) -> str:
    """Warm girlfriend tone to Alik (male «ты») — never feminine address to the user."""
    from cortana_service.services.context_router import route_context
    from cortana_service.services.retrieval_turn import answer_from_filter_only
    from cortana_service.services.structured_filter import StructuredFilter

    ctx = context or {}
    filtered_text = ctx.get("filtered_text")
    if isinstance(filtered_text, str) and filtered_text.strip():
        return answer_from_filter_only(filtered_text)

    t = (message or "").lower()
    events = ctx.get("gcal_events") or []
    n = len(events) if isinstance(events, list) else 0

    goal_ask = any(
        w in t
        for w in (
            "цел",
            "objective",
            "сфер",
            "path",
            "вех",
            "milestone",
            "привыч",
            "habit",
            "что у меня",
            "какие у меня",
            "какие цели",
            "на age",
            "на 30",
            "месяц",
            "работ",
            "финанс",
            "здоров",
            "health",
            "схем",
            "устроен",
            "иерарх",
            "годов",
            "недельн",
            "марс",
        )
    )
    if goal_ask:
        routed = route_context(message, ctx)
        filtered = StructuredFilter().build(message, routed, ctx)
        return answer_from_filter_only(filtered.prompt_text())

    if any(w in t for w in ("добав", "создай", "поставь", "запиши", "занят", "урок", "созвон", "встреч")):
        return (
            "Ок, лови карточку — если время и длительность уже в сообщении, "
            "сразу покажу на ✅. Если чего-то не хватает, скажи «завтра в 21:00 на 2 часа, созвон с командой»."
        )

    if any(w in t for w in ("разов", "только сегодня", "на сегодня", "ок", "давай", "да,")):
        return (
            "Поняла, разово. Кинь название и слот — оформлю proposal, календарь не трону без твоей ✅."
        )

    if any(w in t for w in ("не успел", "сорвал", "устал", "выгор", "пропустил")):
        return (
            "Слышу. Давай без самобичевания: что сильнее давит — перегруз дня "
            "или сопротивление самой задаче? Потом подвинем слоты, если надо."
        )

    if any(w in t for w in ("привет", "здравств", "хай", "/start")):
        return (
            f"{greeting()}, {USER_NAME}! Я рядом. Могу показать день (/brief), "
            "цели из Спутника, добавить или перенести встречи — всё только после твоей ✅."
        )

    if n:
        return (
            f"На сегодня у тебя {n} пунктов в календаре. "
            "Скажи, что сделать — добавлю, подвину или уберу, и пришлю на подтверждение. "
            "Или спроси про цели — я их вижу в Спутнике."
        )

    return (
        "Я на связи. Цели, Path, расписание, привычки — пиши как есть, "
        "я разберу по данным Спутника и при необходимости кину proposal с ✅."
    )


def format_proposal_human(coaching: str, card: dict[str, Any]) -> str:
    reason = card.get("reason") or "Изменение плана"
    lead = (coaching or "").strip()
    lines = [lead, ""] if lead else []
    lines.append(f"*{reason}*")
    diff = card.get("gcal_diff")
    if diff and not (reason.startswith("Добавить «") and len(card.get("gcal_operations") or []) == 1):
        for part in str(diff).split("\n"):
            part = part.strip()
            if not part:
                continue
            if part.startswith("[+]"):
                body = part[3:].strip()
                body = re.sub(
                    r"(\d{4}-\d{2}-\d{2}T)(\d{2}:\d{2}):\d{2}[+\-]\d{2}:\d{2}",
                    r"\2",
                    body,
                )
                lines.append(f"➕ {body}")
            elif part.startswith("[~]"):
                lines.append(f"✏️ {part[3:].strip()}")
            elif part.startswith("[-]"):
                lines.append(f"🗑 {part[3:].strip()}")
            else:
                lines.append(part)
    for op in card.get("sputnik_operations") or []:
        name = op.get("op")
        params = op.get("params") or {}
        if name == "calendar_move":
            lines.append(
                f"✏️ Перенести в Спутнике {params.get('event_id')}: "
                f"{params.get('start')} → {params.get('end')}"
            )
        elif name == "calendar_delete":
            lines.append(f"🗑 Удалить из календаря Спутника {params.get('event_id')}")
        elif name == "calendar_list":
            lines.append("📋 Показать внутренний календарь")
        else:
            lines.append(f"• {name}: {params}")
    lines.append("")
    lines.append("Применить?")
    return "\n".join(lines)
