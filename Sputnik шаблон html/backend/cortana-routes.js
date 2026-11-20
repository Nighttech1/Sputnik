/**
 * Cortana API routes (Wave 1 — C-02).
 * Namespace /api/cortana/*; existing /api/proposals/* kept for backward compatibility.
 */
const { buildCortanaContext } = require('./cortana-context');

function registerCortanaRoutes(app, { authMiddleware, syncService, proposalService, googleCalendarService }) {
  async function getDump() {
    if (syncService.getFullDumpAsync) {
      return syncService.getFullDumpAsync();
    }
    return syncService.getFullDump();
  }

  app.get('/api/cortana/gcal/status', authMiddleware, async (req, res) => {
    try {
      res.json({ success: true, gcal: googleCalendarService.getStatus() });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Ошибка статуса Google Calendar',
        message: error.message,
      });
    }
  });

  app.get('/api/cortana/gcal/events', authMiddleware, async (req, res) => {
    try {
      const { time_min: timeMin, time_max: timeMax, calendar_id: calendarId } = req.query;
      const events = await googleCalendarService.listEvents({
        timeMin,
        timeMax,
        calendarId,
      });
      res.json({
        success: true,
        events,
        mock: process.env.GCAL_MOCK === 'true',
        configured: googleCalendarService.isConfigured(),
      });
    } catch (error) {
      res.status(error.message.includes('не настроен') ? 503 : 500).json({
        success: false,
        error: 'Ошибка Google Calendar',
        message: error.message,
      });
    }
  });

  app.get('/api/cortana/context', authMiddleware, async (req, res) => {
    try {
      const dump = await getDump();
      const context = buildCortanaContext(dump);
      if (proposalService && typeof proposalService.listCoachNotes === 'function') {
        try {
          context.coach_notes = proposalService.listCoachNotes(null, 20);
        } catch (err) {
          context.coach_notes = [];
        }
      } else {
        context.coach_notes = [];
      }
      res.json({ success: true, context });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Ошибка чтения контекста Cortana',
        message: error.message,
      });
    }
  });

  app.post('/api/cortana/proposals', authMiddleware, async (req, res) => {
    try {
      const { userId, reason, payload, gcalOperations, sputnikOperations, actionId } =
        req.body || {};
      const proposal = await proposalService.propose({
        userId,
        reason,
        gcalOperations: gcalOperations || payload?.gcalOperations || [],
        sputnikOperations: sputnikOperations || payload?.sputnikOperations || [],
        actionId,
      });
      res.status(201).json({ success: true, proposal });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: 'Ошибка создания proposal',
        message: error.message,
      });
    }
  });

  app.get('/api/cortana/proposals/:id', authMiddleware, async (req, res) => {
    try {
      const proposal = await proposalService.getById(req.params.id);
      if (!proposal) {
        return res.status(404).json({ success: false, error: 'Proposal not found' });
      }
      res.json({ success: true, proposal });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Ошибка получения proposal',
        message: error.message,
      });
    }
  });

  app.patch('/api/cortana/proposals/:id', authMiddleware, async (req, res) => {
    try {
      const { status, actionId } = req.body || {};
      if (status === 'approved') {
        const result = await proposalService.apply(req.params.id, actionId);
        return res.json({ success: true, ...result });
      }
      if (status === 'rejected') {
        const proposal = await proposalService.reject(req.params.id);
        return res.json({ success: true, proposal });
      }
      return res.status(400).json({
        success: false,
        error: 'status must be approved or rejected',
      });
    } catch (error) {
      const code = error.code;
      const httpStatus =
        code === 'DUPLICATE_ACTION' ? 409 : code === 'ALREADY_RESOLVED' ? 409 : 400;
      res.status(httpStatus).json({
        success: false,
        error: 'Ошибка resolve proposal',
        message: error.message,
        code,
      });
    }
  });

  app.post('/api/cortana/audit', authMiddleware, async (req, res) => {
    try {
      const { actionId, userId, toolName, payload } = req.body || {};
      if (!toolName) {
        return res.status(400).json({ success: false, error: 'toolName required' });
      }
      const entry = await proposalService.writeAudit({
        actionId,
        userId,
        toolName,
        payload: payload || {},
      });
      res.status(201).json({ success: true, audit: entry });
    } catch (error) {
      const httpStatus = error.code === 'DUPLICATE_ACTION' ? 409 : 400;
      res.status(httpStatus).json({
        success: false,
        error: 'Ошибка записи audit',
        message: error.message,
        code: error.code,
      });
    }
  });

  app.post('/api/cortana/coach-notes', authMiddleware, async (req, res) => {
    try {
      const { userId, topic, insightText } = req.body || {};
      if (!topic || !insightText) {
        return res.status(400).json({
          success: false,
          error: 'topic and insightText required',
        });
      }
      const note = await proposalService.logCoachNote({ userId, topic, insightText });
      res.status(201).json({ success: true, note });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: 'Ошибка log_coach_note',
        message: error.message,
      });
    }
  });
}

module.exports = { registerCortanaRoutes };
