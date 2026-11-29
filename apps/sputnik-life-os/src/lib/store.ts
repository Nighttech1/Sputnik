/** Local persist — mirrors Flutter repos without wiping data. */

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export type LocalSave = { key: string; previous: string | null }
type LocalSaveListener = (changes: LocalSave[]) => void
let onLocalSave: LocalSaveListener | null = null

/** Sync layer listens so typed data can go to the server. */
export function setLocalSaveListener(fn: LocalSaveListener | null) {
  onLocalSave = fn
}

/** Record related sections in one journal entry, after all local writes succeed. */
export function saveJsonBatch(entries: ReadonlyArray<readonly [string, unknown]>) {
  const changes = entries.map(([key, value]) => ({
    key, previous: localStorage.getItem(key), serialized: JSON.stringify(value),
  })).filter(change => change.previous !== change.serialized)
  if (!changes.length) return

  let written = 0
  try {
    for (const change of changes) {
      localStorage.setItem(change.key, change.serialized)
      written++
    }
  } catch (error) {
    while (written > 0) {
      const { key, previous } = changes[--written]
      if (previous === null) localStorage.removeItem(key)
      else localStorage.setItem(key, previous)
    }
    throw error
  }
  onLocalSave?.(changes)
}

export function saveJson(key: string, value: unknown) {
  saveJsonBatch([[key, value]])
}

// Browser planning fields share the versioned settings section with director notes.
export function loadPlanningSetting<T>(key: string, fallback: T): T {
  const settings = loadJson<{ planning?: Record<string,T> }>('sputnik.settings', {})
  return settings.planning?.[key] ?? loadJson(key, fallback)
}

export function savePlanningSetting<T>(key: string, value: T) {
  const settings = loadJson<{ planning?: Record<string,unknown> }>('sputnik.settings', {})
  saveJson('sputnik.settings', { ...settings, planning: { ...settings.planning, [key]: value } })
}

export type UserProfile = {
  birthDate: string
  targetAge?: number
}

export const DEFAULT_BIRTH_DATE = '1997-10-04'
export const DEFAULT_TARGET_AGE = 30

export const KEYS = {
  spheres: 'sputnik.spheres',
  profile: 'sputnik.profile',
  weeksPillPos: 'sputnik.weeksPillPos',
  habits: 'sputnik.habits',
  milestones: 'sputnik.milestones',
  temporal: 'sputnik.temporal',
  calendarEvents: 'sputnik.calendarEvents',
  dreams: 'sputnik.dreams',
  syncMeta: 'sputnik.syncMeta',
  /** Per-sphere calendar color: Record<sphereId, cssColor> */
  sphereColors: 'sputnik.sphereColors',
  /** Monthly calendar stats snapshots (C-131/C-132) */
  calendarStatsSnapshots: 'sputnik.calendarStatsSnapshots',
  /** Monthly habit chart snapshots (C-136) */
  habitChartSnapshots: 'sputnik.habitChartSnapshots',
} as const

export type CalendarEventKind = 'task' | 'habit' | 'event'

export type CalendarEventStatus = 'done' | 'not_started' | 'incomplete'

export type CalendarChecklistItem = {
  id: string
  text: string
  done: boolean
}

export type CalendarEvent = {
  id: string
  kind: CalendarEventKind
  /** Display title (day task text or habit name) */
  title: string
  start: string
  end: string
  allDay?: boolean
  description?: string
  /** Optional checklist; description is derived as plain lines for grid display. */
  checklist?: CalendarChecklistItem[]
  color?: string
  status?: CalendarEventStatus
  sphereId?: string
  yearlyGoalId?: string
  /** Original goal period, retained when a calendar slot moves. */
  goalMonthKey?: string
  monthlyGoalId?: string
  weekId?: string
  dayTaskId?: string
  habitId?: string
  updatedAt: string
}

export type CalendarStatsSnapshot = {
  monthKey: string
  hoursBySphere: Record<string, number>
  completionBySphere: Record<string, { done: number; total: number }>
  capturedAt: string
}

/** Per-habit monthly chart snapshot for journal archive (C-136). */
export type HabitChartSnapshot = {
  monthKey: string
  habitId: string
  habitName: string
  capturedAt: string
  /** Monthly bars (label + day count), matching HabitCharts months mode. */
  series: Array<{ label: string; value: number }>
}

export type HabitArchiveEntry = {
  completionRate: number
  bestStreak: number
  note: string
  archivedAt: string
}

export type Habit = {
  id: string
  name: string
  completedDays: Record<string, boolean>
  bestStreak: number
  journal: string
  archive: Record<string, HabitArchiveEntry>
}

/** Legacy GCal settings — optional for old localStorage compat; UI no longer uses them. */
export type TemporalSettings = {
  calendarId?: string
  fullCalendarUrl?: string
  calendarEmbedSrc?: string
  calendarSecretIcalUrl?: string
  width?: number
  height?: number
}

export type MilestoneData = {
  spherePaths: Record<string, string>
  /** Short card title per sphere at this age */
  sphereTitles?: Record<string, string>
  /** keyed `${sphereId}:hero` | `${sphereId}:img:${i}` */
  media?: Record<string, string>
}

export type DreamTab = {
  id: string
  label: string
  body: string
  imageUrl: string
}

export type Dream = {
  id: string
  title: string
  description: string
  details: string
  materials: string
  imageUrl: string
  tabs?: DreamTab[]
}

export function migrateDreamTabs(d: Dream): DreamTab[] {
  if (d.tabs?.length) return d.tabs
  const tabs: DreamTab[] = []
  if (d.description?.trim()) {
    tabs.push({
      id: `${d.id}-desc`,
      label: 'Обзор',
      body: d.description,
      imageUrl: d.imageUrl || '',
    })
  }
  if (d.details?.trim()) {
    tabs.push({
      id: `${d.id}-details`,
      label: 'Статья',
      body: d.details,
      imageUrl: '',
    })
  }
  if (d.materials?.trim()) {
    tabs.push({
      id: `${d.id}-mat`,
      label: 'Материалы',
      body: d.materials,
      imageUrl: '',
    })
  }
  if (!tabs.length) {
    tabs.push({
      id: `${d.id}-main`,
      label: 'Главное',
      body: '',
      imageUrl: d.imageUrl || '',
    })
  }
  return tabs
}

export const DEFAULT_TEMPORAL: TemporalSettings = {
  calendarId: 'alexkarahanyan1@gmail.com',
  fullCalendarUrl:
    'https://calendar.google.com/calendar/embed?src=alexkarahanyan1%40gmail.com&ctz=Europe%2FMoscow',
  calendarEmbedSrc:
    'https://calendar.google.com/calendar/embed?height=600&wkst=1&ctz=Europe%2FMoscow&showPrint=0&src=YWxleGthcmFoYW55YW4xQGdtYWlsLmNvbQ&src=cnUucnVzc2lhbiNob2xpZGF5QGdyb3VwLnYuY2FsZW5kYXIuZ29vZ2xlLmNvbQ&color=%23e4c441&color=%230b8043',
  calendarSecretIcalUrl: '',
  width: 801,
  height: 600,
}

export function dateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function calcStreak(completedDays: Record<string, boolean> | null | undefined): number {
  const days = completedDays ?? {}
  let streak = 0
  const cur = new Date()
  for (;;) {
    const k = dateKey(cur)
    if (days[k]) {
      streak++
      cur.setDate(cur.getDate() - 1)
    } else break
  }
  return streak
}

export function calcBestStreak(completedDays: Record<string, boolean> | null | undefined): number {
  const days = completedDays ?? {}
  const keys = Object.keys(days)
    .filter((k) => days[k])
    .sort()
  let best = 0
  let run = 0
  let prev: Date | null = null
  for (const k of keys) {
    const [y, m, d] = k.split('-').map(Number)
    const dt = new Date(y, m - 1, d)
    if (prev) {
      const diff = (dt.getTime() - prev.getTime()) / 86400000
      run = diff === 1 ? run + 1 : 1
    } else run = 1
    best = Math.max(best, run)
    prev = dt
  }
  return best
}

export function calcTotal(completedDays: Record<string, boolean>): number {
  return Object.values(completedDays).filter(Boolean).length
}
