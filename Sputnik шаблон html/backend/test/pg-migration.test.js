const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { backupSqliteDb } = require('../pg-migration-service');

describe('pg-migration-service backup', () => {
  let tmpDb;

  before(() => {
    tmpDb = path.join(os.tmpdir(), `sputnik-backup-test-${Date.now()}.db`);
    fs.writeFileSync(tmpDb, 'sqlite-test');
  });

  after(() => {
    try {
      fs.unlinkSync(tmpDb);
      const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const bak = `${tmpDb}.bak.${date}`;
      if (fs.existsSync(bak)) fs.unlinkSync(bak);
    } catch (_) {
      /* ignore */
    }
  });

  it('creates .bak.YYYYMMDD before DDL', () => {
    const result = backupSqliteDb(tmpDb);
    assert.equal(result.backedUp, true);
    assert.ok(fs.existsSync(result.path));
    assert.ok(result.path.includes('.bak.'));
  });

  it('skips duplicate backup same day', () => {
    const first = backupSqliteDb(tmpDb);
    const second = backupSqliteDb(tmpDb);
    assert.equal(second.skipped, true);
    assert.equal(second.path, first.path);
  });
});

describe('storage-factory', () => {
  it('defaults to sqlite mode without DATABASE_URL', async () => {
    const prev = { ...process.env };
    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URI;
    process.env.STORAGE_MODE = 'sqlite';

    const { createStorageServices } = require('../storage-factory');
    const tmpDb = path.join(os.tmpdir(), `sputnik-factory-${Date.now()}.db`);
    const { storageStatus } = await createStorageServices({
      sqlitePath: tmpDb,
      googleCalendarService: { isConfigured: () => false },
    });

    assert.equal(storageStatus.mode, 'sqlite');
    assert.equal(storageStatus.sqlite, true);

    Object.assign(process.env, prev);
    try {
      fs.unlinkSync(tmpDb);
    } catch (_) {
      /* ignore */
    }
  });
});

describe('PostgreSQL integration', () => {
  it('migrations + dual-write when DATABASE_URL set', async (t) => {
    const uri = process.env.DATABASE_URL || process.env.POSTGRES_URI;
    if (!uri) {
      t.skip('DATABASE_URL not set — start docker-compose.postgres.yml for integration test');
      return;
    }

    process.env.STORAGE_MODE = 'dual-write';
    process.env.GCAL_MOCK = 'true';

    const tmpDb = path.join(os.tmpdir(), `sputnik-pg-int-${Date.now()}.db`);
    const SyncService = require('../sync-service');
    const sqlite = new SyncService(tmpDb);
    sqlite.saveFullDump({
      spheres: [{ id: 's1', name: 'Test' }],
      habits: [],
      dreams: [],
      milestones: {},
      settings: {},
      section_backgrounds: {},
    });

    const { createStorageServices } = require('../storage-factory');
    const GoogleCalendarService = require('../google-calendar-service');
    const { syncService, storageStatus } = await createStorageServices({
      sqlitePath: tmpDb,
      googleCalendarService: new GoogleCalendarService(),
    });

    assert.equal(storageStatus.mode, 'dual-write');
    assert.equal(storageStatus.postgres, true);
    assert.ok(storageStatus.schemaVersion >= 1);

    const dump = await syncService.getFullDumpAsync();
    assert.ok(Array.isArray(dump.spheres));
    assert.equal(dump.spheres[0].id, 's1');

    const { closePool } = require('../postgres-pool');
    await closePool();
    try {
      fs.unlinkSync(tmpDb);
    } catch (_) {
      /* ignore */
    }
  });
});
