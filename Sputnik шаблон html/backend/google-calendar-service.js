const { google } = require('googleapis');

/**
 * Google Calendar API service (OAuth2 refresh token).
 * Direct calls from LLM are forbidden — use only via ProposalService.apply.
 */
class GoogleCalendarService {
  constructor() {
    this.mockMode = process.env.GCAL_MOCK === 'true';
    this.calendarId = process.env.GOOGLE_CALENDAR_ID || 'primary';
    this._client = null;
  }

  isConfigured() {
    if (this.mockMode) return true;
    return Boolean(
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REFRESH_TOKEN
    );
  }

  getStatus() {
    return {
      mock: this.mockMode,
      configured: this.isConfigured(),
      calendarId: this.calendarId,
      canWrite: this.isConfigured() && !this.mockMode,
      readViaFlutterIcal: true,
      writeViaOAuth: this.isConfigured() && !this.mockMode,
    };
  }

  _normalizeParams(params = {}) {
    const p = { ...params };
    if (p.event_id && !p.eventId) p.eventId = p.event_id;
    if (p.start_iso && !p.startIso) p.startIso = p.start_iso;
    if (p.end_iso && !p.endIso) p.endIso = p.end_iso;
    if (p.time_min && !p.timeMin) p.timeMin = p.time_min;
    if (p.time_max && !p.timeMax) p.timeMax = p.time_max;
    if (p.calendar_id && !p.calendarId) p.calendarId = p.calendar_id;
    return p;
  }

  _getCalendar() {
    if (this.mockMode) {
      return null;
    }
    if (!this.isConfigured()) {
      throw new Error(
        'Google Calendar OAuth не настроен. Задайте GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN или GCAL_MOCK=true'
      );
    }
    if (!this._client) {
      const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET
      );
      oauth2Client.setCredentials({
        refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      });
      this._client = google.calendar({ version: 'v3', auth: oauth2Client });
    }
    return this._client;
  }

  async listEvents({ timeMin, timeMax, calendarId }) {
    const calId = calendarId || this.calendarId;
    if (this.mockMode) {
      return [
        {
          id: 'mock-event-1',
          summary: 'Mock event',
          start: { dateTime: timeMin || new Date().toISOString() },
          end: { dateTime: timeMax || new Date().toISOString() },
        },
      ];
    }
    const calendar = this._getCalendar();
    const res = await calendar.events.list({
      calendarId: calId,
      timeMin: timeMin || new Date().toISOString(),
      timeMax,
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 50,
    });
    return res.data.items || [];
  }

  async createEvent({ title, startIso, endIso, description, calendarId }) {
    const calId = calendarId || this.calendarId;
    if (this.mockMode) {
      return {
        id: `mock-${Date.now()}`,
        summary: title,
        start: { dateTime: startIso },
        end: { dateTime: endIso },
        description,
      };
    }
    const calendar = this._getCalendar();
    const res = await calendar.events.insert({
      calendarId: calId,
      requestBody: {
        summary: title,
        description: description || '',
        start: { dateTime: startIso },
        end: { dateTime: endIso },
      },
    });
    return res.data;
  }

  async patchEvent({ eventId, startIso, endIso, title, calendarId }) {
    const calId = calendarId || this.calendarId;
    if (this.mockMode) {
      return {
        id: eventId,
        summary: title,
        start: startIso ? { dateTime: startIso } : undefined,
        end: endIso ? { dateTime: endIso } : undefined,
      };
    }
    const calendar = this._getCalendar();
    const body = {};
    if (title) body.summary = title;
    // Google rejects patch with only start (empty time range) — default +1h end.
    let resolvedEnd = endIso;
    if (startIso && !resolvedEnd) {
      const startMs = Date.parse(startIso);
      if (!Number.isNaN(startMs)) {
        resolvedEnd = new Date(startMs + 60 * 60 * 1000).toISOString();
      }
    }
    if (startIso) body.start = { dateTime: startIso };
    if (resolvedEnd) body.end = { dateTime: resolvedEnd };
    const res = await calendar.events.patch({
      calendarId: calId,
      eventId,
      requestBody: body,
    });
    return res.data;
  }

  async deleteEvent({ eventId, calendarId }) {
    const calId = calendarId || this.calendarId;
    if (this.mockMode) {
      return { deleted: true, eventId };
    }
    const calendar = this._getCalendar();
    await calendar.events.delete({ calendarId: calId, eventId });
    return { deleted: true, eventId };
  }

  /**
   * Execute a single gcal operation from proposal payload.
   * @param {{ op: string, params: object }} operation
   */
  async executeOperation(operation) {
    const { op, params = {} } = operation;
    const normalized = this._normalizeParams(params);
    switch (op) {
      case 'gcal_list_events':
        return this.listEvents(normalized);
      case 'gcal_create_event':
        return this.createEvent(normalized);
      case 'gcal_patch_event':
        return this.patchEvent(normalized);
      case 'gcal_delete_event':
        return this.deleteEvent(normalized);
      default:
        throw new Error(`Unknown gcal operation: ${op}`);
    }
  }

  static isMutatingOperation(op) {
    return ['gcal_create_event', 'gcal_patch_event', 'gcal_delete_event'].includes(op);
  }
}

module.exports = GoogleCalendarService;
