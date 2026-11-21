from copy import deepcopy
from datetime import datetime, timedelta
from unittest import TestCase

from cortana_service.bot.schedule_checklist import event_key, load_schedule, render_schedule, set_completion
from cortana_service.clients.sputnik_api import SputnikApiError
from cortana_service.services.human_voice import MSK


class Calendar:
    def __init__(self, day):
        self.revision = 4
        self.writes = []
        self.events = [
            {"id": "one", "title": "Лендлорд", "start": f"{day}T13:00:00+03:00",
             "end": f"{day}T14:00:00+03:00", "sphereId": "work", "status": "not_started"},
            {"id": "two", "title": "Вернатун", "start": f"{day}T18:00:00+03:00",
             "end": f"{day}T19:00:00+03:00", "status": "done"},
        ]

    def get_context(self):
        return {"calendar_events": deepcopy(self.events), "objectives": [{"id": "work", "name": "Работа"}]}

    def _request(self, method, path, **kwargs):
        if method == "GET":
            return {"calendar_events": deepcopy(self.events), "syncRevision": self.revision,
                    "sectionVersions": {"calendar_events": f"v{self.revision}"}}
        body = kwargs["json"]
        self.writes.append(body)
        if len(self.writes) == 1:
            self.revision += 1
            self.events[1]["title"] = "Вернатун — правка с сайта"
            raise SputnikApiError("Conflict", status_code=409)
        self.events = deepcopy(body["calendar_events"])
        self.revision += 1
        return {"success": True}


class ScheduleChecklistTests(TestCase):
    def test_render_complete_repeat_and_undo(self):
        day = datetime.now(MSK).date()
        api = Calendar(day)
        text, keyboard = render_schedule(load_schedule(api), brief=True)
        self.assertIn("Готово 1 из 2", text)
        self.assertNotIn("Лендлорд", text)
        self.assertNotIn("Вернатун", text)
        self.assertIn("☐ 13:00–14:00 — Лендлорд · Работа", keyboard.inline_keyboard[0][0].text)
        self.assertIn("✅ 18:00–19:00 — Вернатун", keyboard.inline_keyboard[1][0].text)
        first = keyboard.inline_keyboard[0][0]
        self.assertLessEqual(len(first.callback_data.encode()), 64)
        set_completion(api, event_key("one"), day, True)
        self.assertEqual(api.writes[-1]["baseRevision"], 5)
        self.assertEqual(api.writes[-1]["baseSectionVersions"], {"calendar_events": "v5"})
        self.assertEqual(set(api.writes[-1]), {"calendar_events", "baseRevision", "baseSectionVersions"})
        self.assertIn("правка с сайта", api.events[1]["title"])
        set_completion(api, event_key("one"), day, True)
        self.assertEqual(len(api.writes), 2)
        set_completion(api, event_key("one"), day, False)
        self.assertEqual(api.events[0]["status"], "not_started")

    def test_expired_day_cannot_write(self):
        yesterday = datetime.now(MSK).date() - timedelta(days=1)
        api = Calendar(yesterday)
        with self.assertRaises(ValueError):
            set_completion(api, event_key("one"), yesterday, True)
        self.assertFalse(api.writes)

    def test_schedule_only_uses_current_day_and_brief_can_show_weekly_tasks(self):
        day = datetime.now(MSK).date()
        api = Calendar(day)
        api.events.append({"id": "tomorrow", "title": "Чужая дата",
                           "start": f"{day + timedelta(days=1)}T10:00:00+03:00"})
        plan = load_schedule(api)
        plan.task_rows = [{
            "sphere_id": "s", "goal_id": "g", "week_id": "w", "id": "t",
            "sphere": "Работа", "goal": "Цель", "text": "Без даты", "done": "0",
        }]
        text, keyboard = render_schedule(plan)
        self.assertIn("Готово 1 из 2", text)
        self.assertEqual(len(keyboard.inline_keyboard), 2)
        self.assertNotIn("Без даты", text)
        self.assertNotIn("Чужая дата", str(keyboard))
        _, brief = render_schedule(plan, brief=True)
        self.assertIn("Без даты", brief.inline_keyboard[-1][0].text)

        plan.slots.clear()
        text, keyboard = render_schedule(plan)
        self.assertIn("На сегодня в календаре ничего нет", text)
        self.assertIsNone(keyboard)
