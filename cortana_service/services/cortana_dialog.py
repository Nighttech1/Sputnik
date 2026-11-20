from __future__ import annotations

from typing import Any

from cortana_service.agent.graph import CortanaHitlRunner
from cortana_service.agent.gcal_tools import (
    gcal_create_event,
    gcal_delete_event,
    gcal_patch_event,
)
from cortana_service.agent.calendar_tools import calendar_delete, calendar_move
from cortana_service.agent.llm_coach import llm_coaching_reply, llm_plan_json
from cortana_service.agent.tools import build_proposal
from cortana_service.clients.sputnik_api import SputnikApiClient
from cortana_service.services.intent import (
    advice_text,
    build_proposal_from_message,
    clarify_create,
    clarify_delete,
    clarify_reschedule,
)
from cortana_service.services.human_voice import format_proposal_human
from cortana_service.services.schedule_from_tasks import (
    ask_constraints_prompt,
    build_schedule_proposal_from_tasks,
    clarify_apply_failed,
    clarify_no_tasks,
    schedule_review_message,
)
from cortana_service.services.session_store import PendingHitl, SessionStore


def format_proposal_message(coaching: str, card: dict[str, Any]) -> str:
    return format_proposal_human(coaching, card)


def _proposal_from_llm_plan(plan: dict[str, Any]):
    action = (plan.get("action") or "none").lower()
    reason = plan.get("reason") or "Изменение по запросу"
    source = (plan.get("source") or "").lower()
    use_internal = source in ("internal", "calendar_events") or action in (
        "calendar_move",
        "calendar_delete",
    )
    # Batch schedule: events=[{title,start_iso,end_iso}, ...] — Google Calendar only
    events = plan.get("events")
    if isinstance(events, list) and len(events) >= 2:
        ops = []
        for ev in events:
            if not isinstance(ev, dict):
                continue
            title = ev.get("title")
            start_iso = ev.get("start_iso")
            end_iso = ev.get("end_iso")
            if title and start_iso and end_iso:
                ops.append(gcal_create_event(str(title), str(start_iso), str(end_iso)))
        if len(ops) >= 2:
            return build_proposal(reason or f"Собрать расписание ({len(ops)} слотов)", gcal_operations=ops)
    if action == "create" and plan.get("title") and plan.get("start_iso") and plan.get("end_iso"):
        return build_proposal(
            reason,
            gcal_operations=[
                gcal_create_event(plan["title"], plan["start_iso"], plan["end_iso"])
            ],
        )
    if action in ("calendar_move", "patch", "move") and plan.get("event_id") and plan.get("start_iso"):
        if use_internal or action == "calendar_move":
            end = plan.get("end_iso") or plan.get("start_iso")
            return build_proposal(
                reason,
                sputnik_operations=[
                    calendar_move(str(plan["event_id"]), str(plan["start_iso"]), str(end))
                ],
            )
        return build_proposal(
            reason,
            gcal_operations=[
                gcal_patch_event(
                    str(plan["event_id"]),
                    start_iso=plan.get("start_iso"),
                    end_iso=plan.get("end_iso"),
                )
            ],
        )
    if action in ("calendar_delete", "delete") and plan.get("event_id"):
        if use_internal or action == "calendar_delete":
            return build_proposal(
                reason,
                sputnik_operations=[calendar_delete(str(plan["event_id"]))],
            )
        return build_proposal(
            reason,
            gcal_operations=[gcal_delete_event(str(plan["event_id"]))],
        )
    return None


class CortanaDialog:
    def __init__(
        self,
        api: SputnikApiClient | None = None,
        sessions: SessionStore | None = None,
    ):
        self.api = api or SputnikApiClient()
        self.runner = CortanaHitlRunner(self.api)
        self.sessions = sessions or SessionStore()

    def _enriched_context(self) -> dict[str, Any]:
        ctx = self.api.get_context()
        try:
            from datetime import datetime, timedelta, timezone

            from cortana_service.services.user_settings import get_gcal_calendar_id

            tz = timezone(timedelta(hours=3))
            now = datetime.now(tz)
            start = now.replace(hour=0, minute=0, second=0, microsecond=0)
            end = start + timedelta(days=1)
            calendar_id = get_gcal_calendar_id()
            ctx["gcal_events"] = self.api.list_gcal_events(
                time_min=start.isoformat(),
                time_max=end.isoformat(),
                calendar_id=calendar_id,
            )
            ctx["gcal_calendar_id"] = calendar_id
        except Exception:
            ctx["gcal_events"] = []
            ctx["gcal_calendar_id"] = None
        return ctx

    def handle_text(self, chat_id: str | int, user_id: str, text: str) -> dict[str, Any]:
        if self.sessions.is_awaiting_schedule_constraints(chat_id):
            return self.handle_schedule_from_tasks(chat_id, user_id, text)

        # C-119: after auto-applied month schedule — free text/voice → normal dialog
        if self.sessions.is_awaiting_schedule_review(chat_id):
            self.sessions.clear_schedule_review(chat_id)

        try:
            ctx = self._enriched_context()
        except Exception as exc:
            return {
                "type": "error",
                "text": f"Не достучалась до API Sputnik ({exc}). Проверь backend.",
            }

        prev = self.sessions.previous_text(chat_id)
        self.sessions.remember_text(chat_id, text)
        self.sessions.remember_dialog_turn(chat_id, user_text=text)
        ctx["dialog_recent"] = self.sessions.dialog_recent_text(chat_id)

        from cortana_service.services.intent import is_coach_question
        from cortana_service.services.psych_portrait import looks_like_crisis

        if looks_like_crisis(text):
            reply = {
                "type": "coaching",
                "text": (
                    "Алик, мне важно, что тебе сейчас очень тяжело. "
                    "Я рядом как подруга, но в таком состоянии нужна живая поддержка — "
                    "близкий человек или специалист (в РФ можно позвонить 8-800-2000-122). "
                    "Если хочешь, можем тихо разобрать один маленький шаг на сегодня — без давления."
                ),
            }
            self.sessions.remember_dialog_turn(chat_id, assistant_text=reply["text"])
            return reply

        if is_coach_question(text):
            out = {"type": "coaching", "text": llm_coaching_reply(text, ctx)}
            self.sessions.remember_dialog_turn(chat_id, assistant_text=out["text"])
            return out

        advice = advice_text(text, ctx)
        if advice:
            coaching = llm_coaching_reply(text, ctx)
            out = {"type": "coaching", "text": f"{coaching}\n\n{advice}"}
            self.sessions.remember_dialog_turn(chat_id, assistant_text=out["text"])
            return out

        clarify = (
            clarify_reschedule(text, ctx)
            or clarify_delete(text, ctx)
            or clarify_create(text, ctx)
        )
        if clarify:
            out = {"type": "coaching", "text": clarify}
            self.sessions.remember_dialog_turn(chat_id, assistant_text=out["text"])
            return out

        proposal = build_proposal_from_message(text, ctx)
        # short confirmations refer to previous ask — retry previous, don't glue into title
        if proposal is None and prev:
            low = text.lower()
            if any(w in low for w in ("разов", "только сегодня", "давай", "ок", "хорошо", "да")):
                proposal = build_proposal_from_message(prev, ctx)
            elif len(text.split()) <= 4:
                proposal = build_proposal_from_message(f"{prev} {text}".strip(), ctx)

        if proposal is None:
            plan = llm_plan_json(text, ctx)
            if plan:
                proposal = _proposal_from_llm_plan(plan)
                if proposal is None and (plan.get("coaching") or plan.get("action") == "advise"):
                    out = {
                        "type": "coaching",
                        "text": plan.get("coaching") or llm_coaching_reply(text, ctx),
                    }
                    self.sessions.remember_dialog_turn(chat_id, assistant_text=out["text"])
                    return out

        if proposal is None:
            out = {"type": "coaching", "text": llm_coaching_reply(text, ctx)}
            self.sessions.remember_dialog_turn(chat_id, assistant_text=out["text"])
            return out

        hitl = self._run_proposal_hitl(chat_id, user_id, text, proposal, ctx)
        if hitl.get("text"):
            self.sessions.remember_dialog_turn(chat_id, assistant_text=str(hitl["text"]))
        return hitl

    def begin_form_schedule(self, chat_id: str | int) -> str:
        """C-117/C-119: enter constraints-wait mode for month schedule from Sputnik tasks."""
        self.sessions.clear_calendar_link(chat_id)
        self.sessions.clear_schedule_review(chat_id)
        self.sessions.begin_schedule_constraints(chat_id)
        return ask_constraints_prompt()

    def handle_schedule_from_tasks(
        self, chat_id: str | int, user_id: str, text: str
    ) -> dict[str, Any]:
        """
        C-119: constraints → pack month → auto-apply gcal creates (same path as HITL ✅)
        → «посмотри» review message. Other mutation flows stay HITL.
        Uses portrait + recent dialog + OPERATING_PROTOCOLS cutoff (C-166).
        """
        self.sessions.clear_schedule_constraints(chat_id)
        self.sessions.remember_text(chat_id, text)
        self.sessions.remember_dialog_turn(chat_id, user_text=text)
        try:
            ctx = self._enriched_context()
        except Exception as exc:
            return {
                "type": "error",
                "text": f"Не достучалась до API Sputnik ({exc}). Проверь backend.",
            }

        ctx["dialog_recent"] = self.sessions.dialog_recent_text(chat_id)
        from cortana_service.services.schedule_from_tasks import enrich_schedule_constraints

        enriched = enrich_schedule_constraints(
            text,
            dialog_recent=ctx.get("dialog_recent") or "",
        )
        proposal = build_schedule_proposal_from_tasks(enriched, ctx)
        if proposal is None:
            out = {"type": "coaching", "text": clarify_no_tasks()}
            self.sessions.remember_dialog_turn(chat_id, assistant_text=out["text"])
            return out

        result = self._auto_apply_schedule_proposal(chat_id, user_id, text, proposal)
        if result.get("text"):
            self.sessions.remember_dialog_turn(chat_id, assistant_text=str(result["text"]))
        return result

    def _auto_apply_schedule_proposal(
        self,
        chat_id: str | int,
        user_id: str,
        text: str,
        proposal: Any,
    ) -> dict[str, Any]:
        """Propose then immediately approve — identical apply path to handle_approval."""
        slot_count = len(proposal.gcal_operations or [])
        thread_id = self.sessions.chat_thread(chat_id)
        result = self.runner.run_turn(
            user_id=user_id,
            thread_id=thread_id,
            user_message=text,
            proposal_input=proposal.model_dump(),
        )

        if result.get("error"):
            return {
                "type": "coaching",
                "text": clarify_apply_failed(str(result["error"])),
            }

        interrupts = result.get("__interrupt__")
        if not interrupts:
            return {
                "type": "coaching",
                "text": clarify_apply_failed("нет шага подтверждения"),
            }

        payload = interrupts[0].value if hasattr(interrupts[0], "value") else interrupts[0]
        card = (payload or {}).get("proposal") or result.get("proposal_card") or {}
        proposal_id = card.get("proposal_id") or (result.get("proposal") or {}).get("id")
        if not proposal_id:
            return {
                "type": "coaching",
                "text": clarify_apply_failed("нет proposal_id"),
            }

        applied = self.runner.resume(thread_id=thread_id, approved=True)
        if applied.get("error"):
            return {
                "type": "coaching",
                "text": clarify_apply_failed(str(applied["error"])),
            }

        self.sessions.clear_pending(chat_id, proposal_id)
        self.sessions.begin_schedule_review(chat_id)
        return {
            "type": "coaching",
            "text": schedule_review_message(slot_count),
        }

    def _run_proposal_hitl(
        self,
        chat_id: str | int,
        user_id: str,
        text: str,
        proposal: Any,
        ctx: dict[str, Any],
    ) -> dict[str, Any]:
        thread_id = self.sessions.chat_thread(chat_id)
        result = self.runner.run_turn(
            user_id=user_id,
            thread_id=thread_id,
            user_message=text,
            proposal_input=proposal.model_dump(),
        )

        if result.get("error"):
            return {"type": "error", "text": f"Ошибка: {result['error']}"}

        interrupts = result.get("__interrupt__")
        if interrupts:
            payload = interrupts[0].value if hasattr(interrupts[0], "value") else interrupts[0]
            card = (payload or {}).get("proposal") or result.get("proposal_card") or {}
            coaching = (
                (payload or {}).get("coaching_reply")
                or result.get("coaching_reply")
                or ""
            )
            reason = str(card.get("reason") or "")
            # LLM/heuristic coach may be generic — refresh lead-in for calendar proposes
            if reason.startswith("Добавить") or reason.startswith("Сформировать") or "gcal_create" in str(
                [op.get("op") for op in (card.get("gcal_operations") or [])]
            ):
                try:
                    coaching = llm_coaching_reply(text, ctx)
                except Exception:
                    coaching = f"Ок, вот что предлагаю: {reason}."
            if not coaching:
                coaching = "Лови предложение — без твоей ✅ ничего не трогаю:"
            proposal_id = card.get("proposal_id") or (result.get("proposal") or {}).get("id")
            if proposal_id:
                self.sessions.set_pending(
                    chat_id,
                    PendingHitl(
                        thread_id=thread_id,
                        proposal_id=proposal_id,
                        proposal_card=card,
                    ),
                )
            return {
                "type": "proposal",
                "text": format_proposal_message(coaching, card),
                "proposal_id": proposal_id,
            }

        return {
            "type": "coaching",
            "text": result.get("coaching_reply") or llm_coaching_reply(text, ctx),
        }

    def handle_approval(self, chat_id: str | int, proposal_id: str, approved: bool) -> str:
        pending = self.sessions.get_pending_by_proposal(proposal_id)
        if not pending:
            return "Это предложение уже закрыто или устарело."

        result = self.runner.resume(thread_id=pending.thread_id, approved=approved)
        self.sessions.clear_pending(chat_id, proposal_id)

        if result.get("error"):
            return f"Ошибка: {result['error']}"
        return result.get("final_message") or (
            "Готово." if approved else "Отменила, данные не трогала."
        )

    def begin_correction(self, chat_id: str | int, proposal_id: str) -> str:
        pending = self.sessions.mark_awaiting_correction(proposal_id)
        if not pending:
            return "Это предложение уже закрыто."
        return (
            "Хорошо — напиши или надиктуй правку "
            "(например: «перенеси тренировку на 19:00» или «создай созвон на 15:30»). "
            "Покажу новый diff, без apply до ✅."
        )

    def handle_text_edit(self, chat_id: str | int, user_id: str, text: str) -> dict[str, Any]:
        """Правка pending proposal текстом после ✏️ или keywords."""
        pending = self.sessions.get_pending_by_chat(chat_id)
        if not pending:
            return self.handle_text(chat_id, user_id, text)

        try:
            self.api.reject_pending_proposal(pending.proposal_id)
        except Exception:
            pass
        self.sessions.clear_pending(chat_id, pending.proposal_id)
        return self.handle_text(chat_id, user_id, text)
