from __future__ import annotations

import os
import uuid

import httpx
import pytest

from cortana_service.agent.graph import CortanaHitlRunner
from cortana_service.agent.tools import build_proposal, toggle_habit
from cortana_service.clients.sputnik_api import SputnikApiClient


def _api_available(base_url: str) -> bool:
    try:
        with httpx.Client(timeout=2.0) as client:
            r = client.get(f"{base_url.rstrip('/')}/health")
            return r.status_code == 200
    except Exception:
        return False


@pytest.fixture
def api_url() -> str:
    return os.environ.get("SPUTNIK_API_URL", "http://127.0.0.1:3099")


@pytest.fixture
def api(api_url: str) -> SputnikApiClient:
    return SputnikApiClient(base_url=api_url)


@pytest.mark.skipif(
    not _api_available(os.environ.get("SPUTNIK_API_URL", "http://127.0.0.1:3099")),
    reason="Node backend not running",
)
class TestHitlIntegration:
    def test_propose_without_approve_does_not_mutate_habit(self, api: SputnikApiClient):
        habit_id = f"habit-{uuid.uuid4().hex[:8]}"
        dump = api.get_sync_dump()
        habits = list(dump.get("habits") or [])
        habits.append({"id": habit_id, "name": "Тренировка", "completed": False})
        dump["habits"] = habits
        api.save_sync_dump(dump)

        proposal = build_proposal(
            "Не успел тренировку",
            sputnik_operations=[toggle_habit("Тренировка", True)],
        )
        created = api.propose_plan_changes("hitl-test-user", proposal)
        assert created["status"] == "pending"

        after = api.get_sync_dump()
        habit = next(h for h in after["habits"] if h["id"] == habit_id)
        assert habit["completed"] is False

    def test_approve_applies_habit_and_audit(self, api: SputnikApiClient):
        habit_id = f"habit-{uuid.uuid4().hex[:8]}"
        dump = api.get_sync_dump()
        habits = list(dump.get("habits") or [])
        habits.append({"id": habit_id, "name": "Yoga", "completed": False})
        dump["habits"] = habits
        api.save_sync_dump(dump)

        runner = CortanaHitlRunner(api)
        proposal = build_proposal(
            "Восстановить привычку",
            sputnik_operations=[toggle_habit(habit_id, True)],
        )
        result = runner.simulate(
            user_id="hitl-test-user",
            user_message="Missed workout, mark yoga",
            proposal_input=proposal.model_dump(),
            approved=True,
            thread_id=f"test-{uuid.uuid4().hex}",
        )
        assert result.get("approval") == "approved"
        assert result.get("error") is None

        after = api.get_sync_dump()
        habit = next(h for h in after["habits"] if h["id"] == habit_id)
        assert habit["completed"] is True

    def test_reject_leaves_data_unchanged(self, api: SputnikApiClient):
        habit_id = f"habit-{uuid.uuid4().hex[:8]}"
        dump = api.get_sync_dump()
        habits = list(dump.get("habits") or [])
        habits.append({"id": habit_id, "name": "Плавание", "completed": False})
        dump["habits"] = habits
        api.save_sync_dump(dump)

        runner = CortanaHitlRunner(api)
        proposal = build_proposal(
            "Отмена",
            sputnik_operations=[toggle_habit("Плавание", True)],
        )
        result = runner.simulate(
            user_id="hitl-test-user",
            user_message="Попробуй изменить",
            proposal_input=proposal.model_dump(),
            approved=False,
            thread_id=f"test-{uuid.uuid4().hex}",
        )
        assert result.get("approval") == "rejected"

        after = api.get_sync_dump()
        habit = next(h for h in after["habits"] if h["id"] == habit_id)
        assert habit["completed"] is False
