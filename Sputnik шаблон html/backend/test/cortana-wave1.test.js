const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');

process.env.GCAL_MOCK = 'true';

const SyncService = require('../sync-service');
const GoogleCalendarService = require('../google-calendar-service');
const ProposalService = require('../proposal-service');
const { buildCortanaContext } = require('../cortana-context');

describe('Cortana Wave 1 — SQLite schema (C-01)', () => {
  let dbPath;
  let proposalService;

  before(() => {
    dbPath = path.join(os.tmpdir(), `cortana-w1-${Date.now()}.db`);
    const sync = new SyncService(dbPath);
    proposalService = new ProposalService(dbPath, new GoogleCalendarService(), sync);
  });

  after(() => {
    try {
      fs.unlinkSync(dbPath);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const bak = `${dbPath}.bak.${stamp}`;
      if (fs.existsSync(bak)) fs.unlinkSync(bak);
    } catch (_) {
      /* ignore */
    }
  });

  it('PRAGMA integrity_check = ok after migration', () => {
    assert.equal(proposalService.integrityCheck(), true);
  });

  it('coach_notes table accepts rows', () => {
    const note = proposalService.logCoachNote({
      userId: 'user-1',
      topic: 'burnout',
      insightText: 'Перегруз в понедельник',
    });
    assert.equal(note.topic, 'burnout');
    assert.ok(note.id > 0);
    const list = proposalService.listCoachNotes('user-1');
    assert.equal(list.length, 1);
  });

  it('writeAudit is idempotent by action_id', () => {
    proposalService.writeAudit({
      actionId: 'audit-dup-1',
      userId: 'user-1',
      toolName: 'test_tool',
      payload: { ok: true },
    });
    assert.throws(
      () =>
        proposalService.writeAudit({
          actionId: 'audit-dup-1',
          userId: 'user-1',
          toolName: 'test_tool',
          payload: { ok: true },
        }),
      (err) => err.code === 'DUPLICATE_ACTION'
    );
  });
});

describe('Cortana Wave 1 — context builder (C-02)', () => {
  it('maps sync dump to objectives/biometrics/path/temporal', () => {
    const ctx = buildCortanaContext({
      spheres: [{ id: 's1', name: 'Work' }],
      habits: [{ id: 'h1', name: 'Run' }],
      dreams: [{ id: 'd1' }],
      milestones: { '30': { spherePaths: {} } },
      settings: {
        calendarId: 'test@gmail.com',
        timezone: 'Europe/Moscow',
      },
    });
    assert.equal(ctx.objectives.length, 1);
    assert.equal(ctx.biometrics.length, 1);
    assert.ok(ctx.path.milestones['30']);
    assert.equal(ctx.temporal.calendarId, 'test@gmail.com');
    assert.equal(ctx.temporal.timezone, 'Europe/Moscow');
    assert.equal(ctx.meta.sphereCount, 1);
    assert.equal(ctx.meta.habitCount, 1);
  });

  it('C-29 meta counts month goals and filled path milestones', () => {
    const ctx = buildCortanaContext({
      spheres: [
        {
          id: 'work',
          name: 'Work',
          months: {
            '2026-09': { goals: [{ id: '1', text: 'Ship' }, { id: '2', text: '' }] },
          },
        },
      ],
      habits: [],
      dreams: [],
      milestones: {
        '30': { spherePaths: { work: 'Build base' } },
        '35': { spherePaths: { work: '  ' } },
      },
      settings: {},
    });
    assert.equal(ctx.meta.monthGoalCount, 1);
    assert.equal(ctx.meta.pathMilestonesFilled, 1);
    assert.equal(ctx.objectives[0].months['2026-09'].goals[0].text, 'Ship');
  });
});

describe('Cortana Wave 1 — proposal CRUD via service (C-02)', () => {
  let dbPath;
  let proposalService;

  before(() => {
    dbPath = path.join(os.tmpdir(), `cortana-w1-proposals-${Date.now()}.db`);
    const sync = new SyncService(dbPath);
    proposalService = new ProposalService(dbPath, new GoogleCalendarService(), sync);
  });

  after(() => {
    try {
      fs.unlinkSync(dbPath);
    } catch (_) {
      /* ignore */
    }
  });

  it('create → read → resolve rejected', () => {
    const created = proposalService.propose({
      userId: 'user-1',
      reason: 'Тест волны 1',
      gcalOperations: [],
      sputnikOperations: [],
    });
    const fetched = proposalService.getById(created.id);
    assert.equal(fetched.status, 'pending');
    const rejected = proposalService.reject(created.id);
    assert.equal(rejected.status, 'rejected');
    assert.ok(rejected.resolvedAt);
  });
});
