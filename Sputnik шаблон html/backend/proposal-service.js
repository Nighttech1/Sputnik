const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const GoogleCalendarService = require('./google-calendar-service');

/**
 * HITL proposal storage and executor.
 * LLM must never mutate Calendar/DB directly — only via apply after approval.
 */
class ProposalService {
  constructor(dbPath, googleCalendarService, syncService) {
    this.dbPath = dbPath || path.join(process.cwd(), 'sputnik_data.db');
    this.ensureDirectoryExists();
    this.db = new Database(this.dbPath);
    this.gcal = googleCalendarService;
    this.sync = syncService;
    this.initSchema();
  }

  ensureDirectoryExists() {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  _backupBeforeNewTables() {
    const missing = this.db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type='table' AND name IN ('coach_notes')`
      )
      .all();
    if (missing.length > 0 || !fs.existsSync(this.dbPath)) return;
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const bakPath = `${this.dbPath}.bak.${stamp}`;
    if (!fs.existsSync(bakPath)) {
      fs.copyFileSync(this.dbPath, bakPath);
    }
  }

  initSchema() {
    this._backupBeforeNewTables();
    // Additive DDL only — safe-db-migrations
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS pending_proposals (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        reason TEXT,
        payload TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired')),
        action_id TEXT UNIQUE,
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_proposals_user_status
        ON pending_proposals(user_id, status);

      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_id TEXT UNIQUE,
        user_id TEXT,
        tool_name TEXT NOT NULL,
        payload TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS coach_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT,
        topic TEXT NOT NULL,
        insight_text TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_coach_notes_user
        ON coach_notes(user_id, created_at);
    `);
  }

  integrityCheck() {
    const row = this.db.prepare('PRAGMA integrity_check').get();
    return row?.integrity_check === 'ok';
  }

  _rowToProposal(row) {
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      reason: row.reason,
      payload: JSON.parse(row.payload),
      status: row.status,
      actionId: row.action_id,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
    };
  }

  propose({ userId, reason, gcalOperations = [], sputnikOperations = [], actionId }) {
    if (!userId) {
      throw new Error('userId is required');
    }
    const id = crypto.randomUUID();
    const now = Date.now();
    const payload = { gcalOperations, sputnikOperations };
    const finalActionId = actionId || `propose-${id}`;

    this.db
      .prepare(
        `INSERT INTO pending_proposals
         (id, user_id, reason, payload, status, action_id, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?)`
      )
      .run(id, userId, reason || '', JSON.stringify(payload), finalActionId, now);

    return this.getById(id);
  }

  getById(id) {
    const row = this.db.prepare('SELECT * FROM pending_proposals WHERE id = ?').get(id);
    return this._rowToProposal(row);
  }

  listByUser(userId, status) {
    let sql = 'SELECT * FROM pending_proposals WHERE user_id = ?';
    const params = [userId];
    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    sql += ' ORDER BY created_at DESC';
    const rows = this.db.prepare(sql).all(...params);
    return rows.map((r) => this._rowToProposal(r));
  }

  reject(id) {
    const proposal = this.getById(id);
    if (!proposal) {
      throw new Error('Proposal not found');
    }
    if (proposal.status !== 'pending') {
      throw new Error(`Proposal already ${proposal.status}`);
    }
    const now = Date.now();
    this.db
      .prepare(
        `UPDATE pending_proposals SET status = 'rejected', resolved_at = ? WHERE id = ?`
      )
      .run(now, id);
    return this.getById(id);
  }

  _checkAuditIdempotency(actionId) {
    if (!actionId) return false;
    const existing = this.db
      .prepare('SELECT id FROM audit_log WHERE action_id = ?')
      .get(actionId);
    return Boolean(existing);
  }

  _writeAudit({ actionId, userId, toolName, payload }) {
    if (actionId && this._checkAuditIdempotency(actionId)) {
      const err = new Error('Duplicate action_id — audit already exists');
      err.code = 'DUPLICATE_ACTION';
      throw err;
    }
    const now = Date.now();
    const info = this.db
      .prepare(
        `INSERT INTO audit_log (action_id, user_id, tool_name, payload, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(actionId, userId, toolName, JSON.stringify(payload), now);
    return {
      id: Number(info.lastInsertRowid),
      actionId,
      userId,
      toolName,
      payload,
      createdAt: now,
    };
  }

  writeAudit(args) {
    return this._writeAudit(args);
  }

  logCoachNote({ userId, topic, insightText }) {
    const now = Date.now();
    const info = this.db
      .prepare(
        `INSERT INTO coach_notes (user_id, topic, insight_text, created_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(userId || null, topic, insightText, now);
    return {
      id: Number(info.lastInsertRowid),
      userId: userId || null,
      topic,
      insightText,
      createdAt: now,
    };
  }

  listCoachNotes(userId, limit = 50) {
    let sql = 'SELECT * FROM coach_notes';
    const params = [];
    if (userId) {
      sql += ' WHERE user_id = ?';
      params.push(userId);
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);
    const rows = this.db.prepare(sql).all(...params);
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      topic: row.topic,
      insightText: row.insight_text,
      createdAt: row.created_at,
    }));
  }

  /** C-148: any dump mutate must bump server-owned syncRevision. */
  _saveDumpAndBump(dump) {
    this.sync.saveFullDump(dump);
    if (typeof this.sync.bumpSyncRevision === 'function') {
      return this.sync.bumpSyncRevision();
    }
    return null;
  }

  async _executeSputnikOperation(operation) {
    const { op, params = {} } = operation;
    const dump = this.sync.getFullDump();

    switch (op) {
      case 'toggle_habit': {
        const { habitIdOrName, status } = params;
        const habits = Array.isArray(dump.habits) ? [...dump.habits] : [];
        const idx = habits.findIndex(
          (h) =>
            h.id === habitIdOrName ||
            (h.name && String(h.name).toLowerCase() === String(habitIdOrName).toLowerCase())
        );
        if (idx === -1) {
          throw new Error(`Habit not found: ${habitIdOrName}`);
        }
        habits[idx] = { ...habits[idx], completed: Boolean(status) };
        this._saveDumpAndBump({ ...dump, habits });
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
        if (!updated) {
          throw new Error(`Objective not found: ${objectiveId}`);
        }
        this._saveDumpAndBump({ ...dump, spheres });
        return { op, objectiveId, value: deltaOrValue };
      }
      case 'log_coach_note': {
        const { topic, insightText, userId } = params;
        this.logCoachNote({
          userId,
          topic: topic || 'reflection',
          insightText,
        });
        const settings = { ...(dump.settings || {}) };
        const notes = Array.isArray(settings.coach_notes) ? [...settings.coach_notes] : [];
        notes.push({
          id: crypto.randomUUID(),
          topic: topic || 'reflection',
          text: insightText,
          createdAt: Date.now(),
        });
        settings.coach_notes = notes;
        this._saveDumpAndBump({ ...dump, settings });
        return { op, topic, logged: true };
      }
      case 'calendar_list': {
        // Read-only — never mutates sync_data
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
        if (!eventId) {
          throw new Error('calendar_move: event_id is required');
        }
        if (!start || !end) {
          throw new Error('calendar_move: start and end (ISO) are required');
        }
        const events = Array.isArray(dump.calendar_events)
          ? dump.calendar_events.map((e) => ({ ...e }))
          : [];
        const idx = events.findIndex((e) => e && e.id === eventId);
        if (idx === -1) {
          throw new Error(`calendar_move: event not found: ${eventId}`);
        }
        events[idx] = {
          ...events[idx],
          start: String(start),
          end: String(end),
          updatedAt: new Date().toISOString(),
        };
        this._saveDumpAndBump({ ...dump, calendar_events: events });
        return {
          op,
          event_id: eventId,
          start: events[idx].start,
          end: events[idx].end,
        };
      }
      case 'calendar_delete': {
        const eventId = params.event_id || params.eventId;
        if (!eventId) {
          throw new Error('calendar_delete: event_id is required');
        }
        const events = Array.isArray(dump.calendar_events)
          ? dump.calendar_events.map((e) => ({ ...e }))
          : [];
        const idx = events.findIndex((e) => e && e.id === eventId);
        if (idx === -1) {
          throw new Error(`calendar_delete: event not found: ${eventId}`);
        }
        const removed = events.splice(idx, 1)[0];
        this._saveDumpAndBump({ ...dump, calendar_events: events });
        return { op, event_id: eventId, deleted: true, title: removed?.title || null };
      }
      default:
        throw new Error(`Unknown sputnik operation: ${op}`);
    }
  }

  async apply(id, actionId) {
    const proposal = this.getById(id);
    if (!proposal) {
      throw new Error('Proposal not found');
    }
    const applyActionId = actionId || `apply-${id}`;
    if (this._checkAuditIdempotency(applyActionId)) {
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
      if (!GoogleCalendarService.isMutatingOperation(op.op)) {
        continue;
      }
      const result = await this.gcal.executeOperation(op);
      results.gcal.push({ op: op.op, result });
    }

    for (const op of sputnikOperations) {
      const result = await this._executeSputnikOperation(op);
      results.sputnik.push({ op: op.op, result });
    }

    const now = Date.now();
    const run = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE pending_proposals SET status = 'approved', resolved_at = ? WHERE id = ?`
        )
        .run(now, id);
      this._writeAudit({
        actionId: applyActionId,
        userId: proposal.userId,
        toolName: 'apply_pending_proposal',
        payload: { proposalId: id, results },
      });
    });
    run();

    return { proposal: this.getById(id), results, actionId: applyActionId };
  }
}

module.exports = ProposalService;
