const fs = require('fs');
const path = require('path');
const { getPool, isPostgresConfigured } = require('./postgres-pool');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/**
 * Backup SQLite file before any DDL (safe-db-migrations).
 */
function backupSqliteDb(sqlitePath) {
  if (!sqlitePath || !fs.existsSync(sqlitePath)) {
    return { backedUp: false, reason: 'file_not_found' };
  }
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const backupPath = `${sqlitePath}.bak.${date}`;
  if (fs.existsSync(backupPath)) {
    return { backedUp: true, path: backupPath, skipped: true };
  }
  fs.copyFileSync(sqlitePath, backupPath);
  return { backedUp: true, path: backupPath };
}

async function getAppliedVersion(client) {
  try {
    const res = await client.query(
      `SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations`
    );
    return Number(res.rows[0]?.version || 0);
  } catch (err) {
    if (err.code === '42P01') return 0;
    throw err;
  }
}

async function applyMigrationFile(client, version, filePath) {
  const sql = fs.readFileSync(filePath, 'utf8');
  await client.query('BEGIN');
  try {
    await client.query(sql);
    await client.query(
      `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
      [version]
    );
    await client.query('COMMIT');
    return { version, file: path.basename(filePath), applied: true };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

/**
 * Run pending PostgreSQL migrations. Backs up SQLite before first PG DDL.
 */
async function runMigrations({ sqlitePath } = {}) {
  if (!isPostgresConfigured()) {
    return { ok: false, reason: 'postgres_not_configured' };
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    if (sqlitePath) {
      backupSqliteDb(sqlitePath);
    }

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const applied = await getAppliedVersion(client);
    const results = [];

    for (const file of files) {
      const match = file.match(/^(\d+)_/);
      if (!match) continue;
      const version = Number(match[1]);
      if (version <= applied) continue;
      const filePath = path.join(MIGRATIONS_DIR, file);
      results.push(await applyMigrationFile(client, version, filePath));
    }

    const currentVersion = await getAppliedVersion(client);
    return { ok: true, applied, currentVersion, migrations: results };
  } finally {
    client.release();
  }
}

module.exports = {
  backupSqliteDb,
  runMigrations,
  getAppliedVersion,
};
