"""C-124 internal calendar tool schemas."""

from __future__ import annotations

import pytest

from cortana_service.agent.calendar_tools import (
    calendar_delete,
    calendar_list,
    calendar_move,
    format_calendar_diff,
)
from cortana_service.agent.tools import build_proposal
from cortana_service.schemas.proposals import SputnikOperation


def test_calendar_move_schema():
    op = calendar_move("cev-1", "2026-09-15T12:00:00", "2026-09-15T13:00:00")
    assert op.op == "calendar_move"
    assert op.params["event_id"] == "cev-1"
    assert op.params["start"].startswith("2026-09-15")


def test_calendar_delete_schema():
    op = calendar_delete("cev-2")
    assert op.op == "calendar_delete"
    assert op.params["event_id"] == "cev-2"


def test_calendar_list_schema():
    op = calendar_list(time_min="2026-09-15T00:00:00", time_max="2026-09-22T00:00:00")
    assert op.op == "calendar_list"


def test_calendar_move_requires_fields():
    with pytest.raises(Exception):
        SputnikOperation(op="calendar_move", params={"event_id": "x"})


def test_propose_calendar_only():
    proposal = build_proposal(
        "Перенос внутренней записи",
        sputnik_operations=[
            calendar_move("cev-1", "2026-09-15T14:00:00", "2026-09-15T15:00:00")
        ],
    )
    assert len(proposal.sputnik_operations) == 1
    assert proposal.sputnik_operations[0].op == "calendar_move"


def test_format_calendar_diff():
    text = format_calendar_diff(
        [calendar_delete("abc"), calendar_move("x", "a", "b")]
    )
    assert "Удалить" in text
    assert "Перенести" in text
