# PostgreSQL — полная миграция Sputnik

## Текущее состояние

| Хранилище | Где | Назначение |
|-----------|-----|------------|
| SQLite (Drift) | `sputnik_flutter/` local | offline-first app |
| SQLite | `sputnik_data.db` на VPS | Node sync API |
| ChromaDB | `cortana_rag/` | RAG vectors |

## Цель

**PostgreSQL — единый source of truth** на сервере:
- sync data (ex-`sputnik_data.db`)
- `pending_proposals` (Cortana HITL)
- `audit_log` (все мутации от агента)
- pgvector (опционально, замена Chroma)

## Правила миграции

Скилл: `.cursor/skills/safe-db-migrations/SKILL.md`

1. Backup `sputnik_data.db` → `.bak.YYYYMMDD` **до** любого DDL
2. Dual-write период: Node пишет и в SQLite и в PG (или read from PG, write both)
3. Cutover только после guards + Клиент
4. Flutter local SQLite остаёт для offline; sync protocol → PG backend
5. Docker: том PG + не трогать `memory_storage/` без backup

## Схема (черновик для Архитектора)

```sql
-- pending_proposals (из ТЗ)
CREATE TABLE pending_proposals (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired')),
  created_at TIMESTAMPTZ DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

-- audit_log
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  action_id TEXT UNIQUE,
  user_id TEXT,
  tool_name TEXT,
  payload JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

## MCP

`.cursor/postgres.env` — read-only URI для инспекции. DDL только через миграции приложения.

## Риски

- Потеря sync при пересоздании Docker без томов
- Прямая запись LLM в PG — **запрещена** (только через HITL executor)
