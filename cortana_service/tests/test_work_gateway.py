from datetime import date
from http.server import ThreadingHTTPServer
from threading import Thread
from unittest import TestCase

import httpx

from cortana_service.clients.sputnik_api import SputnikApiClient
from cortana_service.services.day_plan import read_day_plan
from cortana_service.work_gateway import WorkGateway
from cortana_service.work_plan import change


class Upstream:
    def __init__(self):
        self.events = []
        self.revision = 0

    def get_context(self):
        return {"objectives": [], "calendar_events": self.events, "settings": {"private": "excluded"}}

    def _request(self, method, path, **kwargs):
        if method == "GET":
            return {
                "syncRevision": self.revision,
                "sectionVersions": {"spheres": "a", "calendar_events": "b", "settings": "c"},
                "calendar_events": self.events,
                "spheres": [],
                "settings": {"private": "excluded"},
            }
        self.events = kwargs["json"]["calendar_events"]
        self.revision += 1
        return {"success": True}


class GatewayTests(TestCase):
    def test_auth_scope_and_confirmed_calendar_change(self):
        with ThreadingHTTPServer(("127.0.0.1", 0), WorkGateway) as server:
            server.token = b"local-test-credential"
            server.api = Upstream()
            worker = Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                base = f"http://127.0.0.1:{server.server_port}"
                with httpx.Client(base_url=base, trust_env=False) as client:
                    self.assertEqual(client.get("/api/cortana/context").status_code, 401)
                    self.assertEqual(client.get("/api/sync", headers={"x-api-password": "wrong"}).status_code, 401)
                    client.headers["x-api-password"] = server.token.decode()
                    self.assertEqual(client.get("/api/memory").status_code, 404)
                    self.assertEqual(client.put("/api/sync", json={"settings": {}}).status_code, 400)
                api = SputnikApiClient(base, api_password=server.token.decode())
                self.assertNotIn("settings", api.get_context())
                self.assertNotIn("settings", api._request("GET", "/api/sync"))
                fields = ["Проверка Work", "2026-11-21T17:00:00+03:00", "2026-11-21T18:00:00+03:00"]
                preview = change(api, "add-event", fields, None).rsplit(" ", 1)[-1]
                self.assertFalse(server.api.events)
                self.assertTrue(change(api, "add-event", fields, preview).startswith("Сохранено"))
                self.assertIn("Проверка Work", read_day_plan(api, date(2026, 11, 21), include_google=False).brief())
            finally:
                server.shutdown()
                worker.join()
