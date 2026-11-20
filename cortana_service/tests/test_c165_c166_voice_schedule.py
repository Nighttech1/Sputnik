"""C-165 / C-166 guards."""

from __future__ import annotations

from cortana_service.agent.llm_coach import DEFAULT_COACH_TEMP, DEFAULT_MODEL, _coach_temperature
from cortana_service.agent.prompts import SYSTEM_PROMPT
from cortana_service.bot.keyboards import MENU_FORM_SCHEDULE, main_menu_keyboard
from cortana_service.services.schedule_from_tasks import (
    WORK_END_HOUR,
    WORK_END_MINUTE,
    enrich_schedule_constraints,
    pack_tasks_into_slots,
)
from cortana_service.services.session_store import SessionStore
from datetime import datetime, timezone, timedelta


def test_default_model_is_gpt4o():
    assert "gpt-4o" in DEFAULT_MODEL
    assert "mini" not in DEFAULT_MODEL


def test_coach_temp_warmer():
    assert DEFAULT_COACH_TEMP >= 0.7
    assert _coach_temperature() >= 0.7


def test_voice_rules_in_system_prompt():
    assert "варьируй" in SYSTEM_PROMPT.lower() or "Живость" in SYSTEM_PROMPT
    assert "не скрипт" in SYSTEM_PROMPT.lower() or "не копируй" in SYSTEM_PROMPT.lower()


def test_form_schedule_button_alone_on_row():
    kb = main_menu_keyboard(briefs_enabled=True)
    rows = kb.keyboard
    alone = [row for row in rows if len(row) == 1 and row[0].text == MENU_FORM_SCHEDULE]
    assert alone, "FORM_SCHEDULE must sit alone (centered row)"


def test_enrich_includes_portrait_dialog_protocol():
    text = enrich_schedule_constraints(
        "занят с 12 до 14",
        dialog_recent="Алик: устал от вечернего кода\nКортана: береги вечер",
        portrait_text="Люблю ясность, не люблю хаос слотов",
    )
    assert "18:30" in text
    assert "ясность" in text
    assert "вечернего кода" in text
    assert "Ограничения Алика" in text


def test_pack_respects_1830_cutoff():
    MSK = timezone(timedelta(hours=3))
    now = datetime(2026, 10, 5, 10, 0, tzinfo=MSK)
    tasks = [{"week": "W1", "text": f"task-{i}", "done": "0"} for i in range(8)]
    slots = pack_tasks_into_slots(tasks, "без ограничений", now=now, duration_minutes=60)
    assert slots
    for _title, start, end in slots:
        # end should not go past 18:30 MSK
        end_dt = datetime.fromisoformat(end)
        assert end_dt.hour * 60 + end_dt.minute <= WORK_END_HOUR * 60 + WORK_END_MINUTE


def test_dialog_history_roundtrip():
    s = SessionStore()
    s.remember_dialog_turn(1, user_text="привет")
    s.remember_dialog_turn(1, assistant_text="на связи")
    recent = s.dialog_recent_text(1)
    assert "Алик: привет" in recent
    assert "Кортана: на связи" in recent
