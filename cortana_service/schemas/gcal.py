from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class GcalListParams(BaseModel):
    time_min: str | None = None
    time_max: str | None = None
    calendar_id: str | None = None


class GcalCreateParams(BaseModel):
    title: str = Field(..., min_length=1)
    start_iso: str = Field(..., min_length=1)
    end_iso: str = Field(..., min_length=1)
    description: str | None = None
    calendar_id: str | None = None


class GcalPatchParams(BaseModel):
    event_id: str = Field(..., min_length=1)
    start_iso: str | None = None
    end_iso: str | None = None
    title: str | None = None
    calendar_id: str | None = None

    @field_validator("start_iso", "end_iso", "title")
    @classmethod
    def require_patch_field(cls, value: str | None, info) -> str | None:
        return value


class GcalDeleteParams(BaseModel):
    event_id: str = Field(..., min_length=1)
    calendar_id: str | None = None


class GcalOperation(BaseModel):
    op: Literal[
        "gcal_list_events",
        "gcal_create_event",
        "gcal_patch_event",
        "gcal_delete_event",
    ]
    params: dict[str, Any] = Field(default_factory=dict)

    @field_validator("params")
    @classmethod
    def validate_params(cls, value: dict[str, Any], info) -> dict[str, Any]:
        op = info.data.get("op")
        if op == "gcal_list_events":
            GcalListParams.model_validate(value)
        elif op == "gcal_create_event":
            GcalCreateParams.model_validate(value)
        elif op == "gcal_patch_event":
            validated = GcalPatchParams.model_validate(value)
            if not any([validated.start_iso, validated.end_iso, validated.title]):
                raise ValueError("gcal_patch_event requires start_iso, end_iso, or title")
        elif op == "gcal_delete_event":
            GcalDeleteParams.model_validate(value)
        return value

    def is_mutating(self) -> bool:
        return self.op in ("gcal_create_event", "gcal_patch_event", "gcal_delete_event")
