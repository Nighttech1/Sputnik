import type { CalendarEvent, Habit, Dream, MilestoneData } from './store'
import type { Sphere } from './types'
import { DEMO_SPHERE } from './mock-data'
import { normalizeDream, normalizeSphere } from './normalize'
import { KEYS, loadJson, saveJson, setLocalSaveListener } from './store'

/**
 * Sync API origin.
 * Prod must NEVER bake localhost (`.env.local` + vite build caused C-143).
 * Empty string = same-origin (`/api/sync` via nginx on sputnik.nighttech.ru).
 */
function resolveSyncBase(): string {
  const fromEnv = (import.meta.env.VITE_SYNC_BASE as string | undefined)?.replace(/\/$/, '')
  if (import.meta.env.PROD) {
    if (!fromEnv || /localhost|127\.0\.0\.1/i.test(fromEnv)) return ''
    return fromEnv
  }
  return fromEnv || 'https://sputnik.nighttech.ru'
}

const SYNC_BASE = resolveSyncBase()

/** Same password the Flutter app sends as x-api-password. */
const API_PASSWORD = import.meta.env.VITE_SYNC_PASSWORD || ''

const PUSH_KEYS = new Set<string>([
  KEYS.spheres,
  KEYS.habits,
  KEYS.milestones,
  KEYS.dreams,
  KEYS.temporal,
  KEYS.calendarEvents,
  'sputnik.sectionBg',
  'sputnik.settings',
])

let applyingRemote = false
let pushTimer = 0
let pushQueue: Promise<unknown> = Promise.resolve()
let pushing = 0
let localGeneration = 0
const DIRTY_KEY = 'sputnik.syncDirty'
const VERSIONS_KEY = 'sputnik.syncSectionVersions'
export function isSyncEditing(): boolean {
  return Boolean(document.querySelector('[data-sync-editing="true"], [role="dialog"]') ||
    document.activeElement?.matches('input, textarea, [contenteditable="true"]'))
}

function authHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-api-password': API_PASSWORD,
  }
}

function queueServerPush(key: string) {
  if (applyingRemote || !PUSH_KEYS.has(key)) return
  localGeneration++
  localStorage.setItem(DIRTY_KEY, '1')
  window.clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => {
    void pushLocalToServer().catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err)
      window.dispatchEvent(
        new CustomEvent('sputnik-sync', {
          detail: { ok: false, message },
        }),
      )
    })
  }, 450)
}

setLocalSaveListener(queueServerPush)

export type SyncBundle = {
  spheres: Sphere[]
  habits: Habit[]
  dreams: Dream[]
  milestones: Record<string, MilestoneData>
  sectionBackgrounds: Record<string, string>
  settings: Record<string, unknown>
  calendarEvents?: CalendarEvent[]
  /** Server dump revision from GET (C-148). */
  syncRevision?: number
  sectionVersions?: Record<string, string>
  syncUpdatedAt?: number | null
  source: 'sync' | 'seed' | 'demo'
}

type SyncMetaLocal = {
  lastSync?: string
  source?: SyncBundle['source']
  syncRevision?: number
  syncUpdatedAt?: number | null
}

function readSyncMeta(): SyncMetaLocal {
  return loadJson<SyncMetaLocal>(KEYS.syncMeta, {})
}

function writeSyncMeta(patch: SyncMetaLocal) {
  const prev = readSyncMeta()
  saveJson(KEYS.syncMeta, { ...prev, ...patch })
}

function parseRevision(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    if (Number.isFinite(n)) return Math.trunc(n)
  }
  return undefined
}

/**
 * Read-only fetch. Never truncate remote. Images may be file paths from seed
 * or data-URLs from live API (prefer seed import for localStorage quota).
 */
export async function fetchSyncBundle(): Promise<SyncBundle> {
  try {
    const res = await fetch(`${SYNC_BASE}/api/sync`, {
      method: 'GET',
      headers: authHeaders(),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return parseSyncPayload(data, 'sync')
  } catch {
    return tryLocalSeed()
  }
}

function parseSyncPayload(data: unknown, source: SyncBundle['source']): SyncBundle {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const rawSpheres = d.spheres ?? d.objectives ?? (d.dump as Record<string, unknown> | undefined)?.spheres
  const spheres = Array.isArray(rawSpheres)
    ? rawSpheres.map((s) => normalizeSphere(s))
    : []
  const habits = Array.isArray(d.habits) ? (d.habits as Habit[]) : []
  const dreamsRaw = Array.isArray(d.dreams) ? d.dreams : []
  const dreams = dreamsRaw.map(normalizeDream)
  const milestones =
    d.milestones && typeof d.milestones === 'object' && !Array.isArray(d.milestones)
      ? (d.milestones as Record<string, MilestoneData>)
      : {}
  const sectionBackgrounds =
    d.section_backgrounds && typeof d.section_backgrounds === 'object'
      ? (d.section_backgrounds as Record<string, string>)
      : {}
  const settings =
    d.settings && typeof d.settings === 'object' ? (d.settings as Record<string, unknown>) : {}

  const hasCalendar =
    Object.prototype.hasOwnProperty.call(d, 'calendar_events') ||
    Object.prototype.hasOwnProperty.call(d, 'calendarEvents')
  const rawCal = d.calendar_events ?? d.calendarEvents
  const calendarEvents = hasCalendar
    ? Array.isArray(rawCal)
      ? (rawCal as CalendarEvent[])
      : []
    : undefined

  const syncRevision = parseRevision(d.syncRevision)
  const syncUpdatedAt =
    typeof d.syncUpdatedAt === 'number'
      ? d.syncUpdatedAt
      : d.syncUpdatedAt == null
        ? null
        : parseRevision(d.syncUpdatedAt) ?? null

  if (!spheres.length) {
    return {
      spheres: [DEMO_SPHERE],
      habits: [],
      dreams: [],
      milestones: {},
      sectionBackgrounds: {},
      settings: {},
      calendarEvents,
      syncRevision,
      syncUpdatedAt,
      source: 'demo',
    }
  }
  return {
    spheres,
    habits,
    dreams,
    milestones,
    sectionBackgrounds,
    settings,
    calendarEvents,
    syncRevision,
    syncUpdatedAt,
    source,
    sectionVersions: d.sectionVersions as Record<string, string> | undefined,
  }
}

async function tryLocalSeed(): Promise<SyncBundle> {
  try {
    const res = await fetch('/data/vps-seed.json', { headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error('no seed')
    const data = await res.json()
    return parseSyncPayload(data, 'seed')
  } catch {
    return {
      spheres: [DEMO_SPHERE],
      habits: [],
      dreams: [],
      milestones: {},
      sectionBackgrounds: {},
      settings: {},
      source: 'demo',
    }
  }
}

function markSyncTime(
  source: SyncBundle['source'],
  revision?: { syncRevision?: number; syncUpdatedAt?: number | null },
) {
  applyingRemote = true
  try {
    writeSyncMeta({
      lastSync: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      source,
      ...(revision?.syncRevision !== undefined ? { syncRevision: revision.syncRevision } : {}),
      ...(revision && 'syncUpdatedAt' in revision ? { syncUpdatedAt: revision.syncUpdatedAt } : {}),
    })
  } finally {
    applyingRemote = false
  }
  window.dispatchEvent(new CustomEvent('sputnik-sync', { detail: { ok: true } }))
}

/** Snapshot raw localStorage values for push keys (C-149 conflict preserve). */
function snapshotLocalPushKeys(): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const key of PUSH_KEYS) {
    out[key] = localStorage.getItem(key)
  }
  return out
}

/** Restore push-key snapshot without triggering autopush. */
function restoreLocalPushKeys(snapshot: Record<string, string | null>) {
  applyingRemote = true
  try {
    for (const [key, value] of Object.entries(snapshot)) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    }
  } finally {
    applyingRemote = false
  }
}

/**
 * Learn syncRevision from GET without wiping local dumps (C-149).
 * Does not call applySyncBundle — only writeSyncMeta.
 */
async function ensureSyncRevisionKnown(refresh = false): Promise<number | undefined> {
  const existing = parseRevision(readSyncMeta().syncRevision)
  if (!refresh && existing !== undefined) return existing
  try {
    const remote = await fetchSyncBundle()
    if (remote.source !== 'sync' || remote.syncRevision === undefined) return undefined
    writeSyncMeta({
      syncRevision: remote.syncRevision,
      ...(remote.syncUpdatedAt !== undefined ? { syncUpdatedAt: remote.syncUpdatedAt } : {}),
    })
    return remote.syncRevision
  } catch {
    return undefined
  }
}

/** Build PUT body from current localStorage. Never includes empty calendar (C-01). */
function buildPushBody(): Record<string, unknown> {
  const spheres = loadJson<Sphere[]>(KEYS.spheres, [])
  const habits = loadJson<Habit[]>(KEYS.habits, [])
  const dreams = loadJson<Dream[]>(KEYS.dreams, [])
  const milestones = loadJson<Record<string, MilestoneData>>(KEYS.milestones, {})
  const section_backgrounds = loadJson<Record<string, string>>('sputnik.sectionBg', {})
  const settings = {
    ...loadJson<Record<string, unknown>>('sputnik.settings', {}),
    ...loadJson<Record<string, unknown>>(KEYS.temporal, {}),
  }
  const body: Record<string, unknown> = {}
  if (spheres.length) body.spheres = spheres
  if (habits.length) body.habits = habits
  if (dreams.length) body.dreams = dreams
  if (milestones && Object.keys(milestones).length) body.milestones = milestones
  if (section_backgrounds && Object.keys(section_backgrounds).length) {
    body.section_backgrounds = section_backgrounds
  }
  if (Object.keys(settings).length) body.settings = settings
  // A version token comes only from a previously applied server section.
  // Explicit empty arrays can therefore represent deleting the last item.
  const versions = loadJson<Record<string, string>>(VERSIONS_KEY, {})
  const localKeys = { spheres: KEYS.spheres, habits: KEYS.habits, dreams: KEYS.dreams,
    milestones: KEYS.milestones, calendar_events: KEYS.calendarEvents }
  for (const [section, key] of Object.entries(localKeys)) {
    if (versions[section] && localStorage.getItem(key) !== null) {
      body[section] = loadJson(key, section === 'milestones' ? {} : [])
    }
  }
  body.baseSectionVersions = versions
  // Omit empty calendar_events so PUT never hits SoT with a silent wipe
  // (Backend also 409s empty calendar when server is non-empty).
  const calRaw = localStorage.getItem(KEYS.calendarEvents)
  if (calRaw !== null) {
    try {
      const parsed = JSON.parse(calRaw) as unknown
      if (Array.isArray(parsed) && parsed.length > 0) {
        body.calendar_events = parsed
      }
    } catch {
      /* ignore corrupt local calendar */
    }
  }
  return body
}

function parsePushError(
  status: number,
  errBody: { message?: string; code?: string; error?: string } | null,
): { detail: string; code: string } {
  let detail = `Сервер ответил ${status}`
  let code = ''
  if (status === 401) detail = 'Неверный пароль сервера'
  else if (status === 409) detail = 'Сервер отклонил пустой/опасный дамп'
  if (errBody) {
    code = String(errBody.code || errBody.error || '')
    if (errBody.message) detail = errBody.message
    if (code === 'SYNC_STALE') {
      detail =
        errBody.message ||
        'На сервере более новые данные. Сначала скачайте, потом сохраняйте.'
    } else if (code === 'SYNC_REVISION_REQUIRED') {
      detail =
        errBody.message ||
        'Нужна свежая загрузка с сервера перед сохранением (нет номера версии).'
    } else if (code === 'SYNC_REVISION_INVALID') {
      detail =
        errBody.message ||
        'Некорректный номер версии синхронизации. Скачайте данные с сервера.'
    }
  }
  return { detail, code }
}

/**
 * Send current local data to the server. Never sends an empty wipe.
 * C-149: learn missing revision without wipe; on STALE/REQUIRED snapshot → pull →
 * restore → retry PUT once.
 * After a server restore/migration, INVALID refreshes only revision metadata,
 * preserving unsaved local edits before a single retry.
 */
export function pushLocalToServer(): Promise<string> {
  // Autosave and the manual upload button can fire together. Build each dump
  // only after the preceding save has updated the revision metadata.
  pushing++
  const next = pushQueue.catch(() => undefined).then(pushLocalToServerOnce).finally(() => { pushing-- })
  pushQueue = next
  return next
}

async function pushLocalToServerOnce(): Promise<string> {
  const generation = localGeneration
  await ensureSyncRevisionKnown()

  const putOnce = async (): Promise<Response> => {
    const body = buildPushBody()
    if (!Object.keys(body).length) {
      throw new Error('Локально пусто — на сервер ничего не отправляю')
    }
    // C-148/C-149: always send baseRevision when known (incl. 0 bootstrap).
    const storedRev = parseRevision(readSyncMeta().syncRevision)
    if (storedRev !== undefined) {
      body.baseRevision = storedRev
    }
    return fetch(`${SYNC_BASE}/api/sync`, {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(body),
    })
  }

  let res = await putOnce()
  if (!res.ok) {
    let errBody: { message?: string; code?: string; error?: string } | null = null
    try {
      errBody = (await res.json()) as {
        message?: string
        code?: string
        error?: string
      }
    } catch {
      /* ignore */
    }
    let { detail, code } = parsePushError(res.status, errBody)
    // Never upgrade the revision of an unmerged stale full dump: that could
    // erase changes from the other device, including intentional deletions.
    if (res.status === 409) throw new Error(`${detail} Локальные изменения сохранены; требуется согласование версий.`)

    // C-149: preserve local intent, refresh revision, retry PUT exactly once.
    if (
      res.status === 409 &&
      (code === 'SYNC_STALE' || code === 'SYNC_REVISION_REQUIRED' || code === 'SYNC_REVISION_INVALID')
    ) {
      const snapshot = snapshotLocalPushKeys()
      if (code === 'SYNC_REVISION_INVALID') {
        const refreshed = await ensureSyncRevisionKnown(true)
        if (refreshed === undefined) throw new Error(detail)
      } else {
        try {
          await pullFromServer()
        } catch {
          /* pull best-effort; still try restore + retry if meta advanced */
        }
        restoreLocalPushKeys(snapshot)
      }
      const retryRes = await putOnce()
      if (retryRes.ok) {
        res = retryRes
      } else {
        let retryErr: { message?: string; code?: string; error?: string } | null = null
        try {
          retryErr = (await retryRes.json()) as {
            message?: string
            code?: string
            error?: string
          }
        } catch {
          /* ignore */
        }
        ;({ detail, code } = parsePushError(retryRes.status, retryErr))
        throw new Error(detail)
      }
    } else {
      throw new Error(detail)
    }
  }

  let newRev: number | undefined
  let newUpdatedAt: number | null | undefined
  try {
    const okBody = (await res.json()) as {
      syncRevision?: unknown
      syncUpdatedAt?: unknown
      sectionVersions?: Record<string, string>
    }
    newRev = parseRevision(okBody.syncRevision)
    if (okBody.sectionVersions) saveJson(VERSIONS_KEY, okBody.sectionVersions)
    if (typeof okBody.syncUpdatedAt === 'number') newUpdatedAt = okBody.syncUpdatedAt
    else if (okBody.syncUpdatedAt == null) newUpdatedAt = null
  } catch {
    /* ignore malformed success body */
  }
  const t = new Date().toLocaleTimeString('en-GB', { hour12: false })
  if (generation === localGeneration) localStorage.removeItem(DIRTY_KEY)
  markSyncTime('sync', {
    ...(newRev !== undefined ? { syncRevision: newRev } : {}),
    ...(newUpdatedAt !== undefined ? { syncUpdatedAt: newUpdatedAt } : {}),
  })
  return t
}

/** Download live server data. Does not use the old seed file. */
export async function pullFromServer(): Promise<SyncBundle> {
  const live = await fetchSyncBundle()
  if (live.source !== 'sync' || !live.spheres.length) {
    throw new Error('Сервер не отдал ваши данные')
  }
  applyingRemote = true
  try {
    applySyncBundle(live)
  } finally {
    applyingRemote = false
  }
  return live
}

/** Persist bundle without wiping non-empty local if remote empty.
 * C-154/C-158: refuse thinner remote (anti-wipe). Otherwise VPS SoT —
 * apply when remoteRevision >= local OR local empty OR remote richer.
 */
export function applySyncBundle(bundle: SyncBundle, opts?: { force?: boolean }) {
  const wasRemote = applyingRemote
  applyingRemote = true
  try {
  if (!bundle.spheres.length && !opts?.force) return
  const existing = loadJson<Sphere[]>(KEYS.spheres, [])
  if (!bundle.spheres.length && existing.length) return

  const localHabits = loadJson<Habit[]>(KEYS.habits, [])
  const localDreams = loadJson<Dream[]>(KEYS.dreams, [])
  const localMilestones = loadJson<Record<string, MilestoneData>>(KEYS.milestones, {})
  const localCal = loadJson<CalendarEvent[]>(KEYS.calendarEvents, [])
  const remoteCalLen = Array.isArray(bundle.calendarEvents) ? bundle.calendarEvents.length : 0
  const localEmpty =
    existing.length === 0 &&
    localHabits.length === 0 &&
    localDreams.length === 0 &&
    Object.keys(localMilestones).length === 0 &&
    localCal.length === 0

  const thinner =
    (existing.length > 0 && bundle.spheres.length < existing.length) ||
    (localHabits.length > 0 && bundle.habits.length < localHabits.length) ||
    (localDreams.length > 0 && bundle.dreams.length < localDreams.length) ||
    (Object.keys(localMilestones).length > 0 &&
      Object.keys(bundle.milestones).length < Object.keys(localMilestones).length) ||
    (localCal.length > 0 && remoteCalLen > 0 && remoteCalLen < localCal.length) ||
    (localCal.length > 0 && remoteCalLen === 0 && bundle.calendarEvents !== undefined)

  const localRev = parseRevision(readSyncMeta().syncRevision) ?? 0
  const remoteRev = parseRevision(bundle.syncRevision) ?? 0
  const remoteNewerOrEqual = remoteRev >= localRev
  const remoteRicher =
    bundle.spheres.length > existing.length ||
    bundle.habits.length > localHabits.length ||
    bundle.dreams.length > localDreams.length ||
    Object.keys(bundle.milestones).length > Object.keys(localMilestones).length ||
    (remoteCalLen > localCal.length)

  if (!opts?.force) {
    if (thinner && !(bundle.source === 'sync' && remoteRev > localRev && bundle.sectionVersions)) {
      console.warn('[sync] C-154/C-158 refused thinner remote apply')
      return
    }
    // VPS SoT: apply when empty local, remote newer/equal rev, or remote richer
    if (!localEmpty && !remoteNewerOrEqual && !remoteRicher) {
      console.warn('[sync] C-158 skipped older remote', { localRev, remoteRev })
      return
    }
  }

  const spheres = bundle.spheres.map((s) => normalizeSphere(s))
  saveJson(KEYS.spheres, spheres)
  if (bundle.habits.length || opts?.force || bundle.sectionVersions) saveJson(KEYS.habits, bundle.habits)
  if (Object.keys(bundle.milestones).length || opts?.force || bundle.sectionVersions) {
    saveJson(KEYS.milestones, bundle.milestones)
  }
  if (bundle.dreams.length || opts?.force || bundle.sectionVersions) {
    saveJson(KEYS.dreams, bundle.dreams.map(normalizeDream))
  }
  if (Object.keys(bundle.sectionBackgrounds).length) {
    saveJson('sputnik.sectionBg', bundle.sectionBackgrounds)
  }
  if (Object.keys(bundle.settings).length) {
    const temporal = {
      calendarId: String(bundle.settings.calendarId ?? ''),
      fullCalendarUrl: String(bundle.settings.fullCalendarUrl ?? ''),
      calendarEmbedSrc: String(bundle.settings.calendarEmbedSrc ?? ''),
      calendarSecretIcalUrl: String(bundle.settings.calendarSecretIcalUrl ?? ''),
      width: Number(bundle.settings.calendarWidth ?? 801) || 801,
      height: Number(bundle.settings.calendarHeight ?? 600) || 600,
    }
    if (temporal.calendarId || temporal.fullCalendarUrl) {
      saveJson(KEYS.temporal, temporal)
    }
    saveJson('sputnik.settings', bundle.settings)
  }
  // Symmetry with habits/dreams: never overwrite non-empty local calendar
  // with empty remote unless force (Backend GET may return []).
  if (bundle.calendarEvents !== undefined) {
    if (bundle.calendarEvents.length || opts?.force || bundle.sectionVersions) {
      saveJson(KEYS.calendarEvents, bundle.calendarEvents)
    }
  }
  if (bundle.sectionVersions) saveJson(VERSIONS_KEY, bundle.sectionVersions)
  writeSyncMeta({
    lastSync: new Date().toLocaleTimeString('en-GB', { hour12: false }),
    source: bundle.source,
    ...(bundle.syncRevision !== undefined ? { syncRevision: bundle.syncRevision } : {}),
    ...(bundle.syncUpdatedAt !== undefined ? { syncUpdatedAt: bundle.syncUpdatedAt } : {}),
  })
  } finally {
    applyingRemote = wasRemote
  }
}

/**
 * C-158: on app open — hydrate from VPS SoT (latest revision), refuse thin wipe.
 * Returns whether local dump was updated.
 */
export async function hydrateFromServerOnOpen(): Promise<{
  applied: boolean
  reason: string
  syncRevision?: number
}> {
  if (pushing || localStorage.getItem(DIRTY_KEY) || isSyncEditing()) {
    return { applied: false, reason: 'local_edit_pending' }
  }
  const generation = localGeneration
  const live = await fetchSyncBundle()
  if (generation !== localGeneration || pushing || isSyncEditing() || localStorage.getItem(DIRTY_KEY)) {
    return { applied: false, reason: 'local_edit_pending' }
  }
  if (live.source !== 'sync' || !live.spheres.length) {
    return { applied: false, reason: 'server_empty_or_unreachable' }
  }
  const before = JSON.stringify(snapshotLocalPushKeys())
  applyingRemote = true
  try {
    applySyncBundle(live)
  } finally {
    applyingRemote = false
  }
  const after = JSON.stringify(snapshotLocalPushKeys())
  const applied = before !== after
  if (applied) window.dispatchEvent(new CustomEvent('sputnik-remote-applied'))
  return {
    applied,
    reason: applied ? 'applied_vps' : 'already_current_or_refused_thin',
    syncRevision: live.syncRevision,
  }
}

/** Load spheres: prefer VPS hydrate, then local, then seed/demo. */
export async function loadSpheres(): Promise<{ spheres: Sphere[]; source: SyncBundle['source'] }> {
  try {
    await hydrateFromServerOnOpen()
  } catch {
    /* offline — fall through to local */
  }
  const local = loadJson<Sphere[]>(KEYS.spheres, [])
  if (local.length) {
    return { spheres: local.map(normalizeSphere), source: 'sync' }
  }
  const seed = await tryLocalSeed()
  if (seed.spheres.length) {
    return { spheres: seed.spheres, source: 'seed' }
  }
  return { spheres: [DEMO_SPHERE], source: 'demo' }
}

export type BackupFrequency = 'off' | '6h' | '12h' | '24h'

export type BackupSettings = {
  frequency: BackupFrequency
  lastBackupAt: string | null
  retain: number
}

export async function fetchBackupSettings(): Promise<BackupSettings> {
  const res = await fetch(`${SYNC_BASE}/api/backup-settings`, { headers: authHeaders() })
  if (!res.ok) throw new Error(`backup-settings ${res.status}`)
  const data = (await res.json()) as BackupSettings & { success?: boolean }
  return {
    frequency: (BACKUP_FREQ_ALLOWED.has(data.frequency) ? data.frequency : '24h') as BackupFrequency,
    lastBackupAt: data.lastBackupAt ?? null,
    retain: Number(data.retain) || 14,
  }
}

const BACKUP_FREQ_ALLOWED = new Set(['off', '6h', '12h', '24h'])

export async function saveBackupSettings(frequency: BackupFrequency): Promise<BackupSettings> {
  const res = await fetch(`${SYNC_BASE}/api/backup-settings`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ frequency }),
  })
  if (!res.ok) {
    const t = await res.text()
    throw new Error(`save backup-settings ${res.status}: ${t.slice(0, 120)}`)
  }
  const data = (await res.json()) as BackupSettings
  return {
    frequency: (BACKUP_FREQ_ALLOWED.has(data.frequency) ? data.frequency : frequency) as BackupFrequency,
    lastBackupAt: data.lastBackupAt ?? null,
    retain: Number(data.retain) || 14,
  }
}
