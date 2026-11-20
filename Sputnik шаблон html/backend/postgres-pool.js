const { Pool } = require('pg');

let pool = null;

function getPostgresUri() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URI ||
    process.env.AEDIFICA_POSTGRES_URI ||
    ''
  ).trim();
}

function isPostgresConfigured() {
  return Boolean(getPostgresUri());
}

function getPool() {
  if (!isPostgresConfigured()) {
    return null;
  }
  if (!pool) {
    pool = new Pool({
      connectionString: getPostgresUri(),
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
    });
    pool.on('error', (err) => {
      console.error('PostgreSQL pool error:', err.message);
    });
  }
  return pool;
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

async function pingPostgres() {
  const p = getPool();
  if (!p) return { ok: false, reason: 'not_configured' };
  try {
    const res = await p.query('SELECT 1 AS ok');
    return { ok: res.rows[0]?.ok === 1 };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

module.exports = {
  getPool,
  closePool,
  pingPostgres,
  getPostgresUri,
  isPostgresConfigured,
};
