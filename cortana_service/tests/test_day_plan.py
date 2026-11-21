from datetime import date, datetime
from unittest.mock import MagicMock

from cortana_service.services.cortana_dialog import CortanaDialog
from cortana_service.services.day_plan import read_day_plan, requested_plan_day
from cortana_service.services.human_voice import MSK
from cortana_service.services.intent import build_proposal_from_message


def test_next_step_uses_calendar_and_reports_partial_failure():
    api = MagicMock()
    api.list_gcal_events.side_effect = RuntimeError("secret")
    api.get_context.return_value = {
        "calendar_events": [
            {"kind": "task", "title": "Проверить план", "start": "2026-11-21T11:00:00",
             "end": "2026-11-21T12:00:00", "checklist": [{"text": "Сверить сроки"}]},
            {"kind": "task", "title": "Закрытая задача", "start": "2026-11-21T10:00:00",
             "status": "done"},
        ],
    }
    now = datetime(2026, 11, 21, 9, tzinfo=MSK)
    plan = read_day_plan(api, now.date())
    reply = plan.next_step(now)
    assert "11:00–12:00 — Проверить план" in reply
    assert "Сверить сроки" in reply
    assert "Закрытая задача" not in reply
    assert "Google Calendar" in reply
    assert "secret" not in reply


def test_empty_calendar_does_not_promote_undated_task():
    api = MagicMock()
    api.list_gcal_events.return_value = []
    api.get_context.return_value = {
        "objectives": [{"months": {"2026-11": {"goals": [
            {"weeks": [{"days": [{"id": "task", "text": "План без даты"}]}]}
        ]}}}],
    }
    now = datetime(2026, 11, 21, 9, tzinfo=MSK)
    plan = read_day_plan(api, now.date())
    assert "порядок следующих шагов не задан" in plan.next_step(now)
    assert "Задачи из плана без даты" in plan.brief()


def test_voice_transcript_clarifies_day_and_stages_event():
    api = MagicMock()
    api.get_context.return_value = {}
    api.list_gcal_events.return_value = []
    dialog = CortanaDialog(api=api)
    dialog._run_proposal_hitl = MagicMock(return_value={"type": "proposal"})
    text = "Кортана, запиши приём у врача на 17:00"
    assert "На какой день" in dialog.handle_text(1, "tg-1", text)["text"]
    dialog._run_proposal_hitl.assert_not_called()
    assert dialog.handle_text(1, "tg-1", "2026-11-22")["type"] == "proposal"
    operation = dialog._run_proposal_hitl.call_args.args[3].gcal_operations[0]
    assert operation.params["title"] == "Приём у врача"
    assert operation.params["start_iso"] == "2026-11-22T17:00:00+03:00"
    api.apply_pending_proposal.assert_not_called()


def test_explicit_date_for_calendar_write_and_relative_plan_read():
    result = build_proposal_from_message(
        "Кортана, запиши приём у врача на 2026-11-22 в 17:00", {}
    )
    assert result.gcal_operations[0].params["start_iso"] == "2026-11-22T17:00:00+03:00"
    assert requested_plan_day("Покажи расписание на завтра", date(2026, 11, 21)) == date(2026, 11, 22)


def test_mixed_voice_delete_and_replan_asks_for_targets_without_coaching():
    api = MagicMock()
    dialog = CortanaDialog(api=api)
    dialog.sessions.begin_schedule_constraints(1)
    text = "Можешь удалить эти мокапные задачи? Мне нужно расписание на весь день, не только до 10 утра."
    reply = dialog.handle_text(1, "tg-1", text)
    assert "точные названия и дату" in reply["text"]
    assert "После подтверждения" in reply["text"]
    api.get_context.assert_not_called()


def test_full_day_calendar_request_matches_tomorrow():
    today = date(2026, 11, 21)
    assert requested_plan_day("Кортана, покажи расписание на завтра на весь день", today) == date(2026, 11, 22)
    assert requested_plan_day("Можешь удалить задачи сегодня, какие остались?", today) is None
