const { getPool } = require('./postgres-pool');

const SYNC_KEYS = [
  'spheres',
  'habits',
  'dreams',
  'milestones',
  'settings',
  'section_backgrounds',
  'calendar_events',
];

const META_KEY = 'sync_meta';

/**
 * PostgreSQL sync store — mirrors SyncService API (async).
 * C-148: server-owned sync_meta parity with SQLite.
 */
class SyncServicePg {
  constructor(pool) {
    this.pool = pool || getPool();
  }

  async getSyncMeta() {
    const res = await this.pool.query(
      'SELECT value, updated_at FROM sync_data WHERE key = $1',
      [META_KEY]
    );
    if (!res.rows.length) {
      return { syncRevision: 0, updatedAt: null };
    }
    const row = res.rows[0];
    const data = row.value && typeof row.value === 'object' ? row.value : {};
    const rev = Number(data.syncRevision);
    return {
      syncRevision: Number.isFinite(rev) && rev >= 0 ? Math.floor(rev) : 0,
      updatedAt:
        data.updatedAt != null && Number.isFinite(Number(data.updatedAt))
          ? Number(data.updatedAt)
          : row.updated_at != null
            ? Number(row.updated_at)
            : null,
    };
  }

  async bumpSyncRevision() {
    const current = await this.getSyncMeta();
    const now = Date.now();
    const next = (current.syncRevision || 0) + 1;
    const meta = { syncRevision: next, updatedAt: now };
    await this.pool.query(
      `INSERT INTO sync_data (key, value, updated_at)
       VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      [META_KEY, JSON.stringify(meta), now]
    );
    return meta;
  }

  /** Write identical meta (used by dual-write mirror after SQLite bump). */
  async writeSyncMeta(meta) {
    const now =
      meta && meta.updatedAt != null && Number.isFinite(Number(meta.updatedAt))
        ? Number(meta.updatedAt)
        : Date.now();
    const payload = {
      syncRevision: Math.floor(Number(meta.syncRevision) || 0),
      updatedAt: now,
    };
    await this.pool.query(
      `INSERT INTO sync_data (key, value, updated_at)
       VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      [META_KEY, JSON.stringify(payload), now]
    );
    return payload;
  }

  async getFullDump() {
    const res = await this.pool.query('SELECT key, value FROM sync_data');
    const result = {
      spheres: [],
      habits: [],
      dreams: [],
      milestones: {},
      settings: {},
      section_backgrounds: {},
      calendar_events: [],
    };
    for (const row of res.rows) {
      if (row.key === META_KEY) continue;
      result[row.key] = row.value;
    }
    return result;
  }

  async saveFullDump(dump) {
    const client = await this.pool.connect();
    const now = Date.now();
    try {
      await client.query('BEGIN');
      for (const key of SYNC_KEYS) {
        const value = dump[key];
        if (value !== undefined) {
          await client.query(
            `INSERT INTO sync_data (key, value, updated_at)
             VALUES ($1, $2::jsonb, $3)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
            [key, JSON.stringify(value), now]
          );
        }
      }
      await client.query('COMMIT');
      return { success: true, message: 'Данные сохранены (PostgreSQL)' };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // Sync API compatibility for ProposalService (sync callers)
  getFullDumpSync() {
    throw new Error('Use async getFullDump() with PostgreSQL storage');
  }
}

module.exports = SyncServicePg;
