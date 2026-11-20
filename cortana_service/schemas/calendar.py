"""Internal Sputnik calendar ops (sync key calendar_events) — distinct from gcal_*."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class CalendarListParams(BaseModel):
    time_min: str | None = None
    time_max: str | None = None


class CalendarMoveParams(BaseModel):
    event_id: str = Field(..., min_length=1)
    start: str = Field(..., min_length=1, description="ISO start")
    end: str = Field(..., min_length=1, description="ISO end")


class CalendarDeleteParams(BaseModel):
    event_id: str = Field(..., min_length=1)


class CalendarOperation(BaseModel):
    """Typed op for internal calendar; packaged as sputnik_operations in proposals."""

    op: Literal["calendar_list", "calendar_move", "calendar_delete"]
    params: dict[str, Any] = Field(default_factory=dict)

    @field_validator("params")
    @classmethod
    def validate_params(cls, value: dict[str, Any], info) -> dict[str, Any]:
        op = info.data.get("op")
        if op == "calendar_list":
            CalendarListParams.model_validate(value)
        elif op == "calendar_move":
            CalendarMoveParams.model_validate(value)
        elif op == "calendar_delete":
            CalendarDeleteParams.model_validate(value)
        return value

    def is_mutating(self) -> bool:
        return self.op in ("calendar_move", "calendar_delete")
