"""C-117/C-119: form schedule from Sputnik week/day tasks + full-month GCal review."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

from cortana_service.bot.keyboards import (
    MENU_FORM_SCHEDULE,
    main_menu_keyboard,
    match_menu_action,
)
from cortana_service.services.cortana_dialog import CortanaDialog
from cortana_service.services.schedule_from_tasks import (
    build_schedule_proposal_from_tasks,
    collect_schedule_tasks,
    format_task_event_title,
    month_horizon_days,
    pack_tasks_into_slots,
    parse_blocked_windows,
    schedule_review_message,
)
from cortana_service.services.session_store import SessionStore

MSK = timezone(timedelta(hours=3))


def test_menu_form_schedule_button():
    assert MENU_FORM_SCHEDULE == "🗓 Сформировать расписание"
    assert match_menu_action(MENU_FORM_SCHEDULE) == "form_schedule"
    assert match_menu_action("сформировать расписание") == "form_schedule"
    labels = [btn.text for row in main_menu_keyboard(True).keyboard for btn in row]
    assert MENU_FORM_SCHEDULE in labels


def test_event_title_format_em_dash():
    assert format_task_event_title("Неделя фокуса", "Созвон с командой") == (
        "Неделя фокуса — Созвон с командой"
    )
    assert "—" in format_task_event_title("W1", "Day A")
    assert format_task_event_title("", "Только день") == "Только день"


def test_awaiting_schedule_constraints_session():
    store = SessionStore()
    assert store.is_awaiting_schedule_constraints(99) is False
    store.begin_schedule_constraints(99)
    assert store.is_awaiting_schedule_constraints(99) is True
    store.clear_schedule_constraints(99)
    assert store.is_awaiting_schedule_constraints(99) is False


def test_awaiting_schedule_review_session():
    store = SessionStore()
    assert store.is_awaiting_schedule_review(5) is False
    store.begin_schedule_review(5)
    assert store.is_awaiting_schedule_review(5) is True
    assert store.is_awaiting_schedule_constraints(5) is False
    store.clear_schedule_review(5)
    assert store.is_awaiting_schedule_review(5) is False


def test_parse_blocked_windows_range():
    windows = parse_blocked_windows("занят с 12 до 15, нельзя в 19")
    mins = [(a // 60, b // 60) for a, b in windows]
    assert (12, 15) in mins
    assert any(a == 19 for a, _ in mins)


def test_pack_avoids_blocked_hour():
    tasks = [
        {"week": "Неделя A", "text": "Задача 1", "done": "0"},
        {"week": "Неделя A", "text": "Задача 2", "done": "0"},
    ]
    # Fixed morning so packing is deterministic
    now = datetime(2026, 9, 14, 8, 0, tzinfo=MSK)
    slots = pack_tasks_into_slots(
        tasks,
        "занят с 10 до 12",
        now=now,
        duration_minutes=60,
        work_start_hour=9,
        work_end_hour=20,
    )
    assert len(slots) == 2
    for title, start_iso, end_iso in slots:
        assert "—" in title
        start = datetime.fromisoformat(start_iso)
        # Must not overlap 10:00–12:00
        assert not (10 <= start.hour < 12)
        end = datetime.fromisoformat(end_iso)
        assert end > start


def test_month_horizon_covers_last_day_of_month():
    """C-119: horizon = today → last day of month inclusive (MSK)."""
    mid = datetime(2026, 9, 14, 8, 0, tzinfo=MSK)
    assert month_horizon_days(mid) == 17  # 14..30 inclusive

    last = datetime(2026, 9, 30, 10, 0, tzinfo=MSK)
    assert month_horizon_days(last) == 1
    one = pack_tasks_into_slots(
        [{"week": "W", "text": "Финиш", "done": "0"}],
        "",
        now=last,
    )
    assert len(one) == 1
    assert datetime.fromisoformat(one[0][1]).day == 30

    first = datetime(2026, 9, 1, 8, 0, tzinfo=MSK)
    assert month_horizon_days(first) == 30

    # Enough tasks to fill remaining workdays → last calendar day of month appears
    tasks = [{"week": f"W{i}", "text": f"T{i}", "done": "0"} for i in range(220)]
    slots = pack_tasks_into_slots(tasks, "без ограничений", now=mid)
    assert slots
    days = {datetime.fromisoformat(s[1]).day for s in slots}
    assert 30 in days
    assert all(datetime.fromisoformat(s[1]).month == 9 for s in slots)


def test_schedule_review_message_text():
    msg = schedule_review_message(12)
    assert "посмотри" in msg
    assert "Google Calendar" in msg
    assert "12 слотов" in msg
    assert "всё ок" in msg
    assert "✅" not in msg


def test_proposal_uses_real_task_titles():
    month = "2026-09"
    ctx = {
        "objectives": [
            {
                "name": "Работа",
                "months": {
                    month: {
                        "goals": [
                            {
                                "text": "Месячная цель",
                                "weeks": [
                                    {
                                        "text": "Спринт фокуса",
                                        "days": [
                                            {"text": "Написать ТЗ", "done": False},
                                            {"text": "Ревью кода", "done": False},
                                        ],
                                    }
                                ],
                            }
                        ]
                    }
                },
            }
        ]
    }
    now = datetime(2026, 9, 14, 8, 0, tzinfo=MSK)
    tasks = collect_schedule_tasks(ctx, now=now)
    assert len(tasks) >= 2
    proposal = build_schedule_proposal_from_tasks("без ограничений", ctx, now=now)
    assert proposal is not None
    titles = [op.params["title"] for op in proposal.gcal_operations]
    assert any("Спринт фокуса — Написать ТЗ" == t for t in titles)
    assert any("Спринт фокуса — Ревью кода" == t for t in titles)
    # Must not invent unrelated titles
    assert all("Спринт фокуса" in t or "Написать" in t or "Ревью" in t for t in titles)


def test_clarify_when_no_tasks():
    now = datetime(2026, 9, 14, 8, 0, tzinfo=MSK)
    proposal = build_schedule_proposal_from_tasks("ок", {"objectives": []}, now=now)
    assert proposal is None


def test_handle_schedule_auto_apply_review_message():
    """C-119: form-schedule auto-applies then returns «посмотри» coaching (no proposal type)."""
    sessions = SessionStore()
    dialog = CortanaDialog(api=MagicMock(), sessions=sessions)
    sessions.begin_schedule_constraints(1)

    proposal = MagicMock()
    proposal.gcal_operations = [MagicMock(), MagicMock(), MagicMock()]
    proposal.model_dump.return_value = {"gcal_operations": [{}, {}, {}]}

    interrupt = MagicMock()
    interrupt.value = {"proposal": {"proposal_id": "p-auto-1"}}

    with (
        patch(
            "cortana_service.services.cortana_dialog.build_schedule_proposal_from_tasks",
            return_value=proposal,
        ),
        patch.object(dialog, "_enriched_context", return_value={"objectives": []}),
        patch.object(
            dialog.runner,
            "run_turn",
            return_value={"__interrupt__": [interrupt], "proposal": {"id": "p-auto-1"}},
        ) as run_turn,
        patch.object(
            dialog.runner,
            "resume",
            return_value={"final_message": "Изменения применены.", "error": None},
        ) as resume,
    ):
        result = dialog.handle_schedule_from_tasks(1, "tg-1", "без ограничений")

    assert result["type"] == "coaching"
    assert "посмотри" in result["text"]
    assert "3 слотов" in result["text"]
    assert sessions.is_awaiting_schedule_review(1)
    run_turn.assert_called_once()
    resume.assert_called_once_with(thread_id=sessions.chat_thread(1), approved=True)


def test_handle_schedule_apply_fail_honest():
    sessions = SessionStore()
    dialog = CortanaDialog(api=MagicMock(), sessions=sessions)
    proposal = MagicMock()
    proposal.gcal_operations = [MagicMock()]
    proposal.model_dump.return_value = {}

    interrupt = MagicMock()
    interrupt.value = {"proposal": {"proposal_id": "p-fail"}}

    with (
        patch(
            "cortana_service.services.cortana_dialog.build_schedule_proposal_from_tasks",
            return_value=proposal,
        ),
        patch.object(dialog, "_enriched_context", return_value={}),
        patch.object(
            dialog.runner,
            "run_turn",
            return_value={"__interrupt__": [interrupt], "proposal": {"id": "p-fail"}},
        ),
        patch.object(
            dialog.runner,
            "resume",
            return_value={"error": "gcal 403"},
        ),
    ):
        result = dialog.handle_schedule_from_tasks(2, "tg-2", "ок")

    assert result["type"] == "coaching"
    assert "не смогла записать" in result["text"]
    assert "уже поставила" not in result["text"].lower()
    assert not sessions.is_awaiting_schedule_review(2)
