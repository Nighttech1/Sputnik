import { mergeSection, reviewGoals, type Value } from './section-merge'
import { rolledProgress, yearlyProgressFromMonths } from './types'
import type { CalendarEvent, Habit, Dream, MilestoneData } from './store'
import { keepCalendarCopy } from './calendar-recovery-copy'
import { calendarDifferences, mergeCalendar, reviewedCalendar, sameValue } from './calendar-reconcile'
import type { Sphere } from './types'
import { DEMO_SPHERE } from './mock-data'
import { observeServerClock, timestampRenames } from './objective-titles'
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
const SPLIT_GOALS = 'sputnik.goalsWithPendingSections'
const SPLIT_CALENDAR = 'sputnik.calendarWithPendingSections'
const JOURNAL = 'sputnik.pendingSections.v1'
type Journal = Record<string, string | null>
const sections: Record<string,string> = { [KEYS.spheres]: 'spheres', [KEYS.dreams]: 'dreams',
  [KEYS.habits]: 'habits', [KEYS.milestones]: 'milestones', [KEYS.calendarEvents]:'calendar_events',
  'sputnik.settings':'settings', 'sputnik.sectionBg':'section_backgrounds', [KEYS.temporal]:'settings' }
const REVIEW = 'sputnik.syncReviewRequired'
export const reviewRequired = () => Boolean(localStorage.getItem(REVIEW))
function conflict(message: string): Error {
  localStorage.setItem(REVIEW, '1')
  window.dispatchEvent(new Event('sputnik-review'))
  return new Error(message)
}
const CALENDAR_ONLY = 'sputnik.syncCalendarOnly'
const CALENDAR_BASE = 'sputnik.pendingCalendarBase'
const VERSIONS_KEY = 'sputnik.syncSectionVersions'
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

function queueServerPush(key: string, previous: string | null) {
  if (applyingRemote || !PUSH_KEYS.has(key)) return
  const journal = loadJson<Journal | null>(JOURNAL, null)
  if (journal || (!localStorage.getItem(DIRTY_KEY) && !reviewRequired() && readSyncMeta().source === 'sync')) {
    const pending = journal ?? {}
    if (!(key in pending)) {
      try { localStorage.setItem(JOURNAL, JSON.stringify({...pending,[key]:previous})) }
      catch {
        localStorage.setItem(DIRTY_KEY,'1')
        conflict('Недостаточно места для очереди. Правка сохранена на устройстве.')
        return
      }
    }
  }
  const firstCalendarEdit = !localStorage.getItem(DIRTY_KEY) && key === KEYS.calendarEvents
  if (firstCalendarEdit) localStorage.setItem(CALENDAR_ONLY, '1')
  if (key !== KEYS.calendarEvents) localStorage.removeItem(CALENDAR_ONLY)
  localGeneration++
  localStorage.setItem(DIRTY_KEY, '1')
  if (firstCalendarEdit) {
    localStorage.removeItem(CALENDAR_BASE)
    // The optional baseline must never prevent saving an edit if storage is full.
    try { if (previous !== null) localStorage.setItem(CALENDAR_BASE, previous) } catch { /* retain conflict protection */ }
  }
  window.clearTimeout(pushTimer)
  if (reviewRequired() && !(key === KEYS.calendarEvents && localStorage.getItem(SPLIT_CALENDAR)) &&
      !(key === KEYS.spheres && localStorage.getItem(SPLIT_GOALS))) return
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

export function pushLocalToServer(): Promise<string> {
  // Autosave and the manual upload button can fire together. Build each dump
  // only after the preceding save has updated the revision metadata.
  pushing++
  const send = () => navigator.locks ? navigator.locks.request('sputnik-send', pushLocalToServerOnce) : pushLocalToServerOnce()
  const next = pushQueue.catch(() => undefined).then(send).finally(() => { pushing-- })
  pushQueue = next
  return next
}

// Verify the ancestor before merging independent edits by event ID.
async function mergeWithFreshCalendar(local: CalendarEvent[], remote: CalendarEvent[], proof: string) {
  const base = loadJson<CalendarEvent[] | null>(CALENDAR_BASE, null)
  if (!Array.isArray(base)) return null
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(base)))
  if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') !== proof) return null
  return mergeCalendar(base, local, remote)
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

async function saveChangedSections() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const live = await liveCalendar()
    const journal = loadJson<Journal | null>(JOURNAL,null)
    if (!journal) return
    const server = wireValues(live), changes: Record<string,Value> = {}
    const submitted:Journal = {}
    for (const [key,prior] of Object.entries(journal)) {
      const section = sections[key], raw = localStorage.getItem(key)
      if (!section || raw === null) throw conflict('Требуется сверка локальных данных.')
      submitted[key] = raw
      const local:Value = JSON.parse(raw)
      const base:Value = prior === null ? (Array.isArray(local) ? [] : {}) : JSON.parse(prior)
      const remote = changes[section] ?? server[section]
      try {
        let value:Value
        if (section === 'calendar_events') {
          const merged = mergeCalendar(base as unknown as CalendarEvent[], local as unknown as CalendarEvent[], remote as unknown as CalendarEvent[])
          if (!merged) throw new Error('Календарь изменён на двух устройствах. Локальная версия сохранена.')
          value = merged as unknown as Value
        } else {
          value = mergeSection(base,local,remote,section === 'spheres')
          if (section === 'spheres' && !sameValue(base, remote)) value=updateProgress(value,live.spheres)
        }
        if (!sameValue(value,server[section])) changes[section]=value
      } catch (e) { throw conflict(e instanceof Error ? e.message : 'Требуется сверка версий.') }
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
        if (res.status === 409) throw conflict(parsePushError(res.status,err).detail)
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
  if (reviewRequired()) {
    if (!localStorage.getItem(SPLIT_CALENDAR) && !localStorage.getItem(SPLIT_GOALS)) throw new Error('Правки на устройстве ожидают сверки с сервером.')
    let failure: unknown
    if (localStorage.getItem(SPLIT_GOALS)) {
      try { await syncSeparateGoals() } catch(e) { failure=e }
    }
    if (localStorage.getItem(SPLIT_CALENDAR)) await syncSeparateCalendar()
    if (failure) throw failure
    return new Date().toLocaleTimeString('en-GB', { hour12: false })
  }
  if (localStorage.getItem(JOURNAL)) {
    await saveChangedSections()
    return new Date().toLocaleTimeString('en-GB', {hour12:false})
  }
  if (!localStorage.getItem(DIRTY_KEY) && readSyncMeta().source === 'sync') {
    await pullFromServerWithoutPush()
    return readSyncMeta().lastSync ?? ''
  }
  const generation = localGeneration
  // Revision zero is the existing bootstrap protocol for a new server.
  const base = parseRevision(readSyncMeta().syncRevision) ?? 0

  let body = buildPushBody()
  let revision = base
  let fresh: SyncBundle | undefined
  const proof = loadJson<Record<string, string>>(VERSIONS_KEY, {}).calendar_events
  if (localStorage.getItem(CALENDAR_ONLY) && proof && Array.isArray(body.calendar_events)) {
    const live = await fetchSyncBundle()
    if (live.source !== 'sync' || live.syncRevision === undefined || !live.sectionVersions?.calendar_events) {
      throw new Error('Нет связи с календарём. Правки сохранены на этом устройстве.')
    }
    if (generation !== localGeneration) throw new Error('Ожидаю сохранения последних правок.')
    if (live.syncRevision >= base && JSON.stringify(live.calendarEvents) === JSON.stringify(body.calendar_events)) {
      // The earlier PUT may have succeeded even if the browser missed its response.
      applySyncBundle(live)
      localStorage.removeItem(DIRTY_KEY)
      localStorage.removeItem(CALENDAR_ONLY)
      localStorage.removeItem(CALENDAR_BASE)
      window.dispatchEvent(new CustomEvent('sputnik-remote-applied'))
      markSyncTime('sync', live)
      return readSyncMeta().lastSync ?? ''
    }
    const conflictMessage = 'Календарь изменён на двух устройствах. Локальная версия сохранена.'
    if (live.syncRevision < base || !Array.isArray(live.calendarEvents)) throw conflict(conflictMessage)
    const remoteProof = live.sectionVersions.calendar_events
    let calendar = body.calendar_events as CalendarEvent[]
    if (remoteProof !== proof) {
      const merged = await mergeWithFreshCalendar(calendar, live.calendarEvents, proof)
      if (!merged) throw conflict(conflictMessage)
      if (generation !== localGeneration) throw new Error('Ожидаю сохранения последних правок.')
      calendar = merged
    }
    body = { calendar_events: calendar, baseSectionVersions: { calendar_events: remoteProof } }
    revision = live.syncRevision
    fresh = live
  }
  const res = await fetch(`${SYNC_BASE}/api/sync`, {
    method: 'PUT', headers: authHeaders(), body: JSON.stringify({ ...body, baseRevision: revision }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => null)
    const { detail } = parsePushError(res.status, err)
    if (res.status === 409) throw conflict('Сервер отклонил эту версию. Правки остаются на устройстве. Нажми «Сверить изменения».')
    throw new Error(detail)
  }

  let newRev: number | undefined
  let acceptedVersions: Record<string, string> | undefined
  let newUpdatedAt: number | null | undefined
  try {
    const okBody = (await res.json()) as {
      syncRevision?: unknown
      syncUpdatedAt?: unknown
      sectionVersions?: Record<string, string>
    }
    newRev = parseRevision(okBody.syncRevision)
    acceptedVersions = okBody.sectionVersions
    if (typeof okBody.syncUpdatedAt === 'number') newUpdatedAt = okBody.syncUpdatedAt
    else if (okBody.syncUpdatedAt == null) newUpdatedAt = null
  } catch {
    /* ignore malformed success body */
  }
  const t = new Date().toLocaleTimeString('en-GB', { hour12: false })
  if (newRev === undefined) throw new Error('Сервер не подтвердил версию. Правки сохранены локально.')
  if (fresh && (fresh.syncRevision !== base || fresh.sectionVersions?.calendar_events !== proof) && generation !== localGeneration) {
    // Re-evaluate newer local edits against their original, proven baseline on retry.
    return t
  }
  if (fresh && (fresh.syncRevision !== base || fresh.sectionVersions?.calendar_events !== proof)) {
    applySyncBundle({ ...fresh, calendarEvents: body.calendar_events as CalendarEvent[],
      syncRevision: newRev, sectionVersions: acceptedVersions ?? fresh.sectionVersions })
    window.dispatchEvent(new CustomEvent('sputnik-remote-applied'))
  }
  if (acceptedVersions) saveJson(VERSIONS_KEY, acceptedVersions)
  if (generation === localGeneration) {
    localStorage.removeItem(DIRTY_KEY)
    localStorage.removeItem(CALENDAR_ONLY)
    localStorage.removeItem(CALENDAR_BASE)
  }
  markSyncTime('sync', {
    ...(newRev !== undefined ? { syncRevision: newRev } : {}),
    ...(newUpdatedAt !== undefined ? { syncUpdatedAt: newUpdatedAt } : {}),
  })
  return t
}

async function liveCalendar() {
  const live = await fetchSyncBundle()
  if (live.source !== 'sync' || !Array.isArray(live.calendarEvents) || live.syncRevision === undefined || !live.sectionVersions?.calendar_events) {
    throw new Error('Не удалось прочитать актуальный календарь с сервера. Попробуй ещё раз.')
  }
  return { ...live, calendarEvents: live.calendarEvents, syncRevision: live.syncRevision, sectionVersions: live.sectionVersions }
}

type LiveCalendar = Awaited<ReturnType<typeof liveCalendar>>

function checkSnapshot(saved: Record<string, string | null>) {
  if (!sameValue(saved, snapshotLocalPushKeys())) throw new Error('Локальные данные изменились. Повтори сверку.')
}

async function putReviewedCalendar(live: LiveCalendar, calendar: CalendarEvent[]) {
  if (sameValue(calendar, live.calendarEvents)) return live
  const res = await fetch(`${SYNC_BASE}/api/sync`, {
    method: 'PUT', headers: authHeaders(), body: JSON.stringify({ calendar_events: calendar,
      baseRevision: live.syncRevision, baseSectionVersions: { calendar_events: live.sectionVersions.calendar_events } }),
  })
  if (!res.ok) throw new Error(`Сервер ответил ${res.status}. Повтори сверку. Локальные данные сохранены.`)
  const confirmed = await liveCalendar()
  if (!sameValue(calendar, confirmed.calendarEvents)) throw new Error('Календарь изменился во время проверки. Повтори сверку.')
  return confirmed
}

function setSeparateCalendar(live: LiveCalendar) {
  localStorage.setItem(SPLIT_CALENDAR, JSON.stringify(live.calendarEvents))
  localStorage.setItem(KEYS.calendarEvents, JSON.stringify(live.calendarEvents))
  window.dispatchEvent(new Event('sputnik-remote-applied'))
}

async function syncSeparateCalendar() {
  const base = loadJson<CalendarEvent[] | null>(SPLIT_CALENDAR, null)
  if (!base) throw new Error('Открой сверку календаря.')
  const saved = snapshotLocalPushKeys()
  const local: CalendarEvent[] = JSON.parse(saved[KEYS.calendarEvents] ?? '[]')
  const live = await liveCalendar()
  checkSnapshot(saved)
  const merged = mergeCalendar(base, local, live.calendarEvents)
  if (!merged) throw new Error('Календарь изменён на двух устройствах. Нажми «Сверить изменения».')
  const confirmed = await putReviewedCalendar(live, merged)
  checkSnapshot(saved)
  if (!sameValue(confirmed.calendarEvents, local) || !sameValue(base, local)) setSeparateCalendar(confirmed)
}

function otherDifferences(snapshot: Record<string, string | null>, live: SyncBundle) {
  const fields: [string, string, unknown][] = [
    [KEYS.spheres, 'Цели', live.spheres], [KEYS.habits, 'Привычки', live.habits],
    [KEYS.dreams, 'Мечты', live.dreams], [KEYS.milestones, 'Этапы', live.milestones],
    ['sputnik.settings', 'Настройки', live.settings], ['sputnik.sectionBg', 'Фоны', live.sectionBackgrounds],
  ]
  const changed = fields.filter(([key,,value]) => snapshot[key] !== null && !sameValue(JSON.parse(snapshot[key]!), JSON.parse(JSON.stringify(value)))).map(([,name]) => name)
  if (snapshot[KEYS.temporal]) {
    const config = JSON.parse(snapshot[KEYS.temporal]!) as Record<string, unknown>
    const settings = live.settings
    const defaults: Record<string, unknown> = { calendarId:'', fullCalendarUrl:'', calendarEmbedSrc:'', calendarSecretIcalUrl:'', width:801, height:600 }
    if (Object.entries(config).some(([k,v]) => !sameValue(v, settings[k] ?? settings[k === 'width' ? 'calendarWidth' : k === 'height' ? 'calendarHeight' : k] ?? defaults[k]))) changed.push('Настройки календаря')
  }
  return changed
}

export async function loadSyncReview() {
  const live = await liveCalendar()
  const snapshot = snapshotLocalPushKeys()
  const local: CalendarEvent[] = JSON.parse(snapshot[KEYS.calendarEvents] ?? '[]')
  const rows = calendarDifferences(local, live.calendarEvents)
  const goalDiff = reviewGoals(JSON.parse(snapshot[KEYS.spheres] ?? '[]'),wireValues(live).spheres)
  return { live, snapshot, rows, goalChoices:goalDiff.choices, other: otherDifferences(snapshot, live) }
}
export type SyncReview = Awaited<ReturnType<typeof loadSyncReview>>

async function saveGoalTree(live:LiveCalendar, value:Value) {
  if (sameValue(value,wireValues(live).spheres)) return live
  const res = await fetch(`${SYNC_BASE}/api/sync`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({
    spheres:value,baseRevision:live.syncRevision,baseSectionVersions:{spheres:live.sectionVersions.spheres}
  })})
  if (!res.ok) throw new Error(`Сервер ответил ${res.status}. Повтори сверку целей.`)
  const confirmed=await liveCalendar()
  if (!sameValue(value,wireValues(confirmed).spheres)) throw new Error('Данные целей изменились во время сверки. Обнови список.')
  return confirmed
}
function acceptGoalTree(live:LiveCalendar) {
  const raw=JSON.stringify(live.spheres)
  localStorage.setItem(SPLIT_GOALS,raw)
  localStorage.setItem(KEYS.spheres,raw)
  window.dispatchEvent(new Event('sputnik-remote-applied'))
}
async function syncSeparateGoals() {
  const before=localStorage.getItem(KEYS.spheres) ?? '[]'
  const base=loadJson<Value>(SPLIT_GOALS,[])
  const live=await liveCalendar()
  if (localStorage.getItem(KEYS.spheres)!==before) return
  const value=mergeSection(base,JSON.parse(before),wireValues(live).spheres,true)
  const confirmed=await saveGoalTree(live,updateProgress(value,live.spheres))
  if (localStorage.getItem(KEYS.spheres)===before && (JSON.stringify(confirmed.spheres)!==before || !sameValue(base,value))) acceptGoalTree(confirmed)
}
export async function completeGoalReview(review:SyncReview, selected:Set<string>) {
  checkSnapshot(review.snapshot)
  let live=await liveCalendar()
  if (live.sectionVersions.spheres!==review.live.sectionVersions.spheres) throw new Error('Цели на сервере изменились. Открой сверку заново.')
  const result=reviewGoals(JSON.parse(review.snapshot[KEYS.spheres] ?? '[]'),wireValues(live).spheres,selected)
  checkSnapshot(review.snapshot)
  const recovered = result.value as unknown as Sphere[]
  const stamped = timestampRenames(live.spheres, recovered, true)
  live=await saveGoalTree(live,updateProgress(stamped as unknown as Value,live.spheres))
  checkSnapshot(review.snapshot)
  acceptGoalTree(live)
  const snapshot=snapshotLocalPushKeys()
  const calendar=JSON.parse(snapshot[KEYS.calendarEvents] ?? '[]')
  if (!otherDifferences(snapshot,live).length && sameValue(calendar,live.calendarEvents)) {
    applySyncBundle(live,{force:true})
    for (const key of [JOURNAL,DIRTY_KEY,REVIEW,CALENDAR_ONLY,CALENDAR_BASE,SPLIT_CALENDAR,SPLIT_GOALS]) localStorage.removeItem(key)
    window.dispatchEvent(new Event('sputnik-review'))
    window.dispatchEvent(new Event('sputnik-remote-applied'))
  }
}

export function exportReview(review: SyncReview) {
  const data = Object.fromEntries(Object.entries(review.snapshot).filter(([,v]) => v !== null).map(([k,v]) => [k, JSON.parse(v!)]))
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url
  a.download = 'sputnik-local-' + new Date().toISOString().slice(0,10) + '.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export async function completeSyncReview(review: SyncReview, chosen: Set<string>, adoptOther: boolean, downloaded: boolean) {
  checkSnapshot(review.snapshot)
  let live = await liveCalendar()
  checkSnapshot(review.snapshot)
  if (live.syncRevision !== review.live.syncRevision || live.sectionVersions.calendar_events !== review.live.sectionVersions.calendar_events) {
    throw new Error('На сервере появилась новая версия. Открой сверку заново.')
  }
  try { await keepCalendarCopy(review.snapshot[KEYS.calendarEvents] ?? '[]') }
  catch { if (!downloaded) throw new Error('Браузер не смог записать резервную копию. Скачай локальную копию и повтори сверку.') }
  checkSnapshot(review.snapshot)
  const calendar = reviewedCalendar(live.calendarEvents, review.rows, chosen)
  live = await putReviewedCalendar(live, calendar)
  checkSnapshot(review.snapshot)
  if (review.other.length && !adoptOther) {
    // Other legacy edits still lack a known baseline. Keep them and their old revision.
    setSeparateCalendar(live)
    localStorage.removeItem(CALENDAR_ONLY)
    localStorage.removeItem(CALENDAR_BASE)
    return false
  }
  // The owner explicitly reviewed both copies. Only the calendar was writable on the server.
  applySyncBundle(live, { force: true })
  if (adoptOther) {
    if (!Object.keys(live.settings).length) localStorage.removeItem('sputnik.settings')
    if (!Object.keys(live.sectionBackgrounds).length) localStorage.removeItem('sputnik.sectionBg')
    if (!live.settings.calendarId && !live.settings.fullCalendarUrl) localStorage.removeItem(KEYS.temporal)
  }
  for (const key of [DIRTY_KEY, JOURNAL, REVIEW, CALENDAR_ONLY, CALENDAR_BASE, SPLIT_CALENDAR, SPLIT_GOALS]) localStorage.removeItem(key)
  window.dispatchEvent(new Event('sputnik-remote-applied'))
  window.dispatchEvent(new Event('sputnik-review'))
  return true
}

async function pullFromServerWithoutPush() {
  const live=await liveCalendar()
  if (localStorage.getItem(DIRTY_KEY) || isSyncEditing()) return
  applySyncBundle(live)
  window.dispatchEvent(new Event('sputnik-remote-applied'))
}

/** Download live server data. Does not use the old seed file. */
export async function pullFromServer(): Promise<SyncBundle> {
  const live = await fetchSyncBundle()
  if (live.source !== 'sync' || !live.spheres.length) {
    throw new Error('Сервер не отдал ваши данные')
  }
  if (localStorage.getItem(DIRTY_KEY) || pushing) throw new Error('На устройстве есть неотправленные правки. Скачивание отложено.')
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
  if (pushing || localStorage.getItem(DIRTY_KEY) || isSyncEditing()) {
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
  if (generation !== localGeneration || pushing || isSyncEditing() || localStorage.getItem(DIRTY_KEY)) {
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

// Retry a persisted save after suspension/offline, using its original baseline.
export async function syncOnResume() {
  if (pushing || isSyncEditing()) return
  if (reviewRequired() && !localStorage.getItem(SPLIT_CALENDAR) && !localStorage.getItem(SPLIT_GOALS)) return
  if (localStorage.getItem(DIRTY_KEY)) {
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
