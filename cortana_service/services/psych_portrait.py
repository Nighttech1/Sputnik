"""Persistent psych portrait for Cortana mentor mode (C-161)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
PORTRAIT_PATH = DATA_DIR / "psych_portrait.json"

_LOAD_PREFIXES = (
    "загрузи портрет:",
    "загрузи психпортрет:",
    "загрузи псих портрет:",
    "мой психпортрет:",
    "мой псих портрет:",
    "psych portrait:",
    "портрет:",
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def default_portrait() -> dict[str, Any]:
    return {
        "version": 1,
        "userName": "Алик",
        "text": "",
        "updatedAt": "",
    }


def load_portrait(path: Path | None = None) -> dict[str, Any]:
    p = path or PORTRAIT_PATH
    if not p.is_file():
        return default_portrait()
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return default_portrait()
    if not isinstance(raw, dict):
        return default_portrait()
    base = default_portrait()
    base["userName"] = str(raw.get("userName") or base["userName"]).strip() or "Алик"
    base["text"] = str(raw.get("text") or "").strip()
    base["updatedAt"] = str(raw.get("updatedAt") or "")
    base["version"] = int(raw.get("version") or 1)
    return base


def save_portrait(text: str, *, user_name: str = "Алик", path: Path | None = None) -> dict[str, Any]:
    p = path or PORTRAIT_PATH
    p.parent.mkdir(parents=True, exist_ok=True)
    cleaned = (text or "").strip()
    payload = {
        "version": 1,
        "userName": (user_name or "Алик").strip() or "Алик",
        "text": cleaned,
        "updatedAt": _now_iso(),
    }
    p.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return payload


def clear_portrait(path: Path | None = None) -> dict[str, Any]:
    return save_portrait("", path=path)


def portrait_prompt_block(portrait: dict[str, Any] | None = None) -> str:
    data = portrait if portrait is not None else load_portrait()
    text = (data.get("text") or "").strip()
    if not text:
        return ""
    name = (data.get("userName") or "Алик").strip()
    return (
        "### PSYCH_PORTRAIT\n"
        f"Пользователь: {name}\n"
        f"{text}\n"
        "Учитывай этот портрет в тоне, эмпатии и советах. "
        "Не цитируй его целиком, если Алик не просил показать портрет. "
        "Связывай состояние с целями и днём из FILTERED_CONTEXT, не выдумывай факты.\n"
    )


def extract_portrait_payload(message: str) -> str | None:
    """If message starts with a load-prefix, return the portrait body (may be empty)."""
    t = (message or "").strip()
    low = t.lower()
    for pref in _LOAD_PREFIXES:
        if low.startswith(pref):
            return t[len(pref) :].strip()
    return None


def wants_show_portrait(message: str) -> bool:
    t = (message or "").lower().strip()
    if t in ("/portrait", "/портрет", "портрет", "мой портрет", "психпортрет"):
        return True
    return any(
        p in t
        for p in (
            "покажи портрет",
            "покажи мой портрет",
            "какой у меня портрет",
            "что в портрете",
        )
    )


def wants_begin_portrait_upload(message: str) -> bool:
    t = (message or "").lower().strip()
    return t in (
        "загрузить портрет",
        "загрузи портрет",
        "обновить портрет",
        "новый портрет",
        "/portrait_set",
        "/портрет_загрузить",
    )


def format_portrait_card(portrait: dict[str, Any] | None = None) -> str:
    data = portrait if portrait is not None else load_portrait()
    text = (data.get("text") or "").strip()
    updated = (data.get("updatedAt") or "").strip()
    if not text:
        return (
            "Психпортрет пока пуст.\n\n"
            "Чтобы загрузить — нажми «🪞 Портрет» → «Загрузить», "
            "или напиши:\n"
            "`загрузи портрет: …твой текст…`\n\n"
            "Я буду учитывать его, когда говорим про ощущения, цели и день."
        )
    preview = text if len(text) <= 1200 else text[:1200] + "…"
    stamp = f"\n\nОбновлён: {updated}" if updated else ""
    return f"Твой психпортрет (я держу его в уме):\n\n{preview}{stamp}"


def looks_like_crisis(message: str) -> bool:
    t = (message or "").lower()
    return any(
        w in t
        for w in (
            "суицид",
            "убить себя",
            "не хочу жить",
            "покончить с собой",
            "самоубий",
        )
    )
