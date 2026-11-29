"""Execute authenticated repository mail under the unprivileged Sputnik service account."""
import fcntl
import hashlib
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlsplit

from cortana_service.clients.sputnik_api import SputnikApiClient, SputnikApiError
from cortana_service.services.day_plan import read_day_plan
from cortana_service.services.human_voice import MSK
from cortana_service.services.tactical_log import append_note, read_log
from cortana_service.weekly_plan import (
    calendar_plan, rename_titles, reschedule_tasks, save_plan, short_title, snapshot, title_audit, window,
)
from cortana_service.work_envelope import identity, seal, unseal
from cortana_service.work_plan import OPERATIONS, apply_operation, catalog

STATE = Path("/var/lib/sputnik/cortana/work-mail")
PROBE_TITLE = "Проверка подключения Work"
PROBE_START = "2099-01-01T03:00:00+03:00"
PROBE_END = "2099-01-01T03:01:00+03:00"


def client():
    config = {}
    path = Path("/opt/sputnik/cortana_service/.env")
    if path.exists():
        for line in path.read_text().splitlines():
            key, sep, value = line.strip().partition("=")
            if sep and key in {"SPUTNIK_INTERNAL_API_URL", "SPUTNIK_API_URL", "SPUTNIK_API_PASSWORD"}:
                config[key] = value.strip().strip("\"'")
    url = config.get("SPUTNIK_INTERNAL_API_URL") or config.get("SPUTNIK_API_URL") or "http://127.0.0.1:3000"
    if urlsplit(url).hostname not in {"localhost", "::1", "127.0.0.1"}:
        raise ValueError("Work needs a loopback Sputnik API.")
    return SputnikApiClient(url, api_password=config.get("SPUTNIK_API_PASSWORD", ""), timeout=12)


def save_section(api, dump, section):
    result = api._request("PUT", "/api/sync", json={
        section: dump[section], "baseRevision": dump["syncRevision"],
        "baseSectionVersions": {section: dump["sectionVersions"][section]},
    })
    if result.get("success") is not True:
        raise ValueError("Сервер не подтвердил сохранение.")


def execute(api, command, fields, request_id):
    now = datetime.now(MSK)
    if command == "tactical-log" and len(fields) in (1, 2):
        return read_log(api, *fields)
    if command == "add-tactical-note" and len(fields) in (2, 3):
        return append_note(api, fields[0], fields[1], request_id, fields[2] if len(fields) == 3 else None)
    if command == "backup-status" and not fields:
        result = subprocess.run(
            ["systemctl", "show", "sputnik-daily-backup.timer", "-p", "UnitFileState",
             "-p", "ActiveState", "-p", "NextElapseUSecRealtime"],
            check=True, capture_output=True, text=True, timeout=8,
        )
        timer = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
        path = Path("/var/lib/sputnik-daily-backup/status.json")
        return {"timer": timer, "snapshot": json.loads(path.read_text()) if path.is_file() else None}
    if command == "week-plan" and len(fields) == 2:
        lower, upper = window(*fields)
        return snapshot(api._request("GET", "/api/sync"), lower, upper)
    if command == "apply-week-plan" and len(fields) == 1:
        return save_plan(api, json.loads(fields[0]))
    if command == "review-day" and len(fields) == 1:
        return save_plan(api, json.loads(fields[0]), review=True)
    if command == "adjust-day-plan" and len(fields) == 1:
        return save_plan(api, json.loads(fields[0]), adjust=True)
    if command == "task-title-audit" and len(fields) == 1:
        return title_audit(api._request("GET", "/api/sync"), date.fromisoformat(fields[0]))
    if command == "rename-task-titles" and len(fields) == 1:
        return rename_titles(api, json.loads(fields[0]))
    if command == "calendar-plan" and len(fields) == 1:
        return calendar_plan(api._request("GET", "/api/sync"), date.fromisoformat(fields[0]))
    if command == "reschedule-tasks" and len(fields) == 1:
        return reschedule_tasks(api, json.loads(fields[0]))
    if command in ("day", "next", "events"):
        if len(fields) > (0 if command == "next" else 1):
            raise ValueError("Уточни дату запроса.")
        day = date.fromisoformat(fields[0]) if fields else now.date()
        plan = read_day_plan(api, day, include_google=False)
        if plan.unavailable:
            raise ValueError("Не удалось прочитать план.")
        if command == "day":
            return plan.brief(include_undated=False)
        if command == "next":
            return plan.next_step(now)
        return [{"id": item.event_id, "title": item.title, "start": item.start.isoformat(),
                 "end": item.end.isoformat() if item.end else None} for item in plan.slots]
    if command == "catalog" and len(fields) <= 1:
        month = date.fromisoformat(fields[0] + "-01") if fields else now.date()
        return catalog(api.get_context()["objectives"], month.year, month.strftime("%Y-%m"))
    probe = command == "connection-test" and not fields
    if probe:
        command, fields = "add-event", [PROBE_TITLE, PROBE_START, PROBE_END]
    if command not in OPERATIONS or len(fields) != len(OPERATIONS[command]):
        raise ValueError("Неизвестная операция или неверное число параметров.")
    if command == "add-task":
        short_title(fields[-1])
    dump = api._request("GET", "/api/sync")
    section, summary = apply_operation(dump, command, fields, request_id)
    save_section(api, dump, section)
    actual = api._request("GET", "/api/sync")
    if probe:
        match = [x for x in actual[section] if x.get("id") == request_id and x.get("title") == PROBE_TITLE
                 and x.get("start") == PROBE_START and x.get("end") == PROBE_END]
        if len(match) != 1:
            raise ValueError("Тестовая запись не подтверждена повторным чтением.")
        actual[section].remove(match[0])
        save_section(api, actual, section)
        if any(x.get("id") == request_id for x in api._request("GET", "/api/sync")[section]):
            raise ValueError("Не удалось проверить очистку тестовой записи.")
        return "Запись, повторное чтение и удаление служебного события подтверждены."
    if actual[section] != dump[section]:
        raise ValueError("Версия раздела изменилась после записи. Перечитай объект перед повтором.")
    return {"status": "saved-and-read-back", "operation": command, "summary": summary}


def process(state, encoded):
    key, cert = identity(state)
    req = unseal(key, cert, encoded)
    rid = str(uuid.UUID(req["id"]))
    if rid != req["id"] or not isinstance(req["reply_cert"], str) or len(req["reply_cert"]) > 8192:
        raise ValueError("Invalid request identity")
    with tempfile.TemporaryDirectory(dir=state) as folder, sqlite3.connect(state / "receipts.db") as db:
        recipient = Path(folder) / "reply.pem"
        recipient.write_text(req["reply_cert"])
        fingerprint = hashlib.sha256(encoded.encode()).hexdigest()
        db.execute("CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, hash TEXT, result TEXT, created INTEGER)")
        db.execute("DELETE FROM receipts WHERE created < ?", (int(time.time()) - 7 * 86400,))
        row = db.execute("SELECT hash,result FROM receipts WHERE id=?", (rid,)).fetchone()
        if row:
            if row[0] != fingerprint:
                raise ValueError("Request ID collision")
            if row[1]:
                return row[1]
            return seal(recipient, {"id": rid, "ok": False, "error": "Операция прервалась. Сначала перечитай запись."})
        if type(req["expires"]) != int or not time.time() < req["expires"] <= time.time() + 1200:
            return seal(recipient, {"id": rid, "ok": False, "error": "Истёк срок запроса."})
        # Validate the encryption destination before a mutation can run.
        seal(recipient, {"id": rid})
        db.execute("INSERT INTO receipts VALUES (?,?,NULL,?)", (rid, fingerprint, int(time.time())))
        db.commit()
        try:
            fields = req.get("fields", [])
            limit = 24_000 if req.get("command") in {"apply-week-plan", "rename-task-titles", "reschedule-tasks", "review-day", "adjust-day-plan"} else 500
            if req.get("command") == "add-tactical-note":
                limit = 8000
            if not isinstance(fields, list) or not all(isinstance(s, str) and len(s) <= limit for s in fields):
                raise ValueError("Неверные параметры.")
            result = execute(client(), req["command"], fields, rid)
            response = {"ok": True, "result": result}
        except SputnikApiError as exc:
            response = {"ok": False, "error": f"Ошибка API ({exc.status_code}). Перечитай данные перед повтором."}
        except ValueError as exc:
            response = {"ok": False, "error": str(exc)}
        except Exception as exc:
            response = {"ok": False, "error": f"Не удалось подтвердить результат ({type(exc).__name__})."}
        encrypted = seal(recipient, dict(id=rid, **response))
        db.execute("UPDATE receipts SET result=? WHERE id=?", (encrypted, rid))
        return encrypted


def main():
    os.umask(0o077)
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (STATE / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if sys.argv[1:] == ["public-key"]:
            print(identity(STATE)[1].read_text(), end="")
        elif sys.argv[1:] == ["receive"]:
            data = sys.stdin.read(60001).strip()
            if len(data) > 60000:
                raise ValueError("Request too large")
            print(process(STATE, data))
        else:
            sys.exit(2)


if __name__ == "__main__":
    main()
