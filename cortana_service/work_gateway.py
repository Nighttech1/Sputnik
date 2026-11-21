"""Private gateway for Work's calendar and Objectives commands."""

from __future__ import annotations

import hmac
import json
import os
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

import httpx

from cortana_service.clients.sputnik_api import SputnikApiClient, SputnikApiError

SECTIONS = {"spheres", "calendar_events"}
MAX_REQUEST = 8 * 1024 * 1024


class WorkGateway(BaseHTTPRequestHandler):
    """Serve through a TLS reverse proxy. The origin runs on loopback."""

    def log_message(self, *_args) -> None:
        pass

    def send_json(self, status, data) -> None:
        payload = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def route(self) -> None:
        token = self.headers.get("x-api-password", "").encode()
        if not hmac.compare_digest(token, self.server.token):
            self.send_json(HTTPStatus.UNAUTHORIZED, {"error": "WORK_AUTH_REQUIRED"})
            return
        path = urlsplit(self.path).path
        api = self.server.api
        try:
            if self.command == "GET" and path == "/api/cortana/context":
                context = api.get_context()
                self.send_json(200, {"context": {
                    "objectives": context.get("objectives") or [],
                    "calendar_events": context.get("calendar_events") or [],
                }})
            elif self.command == "GET" and path == "/api/sync":
                dump = api._request("GET", "/api/sync")
                versions = dump.get("sectionVersions") or {}
                self.send_json(200, {
                    "syncRevision": dump.get("syncRevision"),
                    "sectionVersions": {key: versions[key] for key in SECTIONS if key in versions},
                    **{key: dump.get(key) or [] for key in SECTIONS},
                })
            elif self.command == "PUT" and path == "/api/sync":
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= MAX_REQUEST:
                    self.send_json(413, {"error": "INVALID_REQUEST_SIZE"})
                    return
                body = json.loads(self.rfile.read(length))
                if not valid_change(body):
                    self.send_json(400, {"error": "INVALID_PLAN_CHANGE"})
                    return
                result = api._request("PUT", "/api/sync", json=body)
                self.send_json(200, {"success": result.get("success") is True})
            else:
                self.send_json(404, {"error": "WORK_ROUTE_NOT_FOUND"})
        except SputnikApiError as exc:
            status = 409 if exc.status_code == 409 else 502
            self.send_json(status, {"error": "SPUTNIK_BACKEND_REJECTED"})
        except httpx.HTTPError:
            self.send_json(502, {"error": "SPUTNIK_BACKEND_UNAVAILABLE"})
        except (ValueError, TypeError):
            self.send_json(400, {"error": "INVALID_REQUEST"})

    do_GET = route
    do_PUT = route


def valid_change(body) -> bool:
    if not isinstance(body, dict):
        return False
    sections = set(body) & SECTIONS
    versions = body.get("baseSectionVersions")
    revision = body.get("baseRevision")
    if (
        len(sections) != 1 or set(body) != sections | {"baseSectionVersions", "baseRevision"}
        or not isinstance(versions, dict) or set(versions) != sections
        or type(revision) is not int or revision < 0
    ):
        return False
    (section,) = sections
    return isinstance(body[section], list) and isinstance(versions[section], str)


def main() -> None:
    token = os.getenv("CORTANA_WORK_API_TOKEN", "")
    backend = os.getenv("SPUTNIK_INTERNAL_API_URL") or os.getenv("SPUTNIK_API_URL") or "http://127.0.0.1:3000"
    if len(token) < 32 or any(ch.isspace() for ch in token):
        raise SystemExit("Configure a private Work token of at least 32 characters.")
    if urlsplit(backend).hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise SystemExit("SPUTNIK_INTERNAL_API_URL must use loopback.")
    with ThreadingHTTPServer(("127.0.0.1", 9187), WorkGateway) as server:
        server.token = token.encode()
        server.api = SputnikApiClient(backend, timeout=12)
        server.serve_forever()


if __name__ == "__main__":
    main()
