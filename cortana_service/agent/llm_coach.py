"""LLM coaching / planning via Polza (OpenAI-compatible) with warm fallback."""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any

from cortana_service.services.context_router import route_context
from cortana_service.services.retrieval_turn import (
    RetrievalTurn,
    answer_from_filter_only,
    system_for_turn,
)
from cortana_service.services.structured_filter import StructuredFilter

logger = logging.getLogger(__name__)

POLZA_BASE = "https://api.polza.ai/api/v1"
DEFAULT_MODEL = "openai/gpt-4o"
DEFAULT_COACH_TEMP = 0.75
DEFAULT_PLAN_TEMP = 0.2


def _llm_enabled() -> bool:
    return bool(os.environ.get("OPENAI_API_KEY") or os.environ.get("AI_API_KEY") or os.environ.get("POLZA_API_KEY"))


def _api_key() -> str:
    return (
        os.environ.get("OPENAI_API_KEY")
        or os.environ.get("AI_API_KEY")
        or os.environ.get("POLZA_API_KEY")
        or ""
    )


def _base_url() -> str:
    explicit = os.environ.get("OPENAI_BASE_URL") or os.environ.get("POLZA_BASE_URL")
    if explicit:
        return explicit.rstrip("/")
    key = _api_key()
    if key.startswith("pza_"):
        return POLZA_BASE
    return "https://api.openai.com/v1"


def _model() -> str:
    return os.environ.get("CORTANA_LLM_MODEL") or DEFAULT_MODEL


def _coach_temperature() -> float:
    raw = os.environ.get("CORTANA_LLM_TEMP") or os.environ.get("CORTANA_COACH_TEMP")
    if raw:
        try:
            return max(0.2, min(1.2, float(raw)))
        except ValueError:
            pass
    return DEFAULT_COACH_TEMP


def _chat(messages: list[dict[str, str]], *, temperature: float) -> str:
    from langchain_openai import ChatOpenAI

    llm = ChatOpenAI(
        model=_model(),
        temperature=temperature,
        api_key=_api_key(),
        base_url=_base_url(),
        timeout=45,
        max_retries=0,
    )
    resp = llm.invoke(messages)
    text = (resp.content if hasattr(resp, "content") else str(resp)) or ""
    return text.strip()


def llm_coaching_reply(message: str, context: dict[str, Any]) -> str:
    """Filter-first reply; vector fallback at most once. No invention."""
    turn = RetrievalTurn()

    def _llm(system: str, user: str) -> str:
        return _chat(
            [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            temperature=_coach_temperature(),
        )

    from cortana_service.services.intent import is_coach_question

    coach_fail = (
        "Я не успела нормально подумать на этом ходе. "
        "Напиши ещё раз — сравню именно те сферы, про которые ты спросил, и предложу что оставить и что ужать."
    )

    if not _llm_enabled():
        if is_coach_question(message):
            return coach_fail
        prepared = turn.prepare(message, context)
        return answer_from_filter_only(prepared["filtered"].prompt_text(), message)

    try:
        result = turn.run(message, context, _llm)
        text = (result.get("text") or "").strip()
        if text and "Так, я рядом и смотрю только то" not in text:
            return text
        if is_coach_question(message):
            return coach_fail
        if text:
            return text
    except Exception as exc:
        logger.warning("LLM coaching failed: %s", exc)

    if is_coach_question(message):
        return coach_fail
    prepared = turn.prepare(message, context)
    return answer_from_filter_only(prepared["filtered"].prompt_text(), message)


def llm_plan_json(message: str, context: dict[str, Any]) -> dict[str, Any] | None:
    """Optional structured plan from LLM. Returns None on failure."""
    if not _llm_enabled():
        return None
    events = context.get("gcal_events") or []
    slim = []
    for ev in (events if isinstance(events, list) else [])[:15]:
        if not isinstance(ev, dict):
            continue
        slim.append(
            {
                "id": ev.get("id"),
                "summary": ev.get("summary"),
                "start": ev.get("start"),
                "source": "gcal",
            }
        )
    internal = context.get("calendar_events") or []
    slim_internal = []
    for ev in (internal if isinstance(internal, list) else [])[:20]:
        if not isinstance(ev, dict):
            continue
        slim_internal.append(
            {
                "id": ev.get("id"),
                "title": ev.get("title"),
                "start": ev.get("start"),
                "end": ev.get("end"),
                "kind": ev.get("kind"),
                "source": "internal",
            }
        )
    routed = route_context(message, context)
    digest = StructuredFilter().build(message, routed, context).prompt_text()
    schema_hint = {
        "coaching": "string — живой ответ боевой подруги",
        "action": "none|advise|create|patch|delete|schedule_batch|calendar_move|calendar_delete",
        "source": "internal|gcal|null — internal = calendar_events Спутника; gcal = Google",
        "event_id": "id or null",
        "title": "короткое человеческое название или null",
        "start_iso": "ISO Europe/Moscow or null",
        "end_iso": "ISO Europe/Moscow or null",
        "events": "null или массив {title,start_iso,end_iso} для batch-расписания",
        "reason": "string",
    }
    cal_hint = ""
    configured = context.get("gcal_calendar_id")
    if configured:
        cal_hint = f"Целевой Google calendar_id Cortana уже выбран: {configured}. Пиши новые слоты туда.\n"
    prompt = (
        "Верни ТОЛЬКО JSON без markdown по схеме:\n"
        f"{json.dumps(schema_hint, ensure_ascii=False)}\n"
        f"{digest}\n"
        f"{cal_hint}"
        f"Внутренний календарь Sputnik (calendar_events): {json.dumps(slim_internal, ensure_ascii=False)}\n"
        f"События Google Calendar: {json.dumps(slim, ensure_ascii=False)}\n"
        f"Сообщение: {message}\n"
        "Правила: не применяй изменения сама; "
        "если событие из calendar_events — action=calendar_move/calendar_delete и source=internal; "
        "для Google — action=patch/delete и source=gcal; "
        "для create укажи title/start_iso/end_iso (GCal); длительность «на 2 часа» = +120 минут; "
        "если просят собрать расписание из нескольких слотов — action=schedule_batch и заполни events[]; "
        "если вопрос только про цели Спутника — action=none и coaching по SPUTNIK_CONTEXT."
    )
    try:
        raw = _chat(
            [
                {"role": "system", "content": system_for_turn()},
                {"role": "user", "content": prompt},
            ],
            temperature=DEFAULT_PLAN_TEMP,
        )
        if raw.startswith("```"):
            raw = re.sub(r"^```(?:json)?\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)
        data = json.loads(raw)
        return data if isinstance(data, dict) else None
    except Exception as exc:
        logger.warning("LLM plan failed: %s", exc)
        return None
