"""Tests for C-112 / C-113 / C-114 settings, briefs gate, schedule batch, voice routing."""

from __future__ import annotations

import pytest

from cortana_service.bot.routing import should_edit_pending
from cortana_service.services.brief_scheduler import briefs_are_enabled
from cortana_service.services.intent import (
    build_proposal_from_message,
    classify_intent,
    parse_schedule_slots,
    wants_custom_schedule,
)
from cortana_service.services.session_store import PendingHitl
from cortana_service.services import user_settings as us
from cortana_service.services.user_settings import (
    mask_calendar_id,
    parse_calendar_id,
)


@pytest.fixture()
def settings_tmp(tmp_path, monkeypatch):
    path = tmp_path / "user_settings.json"
    monkeypatch.setattr(us, "settings_path", lambda: path)
    monkeypatch.delenv("CORTANA_GCAL_CALENDAR_ID", raising=False)
    monkeypatch.delenv("GCAL_CALENDAR_ID", raising=False)
    return path


def test_parse_calendar_id_from_src_url():
    url = (
        "https://calendar.google.com/calendar/embed?"
        "src=abc123%40group.calendar.google.com&ctz=Europe%2FMoscow"
    )
    assert parse_calendar_id(url) == "abc123@group.calendar.google.com"


def test_parse_calendar_id_from_cid_url():
    url = "https://calendar.google.com/calendar/u/0/r?cid=testcal%40gmail.com"
    assert parse_calendar_id(url) == "testcal@gmail.com"


def test_parse_calendar_id_raw():
    assert parse_calendar_id("  my-cal@group.calendar.google.com  ") == (
        "my-cal@group.calendar.google.com"
    )


def test_parse_calendar_id_rejects_empty():
    assert parse_calendar_id("") is None
    assert parse_calendar_id("просто текст без id") is None


def test_mask_calendar_id():
    masked = mask_calendar_id("abcdefghijklmnop@group.calendar.google.com")
    assert "…" in masked
    assert masked.startswith("abcd")


def test_settings_roundtrip(settings_tmp):
    us.set_gcal_calendar_id("cal-xyz@group.calendar.google.com")
    us.set_briefs_enabled(False)
    data = us.load_settings()
    assert data["gcal_calendar_id"] == "cal-xyz@group.calendar.google.com"
    assert data["briefs_enabled"] is False
    assert us.get_briefs_enabled() is False
    us.set_briefs_enabled(True)
    assert us.get_briefs_enabled() is True


def test_briefs_are_enabled_gate(settings_tmp, monkeypatch):
    us.set_briefs_enabled(False)
    assert briefs_are_enabled() is False
    us.set_briefs_enabled(True)
    assert briefs_are_enabled() is True


def test_gcal_tools_inject_calendar_id(settings_tmp):
    from cortana_service.agent.gcal_tools import gcal_create_event, gcal_list_events

    us.set_gcal_calendar_id("injected@group.calendar.google.com")
    op = gcal_create_event("X", "2026-09-13T10:00:00+03:00", "2026-09-13T11:00:00+03:00")
    assert op.params["calendar_id"] == "injected@group.calendar.google.com"
    listed = gcal_list_events(time_min="a", time_max="b")
    assert listed.params["calendar_id"] == "injected@group.calendar.google.com"


def test_voice_routing_awaiting_correction():
    pending = PendingHitl(
        thread_id="t1",
        proposal_id="p1",
        proposal_card={},
        awaiting_correction=True,
    )
    assert should_edit_pending(pending, "перенеси на 19:00") is True
    assert should_edit_pending(pending, "ок") is True  # correction mode always
    assert should_edit_pending(None, "перенеси на 19:00") is False


def test_voice_routing_keywords_with_pending():
    pending = PendingHitl(thread_id="t1", proposal_id="p1", proposal_card={})
    assert should_edit_pending(pending, "создай созвон") is True
    assert should_edit_pending(pending, "привет") is False


def test_schedule_batch_intent():
    assert wants_custom_schedule(
        "собери мне расписание: тренировка 10:00, английский 14:00, созвон 18:00"
    )
    assert classify_intent(
        "собери мне расписание: тренировка 10:00, английский 14:00"
    ) == "schedule_batch"


def test_parse_schedule_slots_comma():
    slots = parse_schedule_slots(
        "собери расписание: тренировка 10:00, английский 14:00, созвон 18:00"
    )
    assert len(slots) >= 3
    titles = [s[0].lower() for s in slots]
    assert any("тренир" in t for t in titles)
    assert any("английск" in t for t in titles)


def test_build_batch_proposal():
    proposal = build_proposal_from_message(
        "собери мне расписание: йога 09:00, созвон 15:30",
        {"gcal_events": []},
    )
    assert proposal is not None
    assert len(proposal.gcal_operations) >= 2
    assert all(op.op == "gcal_create_event" for op in proposal.gcal_operations)


def test_menu_calendar_and_briefs():
    from cortana_service.bot.keyboards import match_menu_action, MENU_CALENDAR, MENU_BRIEFS_PAUSE

    assert match_menu_action(MENU_CALENDAR) == "calendar"
    assert match_menu_action(MENU_BRIEFS_PAUSE) == "briefs_toggle"
    assert match_menu_action("▶️ Брифы вкл") == "briefs_toggle"
