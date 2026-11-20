#!/usr/bin/env node
/**
 * Import sync_data, pending_proposals, audit_log from SQLite → PostgreSQL.
 * Idempotent upsert. Run after pg:migrate.
 */
try {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
} catch (_) {}

const path = require('path');
const Database = require('better-sqlite3');
const { getPool, isPostgresConfigured, closePool } = require('../postgres-pool');
const { runMigrations, backupSqliteDb } = require('../pg-migration-service');

const sqlitePath =
  process.argv[2] ||
  process.env.SPUTNIK_DB_PATH ||
  path.join(__dirname, '..', 'sputnik_data.db');

async function importSyncData(sqlite, pool) {
  const rows = sqlite.prepare('SELECT key, value, updated_at FROM sync_data').all();
  let count = 0;
  for (const row of rows) {
    await pool.query(
      `INSERT INTO sync_data (key, value, updated_at)
       VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      [row.key, row.value, row.updated_at]
    );
    count++;
  }
  return count;
}

async function importProposals(sqlite, pool) {
  let rows = [];
  try {
    rows = sqlite.prepare('SELECT * FROM pending_proposals').all();
  } catch (_) {
    return 0;
  }
  let count = 0;
  for (const row of rows) {
    await pool.query(
      `INSERT INTO pending_proposals
         (id, user_id, reason, payload, status, action_id, created_at, resolved_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status, resolved_at = EXCLUDED.resolved_at`,
      [
        row.id,
        row.user_id,
        row.reason,
        row.payload,
        row.status,
        row.action_id,
        row.created_at,
        row.resolved_at,
      ]
    );
    count++;
  }
  return count;
}

async function importAuditLog(sqlite, pool) {
  let rows = [];
  try {
    rows = sqlite.prepare('SELECT action_id, user_id, tool_name, payload, created_at FROM audit_log').all();
  } catch (_) {
    return 0;
  }
  let count = 0;
  for (const row of rows) {
    if (!row.action_id) continue;
    await pool.query(
      `INSERT INTO audit_log (action_id, user_id, tool_name, payload, created_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (action_id) DO NOTHING`,
      [row.action_id, row.user_id, row.tool_name, row.payload, row.created_at]
    );
    count++;
  }
  return count;
}

async function main() {
  if (!isPostgresConfigured()) {
    console.error('POSTGRES_URI or DATABASE_URL required');
    process.exit(1);
  }
  if (!require('fs').existsSync(sqlitePath)) {
    console.error('SQLite file not found:', sqlitePath);
    process.exit(1);
  }

  backupSqliteDb(sqlitePath);
  await runMigrations({ sqlitePath });

  const sqlite = new Database(sqlitePath, { readonly: true });
  const pool = getPool();

  const syncCount = await importSyncData(sqlite, pool);
  const proposalCount = await importProposals(sqlite, pool);
  const auditCount = await importAuditLog(sqlite, pool);

  sqlite.close();
  await closePool();

  console.log(
    JSON.stringify(
      {
        ok: true,
        sqlitePath,
        imported: { sync_data: syncCount, pending_proposals: proposalCount, audit_log: auditCount },
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
