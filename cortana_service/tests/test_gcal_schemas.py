from __future__ import annotations

import pytest

from cortana_service.agent.gcal_tools import (
    format_gcal_diff,
    gcal_create_event,
    gcal_delete_event,
    gcal_patch_event,
)
from cortana_service.schemas.gcal import GcalOperation
from cortana_service.schemas.proposals import ProposePlanChangesInput


def test_gcal_create_valid():
    op = gcal_create_event("Встреча", "2026-09-02T18:00:00+03:00", "2026-09-02T19:00:00+03:00")
    assert op.op == "gcal_create_event"
    assert op.is_mutating()


def test_gcal_patch_requires_field():
    with pytest.raises(ValueError):
        GcalOperation(op="gcal_patch_event", params={"event_id": "evt-1"})


def test_gcal_patch_valid():
    op = gcal_patch_event("evt-1", start_iso="2026-09-02T18:00:00+03:00")
    assert op.params["event_id"] == "evt-1"


def test_propose_with_gcal_only():
    proposal = ProposePlanChangesInput(
        reason="Перенести встречу",
        gcal_operations=[gcal_patch_event("evt-1", start_iso="2026-09-02T18:00:00+03:00")],
        sputnik_operations=[],
    )
    assert len(proposal.gcal_operations) == 1


def test_format_gcal_diff():
    text = format_gcal_diff(
        [gcal_patch_event("abc", start_iso="2026-09-02T18:00:00+03:00")]
    )
    assert "abc" in text


def test_gcal_delete():
    op = gcal_delete_event("evt-del")
    assert op.is_mutating()
