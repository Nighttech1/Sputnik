from __future__ import annotations

import os
import uuid

import httpx
import pytest

from cortana_service.agent.gcal_tools import gcal_create_event, gcal_patch_event
from cortana_service.agent.graph import CortanaHitlRunner
from cortana_service.agent.tools import build_proposal
from cortana_service.clients.sputnik_api import SputnikApiClient


def _api_available(base_url: str) -> bool:
    try:
        with httpx.Client(timeout=2.0) as client:
            return client.get(f"{base_url.rstrip('/')}/health").status_code == 200
    except Exception:
        return False


@pytest.fixture
def api_url() -> str:
    return os.environ.get("SPUTNIK_API_URL", "http://127.0.0.1:3099")


@pytest.mark.skipif(
    not _api_available(os.environ.get("SPUTNIK_API_URL", "http://127.0.0.1:3099")),
    reason="Node backend not running",
)
class TestGcalHitlIntegration:
    def test_gcal_status_endpoint(self, api_url: str):
        api = SputnikApiClient(base_url=api_url)
        status = api.get_gcal_status()
        assert "configured" in status
        assert "canWrite" in status

    def test_list_events(self, api_url: str):
        api = SputnikApiClient(base_url=api_url)
        events = api.list_gcal_events()
        assert isinstance(events, list)

    def test_gcal_create_propose_without_approve_no_apply(self, api_url: str):
        api = SputnikApiClient(base_url=api_url)
        proposal = build_proposal(
            "Тест без approve",
            gcal_operations=[
                gcal_create_event(
                    "Cortana test",
                    "2026-12-01T10:00:00+03:00",
                    "2026-12-01T11:00:00+03:00",
                )
            ],
        )
        created = api.propose_plan_changes("gcal-user", proposal)
        assert created["status"] == "pending"

    def test_gcal_patch_approve_mock(self, api_url: str):
        api = SputnikApiClient(base_url=api_url)
        runner = CortanaHitlRunner(api)
        status = api.get_gcal_status()
        if status.get("mock") or not status.get("canWrite"):
            event_id = "mock-event-1"
            start = "2026-09-02T18:00:00+03:00"
            end = "2026-09-02T19:00:00+03:00"
        else:
            created = api.propose_plan_changes(
                "gcal-user",
                build_proposal(
                    "seed",
                    gcal_operations=[
                        gcal_create_event(
                            "Cortana patch seed",
                            "2026-12-15T10:00:00+03:00",
                            "2026-12-15T11:00:00+03:00",
                        )
                    ],
                ),
            )
            from cortana_service.schemas.proposals import HitlDecision

            applied = api.apply_pending_proposal(
                created["id"], HitlDecision(approved=True, action_id=f"seed-{created['id']}")
            )
            event_id = applied["results"]["gcal"][0]["result"]["id"]
            start = "2026-12-15T12:00:00+03:00"
            end = "2026-12-15T13:00:00+03:00"

        proposal = build_proposal(
            "Перенести на 18:00",
            gcal_operations=[
                gcal_patch_event(event_id, start_iso=start, end_iso=end)
            ],
        )
        result = runner.simulate(
            user_id="gcal-user",
            user_message="Перенеси встречу на 18:00",
            proposal_input=proposal.model_dump(),
            approved=True,
            thread_id=f"gcal-{uuid.uuid4().hex}",
        )
        assert result.get("approval") == "approved"
        assert result.get("error") is None
        assert result.get("apply_result", {}).get("results", {}).get("gcal")

    def test_gcal_reject_no_apply(self, api_url: str):
        api = SputnikApiClient(base_url=api_url)
        runner = CortanaHitlRunner(api)
        proposal = build_proposal(
            "Отмена",
            gcal_operations=[
                gcal_patch_event("mock-event-1", start_iso="2026-09-02T18:00:00+03:00")
            ],
        )
        result = runner.simulate(
            user_id="gcal-user",
            user_message="Попробуй перенести",
            proposal_input=proposal.model_dump(),
            approved=False,
            thread_id=f"gcal-{uuid.uuid4().hex}",
        )
        assert result.get("approval") == "rejected"
        assert result.get("apply_result") is None
