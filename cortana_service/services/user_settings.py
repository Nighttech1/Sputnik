"""Persistent Cortana bot settings (local JSON). C-113 / C-114."""

from __future__ import annotations

import json
import logging
import os
import re
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

logger = logging.getLogger(__name__)

_DEFAULTS: dict[str, Any] = {
    "gcal_calendar_id": None,
    "briefs_enabled": True,
}


def settings_path() -> Path:
    return Path(__file__).resolve().parents[1] / "data" / "user_settings.json"


def load_settings() -> dict[str, Any]:
    path = settings_path()
    data = dict(_DEFAULTS)
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                if "gcal_calendar_id" in raw:
                    cid = raw.get("gcal_calendar_id")
                    data["gcal_calendar_id"] = str(cid).strip() if cid else None
                if "briefs_enabled" in raw:
                    data["briefs_enabled"] = bool(raw.get("briefs_enabled"))
        except Exception:
            logger.exception("Failed to read user_settings.json — using defaults")
    # Env fallback when file has no calendar id
    if not data.get("gcal_calendar_id"):
        env_id = (
            os.environ.get("CORTANA_GCAL_CALENDAR_ID")
            or os.environ.get("GCAL_CALENDAR_ID")
            or ""
        ).strip()
        if env_id:
            data["gcal_calendar_id"] = env_id
    return data


def save_settings(patch: dict[str, Any]) -> dict[str, Any]:
    current = load_settings()
    # Don't persist env-only calendar unless explicitly set via patch
    if "gcal_calendar_id" in patch:
        cid = patch["gcal_calendar_id"]
        current["gcal_calendar_id"] = str(cid).strip() if cid else None
    if "briefs_enabled" in patch:
        current["briefs_enabled"] = bool(patch["briefs_enabled"])
    path = settings_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    to_write = {
        "gcal_calendar_id": current.get("gcal_calendar_id"),
        "briefs_enabled": bool(current.get("briefs_enabled", True)),
    }
    path.write_text(json.dumps(to_write, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return current


def get_gcal_calendar_id() -> str | None:
    cid = load_settings().get("gcal_calendar_id")
    return str(cid).strip() if cid else None


def set_gcal_calendar_id(calendar_id: str | None) -> dict[str, Any]:
    return save_settings({"gcal_calendar_id": calendar_id})


def get_briefs_enabled() -> bool:
    return bool(load_settings().get("briefs_enabled", True))


def set_briefs_enabled(enabled: bool) -> dict[str, Any]:
    return save_settings({"briefs_enabled": bool(enabled)})


def parse_calendar_id(raw: str) -> str | None:
    """Extract Google Calendar id from URL or raw id string."""
    text = (raw or "").strip().strip("`\"'")
    if not text:
        return None

    # Plain id / email-like calendar id
    if "://" not in text and "calendar.google" not in text.lower():
        candidate = text.split()[0].strip()
        if _looks_like_calendar_id(candidate):
            return candidate
        return None

    # Ensure parseable URL
    url = text if "://" in text else f"https://{text.lstrip('/')}"
    try:
        parsed = urlparse(url)
    except Exception:
        return None

    qs = parse_qs(parsed.query)
    for key in ("src", "cid", "calendarId", "calendar_id"):
        vals = qs.get(key) or []
        if vals:
            candidate = unquote(vals[0]).strip()
            if candidate:
                return candidate

    # Path forms: /calendar/embed/... sometimes embeds src in fragment
    frag = parse_qs(parsed.fragment)
    for key in ("src", "cid"):
        vals = frag.get(key) or []
        if vals:
            candidate = unquote(vals[0]).strip()
            if candidate:
                return candidate

    # Last resort: email-like token in the whole string
    m = re.search(
        r"([a-zA-Z0-9._%+\-]+@(?:group\.)?calendar\.google\.com)",
        unquote(text),
    )
    if m:
        return m.group(1)

    m2 = re.search(r"src=([^&\s#]+)", text, flags=re.I)
    if m2:
        return unquote(m2.group(1)).strip()

    return None


def _looks_like_calendar_id(value: str) -> bool:
    if not value or len(value) < 3:
        return False
    if "@" in value:
        return True
    # primary / hex-ish / alphanumeric with dots/dashes
    return bool(re.fullmatch(r"[A-Za-z0-9._\-]+", value))


def mask_calendar_id(calendar_id: str) -> str:
    """Mask middle of calendar id for TG confirmation."""
    cid = (calendar_id or "").strip()
    if not cid:
        return "(не задан)"
    if len(cid) <= 10:
        return cid[:2] + "…" + cid[-2:]
    return f"{cid[:4]}…{cid[-6:]}"
