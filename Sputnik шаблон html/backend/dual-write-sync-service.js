/**
 * Dual-write sync: SQLite primary + PostgreSQL mirror.
 * Read source: STORAGE_READ=sqlite|postgres (default sqlite).
 * C-148: getSyncMeta / bumpSyncRevision — SQLite owns counter; PG mirrors meta.
 */
class DualWriteSyncService {
  constructor(sqliteService, pgService, options = {}) {
    this.sqlite = sqliteService;
    this.pg = pgService;
    this.readSource = options.readSource || process.env.STORAGE_READ || 'sqlite';
  }

  getFullDump() {
    if (this.readSource === 'postgres' && this.pg) {
      throw new Error('DualWriteSyncService.getFullDump: use getFullDumpAsync for postgres read');
    }
    return this.sqlite.getFullDump();
  }

  async getFullDumpAsync() {
    if (this.readSource === 'postgres' && this.pg) {
      return this.pg.getFullDump();
    }
    return this.sqlite.getFullDump();
  }

  getSyncMeta() {
    if (this.readSource === 'postgres' && this.pg) {
      throw new Error('DualWriteSyncService.getSyncMeta: use getSyncMetaAsync for postgres read');
    }
    return this.sqlite.getSyncMeta();
  }

  async getSyncMetaAsync() {
    if (this.readSource === 'postgres' && this.pg) {
      return this.pg.getSyncMeta();
    }
    return this.sqlite.getSyncMeta();
  }

  bumpSyncRevision() {
    const meta = this.sqlite.bumpSyncRevision();
    if (this.pg && typeof this.pg.writeSyncMeta === 'function') {
      this.pg.writeSyncMeta(meta).catch((err) => {
        console.error('[dual-write] PG sync_meta mirror failed:', err.message);
      });
    }
    return meta;
  }

  async bumpSyncRevisionAsync() {
    const meta = this.sqlite.bumpSyncRevision();
    if (this.pg && typeof this.pg.writeSyncMeta === 'function') {
      await this.pg.writeSyncMeta(meta);
    }
    return meta;
  }

  saveFullDump(dump) {
    const result = this.sqlite.saveFullDump(dump);
    if (this.pg) {
      this.pg.saveFullDump(dump).catch((err) => {
        console.error('[dual-write] PG sync write failed:', err.message);
      });
    }
    return result;
  }

  async saveFullDumpAsync(dump) {
    const sqliteResult = this.sqlite.saveFullDump(dump);
    if (this.pg) {
      await this.pg.saveFullDump(dump);
    }
    return sqliteResult;
  }

  close() {
    if (this.sqlite.close) this.sqlite.close();
  }
}

module.exports = DualWriteSyncService;
