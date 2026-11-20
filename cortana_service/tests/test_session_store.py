from cortana_service.services.session_store import PendingHitl, SessionStore


def test_session_pending_roundtrip():
    store = SessionStore()
    store.set_pending(
        "42",
        PendingHitl(thread_id="tg-42", proposal_id="p1", proposal_card={}),
    )
    assert store.get_pending_by_chat("42").proposal_id == "p1"
    assert store.get_pending_by_proposal("p1").thread_id == "tg-42"
    store.clear_pending("42", "p1")
    assert store.get_pending_by_chat("42") is None


def test_awaiting_schedule_constraints():
    store = SessionStore()
    store.begin_schedule_constraints("7")
    assert store.is_awaiting_schedule_constraints("7")
    store.clear_schedule_constraints("7")
    assert not store.is_awaiting_schedule_constraints("7")


def test_awaiting_schedule_review():
    store = SessionStore()
    store.begin_schedule_review("7")
    assert store.is_awaiting_schedule_review("7")
    assert not store.is_awaiting_schedule_constraints("7")
    store.clear_schedule_review("7")
    assert not store.is_awaiting_schedule_review("7")
