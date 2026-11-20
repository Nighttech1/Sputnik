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
    facts: list[str] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        low = line.lower()
        if any(m.lower() in low for m in _MACHINE_MARKERS):
            continue
        if line.startswith("(") or line.startswith("{"):
            continue
        line = line.lstrip("•-* ").strip()
        line = re.sub(r"^\[[^\]]+\]\s*", "", line)
        if len(line) < 2 or line.endswith(":") and len(line) < 24:
            continue
        facts.append(line)
    return facts[:8]


def _soften_fact(line: str) -> str:
    clean = re.sub(r"\s+", " ", line).strip(" -—")
    if "—" in clean and "%" in clean:
        title, _, rest = clean.partition("—")
        return f"«{title.strip()}» сейчас около {rest.strip()}."
    if clean[:1].isdigit() or ":" in clean[:6]:
        return clean if clean.endswith(".") else clean + "."
    return f"есть «{clean.rstrip('.')}»."


def speak_as_friend(raw: str, user_message: str = "") -> str:
    """User-facing text only. Never a raw filter, JSON, or vector dump."""
    text = (raw or "").strip()
    if not text:
        return "Я тут. Напиши ещё раз своими словами — цели, день или календарь."

    if text.startswith("{") and "answer" in text:
        try:
            data = json.loads(text)
        except Exception:
            data = None
        if isinstance(data, dict) and data.get("answer"):
            text = str(data["answer"]).strip()

    if "в данных Спутника" in text and "нет" in text and not _looks_like_dump(text):
        return (
            "Я посмотрела твои данные — этого там нет. "
            "Не буду придумывать. Скажи точнее, про какую сферу, привычку или день речь."
        )

    if not _looks_like_dump(text):
        text = "\n".join(
            line for line in text.splitlines() if not any(m in line for m in _MACHINE_MARKERS)
        ).strip()
        if len(text) > 3200:
            text = text[:3100].rstrip() + "…"
        return text or "Я тут. Напиши ещё раз, что разобрать."

    facts = _facts_from_dump(text)
    if not facts:
        return (
            "Я посмотрела твои данные — по этому вопросу пусто. "
            "Не стану додумывать. Напиши, про какую сферу или привычку речь."
        )
    spoken = " ".join(_soften_fact(f) for f in facts[:6])
    _ = user_message
    return (
        "Так, я рядом и смотрю только то, что у тебя записано. "
        f"{spoken} "
        "Если хочешь, копнём одну штуку — просто скажи какую."
    )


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
    if not lead or lead.startswith("Отлично, поняла"):
        lead = "Лови предложение — без твоей ✅ ничего не трогаю:"
    lines = [lead, "", f"*{reason}*", ""]
    diff = card.get("gcal_diff")
    if diff:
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
    lines.append("Если ок — ✅. Поправить — ✏️. Отменить — ❌.")
    lines.append("_Пока нет ✅ — календарь не трогаю._")
    return "\n".join(lines)
