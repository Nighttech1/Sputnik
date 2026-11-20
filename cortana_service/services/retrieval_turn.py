"""Filter → LLM sufficiency → one vector round (ТЗ шаги 7–9)."""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Callable

from cortana_service.agent.prompts import SYSTEM_PROMPT
from cortana_service.schemas.retrieval import ANTI_HALLUCINATION_BLOCK, SufficiencySignal
from cortana_service.services.context_router import route_context
from cortana_service.services.entity_vector import EntityVectorIndex, format_vector_hits
from cortana_service.services.structured_filter import StructuredFilter

logger = logging.getLogger(__name__)

ABSENCE = "В данных Спутника этого нет — не могу додумать."


def parse_sufficiency(raw: str) -> SufficiencySignal | None:
    text = (raw or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
    except Exception:
        start = text.find("{")
        end = text.rfind("}")
        if start < 0 or end <= start:
            return None
        try:
            data = json.loads(text[start : end + 1])
        except Exception:
            return None
    return SufficiencySignal.from_raw(data if isinstance(data, dict) else None)


def build_user_prompt(
    message: str,
    filtered_text: str,
    *,
    vector_hits_text: str = "",
    vector_round_done: bool = False,
    dialog_recent: str = "",
) -> str:
    hits = vector_hits_text or "VECTOR_HITS: (ещё не искали)"
    coach = ""
    try:
        from cortana_service.services.intent import is_coach_question

        if is_coach_question(message):
            coach = (
                "\nРЕЖИМ НАСТАВНИКА / ПСИХОЛОГА:\n"
                "- Это не просьба показать расписание списком. Не пиши «вот как выглядит день» и не перечисляй слоты.\n"
                "- Сначала контакт с ощущением (если оно есть), потом опора на PSYCH_PORTRAIT, DIALOG_RECENT и FILTERED_CONTEXT.\n"
                "- Свяжи чувства с целями/днём своими словами: что оставить, что ужать, почему, один конкретный следующий шаг.\n"
                "- Используй только факты из FILTERED_CONTEXT. Не выдумывай цели и проценты.\n"
                "- answer — живой ответ на 4–8 коротких фраз, разный зачин, без дословного копирования протоколов.\n"
            )
    except Exception:
        coach = ""
    portrait = ""
    try:
        from cortana_service.services.psych_portrait import portrait_prompt_block

        portrait = portrait_prompt_block()
        if portrait:
            portrait = portrait + "\n"
    except Exception:
        portrait = ""
    dialog = ""
    recent = (dialog_recent or "").strip()
    if recent:
        dialog = f"### DIALOG_RECENT\n{recent}\n\n"
    return (
        f"{portrait}"
        f"{dialog}"
        f"{filtered_text}\n\n"
        f"{hits}\n\n"
        f"vector_round_done={str(vector_round_done).lower()}\n"
        f"{coach}\n"
        f"Сообщение пользователя:\n{message}\n"
    )


def system_for_turn() -> str:
    portrait = ""
    try:
        from cortana_service.services.psych_portrait import portrait_prompt_block

        portrait = portrait_prompt_block()
    except Exception:
        portrait = ""
    directives = ""
    try:
        from cortana_service.agent.prompts import coaching_directives_block

        directives = coaching_directives_block()
    except Exception:
        directives = ""
    base = SYSTEM_PROMPT + "\n\n" + ANTI_HALLUCINATION_BLOCK
    parts = [base]
    if directives:
        parts.append(directives)
    if portrait:
        parts.append(portrait)
    return "\n\n".join(parts)


def _voice(text: str, message: str) -> str:
    from cortana_service.services.human_voice import speak_as_friend

    return speak_as_friend(text, message)


def usable_prose(raw: str) -> str | None:
    """Model spoke to the user instead of returning a JSON signal. Keep that speech."""
    text = (raw or "").strip()
    if not text or any(m in text for m in ("FILTERED_CONTEXT", "VECTOR_HITS", "need_vector_search")):
        return None
    if text.startswith("{") or text.startswith("["):
        return None
    if text.startswith("```"):
        return None
    if len(text) < 40:
        return None
    return text


def answer_from_filter_only(filtered_text: str, user_message: str = "") -> str:
    """No-LLM fallback: facts only, spoken as a friend — never a raw dump."""
    from cortana_service.services.human_voice import speak_as_friend

    if "(пусто)" in filtered_text and "•" not in filtered_text:
        return speak_as_friend(ABSENCE, user_message)
    return speak_as_friend(filtered_text, user_message)


class RetrievalTurn:
    def __init__(self, index: EntityVectorIndex | None = None):
        self.filter = StructuredFilter()
        self.index = index or EntityVectorIndex()

    def prepare(self, message: str, context: dict[str, Any] | None) -> dict[str, Any]:
        routed = route_context(message, context)
        filtered = self.filter.build(message, routed, context)
        try:
            self.index.upsert_from_context(context)
        except Exception as exc:
            logger.warning("entity index upsert skipped: %s", exc)
        dialog_recent = ""
        if isinstance(context, dict):
            dialog_recent = str(context.get("dialog_recent") or "").strip()
        return {
            "routed": routed,
            "filtered": filtered,
            "prompt": build_user_prompt(
                message,
                filtered.prompt_text(),
                dialog_recent=dialog_recent,
            ),
            "system": system_for_turn(),
        }

    def run(
        self,
        message: str,
        context: dict[str, Any] | None,
        llm: Callable[[str, str], str] | None,
    ) -> dict[str, Any]:
        prep = self.prepare(message, context)
        filtered = prep["filtered"]
        dialog_recent = ""
        if isinstance(context, dict):
            dialog_recent = str(context.get("dialog_recent") or "").strip()
        if llm is None:
            return {
                "text": answer_from_filter_only(filtered.prompt_text(), message),
                "vector_rounds": 0,
                "need_vector_search": False,
                "filtered": filtered,
            }

        raw1 = llm(prep["system"], prep["prompt"])
        sig = parse_sufficiency(raw1)
        # Живая речь без JSON — это ответ коуча, а не сигнал «ищи вектор».
        spoken = usable_prose(raw1)
        if spoken and not (sig and sig.need_vector_search and not sig.answer):
            if not (sig and sig.need_vector_search):
                return {
                    "text": _voice(sig.answer if sig and sig.answer else spoken, message),
                    "vector_rounds": 0,
                    "need_vector_search": False,
                    "filtered": filtered,
                }
        if sig and sig.context_sufficient and sig.answer:
            return {
                "text": _voice(sig.answer, message),
                "vector_rounds": 0,
                "need_vector_search": False,
                "filtered": filtered,
            }
        if sig and not sig.need_vector_search and sig.answer:
            return {
                "text": _voice(sig.answer, message),
                "vector_rounds": 0,
                "need_vector_search": False,
                "filtered": filtered,
            }

        # First response asked for vector. Missing JSON is not a search request.
        need = bool(sig and sig.need_vector_search)
        if sig and sig.context_sufficient and not sig.answer:
            need = True

        if not need:
            text = _voice((sig.answer if sig else None) or ABSENCE, message)
            return {
                "text": text,
                "vector_rounds": 0,
                "need_vector_search": False,
                "filtered": filtered,
            }

        missing = list(sig.missing_entities) if sig else list(filtered.entities_included)
        hints = list(sig.missing_hints) if sig else [message]
        exclude = filtered.ref_keys()
        hits = self.index.search(
            message,
            missing_entities=missing or list(filtered.entities_included),
            missing_hints=hints,
            exclude_ids=exclude,
        )
        prompt2 = build_user_prompt(
            message,
            filtered.prompt_text(),
            vector_hits_text=format_vector_hits(hits),
            vector_round_done=True,
            dialog_recent=dialog_recent,
        )
        raw2 = llm(prep["system"], prompt2)
        sig2 = parse_sufficiency(raw2)
        if sig2 and sig2.need_vector_search:
            # max one round — do not loop
            text = ABSENCE if not hits else (sig2.answer or format_vector_hits(hits))
            if not hits:
                text = ABSENCE
            text = _voice(text, message)
            return {
                "text": text,
                "vector_rounds": 1,
                "need_vector_search": False,
                "filtered": filtered,
                "hits": hits,
            }
        if sig2 and sig2.answer:
            return {
                "text": _voice(sig2.answer, message),
                "vector_rounds": 1,
                "need_vector_search": True,
                "filtered": filtered,
                "hits": hits,
            }
        if not hits:
            return {
                "text": _voice(ABSENCE, message),
                "vector_rounds": 1,
                "need_vector_search": True,
                "filtered": filtered,
                "hits": [],
            }
        return {
            "text": _voice(format_vector_hits(hits), message),
            "vector_rounds": 1,
            "need_vector_search": True,
            "filtered": filtered,
            "hits": hits,
        }
