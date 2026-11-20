from __future__ import annotations

from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from cortana_service.agent.checkpointer import build_checkpointer
from cortana_service.agent.prompts import format_coaching_reply
from cortana_service.agent.llm_coach import llm_coaching_reply
from cortana_service.clients.sputnik_api import SputnikApiClient
from cortana_service.agent.gcal_tools import format_gcal_diff
from cortana_service.agent.calendar_tools import format_calendar_diff
from cortana_service.schemas.proposals import HitlDecision, ProposalCard, ProposePlanChangesInput


class CortanaState(TypedDict, total=False):
    user_id: str
    thread_id: str
    user_message: str
    context: dict[str, Any]
    coaching_reply: str
    proposal_input: dict[str, Any] | None
    proposal: dict[str, Any] | None
    proposal_card: dict[str, Any] | None
    approval: Literal["approved", "rejected"] | None
    apply_result: dict[str, Any] | None
    final_message: str
    error: str | None


def build_hitl_graph(api: SputnikApiClient):
    """LangGraph: context → coach → propose → interrupt → apply/reject."""

    def load_context(state: CortanaState) -> CortanaState:
        try:
            context = api.get_context()
            return {"context": context, "error": None}
        except Exception as exc:
            return {"error": str(exc)}

    def filter_context(state: CortanaState) -> CortanaState:
        from cortana_service.services.context_router import route_context
        from cortana_service.services.entity_vector import EntityVectorIndex
        from cortana_service.services.structured_filter import StructuredFilter

        message = state.get("user_message") or ""
        ctx = dict(state.get("context") or {})
        routed = route_context(message, ctx)
        filtered = StructuredFilter().build(message, routed, ctx)
        try:
            EntityVectorIndex().upsert_from_context(ctx)
        except Exception:
            pass
        ctx["filtered_context"] = filtered.model_dump()
        return {"context": ctx}

    def coach(state: CortanaState) -> CortanaState:
        message = state.get("user_message") or ""
        ctx = state.get("context") or {}
        try:
            reply = llm_coaching_reply(message, ctx)
        except Exception:
            reply = format_coaching_reply(message)
        return {"coaching_reply": reply}

    def create_proposal(state: CortanaState) -> CortanaState:
        raw = state.get("proposal_input")
        if not raw:
            return {"error": "proposal_input is required for propose step"}
        try:
            proposal_model = ProposePlanChangesInput.model_validate(raw)
            proposal = api.propose_plan_changes(state["user_id"], proposal_model)
            card = ProposalCard.from_api(proposal)
            card_dump = card.model_dump()
            card_dump["gcal_diff"] = format_gcal_diff(proposal_model.gcal_operations)
            cal_diff = format_calendar_diff(proposal_model.sputnik_operations)
            if cal_diff:
                card_dump["gcal_diff"] = (
                    (card_dump["gcal_diff"] + "\n" if card_dump["gcal_diff"] else "")
                    + cal_diff
                )
            return {
                "proposal": proposal,
                "proposal_card": card_dump,
                "error": None,
            }
        except Exception as exc:
            return {"error": str(exc)}

    def await_approval(state: CortanaState) -> CortanaState:
        card = state.get("proposal_card")
        if not card:
            return {"error": "No proposal to approve"}
        decision = interrupt(
            {
                "type": "hitl_proposal",
                "proposal": card,
                "coaching_reply": state.get("coaching_reply"),
                "message": "Подтверди изменения: approved или rejected",
            }
        )
        if isinstance(decision, dict):
            approved = bool(decision.get("approved"))
        else:
            approved = bool(decision)
        approval: Literal["approved", "rejected"] = "approved" if approved else "rejected"
        return {"approval": approval}

    def resolve_proposal(state: CortanaState) -> CortanaState:
        proposal = state.get("proposal") or {}
        proposal_id = proposal.get("id")
        if not proposal_id:
            return {"error": "Missing proposal id"}
        try:
            if state.get("approval") == "approved":
                action_id = f"cli-apply-{proposal_id}"
                result = api.apply_pending_proposal(
                    proposal_id, HitlDecision(approved=True, action_id=action_id)
                )
                return {
                    "apply_result": result,
                    "final_message": "Изменения применены. Записала в audit log.",
                    "error": None,
                }
            api.reject_pending_proposal(proposal_id)
            return {
                "apply_result": None,
                "final_message": "Ок, отменила предложение — данные не меняла.",
                "error": None,
            }
        except Exception as exc:
            return {"error": str(exc)}

    def route_after_coach(state: CortanaState) -> str:
        if state.get("error"):
            return "end"
        if state.get("proposal_input"):
            return "propose"
        return "end"

    def route_after_propose(state: CortanaState) -> str:
        if state.get("error") or not state.get("proposal"):
            return "end"
        return "hitl"

    graph = StateGraph(CortanaState)
    graph.add_node("load_context", load_context)
    graph.add_node("filter_context", filter_context)
    graph.add_node("coach", coach)
    graph.add_node("propose", create_proposal)
    graph.add_node("hitl", await_approval)
    graph.add_node("resolve", resolve_proposal)

    graph.add_edge(START, "load_context")
    graph.add_edge("load_context", "filter_context")
    graph.add_edge("filter_context", "coach")
    graph.add_conditional_edges("coach", route_after_coach, {"propose": "propose", "end": END})
    graph.add_conditional_edges("propose", route_after_propose, {"hitl": "hitl", "end": END})
    graph.add_edge("hitl", "resolve")
    graph.add_edge("resolve", END)

    checkpointer = build_checkpointer()
    return graph.compile(checkpointer=checkpointer)


class CortanaHitlRunner:
    """CLI/test runner over the LangGraph HITL flow."""

    def __init__(self, api: SputnikApiClient | None = None):
        self.api = api or SputnikApiClient()
        self.graph = build_hitl_graph(self.api)

    def run_turn(
        self,
        *,
        user_id: str,
        thread_id: str,
        user_message: str,
        proposal_input: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        config = {"configurable": {"thread_id": thread_id}}
        initial: CortanaState = {
            "user_id": user_id,
            "thread_id": thread_id,
            "user_message": user_message,
            "proposal_input": proposal_input,
        }
        return self.graph.invoke(initial, config)

    def resume(
        self,
        *,
        thread_id: str,
        approved: bool,
    ) -> dict[str, Any]:
        config = {"configurable": {"thread_id": thread_id}}
        return self.graph.invoke(Command(resume={"approved": approved}), config)

    def simulate(
        self,
        *,
        user_id: str,
        user_message: str,
        proposal_input: dict[str, Any],
        approved: bool,
        thread_id: str | None = None,
    ) -> dict[str, Any]:
        tid = thread_id or f"sim-{user_id}"
        first = self.run_turn(
            user_id=user_id,
            thread_id=tid,
            user_message=user_message,
            proposal_input=proposal_input,
        )
        if first.get("__interrupt__"):
            second = self.resume(thread_id=tid, approved=approved)
            return {**first, **second}
        return first
