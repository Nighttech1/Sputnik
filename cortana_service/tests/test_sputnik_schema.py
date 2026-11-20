from cortana_service.services.sputnik_schema import SCHEMA_FOR_LLM, count_goal_nodes


def test_schema_mentions_yearly_goal_id():
    assert "yearlyGoalId" in SCHEMA_FOR_LLM
    assert "weeks" in SCHEMA_FOR_LLM


def test_count_nodes():
    ctx = {
        "objectives": [
            {
                "yearlyGoalsArray": {"2026": [{}, {}]},
                "months": {
                    "2026-09": {
                        "goals": [
                            {
                                "weeks": [
                                    {"days": [{}, {}]},
                                ]
                            }
                        ]
                    }
                },
            }
        ],
        "biometrics": [{}],
        "path": {"milestones": {"30": {"spherePaths": {"work": "x"}}}},
    }
    c = count_goal_nodes(ctx)
    assert c["yearly"] == 2
    assert c["monthly"] == 1
    assert c["weeks"] == 1
    assert c["days"] == 2
    assert c["path_milestones"] == 1
    assert c["habits"] == 1
