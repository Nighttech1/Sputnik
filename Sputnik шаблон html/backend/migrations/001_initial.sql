-- 001_initial.sql — additive PostgreSQL schema (Sputnik server source of truth)
-- safe-db-migrations: no DROP, new tables only

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sync_data (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT
);

CREATE TABLE IF NOT EXISTS pending_proposals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  reason TEXT,
  payload JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired')),
  action_id TEXT UNIQUE,
  created_at BIGINT NOT NULL,
  resolved_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_proposals_user_status
  ON pending_proposals(user_id, status);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  action_id TEXT UNIQUE,
  user_id TEXT,
  tool_name TEXT,
  payload JSONB,
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT
);
