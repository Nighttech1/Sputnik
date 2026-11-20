"""HITL text/voice routing helpers (C-112)."""

from __future__ import annotations

from typing import Any


def should_edit_pending(pending: Any, text: str) -> bool:
    """
    Route STT/text to handle_text_edit when awaiting ✏️ correction
    or when edit-like keywords appear with an open pending proposal.
    """
    if not pending:
        return False
    if getattr(pending, "awaiting_correction", False):
        return True
    low = (text or "").lower()
    return any(w in low for w in ("18:", "19:", "перенес", "на ", "час", "создай", "удали"))
