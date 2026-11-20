"""C-125: intent prefers internal calendar_events for move/delete."""

from __future__ import annotations

from cortana_service.services.intent import advice_text, build_proposal_from_message


def _ctx_with_internal():
    return {
        "calendar_events": [
            {
                "id": "cev-run",
                "kind": "habit",
                "title": "Утренняя пробежка",
                "start": "2026-09-15T08:00:00+03:00",
                "end": "2026-09-15T09:00:00+03:00",
            }
        ],
        "gcal_events": [
            {
                "id": "gcal-1",
                "summary": "Утренняя пробежка",
                "start": {"dateTime": "2026-09-15T08:00:00+03:00"},
            }
        ],
    }


def test_reschedule_prefers_internal_calendar():
    proposal = build_proposal_from_message(
        "перенеси утреннюю пробежку на 19:00",
        _ctx_with_internal(),
    )
    assert proposal is not None
    assert proposal.sputnik_operations
    assert proposal.sputnik_operations[0].op == "calendar_move"
    assert proposal.sputnik_operations[0].params["event_id"] == "cev-run"
    assert not proposal.gcal_operations


def test_delete_prefers_internal_calendar():
    proposal = build_proposal_from_message(
        "удали утреннюю пробежку из календаря",
        _ctx_with_internal(),
    )
    assert proposal is not None
    assert proposal.sputnik_operations[0].op == "calendar_delete"
    assert proposal.sputnik_operations[0].params["event_id"] == "cev-run"


def test_advice_lists_internal():
    text = advice_text("что у меня в календаре", _ctx_with_internal())
    assert text is not None
    assert "пробежка" in text.lower() or "Пробежка" in text or "пробеж" in text.lower()
