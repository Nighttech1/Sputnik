"""Internal calendar operation builders for propose_plan_changes (C-124 / C-125).

Distinct from gcal_* — mutates sync_data key calendar_events after HITL approve.
"""

from __future__ import annotations

from cortana_service.schemas.calendar import CalendarOperation
from cortana_service.schemas.proposals import SputnikOperation


def calendar_list(
    time_min: str | None = None,
    time_max: str | None = None,
) -> SputnikOperation:
    params = {
        k: v
        for k, v in {"time_min": time_min, "time_max": time_max}.items()
        if v is not None
    }
    CalendarOperation(op="calendar_list", params=params)
    return SputnikOperation(op="calendar_list", params=params)


def calendar_move(event_id: str, start: str, end: str) -> SputnikOperation:
    params = {"event_id": event_id, "start": start, "end": end}
    CalendarOperation(op="calendar_move", params=params)
    return SputnikOperation(op="calendar_move", params=params)


def calendar_delete(event_id: str) -> SputnikOperation:
    params = {"event_id": event_id}
    CalendarOperation(op="calendar_delete", params=params)
    return SputnikOperation(op="calendar_delete", params=params)


def format_calendar_diff(operations: list[SputnikOperation | dict]) -> str:
    lines: list[str] = []
    for op in operations:
        if isinstance(op, SputnikOperation):
            name, p = op.op, op.params
        else:
            name, p = str(op.get("op") or ""), op.get("params") or {}
        if name == "calendar_move":
            lines.append(
                f"[~] Перенести «{p.get('event_id')}» → {p.get('start')} — {p.get('end')}"
            )
        elif name == "calendar_delete":
            lines.append(f"[-] Удалить из внутреннего календаря {p.get('event_id')}")
        elif name == "calendar_list":
            lines.append("[?] Список внутреннего календаря (без изменений)")
    return "\n".join(lines) if lines else ""
