"""Read and append dated notes in a sphere using the same revisions as the web UI."""
from datetime import date, datetime
import re

from cortana_service.clients.sputnik_api import SputnikApiError
from cortana_service.services.human_voice import MSK


def _day(value):
    if value is None:
        return None
    try:
        day = date.fromisoformat(value).isoformat()
        if day == value:
            return day
    except ValueError:
        pass
    raise ValueError("Укажи дату в формате ГГГГ-ММ-ДД.")


def _sphere(dump, selector):
    spheres = dump["spheres"]
    exact = [s for s in spheres if s["id"] == selector]
    if not exact:
        exact = [s for s in spheres if s.get("name", "").casefold() == selector.strip().casefold()]
    if len(exact) != 1:
        raise ValueError("Укажи точное название или ID одной сферы.")
    return exact[0]


def _entries(sphere):
    rows = sphere.get("tacticalLog", [])
    if not isinstance(rows, list):
        raise ValueError("Не удалось прочитать формат журнала.")
    return rows


def read_log(api, selector, day=None):
    day = _day(day)
    dump = api._request("GET", "/api/sync")
    sphere = _sphere(dump, selector)
    entries = sorted((row for row in _entries(sphere) if day is None or row["date"] == day),
                     key=lambda row: (row["date"], row["createdAt"], row["id"]), reverse=True)
    legacy = dump.get("settings", {}).get("planning", {}).get(f"sputnik.tactical.{sphere['id']}", "")
    return {"sphereId": sphere["id"], "sphere": sphere["name"], "entries": entries,
            "undated": legacy if day is None and isinstance(legacy, str) else ""}


def append_note(api, selector, text, request_id, day=None, *, now=None):
    now = (now or datetime.now(MSK)).astimezone(MSK)
    requested_day = _day(day)
    text = text.strip()
    if not text or len(text) > 8000:
        raise ValueError("Для записи нужен текст длиной от 1 до 8000 символов.")
    entry = {"id": request_id, "date": requested_day or now.date().isoformat(),
             "createdAt": now.isoformat(), "text": text, "author": "cortana"}
    for _ in range(4):
        dump = api._request("GET", "/api/sync")
        sphere = _sphere(dump, selector)
        selector = sphere["id"]
        rows = _entries(sphere)
        existing = next((row for row in rows if row.get("id") == request_id), None)
        if existing:
            if existing["text"] != text or existing["author"] != "cortana" or (
                    requested_day and requested_day != existing["date"]):
                raise ValueError("Такая запись уже существует с другим содержимым.")
            return {"status": "saved-and-read-back", "sphereId": selector,
                    "sphere": sphere["name"], "entry": existing}
        sphere["tacticalLog"] = [*rows, entry]
        try:
            receipt = api._request("PUT", "/api/sync", json={
                "spheres": dump["spheres"], "baseRevision": dump["syncRevision"],
                "baseSectionVersions": {"spheres": dump["sectionVersions"]["spheres"]},
            })
        except SputnikApiError as error:
            if error.status_code == 409 and error.code == "SYNC_STALE":
                continue
            raise
        if receipt.get("success") is not True:
            raise ValueError("Сервер не подтвердил запись в журнал.")
        current = _sphere(api._request("GET", "/api/sync"), selector)
        if entry in _entries(current):
            return {"status": "saved-and-read-back", "sphereId": selector,
                    "sphere": current["name"], "entry": entry}
        raise ValueError("Запись изменилась во время проверки. Перечитай журнал.")
    raise ValueError("Сфера сейчас обновляется. Попробуй записать мысль ещё раз.")


_JOURNAL = r"(?:журнал|tactical\s+log|тактический\s+(?:журнал|лог))"
_COMMAND = re.compile(
    rf"^(?:(?:кортана|картана)[,\s]+)?(?:(?P<add>запиши|добавь)(?:\s+(?:мысль|идею|запись))?\s+в|"
    rf"(?P<read>покажи|открой|прочитай))\s+{_JOURNAL}(?:\s+сферы)?(?:\s+|$)(?P<body>.*)$",
    re.I | re.S,
)


def journal_command(text):
    match = _COMMAND.fullmatch(text.strip())
    return (bool(match["add"]), match["body"].strip()) if match else None


def telegram_reply(api, command, request_id, *, now=None):
    add, body = command
    dump = api._request("GET", "/api/sync")
    # Longest exact sphere name wins even when dictation omits the colon.
    body = body.lstrip('«"“')
    for sphere in sorted(dump["spheres"], key=lambda s: len(s["name"]), reverse=True):
        match = re.match(re.escape(sphere["name"]) + r'(?=$|[\s:,.!?»"”–—-])', body, re.I)
        if match:
            break
    else:
        names = ", ".join(s["name"] for s in dump["spheres"])
        return f"Какую сферу ты имел в виду? В Спутнике есть {names}."
    sphere = _sphere(dump, match[0])
    tail = body[match.end():].lstrip('»"”').strip()
    if add:
        note = tail.lstrip(":,–—- ").strip()
        saved = append_note(api, sphere["id"], note, request_id, now=now)
        return f"Записала в журнал «{saved['sphere']}» за {date.fromisoformat(saved['entry']['date']):%d.%m.%Y}."
    day = tail.rstrip(".!?").strip().removeprefix("за ").strip() or None
    result = read_log(api, sphere["id"], day)
    rows = result["entries"]
    lines = [f"Журнал «{sphere['name']}»"]
    for row in rows[:10]:
        lines.append(f"{date.fromisoformat(row['date']):%d.%m.%Y} · {row['text']}")
    if result["undated"]:
        lines.extend(["Без даты", result["undated"]])
    if len(rows) > 10:
        lines.append("Показала последние десять. Чтобы открыть конкретный день, добавь «за ГГГГ-ММ-ДД».")
    return "\n\n".join(lines) if len(lines) > 1 else f"В журнале «{sphere['name']}» пока нет записей за выбранный период."
