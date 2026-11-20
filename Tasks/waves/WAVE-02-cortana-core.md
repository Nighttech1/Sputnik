# Волна 2 — Cortana core: LangGraph + HITL

**Тикеты:** C-03, C-04  
**Статус:** принята Клиентом (2026-09-01)

## Chain

```
Архитектор → AI Bridge → Backend → Тестировщик → Фиксер → Деплоер → Клиент
```

## Скиллы

- `.cursor/skills/cortana-stack/SKILL.md`
- `.cursor/skills/ai-bridge/SKILL.md`
- `.agents/skills/langgraph-human-in-the-loop/`
- `.cursor/skills/prompt-engineering/SKILL.md`
- `.cursor/skills/pydantic-v2/SKILL.md`

## Цели

### C-03 — LangGraph agent

Структура (рекомендация):

```
cortana_service/
  agent/
    graph.py          # LangGraph state machine
    prompts.py        # system prompt (персона из ТЗ)
    tools.py          # tool definitions
  schemas/
    proposals.py      # Pydantic models
  clients/
    sputnik_api.py    # HTTP к Node backend (волна 1)
```

**HITL flow:**
1. User message → agent reasoning
2. `propose_plan_changes(reason, gcal_ops, sputnik_ops)` → API POST proposals
3. Interrupt / wait (в волне 2 — CLI или mock; в волне 4 — Telegram)
4. `apply_pending_proposal(proposal_id)` → API PATCH + sputnik mutations + audit

### C-04 — Sputnik DB tools (SQLite через API)

- `toggle_habit(habit_id_or_name, status)`
- `update_objective_progress(objective_id, delta_or_value)`
- `log_coach_note(topic, insight_text)`

Все мутации — **только** внутри `apply_pending_proposal`, не из свободного tool call.

## Персона (из ТЗ)

- Коучинг перед действием
- Предложение вместо факта
- Контекст: сферы жизни, Path, Biometrics

## Тесты

- Unit: Pydantic schemas, tool payload validation
- Integration: propose → pending в SQLite → apply → audit_log запись
- Negative: apply без approve → отказ

## Guards

- [ ] Нет прямого SQL из agent — только через Backend API
- [ ] `action_id` идемпотентен на apply
- [ ] RAG (`cortana_rag`) не сломан — smoke test CLI

## Запрещено

- Telegram bot handlers
- GCal OAuth (stub interface OK)

## Приёмка Клиента

Симуляция через CLI/API:
1. «Не успел тренировку» → коучинг-вопросы → propose
2. approve → habit/objective обновлены, audit есть
3. reject → данные не изменились
