import { mergeSection, sameValue, type Value } from './section-merge'
import { rolledProgress, yearlyProgressFromMonths } from './types'
import type { CalendarEvent, Habit, Dream, MilestoneData } from './store'
import { keepRecoveryCopy } from './calendar-recovery-copy'
import { mergeCalendar } from './calendar-reconcile'
import type { Sphere } from './types'
import { DEMO_SPHERE } from './mock-data'
import { observeServerClock } from './objective-titles'
import { normalizeDream, normalizeSphere } from './normalize'
import { KEYS, loadJson, saveJson, setLocalSaveListener, type LocalSave } from './store'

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
const SPLIT_GOALS = 'sputnik.goalsWithPendingSections'
const SPLIT_CALENDAR = 'sputnik.calendarWithPendingSections'
const JOURNAL = 'sputnik.pendingSections.v1'
type Journal = Record<string, string | null>
const sections: Record<string,string> = { [KEYS.spheres]: 'spheres', [KEYS.dreams]: 'dreams',
  [KEYS.habits]: 'habits', [KEYS.milestones]: 'milestones', [KEYS.calendarEvents]:'calendar_events',
  'sputnik.settings':'settings', 'sputnik.sectionBg':'section_backgrounds', [KEYS.temporal]:'settings' }
const REVIEW = 'sputnik.syncReviewRequired'
const LEGACY = 'sputnik.legacyQueuePending'
const CALENDAR_ONLY = 'sputnik.syncCalendarOnly'
const CALENDAR_BASE = 'sputnik.pendingCalendarBase'
const VERSIONS_KEY = 'sputnik.syncSectionVersions'
const legacyKeys = [REVIEW, CALENDAR_ONLY, CALENDAR_BASE, SPLIT_CALENDAR, SPLIT_GOALS, LEGACY]

export function isSyncEditing(): boolean {
  return Boolean(document.body.classList.contains('cal-dragging') || document.querySelector('[data-sync-editing="true"], [role="dialog"]:not([data-live-view])') ||
    (document.activeElement?.matches('input, textarea, [contenteditable="true"]') && !document.activeElement.closest('[data-live-view]')))
}

function authHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-api-password': API_PASSWORD,
  }
}

function queueServerPush(changes: LocalSave[]) {
  if (applyingRemote) return
  const synced = changes.filter(({ key }) => PUSH_KEYS.has(key))
  if (!synced.length) return
  const journal = loadJson<Journal | null>(JOURNAL, null)
  if (!journal && localStorage.getItem(DIRTY_KEY)) localStorage.setItem(LEGACY, '1')
  const pending = journal ?? {}
  const added = synced.filter(({ key }) => !(key in pending))
  if (added.length) {
    try {
      for (const { key, previous } of added) pending[key] = previous
      localStorage.setItem(JOURNAL, JSON.stringify(pending))
    } catch {
      localStorage.setItem(DIRTY_KEY, '1')
      localStorage.setItem(LEGACY, '1')
      window.dispatchEvent(new CustomEvent('sputnik-sync', { detail: {ok:false, message:'Недостаточно места. Правка сохранена на устройстве.'} }))
      return
    }
  }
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
  }, 150)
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
    const start = performance.now()
    const res = await fetch(`${SYNC_BASE}/api/sync`, {
      method: 'GET',
      cache: 'no-store',
      headers: authHeaders(),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    observeServerClock(res, start)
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

export function pushLocalToServer(): Promise<string> {
  // Serialize a retry with debounced edits and writes from other tabs.
  pushing++
  const send = () => navigator.locks ? navigator.locks.request('sputnik-send', pushLocalToServerOnce) : pushLocalToServerOnce()
  const next = pushQueue.catch(() => undefined).then(send).finally(() => { pushing-- })
  pushQueue = next
  return next
}

function wireValues(live: SyncBundle): Record<string,Value> {
  return JSON.parse(JSON.stringify({spheres:live.spheres, habits:live.habits, dreams:live.dreams,
    milestones:live.milestones, calendar_events:live.calendarEvents, settings:live.settings,
    section_backgrounds:live.sectionBackgrounds}))
}

// Recompute derived percentages only on goals affected by edits to their children.
function updateProgress(value:Value, previous:Sphere[]) {
  const spheres = value as unknown as Sphere[]
  // Compare the same JSON representation that devices write and merge.
  const priorSpheres: Sphere[] = JSON.parse(JSON.stringify(previous))
  for (const sphere of spheres) {
    const old = priorSpheres.find(s=>s.id === sphere.id)
    if (!old || sameValue(old,sphere)) continue
    const years = new Set<number>()
    for (const [month, data] of Object.entries(sphere.months)) {
      if (sameValue(data,old.months[month])) continue
      years.add(Number(month.slice(0,4)))
      for (const goal of data.goals) {
        const before = old.months[month]?.goals.find(g=>g.id === goal.id)
        if (sameValue(goal,before)) continue
        for (const week of goal.weeks) {
          const prior = before?.weeks.find(w=>w.id === week.id)
          if (week.days.length && !sameValue(week.days,prior?.days)) week.progress = Math.round(100*week.days.filter(d=>d.done).length/week.days.length)
        }
        if (goal.weeks.length) goal.progress=rolledProgress(goal)
      }
    }
    for (const year of years) for (const g of sphere.yearlyGoalsArray[String(year)] ?? []) {
      g.progress=yearlyProgressFromMonths(sphere,year,g.id)
    }
  }
  return value
}

// Old clients sometimes left only a dirty bit and a stale whole-device snapshot.
async function migrateLegacy(live: Awaited<ReturnType<typeof liveCalendar>>) {
  const snapshot = snapshotLocalPushKeys()
  const metadata = Object.fromEntries([...legacyKeys, JOURNAL, VERSIONS_KEY, KEYS.syncMeta].map(k => [k, localStorage.getItem(k)]))
  await keepRecoveryCopy({ ...snapshot, ...metadata })
  if (!sameValue(snapshot, snapshotLocalPushKeys()) || metadata[JOURNAL] !== localStorage.getItem(JOURNAL)) {
    throw new Error('Сохраняю последние правки устройства…')
  }
  const journal = loadJson<Journal>(JOURNAL, {})
  const proofs = loadJson<Record<string,string>>(VERSIONS_KEY, {})
  const server = wireValues(live)
  for (const [key, section] of Object.entries(sections)) {
    if (key in journal || snapshot[key] === null) continue
    const split = key === KEYS.spheres ? metadata[SPLIT_GOALS] :
      key === KEYS.calendarEvents ? metadata[SPLIT_CALENDAR] ?? metadata[CALENDAR_BASE] : null
    if (split) {
      journal[key] = split
    } else if (proofs[section] && proofs[section] === live.sectionVersions[section]) {
      // This section has not changed on the server since the old device received it.
      const local = JSON.parse(snapshot[key]!)
      // The old queue has no deletion intent. Retain records found only on VPS.
      const combined = mergeSection(Array.isArray(local) ? [] : {}, local, server[section], section === 'spheres', true)
      if (!sameValue(combined, server[section])) {
        journal[key] = JSON.stringify(server[section])
        localStorage.setItem(key, JSON.stringify(combined))
      }
    }
  }
  localStorage.setItem(JOURNAL, JSON.stringify(journal))
  for (const key of legacyKeys) localStorage.removeItem(key)
}

async function saveChangedSections() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const live = await liveCalendar()
    if (localStorage.getItem(LEGACY) || localStorage.getItem(REVIEW) ||
        localStorage.getItem(SPLIT_CALENDAR) || localStorage.getItem(SPLIT_GOALS) ||
        (!localStorage.getItem(JOURNAL) && localStorage.getItem(DIRTY_KEY))) {
      await migrateLegacy(live)
    }
    const journal = loadJson<Journal | null>(JOURNAL, null)
    if (!journal) return
    const server = wireValues(live), changes: Record<string,Value> = {}
    const submitted: Journal = {}
    for (const [key,prior] of Object.entries(journal)) {
      const section = sections[key], raw = localStorage.getItem(key)
      submitted[key] = raw
      if (!section || raw === null) continue
      const local:Value = JSON.parse(raw)
      const base:Value = prior === null ? (Array.isArray(local) ? [] : {}) : JSON.parse(prior)
      const remote = changes[section] ?? server[section]
      let value: Value
      if (section === 'calendar_events') {
        value = mergeCalendar(base as unknown as CalendarEvent[], local as unknown as CalendarEvent[],
          remote as unknown as CalendarEvent[]) as unknown as Value
      } else {
        value = mergeSection(base,local,remote,section === 'spheres')
        if (section === 'spheres' && !sameValue(base, remote)) value=updateProgress(value,live.spheres)
      }
      if (!sameValue(value,server[section])) changes[section]=value
    }
    let latest = live
    if (Object.keys(changes).length) {
      const proofs = Object.fromEntries(Object.keys(changes).filter(k=>live.sectionVersions[k]).map(k=>[k,live.sectionVersions[k]]))
      const res = await fetch(`${SYNC_BASE}/api/sync`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({
        ...changes,baseRevision:live.syncRevision,baseSectionVersions:proofs,
      })})
      if (!res.ok) {
        const err = await res.json().catch(()=>null)
        if (res.status === 409 && err?.code === 'SYNC_STALE') continue
        throw new Error(parsePushError(res.status,err).detail)
      }
      const ack=await res.json()
      if (parseRevision(ack.syncRevision) === undefined) throw new Error('Нет подтверждения сохранения.')
      // Advance the local ancestor even if another keystroke arrived during this PUT.
      const pending=loadJson<Journal>(JOURNAL,{})
      for (const [key,raw] of Object.entries(submitted)) pending[key]=raw
      localStorage.setItem(JOURNAL,JSON.stringify(pending))
      latest=await liveCalendar()
      if (latest.syncRevision < ack.syncRevision) throw new Error('Ожидаю подтверждения версии на VPS.')
    }
    const pending=loadJson<Journal>(JOURNAL,{})
    if (Object.keys(pending).length !== Object.keys(submitted).length ||
        Object.entries(submitted).some(([key,raw])=>localStorage.getItem(key)!==raw)) continue
    applySyncBundle(latest,{force:true})
    for (const key of [DIRTY_KEY,JOURNAL,CALENDAR_BASE,CALENDAR_ONLY]) localStorage.removeItem(key)
    window.dispatchEvent(new Event('sputnik-remote-applied'))
    markSyncTime('sync',latest)
    return
  }
  throw new Error('На VPS идут изменения. Повторю отправку автоматически.')
}

async function pushLocalToServerOnce(): Promise<string> {
  await saveChangedSections()
  return readSyncMeta().lastSync ?? ''
}

async function liveCalendar() {
  const live = await fetchSyncBundle()
  if (live.source !== 'sync' || !Array.isArray(live.calendarEvents) || live.syncRevision === undefined || !live.sectionVersions?.calendar_events) {
    throw new Error('Не удалось прочитать актуальный календарь с сервера. Попробуй ещё раз.')
  }
  return { ...live, calendarEvents: live.calendarEvents, syncRevision: live.syncRevision, sectionVersions: live.sectionVersions }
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
  if (bundle.sectionVersions || Object.keys(bundle.sectionBackgrounds).length) {
    saveJson('sputnik.sectionBg', bundle.sectionBackgrounds)
  }
  if (bundle.sectionVersions || Object.keys(bundle.settings).length) {
    const temporal = {
      calendarId: String(bundle.settings.calendarId ?? ''),
      fullCalendarUrl: String(bundle.settings.fullCalendarUrl ?? ''),
      calendarEmbedSrc: String(bundle.settings.calendarEmbedSrc ?? ''),
      calendarSecretIcalUrl: String(bundle.settings.calendarSecretIcalUrl ?? ''),
      width: Number(bundle.settings.calendarWidth ?? 801) || 801,
      height: Number(bundle.settings.calendarHeight ?? 600) || 600,
    }
    saveJson(KEYS.temporal, temporal)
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

let appliedTag: { etag:string; revision:number } | undefined

/**
 * C-158: on app open — hydrate from VPS SoT (latest revision), refuse thin wipe.
 * Returns whether local dump was updated.
 */
export async function hydrateFromServerOnOpen(): Promise<{
  applied: boolean
  reason: string
  syncRevision?: number
}> {
  if (pushing || hasPendingChanges() || isSyncEditing()) {
    return { applied: false, reason: 'local_edit_pending' }
  }
  const generation = localGeneration
  const headers = authHeaders()
  if (appliedTag && appliedTag.revision === readSyncMeta().syncRevision) headers['If-None-Match'] = appliedTag.etag
  const start = performance.now()
  const response = await fetch(`${SYNC_BASE}/api/sync`,{method:'GET',cache:'no-store',headers})
  observeServerClock(response, start)
  if (response.status === 304) return {applied:false,reason:'already_current'}
  if (!response.ok) throw new Error(`VPS ответил ${response.status}. Показываю данные устройства.`)
  const live = parseSyncPayload(await response.json(),'sync')
  if (generation !== localGeneration || pushing || isSyncEditing() || hasPendingChanges()) {
    return { applied: false, reason: 'local_edit_pending' }
  }
  if (live.source !== 'sync' || !live.spheres.length) {
    return { applied: false, reason: 'server_empty_or_unreachable' }
  }
  if ((live.syncRevision ?? 0) < (readSyncMeta().syncRevision ?? 0)) {
    return { applied: false, reason: 'older_response' }
  }
  const before = JSON.stringify(snapshotLocalPushKeys())
  applyingRemote = true
  try {
    applySyncBundle(live)
  } finally {
    applyingRemote = false
  }
  const tag = response.headers.get('etag')
  if (tag && live.syncRevision !== undefined && readSyncMeta().syncRevision === live.syncRevision) appliedTag = {etag:tag,revision:live.syncRevision}
  const after = JSON.stringify(snapshotLocalPushKeys())
  const applied = before !== after
  if (applied) window.dispatchEvent(new CustomEvent('sputnik-remote-applied'))
  return {
    applied,
    reason: applied ? 'applied_vps' : 'already_current_or_refused_thin',
    syncRevision: live.syncRevision,
  }
}

function hasPendingChanges() {
  return [DIRTY_KEY, JOURNAL, REVIEW, SPLIT_GOALS, SPLIT_CALENDAR, LEGACY].some(k => localStorage.getItem(k) !== null)
}

// One outstanding authenticated request per visible browser; regular refresh also
// covers sleep, older servers and networks that interrupt long-lived requests.
export function watchServerRevision(refresh: () => Promise<void>) {
  let closed = false
  let controller: AbortController | undefined
  let timer = 0
  let revision = readSyncMeta().syncRevision ?? 0
  const listen = async () => {
    if (closed || document.hidden || controller) return
    controller = new AbortController()
    let delay = 0
    try {
      const response = await fetch(`${SYNC_BASE}/api/sync/revision?after=${revision}`, {
        headers: authHeaders(), cache: 'no-store', signal: controller.signal,
      })
      if (!response.ok) throw new Error()
      const next = (await response.json()).syncRevision
      if (!Number.isSafeInteger(next)) throw new Error()
      if (next !== revision) {
        revision = next
        await refresh()
      }
    } catch {
      delay = 3000
    } finally {
      controller = undefined
      if (!closed && !document.hidden) timer = window.setTimeout(listen, delay)
    }
  }
  const visibility = () => {
    window.clearTimeout(timer)
    if (document.hidden) controller?.abort()
    else void listen()
  }
  void listen()
  document.addEventListener('visibilitychange', visibility)
  return () => {
    closed = true
    window.clearTimeout(timer)
    controller?.abort()
    document.removeEventListener('visibilitychange', visibility)
  }
}

// Retry a persisted save after suspension/offline, using its original baseline.
export async function syncOnResume() {
  if (pushing) return
  if (hasPendingChanges()) {
    window.clearTimeout(pushTimer)
    await pushLocalToServer()
    return
  }
  return hydrateFromServerOnOpen()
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
