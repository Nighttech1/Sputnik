# Sputnik Life OS — домен проекта

Контекст для всех агентов. Источник ТЗ: `ТЗ на Кортану`.

## Продукт

**Sputnik Life OS** — Flutter/React-приложение для управления жизнью по сферам:
- Objectives (цели), Biometrics (привычки), Path (глобальные вехи), Temporal (расписание), Dreams, AI Core (Cortana chat).

**Cortana** — автономный ИИ-агент:
- Вход: Telegram (текст + голос через Whisper STT)
- Контекст: **filter-first** по вопросу → при нехватке **entity vector search** (ТЗ §5–9); не полный dump как единственный промпт
- Схема целей: `knowledge/area_sputnik/data/objectives-schema.md` + skill `sputnik-data-schema`
- Retrieval skill: `cortana-retrieval`
- Паттерн: коучинг → Draft Proposal → Human-in-the-Loop (кнопки [Применить] [Скорректировать] [Отменить])
- Никогда не мутирует Calendar/БД без апрува; не выдумывает цели — сигнал `need_vector_search` / честный отказ

## Стек

| Слой | Технология |
|------|------------|
| App | Flutter (`sputnik_flutter/`), React Life OS (`apps/sputnik-life-os/`) |
| Sync API | Node.js Express, `sputnik_data.db` (SQLite) |
| Cortana agent | Python `cortana_service/` (LangGraph HITL) |
| Cortana dialog memory | `cortana_rag/` Chroma (legacy, отдельно от entity index) |
| Cortana entity index | Chroma collection (цель Шага 8 ТЗ) ≠ dialog memory |
| Cortana state | `pending_proposals`, `audit_log`, `coach_notes` — в том же SQLite |
| Каналы | Aiogram 3.x (Telegram), Google Calendar API |

**PostgreSQL не SoT** для sync — см. `tasks/CORTANA_DEVELOPMENT_PLAN.md`.

## Ключевые tools Cortana (из ТЗ)

- `gcal_*` — CRUD Google Calendar
- `toggle_habit`, `update_objective_progress`, `log_coach_note` — Sputnik DB (через proposal)
- `propose_plan_changes`, `apply_pending_proposal` — HITL engine
- `route_context` / `build_filtered_context` / `vector_search_entities` — retrieval layer

## Data safety

Не удалять: `sputnik_data.db`, `memory_storage/`, `/var/lib/sputnik/` на VPS.
Новые таблицы Cortana — additive migration в SQLite (`safe-db-migrations`).

## Приёмка (Клиент)

- Flutter/React: Objectives, Biometrics, Temporal, AI Core, Cortana UI
- Telegram: голос, inline-кнопки, diff; **retrieval** — точечный/multi filter + vector fallback без галлюцинаций (ТЗ §7)
- Backend: proposals в SQLite, sync не ломается
