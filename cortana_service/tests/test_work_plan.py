from unittest.mock import MagicMock

import pytest

from cortana_service.work_plan import apply_operation, change


def test_preview_is_read_only_and_stale_confirmation_rejected():
    api = MagicMock()
    api._request.return_value = {"calendar_events": [], "syncRevision": 7, "sectionVersions": {"calendar_events": "version"}}
    fields = ["Встреча", "2026-11-21T17:00:00+03:00", "2026-11-21T18:00:00+03:00"]
    token = change(api, "add-event", fields, None).rsplit(" ", 1)[-1]
    api._request.assert_called_once_with("GET", "/api/sync")
    api._request.return_value["syncRevision"] = 8
    with pytest.raises(ValueError, match="предпросмотр"):
        change(api, "add-event", fields, token)
    assert all(call.args[0] == "GET" for call in api._request.call_args_list)


def test_annual_goal_with_linked_plan_can_be_reworded_but_not_deleted():
    goal = {"id": "annual", "text": "Исходная цель", "progress": 20}
    dump = {"spheres": [{"id": "work", "yearlyGoalsArray": {"2026": [goal]},
                         "months": {"2026-11": {"goals": [{"yearlyGoalId": "annual"}]}}}]}
    apply_operation(dump, "rename-goal", ["work", "2026", "annual", "Меньший объём"], "new")
    assert goal == {"id": "annual", "text": "Меньший объём", "progress": 20}
    with pytest.raises(ValueError, match="связаны месячные"):
        apply_operation(dump, "remove-goal", ["work", "2026", "annual"], "new")
