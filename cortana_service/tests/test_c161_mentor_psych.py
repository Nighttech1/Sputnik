"""C-161: mentor/psychologist persona + psych portrait inject."""

from __future__ import annotations

from pathlib import Path

from cortana_service.agent.prompts import SYSTEM_PROMPT
from cortana_service.services.intent import is_coach_question
from cortana_service.services.psych_portrait import (
    extract_portrait_payload,
    format_portrait_card,
    load_portrait,
    portrait_prompt_block,
    save_portrait,
    wants_begin_portrait_upload,
    wants_show_portrait,
)
from cortana_service.services.retrieval_turn import build_user_prompt, system_for_turn


def test_system_prompt_triple_role():
    assert "боевая подруга" in SYSTEM_PROMPT.lower() or "Боевая подруга" in SYSTEM_PROMPT
    assert "Наставник" in SYSTEM_PROMPT or "наставник" in SYSTEM_PROMPT
    assert "психолог" in SYSTEM_PROMPT.lower()
    assert "клинический" in SYSTEM_PROMPT.lower()
    assert "Алик" in SYSTEM_PROMPT
    assert "мужском роде" in SYSTEM_PROMPT


def test_portrait_roundtrip(tmp_path: Path):
    path = tmp_path / "psych_portrait.json"
    save_portrait("Люблю глубину и ясность. Выгораю от хаоса слотов.", path=path)
    data = load_portrait(path=path)
    assert "глубин" in data["text"]
    assert data["userName"] == "Алик"
    assert data["updatedAt"]
    block = portrait_prompt_block(data)
    assert "PSYCH_PORTRAIT" in block
    assert "глубин" in block


def test_portrait_inject_into_prompts(tmp_path: Path, monkeypatch):
    path = tmp_path / "psych_portrait.json"
    save_portrait("Склонен к перфекционизму, нужен мягкий темп.", path=path)
    monkeypatch.setattr(
        "cortana_service.services.psych_portrait.PORTRAIT_PATH",
        path,
    )
    sys_p = system_for_turn()
    assert "PSYCH_PORTRAIT" in sys_p
    assert "перфекционизм" in sys_p
    user_p = build_user_prompt("мне тяжело с целями", "FILTERED_CONTEXT:\n(пусто)")
    assert "PSYCH_PORTRAIT" in user_p
    assert "РЕЖИМ НАСТАВНИКА" in user_p


def test_coach_keywords_feelings():
    assert is_coach_question("Мне тревожно из‑за целей")
    assert is_coach_question("Чувствую выгорание")
    assert is_coach_question("Как лучше расставить приоритет")


def test_portrait_nlp_helpers():
    assert extract_portrait_payload("загрузи портрет: я интроверт") == "я интроверт"
    assert wants_show_portrait("покажи мой портрет")
    assert wants_begin_portrait_upload("загрузить портрет")
    card = format_portrait_card({"version": 1, "userName": "Алик", "text": "", "updatedAt": ""})
    assert "пуст" in card.lower()
