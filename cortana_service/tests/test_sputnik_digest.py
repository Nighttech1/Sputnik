"""C-29: Sputnik digest must expose goals + path to LLM prompts."""

from datetime import datetime, timezone, timedelta

from cortana_service.services.human_voice import human_coaching
from cortana_service.services.sputnik_digest import build_sputnik_digest, coaching_prompt_blocks


MSK = timezone(timedelta(hours=3))


def _sample_ctx():
    return {
        "objectives": [
            {
                "id": "work",
                "name": "Работа",
                "yearlyGoalsArray": {
                    "2026": [{"id": "yg-consult", "text": "Выйти на консалтинг-поток"}],
                },
                "months": {
                    "2026-09": {
                        "goals": [
                            {
                                "id": "g1",
                                "text": "Competitor Analysis",
                                "progress": 60,
                                "note": "SWOT top-3",
                                "yearlyGoalId": "yg-consult",
                                "weeks": [
                                    {
                                        "id": "w1",
                                        "text": "Неделя 1",
                                        "days": [
                                            {"id": "d1", "text": "Пн", "done": True},
                                            {"id": "d2", "text": "Вт", "done": False},
                                        ],
                                    }
                                ],
                            }
                        ]
                    }
                },
            }
        ],
        "biometrics": [{"id": "h1", "name": "Бег"}],
        "path": {
            "milestones": {
                "30": {
                    "spherePaths": {
                        "work": "Capitalization of experience and solid base.",
                        "finance": "Accumulate 140k/month.",
                    }
                }
            },
            "dreams": [{"text": "Свой дом"}],
        },
        "gcal_events": [],
    }


def test_digest_includes_month_goal_and_path():
    now = datetime(2026, 9, 3, 12, 0, tzinfo=MSK)
    text = build_sputnik_digest(_sample_ctx(), now=now)
    assert "Competitor Analysis" in text
    assert "Age 30" in text
    assert "Capitalization of experience" in text
    assert "Бег" in text
    assert "Выйти на консалтинг-поток" in text
    assert "yearly:yg-consult" in text
    assert "Неделя 1" in text
    assert "день: Пн [x]" in text
    assert "день: Вт [ ]" in text
    assert "годовых=" in text
    assert "месячных=" in text


def test_digest_includes_schema_hierarchy():
    now = datetime(2026, 9, 3, 12, 0, tzinfo=MSK)
    text = build_sputnik_digest(_sample_ctx(), now=now)
    assert "yearlyGoalId" in text or "годовая" in text
    assert "неделя" in text.lower() or "Неделя" in text


def test_human_fallback_answers_schema():
    reply = human_coaching("как устроены мои цели в спутнике?", _sample_ctx())
    assert "годов" in reply.lower() or "сфер" in reply.lower() or "иерарх" in reply.lower() or "Спутник" in reply



def test_coaching_prompt_includes_sputnik_block():
    _, user = coaching_prompt_blocks("какие цели по работе?", _sample_ctx())
    assert "SPUTNIK_CONTEXT" in user
    assert "Competitor Analysis" in user
    assert "какие цели по работе?" in user


def test_human_fallback_answers_goals():
    reply = human_coaching("какие у меня цели по работе на этот месяц?", _sample_ctx())
    assert "Competitor Analysis" in reply
    # speak_as_friend softens dumps; accept sphere/goal fact presence
    assert "Работа" in reply or "цел" in reply.lower() or "Спутник" in reply


def test_human_fallback_answers_path_age():
    reply = human_coaching("что у меня на age 30?", _sample_ctx())
    assert "140k" in reply or "Capitalization" in reply
