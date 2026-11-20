# Волна 1 — SQLite: данные Cortana

**Тикеты:** C-01, C-02  
**Приоритет:** P0  
**Статус:** принята Клиентом (2026-09-01)

## Chain

```
Архитектор → Backend → Тестировщик → Фиксер → Деплоер (localhost) → Клиент
```

## Цели

### C-01 — Схема SQLite

Файл: `Sputnik шаблон html/backend/sputnik_data.db` (или путь из `.env`).

**Новые таблицы (additive only):**

```sql
CREATE TABLE IF NOT EXISTS pending_proposals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  payload TEXT NOT NULL,  -- JSON
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action_id TEXT UNIQUE,
  user_id TEXT,
  tool_name TEXT NOT NULL,
  payload TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coach_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  topic TEXT NOT NULL,
  insight_text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_proposals_user_status ON pending_proposals(user_id, status);
```

**Правила:**
- Backup `.bak.YYYYMMDD` перед миграцией
- `safe-db-migrations` — только ADD, без DROP
- Версия схемы в `user_version` или аналог в sync-service

### C-02 — API для Cortana

Расширить Node backend (`server.js` / sync-service):

| Endpoint | Назначение |
|----------|------------|
| `GET /api/cortana/context` | Objectives, Biometrics, Path, Temporal (из sync data) |
| `POST /api/cortana/proposals` | создать pending proposal |
| `GET /api/cortana/proposals/:id` | получить proposal |
| `PATCH /api/cortana/proposals/:id` | resolve (approved/rejected) |
| `POST /api/cortana/audit` | запись audit_log |
| `POST /api/cortana/coach-notes` | log_coach_note |

Auth: тот же `x-api-password` что у Memory API.

## Артефакты

- `memory/tickets/C-01-sqlite-proposals/architect-spec.md`
- `memory/tickets/C-01-sqlite-proposals/chain.md`
- `memory/tickets/C-01-sqlite-proposals/guards.md` — после тестов

## Guards (минимум)

- [ ] `PRAGMA integrity_check` = ok после миграции
- [ ] Flutter sync upload/download работает как до миграции
- [ ] Proposal create → read → resolve без потери данных
- [ ] Backup файл существует

## Запрещено

- PostgreSQL, Redis
- Telegram, GCal, LangGraph handlers
- Изменение формата существующих sync-ключей без dual-read

## Приёмка Клиента

```
🧑‍💼 КЛИЕНТ — ПРИЁМКА ВОЛНЫ 1
Вердикт:
Проверено:
P0/P1:
```

Без **ПРИНЯТО** (или закрытых P0) — волна 2 не стартует.
