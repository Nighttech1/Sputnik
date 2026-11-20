"""R1–R8 Cortana retrieval (ТЗ шаги 5–9)."""

from datetime import datetime, timedelta, timezone

from cortana_service.schemas.retrieval import ANTI_HALLUCINATION_BLOCK
from cortana_service.services.context_router import route_context
from cortana_service.services.entity_vector import EntityVectorIndex
from cortana_service.services.retrieval_turn import RetrievalTurn, parse_sufficiency
from cortana_service.services.structured_filter import StructuredFilter

MSK = timezone(timedelta(hours=3))
NOW = datetime(2026, 9, 7, 12, 0, tzinfo=MSK)


def _ctx():
    return {
        "objectives": [
            {
                "id": "work",
                "name": "Работа",
                "yearlyGoalsArray": {"2026": [{"id": "yg1", "text": "Консалтинг-поток"}]},
                "months": {
                    "2026-09": {
                        "goals": [
                            {
                                "id": "g1",
                                "text": "Competitor Analysis",
                                "weeks": [
                                    {
                                        "id": "w1",
                                        "text": "Неделя SWOT",
                                        "days": [
                                            {
                                                "id": "d1",
                                                "text": "Собрать топ-5 конкурентов",
                                                "done": True,
                                            },
                                            {
                                                "id": "d2",
                                                "text": "Сделать матрицу угроз",
                                                "done": False,
                                            },
                                        ],
                                    }
                                ],
                            }
                        ]
                    }
                },
            },
            {
                "id": "health",
                "name": "Здоровье",
                "yearlyGoalsArray": {"2026": [{"id": "yg2", "text": "Сон 8 часов"}]},
                "months": {
                    "2026-09": {"goals": [{"id": "g2", "text": "Бег по утрам"}]}
                },
            },
        ],
        "path": {
            "milestones": {
                "30": {"spherePaths": {"work": "Capitalization of experience"}}
            },
            "dreams": [{"id": "d1", "text": "Свой дом"}],
        },
        "biometrics": [{"id": "h1", "name": "Бег"}],
        "gcal_events": [
            {"id": "ev1", "summary": "Созвон", "start": {"dateTime": "2026-09-07T10:00:00+03:00"}}
        ],
        "coach_notes": [{"id": 1, "topic": "темп", "insightText": "не перегружать понедельник"}],
    }


def test_r1_point_question_hides_other_spheres():
    msg = "какие цели по Работе на этот месяц?"
    routed = route_context(msg, _ctx())
    assert "objectives" in routed.entities
    filtered = StructuredFilter().build(msg, routed, _ctx(), now=NOW)
    text = filtered.prompt_text()
    assert "Competitor Analysis" in text
    assert "Бег по утрам" not in text
    assert "Сон 8 часов" not in text
    assert "Здоровье" in text  # counter only


def test_r2_multi_entity_union():
    msg = "почему не успеваю и что по Path?"
    routed = route_context(msg, _ctx())
    assert "biometrics" in routed.entities
    assert "path" in routed.entities
    assert "temporal" in routed.entities
    filtered = StructuredFilter().build(msg, routed, _ctx(), now=NOW)
    text = filtered.prompt_text()
    assert "Бег" in text
    assert "Capitalization" in text
    assert "Созвон" in text


def test_r3_r7_vector_signal_not_final_and_one_round(tmp_path):
    calls = {"n": 0}

    def llm(system, user):
        calls["n"] += 1
        assert "DATA RULES" in system or "need_vector_search" in system
        if calls["n"] == 1:
            return (
                '{"context_sufficient": false, "need_vector_search": true, '
                '"missing_entities": ["objectives"], "missing_hints": ["Здоровье"], "answer": null}'
            )
        return (
            '{"context_sufficient": false, "need_vector_search": true, '
            '"missing_entities": ["objectives"], "missing_hints": [], "answer": null}'
        )

    index = EntityVectorIndex(tmp_path / "idx.json")
    turn = RetrievalTurn(index=index)
    result = turn.run("расскажи про скрытую цель Здоровье", _ctx(), llm)
    assert calls["n"] == 2
    assert result["vector_rounds"] == 1
    assert "додумать" in result["text"] or "Спутник" in result["text"] or "Здоровье" in result["text"]


def test_r4_vector_hits_in_second_prompt(tmp_path):
    seen = []

    def llm(system, user):
        seen.append(user)
        if len(seen) == 1:
            return (
                '{"context_sufficient": false, "need_vector_search": true, '
                '"missing_entities": ["dreams"], "missing_hints": ["дом"], "answer": null}'
            )
        assert "VECTOR_HITS" in user
        assert "Свой дом" in user
        return (
            '{"context_sufficient": true, "need_vector_search": false, '
            '"missing_entities": [], "missing_hints": [], "answer": "В данных есть мечта: Свой дом."}'
        )

    index = EntityVectorIndex(tmp_path / "idx.json")
    index.upsert_from_context(_ctx())
    turn = RetrievalTurn(index=index)
    result = turn.run("найди формулировку про дом в индексе", _ctx(), llm)
    assert "Свой дом" in result["text"]


def test_r5_empty_vector_no_invention(tmp_path):
    def llm(system, user):
        if "vector_round_done=true" in user:
            return (
                '{"context_sufficient": true, "need_vector_search": false, '
                '"missing_entities": [], "missing_hints": [], '
                '"answer": "В данных Спутника этого нет."}'
            )
        return (
            '{"context_sufficient": false, "need_vector_search": true, '
            '"missing_entities": ["objectives"], "missing_hints": ["Марс"], "answer": null}'
        )

    index = EntityVectorIndex(tmp_path / "empty.json")
    index.upsert_from_context({"objectives": []})
    turn = RetrievalTurn(index=index)
    result = turn.run("какая цель про колонию на Марсе?", {"objectives": []}, llm)
    assert "нет" in result["text"].lower()
    assert "колони" not in result["text"].lower() or "нет" in result["text"].lower()
    assert "придума" not in result["text"].lower()


def test_r6_anti_block_every_call():
    assert "need_vector_search" in ANTI_HALLUCINATION_BLOCK
    assert "Не придумывай" in ANTI_HALLUCINATION_BLOCK


def test_parse_sufficiency_json():
    sig = parse_sufficiency('{"context_sufficient": false, "need_vector_search": true, "missing_entities": ["path"], "missing_hints": ["age"], "answer": null}')
    assert sig and sig.need_vector_search


def test_prose_coach_reply_is_kept_not_vector_dump(tmp_path):
    def llm(system, user):
        return (
            "Слушай, если выбирать прямо сейчас — я бы держала семью как якорь, "
            "а работу ужала до двух живых целей на месяц. Иначе семья останется на бумаге."
        )

    turn = RetrievalTurn(index=EntityVectorIndex(tmp_path / "prose.json"))
    result = turn.run(
        "как думаешь что для меня сейчас приоритетнее - цели семьи или цели работы?",
        _ctx(),
        llm,
    )
    assert "Так, я рядом и смотрю только то" not in result["text"]
    assert "семью" in result["text"] or "семь" in result["text"]
    assert result["vector_rounds"] == 0


def test_overview_router():
    routed = route_context("какие у меня все цели?", _ctx())
    assert routed.mode == "overview"
    assert "objectives" in routed.entities


def test_c111_filter_emits_week_and_day_tasks():
    """C-111: week labels + day texts with done flag from fixture."""
    msg = "какие дневные задачи по Работе на этой неделе?"
    routed = route_context(msg, _ctx())
    assert "objectives" in routed.entities
    filtered = StructuredFilter().build(msg, routed, _ctx(), now=NOW)
    text = filtered.prompt_text()
    assert "неделя: Неделя SWOT" in text
    assert "день: Собрать топ-5 конкурентов [x]" in text
    assert "день: Сделать матрицу угроз [ ]" in text
    assert "Бег по утрам" not in text  # no leak from other sphere
    types = {r.type for r in filtered.facts_refs}
    assert "week" in types
    assert "day" in types


def test_c111_entity_vector_indexes_week_and_day(tmp_path):
    index = EntityVectorIndex(tmp_path / "week_day.json")
    n = index.upsert_from_context(_ctx())
    assert n > 0
    chunks = index._load()
    types = {c.get("entity_type") for c in chunks if isinstance(c, dict)}
    assert "week" in types
    assert "day" in types
    day_labels = [
        c.get("label")
        for c in chunks
        if isinstance(c, dict) and c.get("entity_type") == "day"
    ]
    assert "Сделать матрицу угроз" in day_labels
    hits = index.search(
        "матрица угроз",
        missing_entities=["objectives"],
        missing_hints=["дневн"],
    )
    assert any("матрицу угроз" in str(h.get("label") or "").lower() for h in hits)


def _ctx_lifeos_label_weeks():
    """Life OS sync shape: week title in `label`, not `text`."""
    return {
        "objectives": [
            {
                "id": "work",
                "name": "Работа",
                "months": {
                    "2026-09": {
                        "goals": [
                            {
                                "id": "g1",
                                "text": "Competitor Analysis",
                                "weeks": [
                                    {
                                        "id": "w1",
                                        "label": "Неделя SWOT",
                                        "days": [
                                            {
                                                "id": "d1",
                                                "text": "Собрать топ-5 конкурентов",
                                                "done": True,
                                            },
                                            {
                                                "id": "d2",
                                                "text": "Сделать матрицу угроз",
                                                "done": False,
                                            },
                                        ],
                                    }
                                ],
                            }
                        ]
                    }
                },
            }
        ]
    }


def test_c111_filter_reads_week_label_field():
    """C-111 Fixer: Life OS weeks use `label`; filter must emit неделя: + day lines."""
    ctx = _ctx_lifeos_label_weeks()
    msg = "какие дневные задачи по Работе на этой неделе?"
    routed = route_context(msg, ctx)
    assert "objectives" in routed.entities
    filtered = StructuredFilter().build(msg, routed, ctx, now=NOW)
    text = filtered.prompt_text()
    assert "неделя: Неделя SWOT" in text
    assert "день: Собрать топ-5 конкурентов [x]" in text
    assert "день: Сделать матрицу угроз [ ]" in text
    types = {r.type for r in filtered.facts_refs}
    assert "week" in types
    assert "day" in types


def test_c111_entity_vector_indexes_week_from_label(tmp_path):
    """C-111 Fixer: label-only week must produce entity_type=week chunk."""
    ctx = _ctx_lifeos_label_weeks()
    index = EntityVectorIndex(tmp_path / "week_label.json")
    n = index.upsert_from_context(ctx)
    assert n > 0
    chunks = index._load()
    week_chunks = [
        c
        for c in chunks
        if isinstance(c, dict) and c.get("entity_type") == "week"
    ]
    assert week_chunks
    assert any(c.get("label") == "Неделя SWOT" for c in week_chunks)
