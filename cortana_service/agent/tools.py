"""Sputnik operation builders — packaged into propose_plan_changes only."""

from __future__ import annotations

from cortana_service.schemas.proposals import (
    LogCoachNoteParams,
    ProposePlanChangesInput,
    SputnikOperation,
    ToggleHabitParams,
    UpdateObjectiveParams,
)


def toggle_habit(habit_id_or_name: str, status: bool) -> SputnikOperation:
    params = ToggleHabitParams(habitIdOrName=habit_id_or_name, status=status)
    return SputnikOperation(op="toggle_habit", params=params.model_dump())


def update_objective_progress(objective_id: str, delta_or_value: float | int) -> SputnikOperation:
    params = UpdateObjectiveParams(objectiveId=objective_id, deltaOrValue=delta_or_value)
    return SputnikOperation(op="update_objective_progress", params=params.model_dump())


def log_coach_note(topic: str, insight_text: str, user_id: str | None = None) -> SputnikOperation:
    params = LogCoachNoteParams(topic=topic, insightText=insight_text, userId=user_id)
    return SputnikOperation(op="log_coach_note", params=params.model_dump())


def build_proposal(
    reason: str,
    *,
    sputnik_operations: list[SputnikOperation] | None = None,
    gcal_operations: list | None = None,
    action_id: str | None = None,
) -> ProposePlanChangesInput:
    return ProposePlanChangesInput(
        reason=reason,
        sputnik_operations=sputnik_operations or [],
        gcal_operations=gcal_operations or [],
        action_id=action_id,
    )


TOOL_DESCRIPTIONS = {
    "propose_plan_changes": (
        "Сформировать черновик изменений (HITL). Не мутирует БД напрямую — только pending proposal."
    ),
    "apply_pending_proposal": (
        "Применить одобренный proposal. Вызывать только после явного approve пользователя."
    ),
    "calendar_list": "Прочитать события внутреннего календаря (calendar_events) за диапазон.",
    "calendar_move": "Перенести событие внутреннего календаря (event_id, start, end ISO) — только через HITL.",
    "calendar_delete": "Удалить событие внутреннего календаря по event_id — только через HITL.",
}
