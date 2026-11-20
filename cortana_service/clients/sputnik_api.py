from __future__ import annotations

import os
from typing import Any

import httpx

from cortana_service.schemas.proposals import HitlDecision, ProposePlanChangesInput


class SputnikApiError(Exception):
    def __init__(self, message: str, status_code: int | None = None, code: str | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.code = code


class SputnikApiClient:
    """HTTP client for Node backend Cortana routes (wave 1). No direct SQLite."""

    def __init__(
        self,
        base_url: str | None = None,
        api_password: str | None = None,
        timeout: float = 30.0,
    ):
        self.base_url = (base_url or os.environ.get("SPUTNIK_API_URL", "http://127.0.0.1:3000")).rstrip(
            "/"
        )
        self.api_password = api_password or os.environ.get("SPUTNIK_API_PASSWORD", "")
        self.timeout = timeout

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.api_password:
            headers["x-api-password"] = self.api_password
        return headers

    def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        url = f"{self.base_url}{path}"
        with httpx.Client(timeout=self.timeout) as client:
            response = client.request(method, url, headers=self._headers(), **kwargs)
        if response.status_code >= 400:
            payload = {}
            try:
                payload = response.json()
            except Exception:
                pass
            raise SputnikApiError(
                payload.get("message") or payload.get("error") or response.text,
                status_code=response.status_code,
                code=payload.get("code"),
            )
        if response.status_code == 204:
            return None
        return response.json()

    def get_context(self) -> dict[str, Any]:
        data = self._request("GET", "/api/cortana/context")
        return data.get("context") or {}

    def get_sync_dump(self) -> dict[str, Any]:
        data = self._request("GET", "/api/sync")
        return {
            "spheres": data.get("spheres") or [],
            "habits": data.get("habits") or [],
            "dreams": data.get("dreams") or [],
            "milestones": data.get("milestones") or {},
            "settings": data.get("settings") or {},
            "section_backgrounds": data.get("section_backgrounds") or {},
        }

    def save_sync_dump(self, dump: dict[str, Any]) -> None:
        self._request("PUT", "/api/sync", json=dump)

    def propose_plan_changes(
        self, user_id: str, proposal: ProposePlanChangesInput
    ) -> dict[str, Any]:
        body = {
            "userId": user_id,
            "reason": proposal.reason,
            "gcalOperations": [op.model_dump() for op in proposal.gcal_operations],
            "sputnikOperations": [op.model_dump() for op in proposal.sputnik_operations],
        }
        if proposal.action_id:
            body["actionId"] = proposal.action_id
        data = self._request("POST", "/api/cortana/proposals", json=body)
        return data.get("proposal") or {}

    def get_proposal(self, proposal_id: str) -> dict[str, Any]:
        data = self._request("GET", f"/api/cortana/proposals/{proposal_id}")
        return data.get("proposal") or {}

    def apply_pending_proposal(
        self, proposal_id: str, decision: HitlDecision | None = None
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"status": "approved"}
        if decision and decision.action_id:
            body["actionId"] = decision.action_id
        return self._request("PATCH", f"/api/cortana/proposals/{proposal_id}", json=body)

    def reject_pending_proposal(self, proposal_id: str) -> dict[str, Any]:
        data = self._request(
            "PATCH",
            f"/api/cortana/proposals/{proposal_id}",
            json={"status": "rejected"},
        )
        return data.get("proposal") or {}

    def write_audit(
        self,
        tool_name: str,
        payload: dict[str, Any],
        *,
        action_id: str | None = None,
        user_id: str | None = None,
    ) -> dict[str, Any]:
        body = {
            "toolName": tool_name,
            "payload": payload,
            "actionId": action_id,
            "userId": user_id,
        }
        data = self._request("POST", "/api/cortana/audit", json=body)
        return data.get("audit") or {}

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/health")

    def get_gcal_status(self) -> dict[str, Any]:
        data = self._request("GET", "/api/cortana/gcal/status")
        return data.get("gcal") or {}

    def list_gcal_events(
        self,
        *,
        time_min: str | None = None,
        time_max: str | None = None,
        calendar_id: str | None = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, str] = {}
        if time_min:
            params["time_min"] = time_min
        if time_max:
            params["time_max"] = time_max
        if calendar_id:
            params["calendar_id"] = calendar_id
        data = self._request("GET", "/api/cortana/gcal/events", params=params)
        return data.get("events") or []
