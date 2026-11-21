"""Private read-only MCP process for the personal Cortana chat."""

from __future__ import annotations

import logging
import os
import re
from datetime import date, datetime

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

from cortana_service.clients.sputnik_api import SputnikApiClient
from cortana_service.services.brief import extract_month_goals
from cortana_service.services.day_plan import read_day_plan
from cortana_service.services.human_voice import MSK

server = FastMCP("Спутник — личный план")
logger = logging.getLogger(__name__)


@server.tool(annotations=ToolAnnotations(readOnlyHint=True))
def sputnik_day_plan(day: date | None = None) -> str:
    """Read the schedule, tasks and checklists for an ISO date, defaulting to today in Moscow."""
    return read_day_plan(SputnikApiClient(), day or datetime.now(MSK).date()).brief()


@server.tool(annotations=ToolAnnotations(readOnlyHint=True))
def sputnik_next_step() -> str:
    """Read the actual next timed step for today in Moscow."""
    now = datetime.now(MSK)
    return read_day_plan(SputnikApiClient(), now.date()).next_step(now)


@server.tool(annotations=ToolAnnotations(readOnlyHint=True))
def sputnik_month_goals(month: str | None = None) -> str:
    """Read goal names, spheres and completion for a YYYY-MM month in Sputnik."""
    month = month or datetime.now(MSK).strftime("%Y-%m")
    if not re.fullmatch(r"[0-9]{4}-(?:0[1-9]|1[0-2])", month):
        return "Укажи месяц в формате ГГГГ-ММ."
    try:
        context = SputnikApiClient().get_context()
        goals = extract_month_goals(context.get("objectives") or [], month)
    except Exception as exc:
        logger.warning("Sputnik goals unavailable (%s)", type(exc).__name__)
        return "Не удалось прочитать цели из «Спутника»."
    if not goals:
        return f"В «Спутнике» нет целей на {month}."
    return "\n".join(
        f"• {goal['sphere']} — {goal['text']}" +
        (f" ({goal['progress']}%)" if goal["progress"] else "")
        for goal in goals
    )


if __name__ == "__main__":
    if not os.getenv("SPUTNIK_API_URL") or not os.getenv("SPUTNIK_API_PASSWORD"):
        raise SystemExit("Set SPUTNIK_API_URL and SPUTNIK_API_PASSWORD in the private runtime.")
    server.run(transport="stdio")
