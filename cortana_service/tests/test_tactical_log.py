import unittest
from copy import deepcopy
from datetime import datetime, timezone

from cortana_service.clients.sputnik_api import SputnikApiError
from cortana_service.services.tactical_log import journal_command, telegram_reply
from cortana_service.work_mail import execute


class JournalAPI:
    def __init__(self):
        self.dump = {
            "spheres": [{"id": "s", "name": "Работа", "months": {"2026-11": {}}},
                       {"id": "f", "name": "Работа дома", "months": {}}],
            "syncRevision": 100, "sectionVersions": {"spheres": "v100"},
            "settings": {"planning": {"sputnik.tactical.s": "Старая мысль"}},
        }
        self.writes = 0
        self.fail_once = False

    def _request(self, method, path, json=None):
        assert path == "/api/sync"
        if method == "GET":
            return deepcopy(self.dump)
        assert method == "PUT"
        assert set(json) == {"baseRevision", "baseSectionVersions", "spheres"}
        assert json["baseRevision"] == self.dump["syncRevision"]
        assert json["baseSectionVersions"] == self.dump["sectionVersions"]
        self.dump["syncRevision"] += 1
        self.dump["sectionVersions"]["spheres"] = f"v{self.dump['syncRevision']}"
        if self.fail_once:
            self.fail_once = False
            self.dump["spheres"][0]["tacticalLog"] = [{"id": "parallel", "author": "alik",
                "text": "С телефона", "date": "2026-11-29", "createdAt": "2026-11-29T13:05:00+03:00"}]
            raise SputnikApiError("stale", 409, "SYNC_STALE")
        self.writes += 1
        self.dump["spheres"] = deepcopy(json["spheres"])
        return {"success": True}


class TacticalLogTest(unittest.TestCase):
    def test_work_retries_stale_preserves_neighbor_and_replays_once(self):
        api = JournalAPI()
        api.fail_once = True
        args = ["s", "Идея из разговора", "2026-11-28"]
        saved = execute(api, "add-tactical-note", args, "request-1")
        self.assertEqual(saved["status"], "saved-and-read-back")
        self.assertEqual(execute(api, "add-tactical-note", args, "request-1"), saved)
        result = execute(api, "tactical-log", ["s"], "read")
        self.assertEqual(result["undated"], "Старая мысль")
        self.assertEqual([e["id"] for e in result["entries"]], ["parallel", "request-1"])
        self.assertEqual(execute(api, "tactical-log", ["s", args[2]], "read")["entries"], [saved["entry"]])
        self.assertEqual(saved["entry"]["author"], "cortana")
        self.assertEqual(api.writes, 1)
        self.assertEqual(api.dump["spheres"][0]["months"], {"2026-11": {}})
        self.assertNotIn("tacticalLog", api.dump["spheres"][1])
        with self.assertRaises(ValueError):
            execute(api, "add-tactical-note", ["s", "другая мысль"], "request-1")
        with self.assertRaises(ValueError):
            execute(api, "add-tactical-note", ["s", "мысль", "2026-02-30"], "request-2")
        self.assertEqual(api.writes, 1)

    def test_telegram_text_and_voice_with_multilingual_names_and_moscow_date(self):
        api = JournalAPI()
        now = datetime(2026, 11, 29, 22, 13, tzinfo=timezone.utc)
        text = "Кортана, запиши мысль в журнал сферы «Работа дома»: Проверить гипотезу"
        response = telegram_reply(api, journal_command(text), "tg-123-1", now=now)
        self.assertIn("30.11.2026", response)
        self.assertIn("Работа дома", response)
        self.assertEqual(telegram_reply(api, journal_command(text), "tg-123-1", now=now), response)
        cmd = journal_command("Прочитай тактический журнал сферы Работа дома за 2026-11-30.")
        self.assertIn("Проверить гипотезу", telegram_reply(api, cmd, "read"))
        cmd = journal_command("Картана запиши в журнал сферы работа дома Идея без двоеточия.")
        telegram_reply(api, cmd, "tg-123-2", now=now)
        self.assertEqual(api.dump["spheres"][1]["tacticalLog"][1]["text"], "Идея без двоеточия.")
        self.assertNotIn("tacticalLog", api.dump["spheres"][0])
        wrong = journal_command("Запиши в журнал сферы Работающая: Другой проект")
        self.assertIn("Какую сферу", telegram_reply(api, wrong, "tg-123-3", now=now))
        self.assertIsNone(journal_command("Думаю запиши в журнал Работа"))
        self.assertEqual(api.writes, 2)


if __name__ == "__main__":
    unittest.main()
