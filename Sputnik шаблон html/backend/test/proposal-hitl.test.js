const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');

process.env.GCAL_MOCK = 'true';

const SyncService = require('../sync-service');
const GoogleCalendarService = require('../google-calendar-service');
const ProposalService = require('../proposal-service');

describe('GoogleCalendarService (mock)', () => {
  const gcal = new GoogleCalendarService();

  it('isConfigured in mock mode', () => {
    assert.equal(gcal.isConfigured(), true);
  });

  it('listEvents returns mock events', async () => {
    const events = await gcal.listEvents({
      timeMin: '2026-09-01T00:00:00Z',
      timeMax: '2026-09-02T00:00:00Z',
    });
    assert.ok(Array.isArray(events));
    assert.ok(events.length > 0);
  });

  it('createEvent returns mock event', async () => {
    const event = await gcal.createEvent({
      title: 'Test',
      startIso: '2026-09-01T10:00:00Z',
      endIso: '2026-09-01T11:00:00Z',
    });
    assert.equal(event.summary, 'Test');
    assert.ok(event.id);
  });
});

describe('ProposalService HITL', () => {
  let dbPath;
  let proposalService;

  before(() => {
    dbPath = path.join(os.tmpdir(), `sputnik-test-${Date.now()}.db`);
    const sync = new SyncService(dbPath);
    const gcal = new GoogleCalendarService();
    proposalService = new ProposalService(dbPath, gcal, sync);
  });

  after(() => {
    try {
      fs.unlinkSync(dbPath);
    } catch (_) {
      /* ignore */
    }
  });

  it('propose creates pending proposal', () => {
    const p = proposalService.propose({
      userId: 'user-1',
      reason: 'Перенести тренировку',
      gcalOperations: [
        {
          op: 'gcal_create_event',
          params: {
            title: 'Тренировка',
            startIso: '2026-09-02T10:00:00Z',
            endIso: '2026-09-02T11:00:00Z',
          },
        },
      ],
      sputnikOperations: [],
    });
    assert.equal(p.status, 'pending');
    assert.equal(p.userId, 'user-1');
    assert.ok(p.id);
  });

  it('apply executes gcal ops and sets approved', async () => {
    const p = proposalService.propose({
      userId: 'user-1',
      reason: 'Создать событие',
      gcalOperations: [
        {
          op: 'gcal_create_event',
          params: {
            title: 'Bachata',
            startIso: '2026-09-02T20:00:00Z',
            endIso: '2026-09-02T21:00:00Z',
          },
        },
      ],
    });
    const result = await proposalService.apply(p.id, 'action-test-1');
    assert.equal(result.proposal.status, 'approved');
    assert.ok(result.results.gcal.length === 1);
  });

  it('duplicate action_id returns error', async () => {
    const p = proposalService.propose({
      userId: 'user-1',
      reason: 'Test idempotency',
      gcalOperations: [],
    });
    await proposalService.apply(p.id, 'dup-action-id');
    await assert.rejects(
      () => proposalService.apply(p.id, 'dup-action-id'),
      (err) => err.code === 'DUPLICATE_ACTION'
    );
  });

  it('reject sets rejected status', () => {
    const p = proposalService.propose({
      userId: 'user-1',
      reason: 'Отмена',
      gcalOperations: [],
    });
    const rejected = proposalService.reject(p.id);
    assert.equal(rejected.status, 'rejected');
  });

  it('log_coach_note sputnik operation', async () => {
    const sync = new SyncService(dbPath);
    sync.saveFullDump({
      spheres: [],
      habits: [],
      dreams: [],
      milestones: {},
      settings: {},
      section_backgrounds: {},
    });
    const p = proposalService.propose({
      userId: 'user-1',
      reason: 'Инсайт',
      sputnikOperations: [
        {
          op: 'log_coach_note',
          params: { topic: 'burnout', insightText: 'Перегруз в понедельник' },
        },
      ],
    });
    const result = await proposalService.apply(p.id);
    assert.equal(result.results.sputnik[0].result.logged, true);
    const dump = sync.getFullDump();
    assert.ok(Array.isArray(dump.settings.coach_notes));
    assert.equal(dump.settings.coach_notes.length, 1);
  });

  it('calendar_move and calendar_delete patch calendar_events only', async () => {
    const sync = new SyncService(dbPath);
    sync.saveFullDump({
      spheres: [{ id: 'keep-me' }],
      habits: [{ id: 'h1', name: 'Run' }],
      dreams: [],
      milestones: {},
      settings: { timezone: 'Europe/Moscow' },
      section_backgrounds: {},
      calendar_events: [
        {
          id: 'cev-1',
          kind: 'task',
          title: 'Утренняя задача',
          start: '2026-09-15T10:00:00',
          end: '2026-09-15T11:00:00',
          updatedAt: '2026-09-15T09:00:00',
        },
        {
          id: 'cev-2',
          kind: 'habit',
          title: 'Пробежка',
          start: '2026-09-15T18:00:00',
          end: '2026-09-15T19:00:00',
          updatedAt: '2026-09-15T09:00:00',
        },
      ],
    });

    const moveP = proposalService.propose({
      userId: 'user-1',
      reason: 'Перенос',
      sputnikOperations: [
        {
          op: 'calendar_move',
          params: {
            event_id: 'cev-1',
            start: '2026-09-15T12:00:00',
            end: '2026-09-15T13:00:00',
          },
        },
      ],
    });
    const moved = await proposalService.apply(moveP.id, 'cal-move-1');
    assert.equal(moved.results.sputnik[0].result.start, '2026-09-15T12:00:00');
    let dump = sync.getFullDump();
    assert.equal(dump.calendar_events.find((e) => e.id === 'cev-1').start, '2026-09-15T12:00:00');
    assert.equal(dump.spheres[0].id, 'keep-me');
    assert.equal(dump.habits[0].id, 'h1');
    assert.equal(dump.settings.timezone, 'Europe/Moscow');

    const delP = proposalService.propose({
      userId: 'user-1',
      reason: 'Удаление',
      sputnikOperations: [
        { op: 'calendar_delete', params: { event_id: 'cev-2' } },
      ],
    });
    const deleted = await proposalService.apply(delP.id, 'cal-del-1');
    assert.equal(deleted.results.sputnik[0].result.deleted, true);
    dump = sync.getFullDump();
    assert.equal(dump.calendar_events.length, 1);
    assert.equal(dump.calendar_events[0].id, 'cev-1');
    assert.equal(dump.habits.length, 1);
  });

  it('calendar_move missing event_id fails gracefully', async () => {
    const sync = new SyncService(dbPath);
    sync.saveFullDump({
      spheres: [],
      habits: [],
      dreams: [],
      milestones: {},
      settings: {},
      section_backgrounds: {},
      calendar_events: [],
    });
    const p = proposalService.propose({
      userId: 'user-1',
      reason: 'bad move',
      sputnikOperations: [
        {
          op: 'calendar_move',
          params: {
            event_id: 'missing',
            start: '2026-09-15T12:00:00',
            end: '2026-09-15T13:00:00',
          },
        },
      ],
    });
    await assert.rejects(() => proposalService.apply(p.id, 'cal-miss-1'), /not found/);
  });
});
