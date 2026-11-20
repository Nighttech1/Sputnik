"""Persist LangGraph checkpointer (SQLite) — C-22."""

from __future__ import annotations

import logging
import os
import sqlite3
from pathlib import Path

from langgraph.checkpoint.memory import InMemorySaver

logger = logging.getLogger(__name__)


def build_checkpointer():
    """Prefer SqliteSaver; fall back to InMemory if unavailable."""
    path = os.environ.get(
        "CORTANA_CHECKPOINT_DB",
        str(Path(__file__).resolve().parents[1] / "data" / "checkpoints.sqlite"),
    )
    try:
        from langgraph.checkpoint.sqlite import SqliteSaver

        Path(path).parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(path, check_same_thread=False)
        saver = SqliteSaver(conn)
        saver.setup()
        logger.info("LangGraph checkpointer: sqlite %s", path)
        return saver
    except Exception as exc:
        logger.warning("SqliteSaver unavailable (%s) — InMemorySaver", exc)
        return InMemorySaver()
