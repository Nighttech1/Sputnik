const SyncService = require('./sync-service');
const SyncServicePg = require('./sync-service-pg');
const DualWriteSyncService = require('./dual-write-sync-service');
const ProposalService = require('./proposal-service');
const ProposalServicePg = require('./proposal-service-pg');
const { getPool, isPostgresConfigured, pingPostgres } = require('./postgres-pool');
const { runMigrations } = require('./pg-migration-service');

function getStorageMode() {
  return (process.env.STORAGE_MODE || 'sqlite').toLowerCase();
}

function getReadSource() {
  return (process.env.STORAGE_READ || 'sqlite').toLowerCase();
}

/**
 * Wrap sync ProposalService (sync API) with async facade + optional PG mirror.
 */
class ProposalServiceDual {
  constructor(sqliteSvc, pgSvc, readSource) {
    this.sqlite = sqliteSvc;
    this.pg = pgSvc;
    this.readSource = readSource;
  }

  async propose(args) {
    const p = this.sqlite.propose(args);
    if (this.pg) {
      await this.pg.upsertProposal(p).catch((err) => {
        console.error('[dual-write] PG proposal mirror failed:', err.message);
      });
    }
    return p;
  }

  async getById(id) {
    if (this.readSource === 'postgres' && this.pg) {
      return this.pg.getById(id);
    }
    return this.sqlite.getById(id);
  }

  async listByUser(userId, status) {
    if (this.readSource === 'postgres' && this.pg) {
      return this.pg.listByUser(userId, status);
    }
    return this.sqlite.listByUser(userId, status);
  }

  async reject(id) {
    const p = this.sqlite.reject(id);
    if (this.pg) {
      await this.pg.upsertProposal(p).catch((err) => {
        console.error('[dual-write] PG proposal reject mirror failed:', err.message);
      });
    }
    return p;
  }

  async apply(id, actionId) {
    const result = await this.sqlite.apply(id, actionId);
    if (this.pg && result.proposal) {
      await this.pg.upsertProposal(result.proposal).catch((err) => {
        console.error('[dual-write] PG proposal apply mirror failed:', err.message);
      });
    }
    return result;
  }
}

async function createStorageServices({ sqlitePath, googleCalendarService }) {
  const mode = getStorageMode();
  const readSource = getReadSource();
  const sqliteSync = new SyncService(sqlitePath);
  let pgSync = null;
  let migrationResult = null;

  if (isPostgresConfigured() && mode !== 'sqlite') {
    migrationResult = await runMigrations({ sqlitePath });
    if (!migrationResult.ok) {
      console.warn('PostgreSQL migrations skipped:', migrationResult.reason);
    } else if (migrationResult.migrations?.length) {
      console.log('PostgreSQL migrations applied:', migrationResult.migrations);
    }
    pgSync = new SyncServicePg(getPool());
  }

  let syncService;
  if (mode === 'postgres' && pgSync) {
    syncService = {
      getFullDump: () => {
        throw new Error('Use async getFullDump with STORAGE_MODE=postgres');
      },
      getFullDumpAsync: () => pgSync.getFullDump(),
      getSyncMeta: () => {
        throw new Error('Use async getSyncMeta with STORAGE_MODE=postgres');
      },
      getSyncMetaAsync: () => pgSync.getSyncMeta(),
      bumpSyncRevision: () => {
        throw new Error('Use async bumpSyncRevision with STORAGE_MODE=postgres');
      },
      bumpSyncRevisionAsync: () => pgSync.bumpSyncRevision(),
      saveFullDump: (dump) => {
        throw new Error('Use async saveFullDump with STORAGE_MODE=postgres');
      },
      saveFullDumpAsync: (dump) => pgSync.saveFullDump(dump),
      close: () => sqliteSync.close(),
      _pg: true,
    };
  } else if (mode === 'dual-write' && pgSync) {
    syncService = new DualWriteSyncService(sqliteSync, pgSync, { readSource });
  } else {
    syncService = sqliteSync;
  }

  const sqliteProposals = new ProposalService(sqlitePath, googleCalendarService, syncService);
  let proposalService;

  if (mode === 'postgres' && pgSync) {
    proposalService = new ProposalServicePg(getPool(), googleCalendarService, syncService);
  } else if (mode === 'dual-write' && pgSync) {
    const pgProposals = new ProposalServicePg(getPool(), googleCalendarService, syncService);
    proposalService = new ProposalServiceDual(sqliteProposals, pgProposals, readSource);
  } else {
    proposalService = {
      propose: (a) => Promise.resolve(sqliteProposals.propose(a)),
      getById: (id) => Promise.resolve(sqliteProposals.getById(id)),
      listByUser: (u, s) => Promise.resolve(sqliteProposals.listByUser(u, s)),
      reject: (id) => Promise.resolve(sqliteProposals.reject(id)),
      apply: (id, a) => sqliteProposals.apply(id, a),
      writeAudit: (a) => Promise.resolve(sqliteProposals.writeAudit(a)),
      logCoachNote: (a) => Promise.resolve(sqliteProposals.logCoachNote(a)),
      integrityCheck: () => Promise.resolve(sqliteProposals.integrityCheck()),
    };
  }

  const pgPing = await pingPostgres();

  return {
    syncService,
    proposalService,
    storageStatus: {
      mode,
      readSource,
      sqlite: true,
      postgres: pgPing.ok,
      postgresReason: pgPing.reason,
      migration: migrationResult,
      schemaVersion: migrationResult?.currentVersion ?? null,
    },
  };
}

module.exports = {
  createStorageServices,
  getStorageMode,
  getReadSource,
  ProposalServiceDual,
};
