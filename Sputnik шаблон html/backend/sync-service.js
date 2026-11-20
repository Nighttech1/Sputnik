const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

/**
 * Сервис синхронизации данных Sputnik
 * Хранит spheres, habits, dreams, milestones, settings, calendar_events в SQLite
 * Схема данных соответствует ARCHITECTURE.md и index.html
 * Путь по умолчанию: /root/Sputnik (облачный сервер)
 *
 * C-148: server-owned sync_meta { syncRevision, updatedAt } — не в DUMP_KEYS.
 */
class SyncService {
  constructor(dbPath) {
    this.dbPath = dbPath || path.join(process.cwd(), 'sputnik_data.db');
    this.ensureDirectoryExists();
    this.db = new Database(this.dbPath);
    this.initSchema();
  }

  /** Keys written by saveFullDump (additive — never DROP). sync_meta is server-owned. */
  static DUMP_KEYS = [
    'spheres',
    'habits',
    'dreams',
    'milestones',
    'settings',
    'section_backgrounds',
    'calendar_events',
  ];

  /** Additive meta key — never accepted from client dump body. */
  static META_KEY = 'sync_meta';

  ensureDirectoryExists() {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sync_data (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER DEFAULT (strftime('%s', 'now') * 1000)
      );
    `);
  }

  /**
   * Server-owned sync revision. Missing row → { syncRevision: 0, updatedAt: null } (no write).
   */
  getSyncMeta() {
    const row = this.db
      .prepare('SELECT value, updated_at FROM sync_data WHERE key = ?')
      .get(SyncService.META_KEY);
    if (!row) {
      return { syncRevision: 0, updatedAt: null };
    }
    try {
      const data = JSON.parse(row.value);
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
    } catch (e) {
      console.error('Ошибка парсинга sync_meta:', e.message);
      return { syncRevision: 0, updatedAt: null };
    }
  }

  /**
   * Monotonic bump after any successful dump mutate. Bootstrap: 0 → 1.
   */
  bumpSyncRevision() {
    const current = this.getSyncMeta();
    const now = Date.now();
    const next = (current.syncRevision || 0) + 1;
    const meta = { syncRevision: next, updatedAt: now };
    this.db
      .prepare(
        `INSERT OR REPLACE INTO sync_data (key, value, updated_at)
         VALUES (?, ?, ?)`
      )
      .run(SyncService.META_KEY, JSON.stringify(meta), now);
    return meta;
  }

  /**
   * Получить полный дамп данных для синхронизации
   * (без sync_meta — клиент не должен его перезаписывать)
   */
  getFullDump() {
    const rows = this.db.prepare('SELECT key, value FROM sync_data').all();
    const result = {
      spheres: [],
      habits: [],
      dreams: [],
      milestones: {},
      settings: {},
      section_backgrounds: {},
      calendar_events: [],
    };

    for (const row of rows) {
      if (row.key === SyncService.META_KEY) continue;
      try {
        const data = JSON.parse(row.value);
        result[row.key] = data;
      } catch (e) {
        console.error(`Ошибка парсинга ${row.key}:`, e.message);
      }
    }

    return result;
  }

  /**
   * Сохранить полный дамп данных (только DUMP_KEYS; sync_meta не трогаем)
   */
  saveFullDump(dump) {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO sync_data (key, value, updated_at)
      VALUES (?, ?, ?)
    `);

    const keys = SyncService.DUMP_KEYS;
    const now = Date.now();

    const run = this.db.transaction(() => {
      for (const key of keys) {
        const value = dump[key];
        if (value !== undefined) {
          stmt.run(key, JSON.stringify(value), now);
        }
      }
    });

    run();
    return { success: true, message: 'Данные сохранены' };
  }

  close() {
    this.db.close();
  }
}

module.exports = SyncService;
