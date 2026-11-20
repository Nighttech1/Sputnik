from __future__ import annotations

from cortana_service.services.event_resolve import resolve_event
from cortana_service.services.intent import (
    advice_text,
    build_proposal_from_message,
    classify_intent,
    extract_time_iso,
    wants_habit_help,
    wants_reschedule,
)


def test_coach_question_does_not_dump_calendar():
    from cortana_service.services.intent import advice_text, is_coach_question

    msg = (
        "нее я цели семьи хочу оставить но понимаю что у меня не будет времени "
        "если буду выполнять цели из других сфер, поскажи как можно их поправить"
    )
    assert is_coach_question(msg)
    assert classify_intent(msg) != "advise"
    assert advice_text(msg, {"gcal_events": [{"summary": "Gym", "start": {"dateTime": "2026-09-08T21:30:00+03:00"}}]}) is None
    from cortana_service.services.context_router import route_context

    routed = route_context(msg, {"objectives": [{"id": "family", "name": "Семья"}]})
    assert "temporal" not in routed.entities
    assert routed.mode == "coach"


def test_explicit_schedule_still_advises():
    assert classify_intent("что у меня сегодня в календаре") == "advise"


def test_wants_habit_help():
    assert wants_habit_help("Не успел тренировку")
    assert not wants_habit_help("привет")


def test_wants_reschedule():
    assert wants_reschedule("Перенеси встречу на 18:00")


def test_extract_time():
    result = extract_time_iso("перенеси на 18:30")
    assert result is not None
    start, end = result
    assert "18:30" in start or "18:30:00" in start


def test_build_habit_proposal():
    proposal = build_proposal_from_message(
        "устал, не сделал тренировку",
        {"biometrics": [{"name": "Run", "completed": False}]},
    )
    assert proposal is not None
    assert proposal.sputnik_operations


def test_build_gcal_proposal_requires_title_match():
    proposal = build_proposal_from_message(
        "перенеси тренировку на 18:00",
        {"gcal_events": [{"id": "evt-1", "summary": "Тренировка зал"}]},
    )
    assert proposal is not None
    assert proposal.gcal_operations
    assert proposal.gcal_operations[0].params["event_id"] == "evt-1"


def test_no_blind_first_event():
    proposal = build_proposal_from_message(
        "перенеси йогу на 18:00",
        {"gcal_events": [{"id": "evt-1", "summary": "Встреча с боссом"}]},
    )
    assert proposal is None


def test_create_english_lesson_natural():
    proposal = build_proposal_from_message(
        "добавь сегодня на 23-00 занятие по английскому на полчаса",
        {"gcal_events": []},
    )
    assert proposal is not None
    op = proposal.gcal_operations[0]
    assert op.op == "gcal_create_event"
    assert "23:00" in op.params["start_iso"]
    assert "23:30" in op.params["end_iso"]
    assert "английск" in op.params["title"].lower()


def test_create_two_hour_meetup_with_friend():
    proposal = build_proposal_from_message(
        "поставь мне на завтра в 21-00 встречу с подругой на 2 часа",
        {"gcal_events": []},
    )
    assert proposal is not None
    op = proposal.gcal_operations[0]
    assert op.op == "gcal_create_event"
    assert "21:00" in op.params["start_iso"]
    assert "23:00" in op.params["end_iso"]
    title = op.params["title"].lower()
    assert "подруг" in title
    assert "мне на" not in title


def test_human_brief_has_clock_not_iso():
    from cortana_service.services.brief import build_schedule
    from unittest.mock import MagicMock

    api = MagicMock()
    api.list_gcal_events.return_value = [
        {"summary": "Meet", "start": {"dateTime": "2026-09-03T10:15:00+03:00"}, "end": {"dateTime": "2026-09-03T11:00:00+03:00"}}
    ]
    text = build_schedule(api)
    assert "10:15" in text
    assert "2026-09-03T10:15:00" not in text


def test_delete_proposal():
    proposal = build_proposal_from_message(
        "удали тренировку",
        {"gcal_events": [{"id": "evt-2", "summary": "Утренняя тренировка"}]},
    )
    assert proposal is not None
    assert proposal.gcal_operations[0].op == "gcal_delete_event"


def test_resolve_event():
    ev = resolve_event(
        "трениров",
        [{"id": "a", "summary": "Тренировка"}, {"id": "b", "summary": "Созвон"}],
    )
    assert ev and ev["id"] == "a"


def test_bulk_delete_after_time():
    events = [
        {
            "id": "a",
            "summary": "Evening",
            "start": {"dateTime": "2026-09-03T22:00:00+03:00"},
        },
        {
            "id": "b",
            "summary": "Morning",
            "start": {"dateTime": "2026-09-03T10:00:00+03:00"},
        },
    ]
    # force "today" by using real today - skip if date mismatch; use monkeypatch via after parse
    from datetime import datetime, timezone, timedelta
    from cortana_service.services import intent as intent_mod

    tz = timezone(timedelta(hours=3))
    today = datetime.now(tz).date()
    events[0]["start"]["dateTime"] = f"{today.isoformat()}T22:00:00+03:00"
    events[1]["start"]["dateTime"] = f"{today.isoformat()}T10:00:00+03:00"
    proposal = intent_mod.build_proposal_from_message(
        "удали на сегодня все события из календаря после 21-00",
        {"gcal_events": events},
    )
    assert proposal is not None
    assert len(proposal.gcal_operations) == 1
    assert proposal.gcal_operations[0].params["event_id"] == "a"
