const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');

process.env.GCAL_MOCK = 'true';

const SyncService = require('../sync-service');
const GoogleCalendarService = require('../google-calendar-service');
const ProposalService = require('../proposal-service');

describe('Wave 3 — GCal HITL', () => {
  let dbPath;
  let proposalService;
  let gcal;

  before(() => {
    dbPath = path.join(os.tmpdir(), `gcal-w3-${Date.now()}.db`);
    const sync = new SyncService(dbPath);
    gcal = new GoogleCalendarService();
    proposalService = new ProposalService(dbPath, gcal, sync);
  });

  after(() => {
    try {
      fs.unlinkSync(dbPath);
    } catch (_) {
      /* ignore */
    }
  });

  it('getStatus reports mock mode', () => {
    const status = gcal.getStatus();
    assert.equal(status.mock, true);
    assert.equal(status.configured, true);
  });

  it('normalize event_id → eventId on patch', async () => {
    const result = await gcal.executeOperation({
      op: 'gcal_patch_event',
      params: {
        event_id: 'evt-1',
        start_iso: '2026-09-02T18:00:00+03:00',
      },
    });
    assert.equal(result.id, 'evt-1');
  });

  it('apply skips gcal_list_events (read-only)', async () => {
    const p = proposalService.propose({
      userId: 'u1',
      reason: 'list only',
      gcalOperations: [{ op: 'gcal_list_events', params: { time_min: '2026-09-01T00:00:00Z' } }],
    });
    const result = await proposalService.apply(p.id);
    assert.equal(result.results.gcal.length, 0);
  });

  it('apply runs mutating gcal op', async () => {
    const p = proposalService.propose({
      userId: 'u1',
      reason: 'patch meeting',
      gcalOperations: [
        {
          op: 'gcal_patch_event',
          params: {
            event_id: 'mock-event-1',
            start_iso: '2026-09-02T18:00:00+03:00',
            end_iso: '2026-09-02T19:00:00+03:00',
          },
        },
      ],
    });
    const result = await proposalService.apply(p.id);
    assert.equal(result.results.gcal.length, 1);
    assert.equal(result.results.gcal[0].op, 'gcal_patch_event');
  });
});
