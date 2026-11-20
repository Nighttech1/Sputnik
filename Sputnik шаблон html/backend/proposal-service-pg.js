const crypto = require('crypto');
const { getPool } = require('./postgres-pool');

/**
 * PostgreSQL HITL proposal storage (async). Mirrors ProposalService API.
 */
class ProposalServicePg {
  constructor(pool, googleCalendarService, syncService) {
    this.pool = pool || getPool();
    this.gcal = googleCalendarService;
    this.sync = syncService;
  }

  _rowToProposal(row) {
    if (!row) return null;
    const payload =
      typeof row.payload === 'object' ? row.payload : JSON.parse(row.payload || '{}');
    return {
      id: row.id,
      userId: row.user_id,
      reason: row.reason,
      payload,
      status: row.status,
      actionId: row.action_id,
      createdAt: Number(row.created_at),
      resolvedAt: row.resolved_at != null ? Number(row.resolved_at) : null,
    };
  }

  async upsertProposal(proposal) {
    await this.pool.query(
      `INSERT INTO pending_proposals
         (id, user_id, reason, payload, status, action_id, created_at, resolved_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         reason = EXCLUDED.reason,
         payload = EXCLUDED.payload,
         status = EXCLUDED.status,
         action_id = EXCLUDED.action_id,
         resolved_at = EXCLUDED.resolved_at`,
      [
        proposal.id,
        proposal.userId,
        proposal.reason || '',
        JSON.stringify(proposal.payload),
        proposal.status,
        proposal.actionId,
        proposal.createdAt,
        proposal.resolvedAt,
      ]
    );
  }

  async propose({ userId, reason, gcalOperations = [], sputnikOperations = [], actionId }) {
    if (!userId) throw new Error('userId is required');
    const id = crypto.randomUUID();
    const now = Date.now();
    const payload = { gcalOperations, sputnikOperations };
    const finalActionId = actionId || `propose-${id}`;

    await this.pool.query(
      `INSERT INTO pending_proposals
         (id, user_id, reason, payload, status, action_id, created_at)
       VALUES ($1, $2, $3, $4::jsonb, 'pending', $5, $6)`,
      [id, userId, reason || '', JSON.stringify(payload), finalActionId, now]
    );
    return this.getById(id);
  }

  async getById(id) {
    const res = await this.pool.query('SELECT * FROM pending_proposals WHERE id = $1', [id]);
    return this._rowToProposal(res.rows[0]);
  }

  async listByUser(userId, status) {
    let sql = 'SELECT * FROM pending_proposals WHERE user_id = $1';
    const params = [userId];
    if (status) {
      sql += ' AND status = $2';
      params.push(status);
    }
    sql += ' ORDER BY created_at DESC';
    const res = await this.pool.query(sql, params);
    return res.rows.map((r) => this._rowToProposal(r));
  }

  async reject(id) {
    const proposal = await this.getById(id);
    if (!proposal) throw new Error('Proposal not found');
    if (proposal.status !== 'pending') {
      throw new Error(`Proposal already ${proposal.status}`);
    }
    const now = Date.now();
    await this.pool.query(
      `UPDATE pending_proposals SET status = 'rejected', resolved_at = $1 WHERE id = $2`,
      [now, id]
    );
    return this.getById(id);
  }

  async _checkAuditIdempotency(actionId) {
    if (!actionId) return false;
    const res = await this.pool.query('SELECT id FROM audit_log WHERE action_id = $1', [
      actionId,
    ]);
    return res.rows.length > 0;
  }

  async _writeAudit({ actionId, userId, toolName, payload }) {
    const now = Date.now();
    await this.pool.query(
      `INSERT INTO audit_log (action_id, user_id, tool_name, payload, created_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [actionId, userId, toolName, JSON.stringify(payload), now]
    );
  }

  async _getSyncDump() {
    if (this.sync.getFullDumpAsync) {
      return this.sync.getFullDumpAsync();
    }
    return this.sync.getFullDump();
  }

  async _saveSyncDump(dump) {
    // C-148: bump server-owned revision after any HITL dump mutate
    if (this.sync.saveFullDumpAsync) {
      await this.sync.saveFullDumpAsync(dump);
    } else {
      this.sync.saveFullDump(dump);
    }
    if (this.sync.bumpSyncRevisionAsync) {
      return this.sync.bumpSyncRevisionAsync();
    }
    if (typeof this.sync.bumpSyncRevision === 'function') {
      return this.sync.bumpSyncRevision();
    }
    return null;
  }

  async _executeSputnikOperation(operation) {
    const { op, params = {} } = operation;
    const dump = await this._getSyncDump();

    switch (op) {
      case 'toggle_habit': {
        const { habitIdOrName, status } = params;
        const habits = Array.isArray(dump.habits) ? [...dump.habits] : [];
        const idx = habits.findIndex(
          (h) =>
            h.id === habitIdOrName ||
            (h.name && String(h.name).toLowerCase() === String(habitIdOrName).toLowerCase())
        );
        if (idx === -1) throw new Error(`Habit not found: ${habitIdOrName}`);
        habits[idx] = { ...habits[idx], completed: Boolean(status) };
        await this._saveSyncDump({ ...dump, habits });
        return { op, habitId: habits[idx].id, status: Boolean(status) };
      }
      case 'update_objective_progress': {
        const { objectiveId, deltaOrValue } = params;
        const spheres = Array.isArray(dump.spheres) ? dump.spheres.map((s) => ({ ...s })) : [];
        let updated = false;
        for (const sphere of spheres) {
          const goals = sphere.goals || sphere.objectives || [];
          for (const goal of goals) {
            if (goal.id === objectiveId) {
              const current = Number(goal.progress || goal.current || 0);
              goal.progress =
                typeof deltaOrValue === 'number' && Math.abs(deltaOrValue) < 1000
                  ? current + deltaOrValue
                  : deltaOrValue;
              updated = true;
            }
          }
        }
        if (!updated) throw new Error(`Objective not found: ${objectiveId}`);
        await this._saveSyncDump({ ...dump, spheres });
        return { op, objectiveId, value: deltaOrValue };
      }
      case 'log_coach_note': {
        const { topic, insightText } = params;
        const settings = { ...(dump.settings || {}) };
        const notes = Array.isArray(settings.coach_notes) ? [...settings.coach_notes] : [];
        notes.push({
          id: crypto.randomUUID(),
          topic: topic || 'reflection',
          text: insightText,
          createdAt: Date.now(),
        });
        settings.coach_notes = notes;
        await this._saveSyncDump({ ...dump, settings });
        return { op, topic, logged: true };
      }
      case 'calendar_list': {
        const events = Array.isArray(dump.calendar_events) ? dump.calendar_events : [];
        const timeMin = params.time_min || params.timeMin || null;
        const timeMax = params.time_max || params.timeMax || null;
        const filtered = events.filter((ev) => {
          if (!ev || typeof ev !== 'object') return false;
          const start = String(ev.start || '');
          if (timeMin && start && start < String(timeMin)) return false;
          if (timeMax && start && start > String(timeMax)) return false;
          return true;
        });
        return {
          op,
          events: filtered.map((ev) => ({
            id: ev.id,
            title: ev.title,
            start: ev.start,
            end: ev.end,
            kind: ev.kind,
          })),
          count: filtered.length,
        };
      }
      case 'calendar_move': {
        const eventId = params.event_id || params.eventId;
        const start = params.start || params.start_iso || params.startIso;
        const end = params.end || params.end_iso || params.endIso;
        if (!eventId) throw new Error('calendar_move: event_id is required');
        if (!start || !end) throw new Error('calendar_move: start and end (ISO) are required');
        const events = Array.isArray(dump.calendar_events)
          ? dump.calendar_events.map((e) => ({ ...e }))
          : [];
        const idx = events.findIndex((e) => e && e.id === eventId);
        if (idx === -1) throw new Error(`calendar_move: event not found: ${eventId}`);
        events[idx] = {
          ...events[idx],
          start: String(start),
          end: String(end),
          updatedAt: new Date().toISOString(),
        };
        await this._saveSyncDump({ ...dump, calendar_events: events });
        return {
          op,
          event_id: eventId,
          start: events[idx].start,
          end: events[idx].end,
        };
      }
      case 'calendar_delete': {
        const eventId = params.event_id || params.eventId;
        if (!eventId) throw new Error('calendar_delete: event_id is required');
        const events = Array.isArray(dump.calendar_events)
          ? dump.calendar_events.map((e) => ({ ...e }))
          : [];
        const idx = events.findIndex((e) => e && e.id === eventId);
        if (idx === -1) throw new Error(`calendar_delete: event not found: ${eventId}`);
        const removed = events.splice(idx, 1)[0];
        await this._saveSyncDump({ ...dump, calendar_events: events });
        return { op, event_id: eventId, deleted: true, title: removed?.title || null };
      }
      default:
        throw new Error(`Unknown sputnik operation: ${op}`);
    }
  }

  async apply(id, actionId) {
    const proposal = await this.getById(id);
    if (!proposal) throw new Error('Proposal not found');

    const applyActionId = actionId || `apply-${id}`;
    if (await this._checkAuditIdempotency(applyActionId)) {
      const err = new Error('Duplicate action_id — already applied');
      err.code = 'DUPLICATE_ACTION';
      throw err;
    }
    if (proposal.status !== 'pending') {
      const err = new Error(`Proposal already ${proposal.status}`);
      err.code = 'ALREADY_RESOLVED';
      throw err;
    }

    const results = { gcal: [], sputnik: [] };
    const { gcalOperations = [], sputnikOperations = [] } = proposal.payload;

    for (const op of gcalOperations) {
      const result = await this.gcal.executeOperation(op);
      results.gcal.push({ op: op.op, result });
    }
    for (const op of sputnikOperations) {
      const result = await this._executeSputnikOperation(op);
      results.sputnik.push({ op: op.op, result });
    }

    const now = Date.now();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE pending_proposals SET status = 'approved', resolved_at = $1 WHERE id = $2`,
        [now, id]
      );
      await client.query(
        `INSERT INTO audit_log (action_id, user_id, tool_name, payload, created_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [
          applyActionId,
          proposal.userId,
          'apply_pending_proposal',
          JSON.stringify({ proposalId: id, results }),
          now,
        ]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return { proposal: await this.getById(id), results, actionId: applyActionId };
  }
}

module.exports = ProposalServicePg;
