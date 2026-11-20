"""Google Calendar operation builders for propose_plan_changes."""

from __future__ import annotations

from cortana_service.schemas.gcal import GcalOperation


def _resolve_calendar_id(calendar_id: str | None = None) -> str | None:
    """Prefer explicit id; else Cortana settings / env (C-113)."""
    if calendar_id:
        return calendar_id
    try:
        from cortana_service.services.user_settings import get_gcal_calendar_id

        return get_gcal_calendar_id()
    except Exception:
        return None


def gcal_list_events(
    time_min: str | None = None,
    time_max: str | None = None,
    calendar_id: str | None = None,
) -> GcalOperation:
    resolved = _resolve_calendar_id(calendar_id)
    return GcalOperation(
        op="gcal_list_events",
        params={
            k: v
            for k, v in {
                "time_min": time_min,
                "time_max": time_max,
                "calendar_id": resolved,
            }.items()
            if v is not None
        },
    )


def gcal_create_event(
    title: str,
    start_iso: str,
    end_iso: str,
    *,
    description: str | None = None,
    calendar_id: str | None = None,
) -> GcalOperation:
    params: dict = {"title": title, "start_iso": start_iso, "end_iso": end_iso}
    if description:
        params["description"] = description
    resolved = _resolve_calendar_id(calendar_id)
    if resolved:
        params["calendar_id"] = resolved
    return GcalOperation(op="gcal_create_event", params=params)


def gcal_patch_event(
    event_id: str,
    *,
    start_iso: str | None = None,
    end_iso: str | None = None,
    title: str | None = None,
    calendar_id: str | None = None,
) -> GcalOperation:
    params: dict = {"event_id": event_id}
    if start_iso:
        params["start_iso"] = start_iso
    if end_iso:
        params["end_iso"] = end_iso
    if title:
        params["title"] = title
    resolved = _resolve_calendar_id(calendar_id)
    if resolved:
        params["calendar_id"] = resolved
    return GcalOperation(op="gcal_patch_event", params=params)


def gcal_delete_event(event_id: str, calendar_id: str | None = None) -> GcalOperation:
    params: dict = {"event_id": event_id}
    resolved = _resolve_calendar_id(calendar_id)
    if resolved:
        params["calendar_id"] = resolved
    return GcalOperation(op="gcal_delete_event", params=params)


def format_gcal_diff(operations: list[GcalOperation]) -> str:
    lines: list[str] = []
    for op in operations:
        p = op.params
        if op.op == "gcal_create_event":
            lines.append(f"[+] Создать «{p.get('title')}» {p.get('start_iso')} — {p.get('end_iso')}")
        elif op.op == "gcal_patch_event":
            lines.append(f"[~] Изменить событие {p.get('event_id')}: {p}")
        elif op.op == "gcal_delete_event":
            lines.append(f"[-] Удалить событие {p.get('event_id')}")
        elif op.op == "gcal_list_events":
            lines.append("[?] Просмотр событий (без изменений)")
    return "\n".join(lines) if lines else "Нет операций с календарём"
