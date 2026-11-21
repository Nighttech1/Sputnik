"""Retrieval contracts (ТЗ §5–7)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

EntityCode = Literal[
    "objectives",
    "path",
    "biometrics",
    "dreams",
    "temporal",
    "coach_notes",
    "meta_schema",
]

ENTITY_CODES = (
    "objectives",
    "path",
    "biometrics",
    "dreams",
    "temporal",
    "coach_notes",
    "meta_schema",
)


class FactRef(BaseModel):
    type: str
    id: str
    label: str


class TextBlock(BaseModel):
    entity: str
    text: str


class FilteredContext(BaseModel):
    entities_included: list[str] = Field(default_factory=list)
    text_blocks: list[TextBlock] = Field(default_factory=list)
    facts_refs: list[FactRef] = Field(default_factory=list)
    coverage_notes: str = ""
    mode: str = "slice"

    def prompt_text(self) -> str:
        parts = ["FILTERED_CONTEXT (только эти факты; не выдумывай сверх них):"]
        if self.coverage_notes:
            parts.append(self.coverage_notes)
        for block in self.text_blocks:
            parts.append(block.text)
        if not self.text_blocks:
            parts.append("(фильтр не нашёл подходящих фактов)")
        return "\n".join(parts)

    def ref_keys(self) -> set[str]:
        return {f"{r.type}:{r.id}" for r in self.facts_refs}


class RouterResult(BaseModel):
    entities: list[str]
    sphere_hint: str | None = None
    mode: Literal["slice", "overview", "burnout", "calendar", "schema", "coach"] = "slice"
    rationale: str = ""

    @field_validator("entities")
    @classmethod
    def _known(cls, value: list[str]) -> list[str]:
        out: list[str] = []
        for code in value:
            if code in ENTITY_CODES and code not in out:
                out.append(code)
        if not out:
            out = ["objectives"]
        return out


class SufficiencySignal(BaseModel):
    context_sufficient: bool = False
    need_vector_search: bool = False
    missing_entities: list[str] = Field(default_factory=list)
    missing_hints: list[str] = Field(default_factory=list)
    answer: str | None = None

    @classmethod
    def from_raw(cls, data: dict[str, Any] | None) -> "SufficiencySignal | None":
        if not isinstance(data, dict):
            return None
        if "context_sufficient" not in data and "need_vector_search" not in data:
            return None
        ents = [e for e in (data.get("missing_entities") or []) if e in ENTITY_CODES]
        return cls(
            context_sufficient=bool(data.get("context_sufficient")),
            need_vector_search=bool(data.get("need_vector_search")),
            missing_entities=ents,
            missing_hints=[str(x) for x in (data.get("missing_hints") or [])][:8],
            answer=data.get("answer"),
        )


ANTI_HALLUCINATION_BLOCK = """
DATA RULES (каждый ход):
- Отвечай только по FILTERED_CONTEXT и VECTOR_HITS.
- Не придумывай и не додумывай цели, Path, привычки, события, id, прогресс, даты.
- Если фактов не хватает для полного ответа — НЕ фантазируй и не пиши «скорее всего».
  Верни ТОЛЬКО JSON:
  {"context_sufficient": false, "need_vector_search": true, "missing_entities": [], "missing_hints": [], "answer": null}
- Если данных достаточно — JSON:
  {"context_sufficient": true, "need_vector_search": false, "missing_entities": [], "missing_hints": [], "answer": "текст пользователю"}
- Поле answer — живая речь подруги Алику (мужчина): к нему — мужской род (ты сделал / тебе / Алик); о себе — женский (я сделала). Сразу отвечай на вопрос. Короткая реплика может быть одним предложением. Избегай повторяющихся вступлений, пересказа запроса и дежурного «если хочешь».
  Факты вплетай в текст. Запрещены сырой FILTERED_CONTEXT, VECTOR_HITS, id, JSON и канцелярит.
- Если vector_round_done=true и по теме пусто — context_sufficient=true и answer ровно про то, что в данных Спутника этого нет. Без домыслов.
""".strip()
