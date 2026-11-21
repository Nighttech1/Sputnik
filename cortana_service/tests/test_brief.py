from datetime import datetime, timezone, timedelta

from unittest.mock import MagicMock



from cortana_service.bot.keyboards import MENU_BRIEF, match_menu_action

from cortana_service.services.brief import (

    build_brief,

    build_prompt_card,

    build_schedule,

    build_sputnik_day_brief,

    extract_month_goals,

)





def test_match_menu_action():

    assert match_menu_action(MENU_BRIEF) == "brief"

    assert match_menu_action("📅 Расписание") == "schedule"

    assert match_menu_action("промт") == "prompt"

    assert match_menu_action("привет") is None





def test_extract_month_goals():

    goals = extract_month_goals(

        [

            {

                "name": "Работа",

                "months": {

                    "2026-09": {

                        "goals": [

                            {"text": "Агент HBU", "progress": 10},

                            {"text": ""},

                        ]

                    }

                },

            }

        ],

        "2026-09",

    )

    assert len(goals) == 1

    assert goals[0]["sphere"] == "Работа"

    assert "HBU" in goals[0]["text"]





def test_build_schedule_human_clock():

    api = MagicMock()

    api.list_gcal_events.return_value = [

        {

            "summary": "Meet",

            "start": {"dateTime": "2026-09-03T10:15:00+03:00"},

            "end": {"dateTime": "2026-09-03T11:00:00+03:00"},

        }

    ]

    text = build_schedule(api)

    assert "Расписание" in text

    assert "10:15" in text

    assert "Meet" in text

    assert "2026-09-03T10:15" not in text





def test_build_sputnik_day_brief_month_goals():

    month = datetime.now(timezone(timedelta(hours=3))).strftime("%Y-%m")

    day = datetime.now(timezone(timedelta(hours=3))).strftime("%Y-%m-%d")

    api = MagicMock()

    api.get_context.return_value = {

        "objectives": [

            {

                "name": "Работа",

                "months": {month: {"goals": [{"text": "Сделать MVP", "progress": 40}]}},

            }

        ],

        "biometrics": [

            {"name": "Бег", "completedDays": {day: True}},

            {"name": "Музыка", "completedDays": {}},

        ],

    }

    text = build_sputnik_day_brief(api)

    assert "Сделать MVP" in text

    assert "Работа" in text

    assert "Бег" in text





def test_c111_extract_week_day_tasks_and_brief():
    from cortana_service.services.brief import extract_week_day_tasks

    month = datetime.now(timezone(timedelta(hours=3))).strftime("%Y-%m")
    day = datetime.now(timezone(timedelta(hours=3))).strftime("%Y-%m-%d")
    objectives = [
        {
            "name": "Работа",
            "months": {
                month: {
                    "goals": [
                        {
                            "text": "Competitor Analysis",
                            "weeks": [
                                {
                                    "text": "Неделя 1",
                                    "days": [
                                        {"text": "Собрать топ-5 конкурентов", "done": True},
                                        {"text": "Сделать матрицу угроз", "done": False},
                                    ],
                                }
                            ],
                        }
                    ]
                }
            },
        }
    ]
    tasks = extract_week_day_tasks(objectives, month)
    assert any(t["text"] == "Сделать матрицу угроз" for t in tasks)
    assert any(t["done"] == "1" for t in tasks)

    api = MagicMock()
    api.get_context.return_value = {
        "objectives": objectives,
        "biometrics": [{"name": "Бег", "completedDays": {day: True}}],
    }
    text = build_sputnik_day_brief(api)
    assert "Сделать матрицу угроз" in text
    assert "Собрать топ-5 конкурентов" in text
    assert "дневной разбивки ещё нет" not in text.lower()


def test_build_prompt_card():

    text = build_prompt_card()

    assert "промт" in text.lower() or "Промт" in text

    assert "боевая подруга" in text.lower()





def test_build_brief_combined():
    now = datetime.now(timezone(timedelta(hours=3)))
    api = MagicMock()
    api.get_context.return_value = {
        "calendar_events": [{
            "kind": "task", "title": "Бег",
            "start": now.replace(hour=12).isoformat(), "end": now.replace(hour=13).isoformat(),
            "checklist": [{"text": "Собрать форму", "done": False}],
        }],
    }
    api.list_gcal_events.return_value = [
        {"summary": "Meet", "start": {"dateTime": now.replace(hour=10).isoformat()}}
    ]
    text = build_brief(api)
    assert text.index("Meet") < text.index("Задачи на день") < text.index("Бег")
    assert "Собрать форму" in text
