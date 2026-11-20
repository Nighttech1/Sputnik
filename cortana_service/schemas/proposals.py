from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class ToggleHabitParams(BaseModel):
    habitIdOrName: str = Field(..., min_length=1)
    status: bool


class UpdateObjectiveParams(BaseModel):
    objectiveId: str = Field(..., min_length=1)
    deltaOrValue: float | int


class LogCoachNoteParams(BaseModel):
    topic: str = Field(..., min_length=1)
    insightText: str = Field(..., min_length=1)
    userId: str | None = None


class SputnikOperation(BaseModel):
    op: Literal[
        "toggle_habit",
        "update_objective_progress",
        "log_coach_note",
        "calendar_list",
        "calendar_move",
        "calendar_delete",
    ]
    params: dict[str, Any]

    @field_validator("params")
    @classmethod
    def validate_params(cls, value: dict[str, Any], info) -> dict[str, Any]:
        op = info.data.get("op")
        if op == "toggle_habit":
            ToggleHabitParams.model_validate(value)
        elif op == "update_objective_progress":
            UpdateObjectiveParams.model_validate(value)
        elif op == "log_coach_note":
            LogCoachNoteParams.model_validate(value)
        elif op in ("calendar_list", "calendar_move", "calendar_delete"):
            from cortana_service.schemas.calendar import CalendarOperation

            CalendarOperation(op=op, params=value)
        return value


from cortana_service.schemas.gcal import GcalOperation


class ProposePlanChangesInput(BaseModel):
    reason: str = Field(..., min_length=1)
    gcal_operations: list[GcalOperation] = Field(default_factory=list)
    sputnik_operations: list[SputnikOperation] = Field(default_factory=list)
    action_id: str | None = None

    @field_validator("sputnik_operations")
    @classmethod
    def require_at_least_one_op(
        cls, value: list[SputnikOperation], info
    ) -> list[SputnikOperation]:
        gcal = info.data.get("gcal_operations") or []
        if not value and not gcal:
            raise ValueError("propose_plan_changes requires at least one operation")
        return value


class ProposalCard(BaseModel):
    proposal_id: str
    reason: str
    status: str
    gcal_operations: list[dict[str, Any]] = Field(default_factory=list)
    sputnik_operations: list[dict[str, Any]] = Field(default_factory=list)

    @classmethod
    def from_api(cls, proposal: dict[str, Any]) -> ProposalCard:
        payload = proposal.get("payload") or {}
        return cls(
            proposal_id=proposal["id"],
            reason=proposal.get("reason") or "",
            status=proposal.get("status") or "pending",
            gcal_operations=payload.get("gcalOperations") or [],
            sputnik_operations=payload.get("sputnikOperations") or [],
        )


class HitlDecision(BaseModel):
    approved: bool
    action_id: str | None = None
