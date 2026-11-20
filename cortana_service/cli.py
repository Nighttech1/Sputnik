"""Cortana HITL CLI — wave 2 simulation (no Telegram)."""

from __future__ import annotations

import argparse
import json
import sys

from cortana_service.agent.graph import CortanaHitlRunner
from cortana_service.agent.gcal_tools import (
    format_gcal_diff,
    gcal_create_event,
    gcal_delete_event,
    gcal_patch_event,
)
from cortana_service.agent.tools import build_proposal, log_coach_note, toggle_habit
from cortana_service.clients.sputnik_api import SputnikApiClient


def _print_json(data: dict) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2))


def cmd_health(api: SputnikApiClient) -> int:
    try:
        health = api.health()
        print(f"OK storage={health.get('storage', {}).get('mode')}")
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


def cmd_simulate(args: argparse.Namespace) -> int:
    api = SputnikApiClient(base_url=args.api_url, api_password=args.api_password)
    runner = CortanaHitlRunner(api)

    sputnik_ops = []
    gcal_ops = []
    if args.toggle_habit:
        name, status = args.toggle_habit
        sputnik_ops.append(toggle_habit(name, status.lower() in ("1", "true", "yes")))
    if args.coach_note:
        topic, text = args.coach_note
        sputnik_ops.append(log_coach_note(topic, text, user_id=args.user_id))
    if args.gcal_create:
        title, start_iso, end_iso = args.gcal_create
        gcal_ops.append(gcal_create_event(title, start_iso, end_iso))
    if args.gcal_patch:
        event_id, start_iso = args.gcal_patch
        gcal_ops.append(gcal_patch_event(event_id, start_iso=start_iso))
    if args.gcal_delete:
        gcal_ops.append(gcal_delete_event(args.gcal_delete))

    proposal = build_proposal(
        args.reason or "Изменение по запросу пользователя",
        sputnik_operations=sputnik_ops,
        gcal_operations=gcal_ops,
    )

    result = runner.simulate(
        user_id=args.user_id,
        user_message=args.message,
        proposal_input=proposal.model_dump(),
        approved=bool(args.approve) and not args.reject,
        thread_id=args.thread_id,
    )
    _print_json(
        {
            "coaching_reply": result.get("coaching_reply"),
            "proposal_card": result.get("proposal_card"),
            "approval": result.get("approval"),
            "final_message": result.get("final_message"),
            "error": result.get("error"),
            "apply_result": result.get("apply_result"),
        }
    )
    return 0 if not result.get("error") else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Cortana HITL CLI (wave 2)")
    parser.add_argument("--api-url", default=None)
    parser.add_argument("--api-password", default=None)
    sub = parser.add_subparsers(dest="command", required=True)

    health = sub.add_parser("health", help="Check Node backend /health")
    health.set_defaults(func=lambda a: cmd_health(SputnikApiClient(a.api_url, a.api_password)))

    sim = sub.add_parser("simulate", help="Coach → propose → approve/reject")
    sim.add_argument("--user-id", default="cli-user")
    sim.add_argument("--thread-id", default=None)
    sim.add_argument("--message", required=True)
    sim.add_argument("--reason", default=None)
    sim.add_argument("--approve", action="store_true")
    sim.add_argument("--reject", action="store_true")
    sim.add_argument("--toggle-habit", nargs=2, metavar=("NAME", "STATUS"))
    sim.add_argument("--coach-note", nargs=2, metavar=("TOPIC", "TEXT"))
    sim.add_argument("--gcal-create", nargs=3, metavar=("TITLE", "START_ISO", "END_ISO"))
    sim.add_argument("--gcal-patch", nargs=2, metavar=("EVENT_ID", "START_ISO"))
    sim.add_argument("--gcal-delete", metavar="EVENT_ID")
    sim.set_defaults(func=cmd_simulate)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "simulate" and not args.approve and not args.reject:
        print("Укажите --approve или --reject", file=sys.stderr)
        return 2
    if args.command == "simulate" and args.approve and args.reject:
        print("Нельзя одновременно --approve и --reject", file=sys.stderr)
        return 2
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
