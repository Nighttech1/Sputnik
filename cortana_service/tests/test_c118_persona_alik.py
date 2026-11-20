"""C-118: user persona Алик (male); Cortana stays feminine."""

from __future__ import annotations

from cortana_service.agent.prompts import SYSTEM_PROMPT
from cortana_service.schemas.retrieval import ANTI_HALLUCINATION_BLOCK
from cortana_service.services.human_voice import USER_NAME, human_coaching


def test_system_prompt_alik_male_address():
    assert "Алик" in SYSTEM_PROMPT
    assert "мужчина" in SYSTEM_PROMPT
    low = SYSTEM_PROMPT.lower()
    assert "мужском роде" in low or "ты сделал" in low
    assert "женском роде" in low  # ban feminine address to user
    # Cortana remains feminine about herself
    assert "сделала" in SYSTEM_PROMPT


def test_retrieval_block_male_user():
    assert "Алику" in ANTI_HALLUCINATION_BLOCK or "Алик" in ANTI_HALLUCINATION_BLOCK
    assert "мужской род" in ANTI_HALLUCINATION_BLOCK


def test_human_voice_greets_alik_masculine():
    assert USER_NAME == "Алик"
    text = human_coaching("привет")
    assert "Алик" in text
    # Example template must not address Alik as feminine
    assert "встреча с подругой" not in text.lower()
