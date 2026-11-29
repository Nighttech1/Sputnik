try { require('dotenv').config(); } catch (_) { /* dotenv optional */ }
const path = require('path');
const fs = require('fs');
const { sectionVersions, verifiedSections } = require('./sync-section-versions');
const express = require('express');
const cors = require('cors');
const MemoryService = require('./memory-service');
const AISummarizer = require('./ai-summarizer');
const authMiddleware = require('./auth-middleware');
const GoogleCalendarService = require('./google-calendar-service');
const { createStorageServices } = require('./storage-factory');
const { registerCortanaRoutes } = require('./cortana-routes');

const app = express();
const PORT = process.env.PORT || 1;

// Trust proxy - важно для работы через nginx/Apache прокси с SSL
// Это позволяет правильно определять IP клиента и протокол (HTTP/HTTPS)
app.set('trust proxy', true);

// Middleware для логирования запросов (для отладки)
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path} - Origin: ${req.get('origin') || 'none'}`);
  next();
});

// Явная установка CORS заголовков в каждом ответе (дополнительная защита)
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, x-api-password, x-client-has-pulled, Authorization');
  res.header('Access-Control-Expose-Headers', 'Content-Type');
  
  // Обработка preflight запросов (OPTIONS)
  if (req.method === 'OPTIONS') {
    res.header('Access-Control-Max-Age', '86400'); // Кешировать preflight на 24 часа
    return res.sendStatus(204);
  }
  
  next();
});

// Настройка CORS через библиотеку cors (основная настройка)
app.use(cors({
  origin: '*', // Разрешить все домены (для разработки и тестирования)
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-api-password', 'x-client-has-pulled', 'Authorization'],
  exposedHeaders: ['Content-Type'],
  credentials: false,
  preflightContinue: false,
  optionsSuccessStatus: 204
}));

// Явная обработка OPTIONS запросов (preflight) - дополнительный уровень
app.options('*', (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, x-api-password, x-client-has-pulled, Authorization');
  res.header('Access-Control-Max-Age', '86400');
  res.sendStatus(204);
});

app.use(express.json({ limit: '200mb' }));

// Инициализация сервисов
// Пути по умолчанию: /root/Sputnik (облачный сервер 194.156.119.190)
// MEMORY_BACKUP_PATHS — путь или пути через ";" для дублирования (папка на ноутбуке, NAS)
const backupPaths = process.env.MEMORY_BACKUP_PATHS
  ? process.env.MEMORY_BACKUP_PATHS.split(';').map(p => p.trim()).filter(Boolean)
  : [];
const memoryService = new MemoryService(
  process.env.MEMORY_STORAGE_PATH || '/root/Sputnik/memory_storage',
  backupPaths
);
const googleCalendarService = new GoogleCalendarService();
let syncService;
let proposalService;
let storageStatus = { mode: 'sqlite', sqlite: true, postgres: false };
const aiSummarizer = new AISummarizer(
  process.env.AI_PROVIDER || 'none',
  process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY
);

// ===== ROUTES =====

/**
 * Проверка работоспособности API
 */
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    message: 'Cortana Memory API работает',
    timestamp: new Date().toISOString(),
    storage: storageStatus,
  });
});

/**
 * Получить всю память (все сессии)
 */
app.get('/api/memory', authMiddleware, async (req, res) => {
  try {
    const memory = await memoryService.getAllMemory();
    const stats = await memoryService.getMemoryStats();
    
    res.json({
      success: true,
      memory: memory,
      stats: stats
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка получения памяти',
      message: error.message
    });
  }
});

/**
 * Получить сводную память (оптимизированная версия)
 */
app.get('/api/memory/summary', authMiddleware, async (req, res) => {
  try {
    const summaryData = await memoryService.getSummaryMemory();
    
    res.json({
      success: true,
      memory: summaryData.summary,
      summary: summaryData.summary,
      isSummary: summaryData.isSummary,
      stats: summaryData.stats
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка получения сводной памяти',
      message: error.message
    });
  }
});

/**
 * Создать сводный файл за период
 */
app.post('/api/memory/create-summary', authMiddleware, async (req, res) => {
  try {
    const { period } = req.body; // 'week' или 'month'
    const result = await memoryService.createSummary(period || 'month');
    
    if (result) {
      res.json({
        success: true,
        message: `Сводка за ${period} создана`,
        ...result
      });
    } else {
      res.status(404).json({
        success: false,
        error: 'Нет сессий за указанный период'
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка создания сводки',
      message: error.message
    });
  }
});

/**
 * Получить список всех сессий
 */
app.get('/api/sessions', authMiddleware, async (req, res) => {
  try {
    const sessions = await memoryService.getAllSessions();
    
    res.json({
      success: true,
      sessions: sessions,
      count: sessions.length
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка получения списка сессий',
      message: error.message
    });
  }
});

/**
 * Получить конкретную сессию
 */
app.get('/api/sessions/:sessionId', authMiddleware, async (req, res) => {
  try {
    const { sessionId } = req.params;
    const content = await memoryService.getSession(sessionId);
    
    if (content) {
      res.json({
        success: true,
        content: content
      });
    } else {
      res.status(404).json({
        success: false,
        error: 'Сессия не найдена'
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка получения сессии',
      message: error.message
    });
  }
});

/**
 * Сохранить новую сессию
 */
app.post('/api/sessions', authMiddleware, async (req, res) => {
    try {
      const { title, messages, userContext, autoSummary } = req.body;
      
      if (!messages || messages.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Необходимо передать сообщения диалога'
        });
      }

      // Создаем резюме если включено
      let summary = req.body.summary || '';
      if (autoSummary && !summary) {
        summary = await aiSummarizer.createSummary(messages, userContext);
      }

      // Извлекаем ключевые инсайты
      const keyInsights = aiSummarizer.extractKeyInsights(messages);

      const sessionData = {
        title: title || 'Диалог с Cortana',
        messages: messages,
        userContext: userContext,
        summary: summary,
        keyInsights: keyInsights
      };

      const result = await memoryService.saveSession(sessionData);
      
      // Автоматически создаем сводку short-term -> long-term в конце дня (после 23:00)
      const now = new Date();
      if (now.getHours() >= 23) {
        const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        memoryService.createDailyLongTermSummary(dateKey, aiSummarizer).catch(err => {
          console.error('Ошибка автоматического daily-summary:', err);
        });
      }
      
      res.json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Ошибка сохранения сессии',
        message: error.message
      });
    }
  });

/**
 * Удалить сессию
 */
app.delete('/api/sessions/:sessionId', authMiddleware, async (req, res) => {
  try {
    const { sessionId } = req.params;
    const result = await memoryService.deleteSession(sessionId);
    
    res.json(result);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка удаления сессии',
      message: error.message
    });
  }
});

/**
 * Прокси для iCal Google Calendar (обходит CORS).
 * GET /api/calendar-ical?calendarId=user%40gmail.com
 * или GET /api/calendar-ical?url=ENCODED_SECRET_ICAL_URL (секретный адрес из настроек Google)
 */
app.get('/api/calendar-ical', async (req, res) => {
  try {
    const https = require('https');
    let icalUrl;
    const urlParam = req.query.url;
    if (urlParam && typeof urlParam === 'string' && urlParam.trim().length > 0) {
      icalUrl = decodeURIComponent(urlParam.trim());
      if (!icalUrl.startsWith('https://')) {
        return res.status(400).json({ success: false, error: 'url must be https' });
      }
      // Секретный адрес Google должен заканчиваться на /basic.ics; если пользователь скопировал без суффикса — дописываем
      const pathOnly = icalUrl.replace(/\?.*$/, '').trim().replace(/\/$/, '');
      if (/calendar\.google\.com\/calendar\/ical\//i.test(icalUrl) && !/\.ics$/i.test(pathOnly)) {
        icalUrl = icalUrl.replace(/\?.*$/, '').replace(/\/?$/, '') + '/basic.ics';
      }
    } else {
      const calendarId = req.query.calendarId;
      if (!calendarId || typeof calendarId !== 'string') {
        return res.status(400).json({ success: false, error: 'calendarId or url required' });
      }
      const encoded = encodeURIComponent(calendarId.trim());
      icalUrl = 'https://calendar.google.com/calendar/ical/' + encoded + '/public/basic.ics';
    }
    const ics = await new Promise((resolve, reject) => {
      const reqOpts = { headers: { 'User-Agent': 'Sputnik-Calendar-Proxy/1.0' } };
      const clientReq = https.get(icalUrl, reqOpts, (r) => {
        if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
          const loc = r.headers.location;
          const nextUrl = loc.startsWith('http') ? loc : 'https://calendar.google.com' + (loc.startsWith('/') ? loc : '/' + loc);
          return https.get(nextUrl, reqOpts, (r2) => {
            if (r2.statusCode !== 200) {
              reject(new Error('HTTP ' + r2.statusCode + ' (redirect)'));
              return;
            }
            const chunks = [];
            r2.on('data', (chunk) => chunks.push(chunk));
            r2.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
            r2.on('error', reject);
          }).on('error', reject);
        }
        if (r.statusCode !== 200) {
          reject(new Error('HTTP ' + r.statusCode));
          return;
        }
        const chunks = [];
        r.on('data', (chunk) => chunks.push(chunk));
        r.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        r.on('error', reject);
      });
      clientReq.on('error', reject);
      clientReq.setTimeout(15000, () => { clientReq.destroy(); reject(new Error('Timeout')); });
    });
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.send(ics);
  } catch (error) {
    const payload = {
      success: false,
      error: 'Ошибка загрузки календаря',
      message: error.message
    };
    if (req.query.debug === '1') {
      res.status(200).json(payload);
    } else {
      res.status(502).json(payload);
    }
  }
});

/** C-148: parse baseRevision from body or x-sync-base-revision header. */
function parseSyncBaseRevision(req) {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const fromBody = body.baseRevision;
  const fromHeader = req.get('x-sync-base-revision');
  const raw =
    fromBody !== undefined && fromBody !== null && fromBody !== ''
      ? fromBody
      : fromHeader !== undefined && fromHeader !== null && fromHeader !== ''
        ? fromHeader
        : null;
  if (raw === null) return { present: false, value: null };
  const parsed = parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed)) return { present: true, value: NaN };
  return { present: true, value: parsed };
}

async function readSyncMeta(service) {
  if (service.getSyncMetaAsync) {
    return service.getSyncMetaAsync();
  }
  if (typeof service.getSyncMeta === 'function') {
    return service.getSyncMeta();
  }
  return { syncRevision: 0, updatedAt: null };
}

async function bumpSyncMeta(service) {
  if (service.bumpSyncRevisionAsync) {
    return service.bumpSyncRevisionAsync();
  }
  if (typeof service.bumpSyncRevision === 'function') {
    return service.bumpSyncRevision();
  }
  return { syncRevision: 1, updatedAt: Date.now() };
}

/**
 * Получить полный дамп данных для синхронизации (spheres, habits, dreams, milestones, settings)
 * C-148: always includes syncRevision / syncUpdatedAt (server-owned).
 */
// Revision-only long poll shared by the web client and director writes.
const revisionListeners = new Set();
app.get('/api/sync/revision', authMiddleware, async (req, res) => {
  const after = Number(req.query.after);
  if (!Number.isSafeInteger(after) || after < 0) return res.sendStatus(400);
  res.set('Cache-Control', 'no-store');
  let timer;
  const finish = revision => {
    if (!revisionListeners.delete(finish)) return;
    clearTimeout(timer);
    if (!res.destroyed) res.json({ syncRevision: revision });
  };
  revisionListeners.add(finish);
  res.on('close', () => {
    revisionListeners.delete(finish);
    clearTimeout(timer);
  });
  try {
    const { syncRevision } = await readSyncMeta(syncService);
    if (!revisionListeners.has(finish)) return;
    if (syncRevision !== after) return finish(syncRevision);
    timer = setTimeout(() => finish(syncRevision), 25000);
  } catch {
    revisionListeners.delete(finish);
    if (!res.destroyed) res.sendStatus(503);
  }
});

app.get('/api/sync', authMiddleware, async (req, res) => {
  try {
    const dump = syncService.getFullDumpAsync
      ? await syncService.getFullDumpAsync()
      : syncService.getFullDump();
    // C-01: GET always exposes calendar_events as an array (parity with SyncService defaults)
    if (!Array.isArray(dump.calendar_events)) {
      dump.calendar_events = [];
    }
    // Never expose writable sync_meta blob; only top-level revision fields
    delete dump.sync_meta;
    delete dump.syncRevision;
    delete dump.syncUpdatedAt;
    const meta = await readSyncMeta(syncService);
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('X-Sputnik-Time', String(Date.now()));
    res.json({
      success: true,
      ...dump,
      sectionVersions: sectionVersions(dump),
      syncRevision: meta.syncRevision || 0,
      syncUpdatedAt: meta.updatedAt,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка получения данных',
      message: error.message
    });
  }
});

/**
 * Сохранить полный дамп данных
 * C-148: baseRevision gate (stale / required / invalid) + bump after accept.
 * C-01/C-146 empty anti-wipe unchanged.
 * C-154: shrink reject — non-empty but shorter section cannot overwrite richer server (ops force only).
 */
app.put('/api/sync', authMiddleware, async (req, res) => {
  try {
    const { stampObjectiveTitles } = await import('./objective-titles-v1.mjs');
    const { reconcileTaskCompletion } = await import('./task-completion-v1.mjs');
    const { spheres, habits, dreams, milestones, settings, section_backgrounds, calendar_events } = req.body;
    const currentDump = syncService.getFullDumpAsync
      ? await syncService.getFullDumpAsync()
      : syncService.getFullDump();
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const hasOwn = (k) => Object.prototype.hasOwnProperty.call(body, k);
    const verified = verifiedSections(currentDump, body.baseSectionVersions);

    const meta = await readSyncMeta(syncService);
    const serverRevision = meta.syncRevision || 0;
    const forceOverwrite = req.get('x-force-sync-overwrite') === '1';
    const forceShrink =
      forceOverwrite ||
      req.get('x-force-sync-shrink') === '1' ||
      req.body?.forceSyncShrink === true;
    const baseParsed = parseSyncBaseRevision(req);

    if (!forceOverwrite) {
      if (serverRevision >= 1 && !baseParsed.present) {
        return res.status(409).json({
          success: false,
          error: 'SYNC_REVISION_REQUIRED',
          code: 'SYNC_REVISION_REQUIRED',
          serverRevision,
          clientBaseRevision: null,
          message:
            'Нужна актуальная версия данных. Сначала скачайте с сервера (baseRevision), потом сохраняйте.',
        });
      }
      if (baseParsed.present) {
        const clientBase = baseParsed.value;
        if (!Number.isFinite(clientBase) || clientBase > serverRevision) {
          return res.status(409).json({
            success: false,
            error: 'SYNC_REVISION_INVALID',
            code: 'SYNC_REVISION_INVALID',
            serverRevision,
            clientBaseRevision: Number.isFinite(clientBase) ? clientBase : null,
            message: 'Некорректная версия sync (baseRevision). Скачайте данные с сервера и повторите.',
          });
        }
        if (clientBase < serverRevision) {
          return res.status(409).json({
            success: false,
            error: 'SYNC_STALE',
            code: 'SYNC_STALE',
            serverRevision,
            clientBaseRevision: clientBase,
            message:
              'На сервере более новые данные. Сначала скачайте, потом сохраняйте.',
          });
        }
      }
      // serverRevision === 0 and no/equal base → bootstrap accept
    } else {
      console.warn('[sync] force overwrite accepted', {
        serverRevision,
        clientBaseRevision: baseParsed.present ? baseParsed.value : null,
        ip: req.ip,
      });
    }

    const currentHasData =
      (Array.isArray(currentDump.spheres) && currentDump.spheres.length > 0) ||
      (Array.isArray(currentDump.habits) && currentDump.habits.length > 0) ||
      (Array.isArray(currentDump.dreams) && currentDump.dreams.length > 0) ||
      (currentDump.milestones && Object.keys(currentDump.milestones).length > 0);
    const incomingHasData =
      (Array.isArray(spheres) && spheres.length > 0) ||
      (Array.isArray(habits) && habits.length > 0) ||
      (Array.isArray(dreams) && dreams.length > 0) ||
      (milestones && Object.keys(milestones).length > 0) ||
      // C-146: key-only calendar restore must not look like an empty dump
      (Array.isArray(calendar_events) && calendar_events.length > 0);
    // A metadata-only update cannot replace the planning collections. Require the
    // current revision and an explicit plain object for every submitted section.
    const metadataKeys = Object.keys(body).filter(k => !['baseRevision', 'baseSectionVersions'].includes(k));
    const metadataOnly = baseParsed.present && baseParsed.value === serverRevision &&
      metadataKeys.length > 0 && metadataKeys.every(k =>
        ['settings', 'section_backgrounds'].includes(k) && body[k] !== null &&
        typeof body[k] === 'object' && !Array.isArray(body[k]));
    const forceEmptySync = req.get('x-force-empty-sync') === '1' || req.body?.forceEmptySync === true;
    // Защита от нулевого push: не перезаписывать данные на сервере пустым дампом
    if (currentHasData && !incomingHasData && !metadataOnly && !forceEmptySync && !['spheres', 'habits', 'dreams', 'milestones', 'calendar_events'].some(k => hasOwn(k) && verified.has(k))) {
      return res.status(409).json({
        success: false,
        error: 'Защита от затирания данных',
        message: 'Отклонено: входящий дамп пустой, на сервере есть данные. Пустой push не сохраняется.'
      });
    }
    const sectionDescriptors = [
      { key: 'spheres', currentLen: Array.isArray(currentDump.spheres) ? currentDump.spheres.length : 0, incomingLen: Array.isArray(spheres) ? spheres.length : null },
      { key: 'habits', currentLen: Array.isArray(currentDump.habits) ? currentDump.habits.length : 0, incomingLen: Array.isArray(habits) ? habits.length : null },
      { key: 'dreams', currentLen: Array.isArray(currentDump.dreams) ? currentDump.dreams.length : 0, incomingLen: Array.isArray(dreams) ? dreams.length : null },
      { key: 'milestones', currentLen: currentDump.milestones ? Object.keys(currentDump.milestones).length : 0, incomingLen: milestones && typeof milestones === 'object' ? Object.keys(milestones).length : null },
      { key: 'calendar_events', currentLen: Array.isArray(currentDump.calendar_events) ? currentDump.calendar_events.length : 0, incomingLen: Array.isArray(calendar_events) ? calendar_events.length : null },
    ];
    const destructiveSections = sectionDescriptors
      .filter((d) => hasOwn(d.key) && !verified.has(d.key) && d.currentLen > 0 && d.incomingLen === 0)
      .map((d) => d.key);
    if (destructiveSections.length > 0 && !forceEmptySync) {
      if (destructiveSections.includes('calendar_events')) {
        const calDesc = sectionDescriptors.find((d) => d.key === 'calendar_events');
        console.warn('[sync] rejected empty calendar_events PUT', {
          currentLen: calDesc ? calDesc.currentLen : null,
          incomingLen: calDesc ? calDesc.incomingLen : null,
          destructiveSections,
        });
      }
      return res.status(409).json({
        success: false,
        error: 'Защита от затирания данных',
        message: `Отклонено: попытка перезаписать непустые разделы пустыми (${destructiveSections.join(', ')}).`,
      });
    }
    // C-154: reject thinner-but-nonempty overwrite of richer server sections
    const shrinkSections = sectionDescriptors
      .filter(
        (d) =>
          hasOwn(d.key) &&
          !verified.has(d.key) &&
          d.currentLen > 0 &&
          d.incomingLen != null &&
          d.incomingLen > 0 &&
          d.incomingLen < d.currentLen,
      )
      .map((d) => d.key);
    if (shrinkSections.length > 0 && !forceShrink) {
      console.warn('[sync] rejected shrink PUT (C-154)', {
        shrinkSections,
        sectionDescriptors: sectionDescriptors.filter((d) => shrinkSections.includes(d.key)),
        ip: req.ip,
      });
      return res.status(409).json({
        success: false,
        error: 'SYNC_SHRINK_REJECTED',
        code: 'SYNC_SHRINK_REJECTED',
        shrinkSections,
        message:
          `Отклонено: входящие данные тоньше, чем на сервере (${shrinkSections.join(', ')}). ` +
          'Скачайте актуальные данные или используйте явный force (ops).',
      });
    }
    const dump = {
      ...currentDump,
    };
    // Client must not overwrite server-owned meta via dump merge
    delete dump.sync_meta;
    delete dump.syncRevision;
    delete dump.syncUpdatedAt;
    delete dump.baseRevision;
    if (Array.isArray(spheres)) {
      dump.spheres = stampObjectiveTitles(currentDump.spheres, spheres, Date.now(), require('node:crypto').randomUUID, true);
    }
    if (Array.isArray(habits)) dump.habits = habits;
    if (Array.isArray(dreams)) dump.dreams = dreams;
    if (milestones && typeof milestones === 'object') dump.milestones = milestones;
    if (settings && typeof settings === 'object') {
      dump.settings = { ...(currentDump.settings || {}), ...settings };
    }
    if (section_backgrounds && typeof section_backgrounds === 'object') {
      dump.section_backgrounds = section_backgrounds;
    }
    if (Array.isArray(calendar_events)) {
      dump.calendar_events = calendar_events;
    }
    if ((Array.isArray(spheres) || Array.isArray(calendar_events)) &&
        Array.isArray(dump.spheres) && Array.isArray(dump.calendar_events)) {
      const linked = reconcileTaskCompletion(
        currentDump.spheres || [], currentDump.calendar_events || [], dump.spheres, dump.calendar_events,
      );
      dump.spheres = linked.spheres;
      dump.calendar_events = linked.calendarEvents;
    }
    if (syncService.saveFullDumpAsync) {
      await syncService.saveFullDumpAsync(dump);
    } else {
      syncService.saveFullDump(dump);
    }
    const newMeta = await bumpSyncMeta(syncService);
    for (const notify of revisionListeners) notify(newMeta.syncRevision);
    res.json({
      success: true,
      message: 'Данные сохранены',
      sectionVersions: sectionVersions(dump),
      syncRevision: newMeta.syncRevision,
      syncUpdatedAt: newMeta.updatedAt,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка сохранения данных',
      message: error.message
    });
  }
});

// ===== CORTANA HITL & GOOGLE CALENDAR (C-04..C-06) =====

/**
 * List Google Calendar events (read-only; for agent context).
 */
app.get('/api/gcal/events', authMiddleware, async (req, res) => {
  try {
    const { time_min: timeMin, time_max: timeMax, calendar_id: calendarId } = req.query;
    const events = await googleCalendarService.listEvents({
      timeMin,
      timeMax,
      calendarId,
    });
    res.json({ success: true, events, mock: process.env.GCAL_MOCK === 'true' });
  } catch (error) {
    res.status(error.message.includes('не настроен') ? 503 : 500).json({
      success: false,
      error: 'Ошибка Google Calendar',
      message: error.message,
    });
  }
});

/**
 * Propose plan changes (HITL — no direct mutations).
 */
app.post('/api/proposals/propose', authMiddleware, async (req, res) => {
  try {
    const { userId, reason, gcalOperations, sputnikOperations, actionId } = req.body || {};
    const proposal = await proposalService.propose({
      userId,
      reason,
      gcalOperations: gcalOperations || [],
      sputnikOperations: sputnikOperations || [],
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

/**
 * Get proposal by id.
 */
app.get('/api/proposals/:id', authMiddleware, async (req, res) => {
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

/**
 * List proposals for user.
 */
app.get('/api/proposals', authMiddleware, async (req, res) => {
  try {
    const { user_id: userId, status } = req.query;
    if (!userId) {
      return res.status(400).json({ success: false, error: 'user_id query required' });
    }
    const proposals = await proposalService.listByUser(userId, status);
    res.json({ success: true, proposals });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка списка proposals',
      message: error.message,
    });
  }
});

/**
 * Apply pending proposal (executes gcal + sputnik ops).
 */
app.post('/api/proposals/:id/apply', authMiddleware, async (req, res) => {
  try {
    const { actionId } = req.body || {};
    const result = await proposalService.apply(req.params.id, actionId);
    res.json({ success: true, ...result });
  } catch (error) {
    const status =
      error.code === 'DUPLICATE_ACTION' ? 409 :
      error.code === 'ALREADY_RESOLVED' ? 409 : 400;
    res.status(status).json({
      success: false,
      error: 'Ошибка apply proposal',
      message: error.message,
      code: error.code,
    });
  }
});

/**
 * Reject pending proposal.
 */
app.post('/api/proposals/:id/reject', authMiddleware, async (req, res) => {
  try {
    const proposal = await proposalService.reject(req.params.id);
    res.json({ success: true, proposal });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: 'Ошибка reject proposal',
      message: error.message,
    });
  }
});

/**
 * Получить статистику памяти
 */
app.get('/api/stats', authMiddleware, async (req, res) => {
  try {
    const stats = await memoryService.getMemoryStats();
    
    res.json({
      success: true,
      stats: stats
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Ошибка получения статистики',
      message: error.message
    });
  }
});

// ===== C-159: VPS DB backup frequency settings =====
const BACKUP_FREQ_ALLOWED = new Set(['off', '6h', '12h', '24h']);

function backupConfigPath() {
  if (process.env.BACKUP_CONFIG_PATH) {
    return path.resolve(process.env.BACKUP_CONFIG_PATH);
  }
  const candidates = [];
  const mem = process.env.MEMORY_STORAGE_PATH;
  if (mem) candidates.push(path.join(path.resolve(mem), 'backup_config.json'));
  // VPS cortana-memory bind-mount (even if MEMORY_STORAGE_PATH unset in image)
  candidates.push('/app/memory_storage/backup_config.json');
  candidates.push(path.join(__dirname, 'memory_storage', 'backup_config.json'));
  const dbPath = process.env.SPUTNIK_DB_PATH || path.join(__dirname, 'sputnik_data.db');
  candidates.push(path.join(path.dirname(path.resolve(dbPath)), 'backup_config.json'));
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) { /* ignore */ }
  }
  // Default write target: mounted memory_storage when present as dir
  if (fs.existsSync('/app/memory_storage')) {
    return '/app/memory_storage/backup_config.json';
  }
  if (mem) return path.join(path.resolve(mem), 'backup_config.json');
  return candidates[candidates.length - 1];
}

function readBackupConfigFile() {
  const p = backupConfigPath();
  const defaults = {
    frequency: '24h',
    lastBackupAt: null,
    retain: 14,
  };
  try {
    if (!fs.existsSync(p)) return { ...defaults };
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    const frequency = BACKUP_FREQ_ALLOWED.has(raw.frequency) ? raw.frequency : '24h';
    return {
      frequency,
      lastBackupAt: raw.lastBackupAt || null,
      retain: Number.isFinite(Number(raw.retain)) ? Number(raw.retain) : 14,
    };
  } catch {
    return { ...defaults };
  }
}

function writeBackupConfigFile(cfg) {
  const p = backupConfigPath();
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2), 'utf8');
}

app.get('/api/backup-settings', authMiddleware, (req, res) => {
  try {
    const cfg = readBackupConfigFile();
    res.json({ success: true, ...cfg });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/backup-settings', authMiddleware, (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const frequency = String(body.frequency || '').trim();
    if (!BACKUP_FREQ_ALLOWED.has(frequency)) {
      return res.status(400).json({
        success: false,
        error: 'INVALID_FREQUENCY',
        message: 'frequency must be one of: off, 6h, 12h, 24h',
      });
    }
    const prev = readBackupConfigFile();
    const next = {
      ...prev,
      frequency,
      retain: Number.isFinite(Number(body.retain)) ? Number(body.retain) : prev.retain,
      updatedAt: new Date().toISOString(),
    };
    writeBackupConfigFile(next);
    res.json({ success: true, ...next });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Раздача Flutter Web (приложение по домену). Папка web — результат flutter build web.
const webDir = path.join(__dirname, 'web');
if (fs.existsSync(webDir)) {
  app.use(express.static(webDir, { index: false }));
  app.get('*', (req, res) => {
    res.sendFile(path.join(webDir, 'index.html'));
  });
}

// Запуск сервера (async storage bootstrap)
async function startServer() {
  const sqlitePath = process.env.SPUTNIK_DB_PATH || path.join(__dirname, 'sputnik_data.db');
  const storage = await createStorageServices({
    sqlitePath,
    googleCalendarService,
  });
  syncService = storage.syncService;
  proposalService = storage.proposalService;
  storageStatus = storage.storageStatus;

  registerCortanaRoutes(app, {
    authMiddleware,
    syncService,
    proposalService,
    googleCalendarService,
  });

  app.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`🚀 Cortana Memory API запущен на порту ${PORT}`);
    console.log(`📁 Хранилище памяти: ${process.env.MEMORY_STORAGE_PATH || './memory_storage'}`);
    if (backupPaths.length > 0) {
      console.log(`📂 Резервные пути: ${backupPaths.join(', ')}`);
    }
    console.log(`📊 База Sputnik sync: ${sqlitePath}`);
    console.log(`🗄️ Storage mode: ${storageStatus.mode} (read: ${storageStatus.readSource})`);
    console.log(`🐘 PostgreSQL: ${storageStatus.postgres ? 'connected' : storageStatus.postgresReason || 'off'}`);
    if (storageStatus.schemaVersion != null) {
      console.log(`📐 PG schema version: ${storageStatus.schemaVersion}`);
    }
    console.log(`🔐 Защита паролем: ${process.env.API_PASSWORD ? 'Включена' : 'Отключена'}`);
    console.log(`🤖 AI провайдер для резюме: ${process.env.AI_PROVIDER || 'none'}`);
    console.log(`🌐 Trust proxy: включен (для работы через SSL прокси)`);
    console.log(`✅ CORS: настроен для всех доменов`);
    console.log(`📅 Google Calendar: ${googleCalendarService.isConfigured() ? 'настроен' : 'не настроен (GCAL_MOCK или OAuth)'}`);
    console.log(`🛡️ HITL proposals: включён (pending_proposals + audit_log)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
