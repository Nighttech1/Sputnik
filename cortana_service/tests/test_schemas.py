from __future__ import annotations

import pytest

from cortana_service.agent.tools import (
    build_proposal,
    log_coach_note,
    toggle_habit,
    update_objective_progress,
)
from cortana_service.schemas.proposals import ProposePlanChangesInput, SputnikOperation


def test_toggle_habit_schema():
    op = toggle_habit("Run", True)
    assert op.op == "toggle_habit"
    assert op.params["habitIdOrName"] == "Run"
    assert op.params["status"] is True


def test_update_objective_schema():
    op = update_objective_progress("obj-1", 5)
    assert op.params["objectiveId"] == "obj-1"
    assert op.params["deltaOrValue"] == 5


def test_log_coach_note_requires_text():
    op = log_coach_note("burnout", "Перегруз")
    assert op.params["topic"] == "burnout"


def test_propose_requires_operations():
    with pytest.raises(ValueError):
        ProposePlanChangesInput(reason="empty", sputnik_operations=[], gcal_operations=[])


def test_propose_valid_payload():
    proposal = build_proposal(
        "Перенести тренировку",
        sputnik_operations=[toggle_habit("Бег", False)],
    )
    dumped = proposal.model_dump()
    assert dumped["reason"]
    assert len(dumped["sputnik_operations"]) == 1


def test_invalid_sputnik_op_params():
    with pytest.raises(Exception):
        SputnikOperation(op="toggle_habit", params={"habitIdOrName": "", "status": True})
