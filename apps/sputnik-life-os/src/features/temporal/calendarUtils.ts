import {
  KEYS,
  loadJson,
  saveJson,
  type CalendarEvent,
  type CalendarStatsSnapshot,
  type Habit,
} from '../../lib/store'
import {
  monthKey,
  rolledProgress,
  yearlyProgressFromMonths,
  type DayTask,
  type Goal,
  type Sphere,
  type WeekBlock,
} from '../../lib/types'

export const HOUR_START = 5
export const HOUR_END = 22
/** Cell height — doubled from 52 for readable title + description. */
export const PX_PER_HOUR = 104
export const SNAP_MINUTES = 15
export const MIN_DURATION_MS = SNAP_MINUTES * 60 * 1000

export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const

export const MONTH_TITLE_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const

export const DEFAULT_SPHERE_PALETTE = [
  '#f6c344',
  '#81c995',
  '#8ab4f8',
  '#f28b82',
  '#c58af9',
  '#78d9ec',
  '#ff8a65',
  '#aecbfa',
] as const

export function startOfWeek(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  const monOffset = (x.getDay() + 6) % 7
  x.setDate(x.getDate() - monOffset)
  return x
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function toLocalIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function weekHeaderLabel(viewDate: Date): string {
  const start = startOfWeek(viewDate)
  const end = addDays(start, 6)
  if (start.getMonth() === end.getMonth()) {
    return `${MONTH_TITLE_RU[start.getMonth()]} ${start.getFullYear()}`
  }
  if (start.getFullYear() === end.getFullYear()) {
    return `${MONTH_TITLE_RU[start.getMonth()]} – ${MONTH_TITLE_RU[end.getMonth()]} ${start.getFullYear()}`
  }
  return `${MONTH_TITLE_RU[start.getMonth()]} ${start.getFullYear()} – ${MONTH_TITLE_RU[end.getMonth()]} ${end.getFullYear()}`
}

export function hoursList(): number[] {
  const out: number[] = []
  for (let h = HOUR_START; h <= HOUR_END; h++) out.push(h)
  return out
}

export function gridHeightPx(): number {
  return (HOUR_END - HOUR_START + 1) * PX_PER_HOUR
}

export function snapMinutes(totalMinutes: number): number {
  return Math.round(totalMinutes / SNAP_MINUTES) * SNAP_MINUTES
}

/** Clamp time-of-day minutes into the visible grid, snapped to 15m. */
export function clampSnapDayMinutes(totalMinutes: number): number {
  const gridStart = HOUR_START * 60
  const gridEnd = (HOUR_END + 1) * 60
  const snapped = snapMinutes(totalMinutes)
  return Math.max(gridStart, Math.min(gridEnd - SNAP_MINUTES, snapped))
}

export function minutesFromGridY(y: number): number {
  return HOUR_START * 60 + (y / PX_PER_HOUR) * 60
}

export function setDayTime(day: Date, totalMinutes: number): Date {
  const d = new Date(day)
  d.setHours(0, 0, 0, 0)
  d.setMinutes(totalMinutes)
  return d
}

export function eventLayout(
  ev: CalendarEvent,
  day: Date,
): { top: number; height: number } | null {
  const start = new Date(ev.start)
  const end = new Date(ev.end)
  if (ev.kind === 'task') {
    const gridStart = new Date(day)
    const gridEnd = new Date(day)
    gridStart.setHours(HOUR_START, 0, 0, 0)
    gridEnd.setHours(HOUR_END + 1, 0, 0, 0)
    const visibleStart = Math.max(start.getTime(), gridStart.getTime())
    const visibleEnd = Math.min(end.getTime(), gridEnd.getTime())
    if (!(visibleEnd > visibleStart)) return null
    return {
      top: ((visibleStart - gridStart.getTime()) / 3_600_000) * PX_PER_HOUR,
      height: ((visibleEnd - visibleStart) / 3_600_000) * PX_PER_HOUR,
    }
  }
  if (!sameDay(start, day)) return null
  const startMin = start.getHours() * 60 + start.getMinutes()
  const endMin = Math.max(startMin + SNAP_MINUTES, end.getHours() * 60 + end.getMinutes())
  const gridStart = HOUR_START * 60
  const gridEnd = (HOUR_END + 1) * 60
  const clampedStart = Math.max(gridStart, Math.min(gridEnd, startMin))
  const clampedEnd = Math.max(clampedStart + 20, Math.min(gridEnd, endMin))
  const top = ((clampedStart - gridStart) / 60) * PX_PER_HOUR
  const height = ((clampedEnd - clampedStart) / 60) * PX_PER_HOUR
  return { top, height }
}

export type ResolvedTaskRefs = {
  dayText: string
  dayDescription: string
  weekLabel: string
  weekProgress: number
  monthText: string
  monthProgress: number
  yearlyText: string
  yearlyProgress: number
  sphereName: string
  sphereImage: string | undefined
  sphereId: string | undefined
  missing: boolean
}

function findTaskChain(
  ev: CalendarEvent,
  spheres: Sphere[],
): {
  sphere: Sphere
  goal: Goal
  week: WeekBlock
  day: DayTask
  year: number
} | null {
  if (ev.kind !== 'task' || !ev.sphereId) return null
  const sphere = spheres.find((s) => s.id === ev.sphereId)
  if (!sphere) return null

  for (const [mk, month] of Object.entries(sphere.months ?? {})) {
    for (const g of month.goals ?? []) {
      if (ev.monthlyGoalId && g.id !== ev.monthlyGoalId) continue
      for (const w of g.weeks ?? []) {
        if (ev.weekId && w.id !== ev.weekId) continue
        for (const d of w.days ?? []) {
          if (ev.dayTaskId ? d.id === ev.dayTaskId : d.text === ev.title) {
            const year = Number(mk.slice(0, 4)) || new Date().getFullYear()
            return { sphere, goal: g, week: w, day: d, year }
          }
        }
      }
    }
  }
  return null
}

/** Plain-text lines from checklist for grid / hover fallback. */
export function checklistToDescription(
  items: { id: string; text: string; done: boolean }[] | undefined,
): string {
  if (!items?.length) return ''
  return items
    .map((i) => {
      const t = i.text.trim()
      if (!t) return ''
      return `${i.done ? '✓' : '○'} ${t}`
    })
    .filter(Boolean)
    .join('\n')
}

export function resolveTaskHover(ev: CalendarEvent, spheres: Sphere[]): ResolvedTaskRefs {
  const fallback: ResolvedTaskRefs = {
    dayText: ev.title,
    dayDescription: checklistToDescription(ev.checklist) || ev.description || '',
    weekLabel: '',
    weekProgress: 0,
    monthText: '',
    monthProgress: 0,
    yearlyText: '',
    yearlyProgress: 0,
    sphereName: '',
    sphereImage: undefined,
    sphereId: ev.sphereId,
    missing: true,
  }
  if (ev.kind !== 'task' || !ev.sphereId) return fallback
  const sphere = spheres.find((s) => s.id === ev.sphereId)
  if (!sphere) return fallback

  const chain = findTaskChain(ev, spheres)
  if (!chain) {
    // Partial: still resolve sphere + monthly/yearly by ids so donuts can show
    let goal: Goal | undefined
    let week: WeekBlock | undefined
    let year = new Date().getFullYear()
    for (const [mk, month] of Object.entries(sphere.months ?? {})) {
      for (const g of month.goals ?? []) {
        if (ev.monthlyGoalId && g.id === ev.monthlyGoalId) {
          goal = g
          year = Number(mk.slice(0, 4)) || year
          week = (g.weeks ?? []).find((w) => w.id === ev.weekId) ?? g.weeks?.[0]
          break
        }
      }
      if (goal) break
    }
    let yearlyText = ''
    if (goal?.yearlyGoalId) {
      for (const list of Object.values(sphere.yearlyGoalsArray ?? {})) {
        const hit = (list ?? []).find((y) => y.id === goal!.yearlyGoalId)
        if (hit) {
          yearlyText = hit.text
          break
        }
      }
    }
    return {
      ...fallback,
      dayText: ev.title,
      weekLabel: week?.label ?? '',
      weekProgress: week?.progress ?? 0,
      monthText: goal?.text ?? '',
      monthProgress: goal ? rolledProgress(goal) : 0,
      yearlyText,
      yearlyProgress: goal
        ? yearlyProgressFromMonths(sphere, year, goal.yearlyGoalId)
        : 0,
      sphereName: sphere.name,
      sphereImage: sphere.image,
      missing: false,
    }
  }

  const { goal, week, day, year } = chain
  const yearlyList = sphere.yearlyGoalsArray[String(year)] ?? []
  let yearlyText = ''
  for (const list of Object.values(sphere.yearlyGoalsArray ?? {})) {
    const hit = (list ?? []).find((y) => y.id === goal.yearlyGoalId)
    if (hit) {
      yearlyText = hit.text
      break
    }
  }
  if (!yearlyText) {
    yearlyText = yearlyList.find((y) => y.id === goal.yearlyGoalId)?.text ?? ''
  }

  return {
    dayText: day.text,
    dayDescription:
      checklistToDescription(ev.checklist) ||
      ev.description ||
      day.description ||
      '',
    weekLabel: week.label,
    weekProgress: week.progress ?? 0,
    monthText: goal.text,
    monthProgress: rolledProgress(goal),
    yearlyText,
    yearlyProgress: yearlyProgressFromMonths(sphere, year, goal.yearlyGoalId),
    sphereName: sphere.name,
    sphereImage: sphere.image,
    sphereId: sphere.id,
    missing: false,
  }
}

/** Prefer checklist-derived / event.description, else DayTask.description from Objectives. */
export function resolveEventDescription(ev: CalendarEvent, spheres: Sphere[]): string {
  const fromChecklist = checklistToDescription(ev.checklist)
  if (fromChecklist) return fromChecklist
  if (ev.description?.trim()) return ev.description.trim()
  if (ev.kind !== 'task') return ''
  const chain = findTaskChain(ev, spheres)
  return chain?.day.description?.trim() ?? ''
}

export function sphereColorFor(
  sphereId: string | undefined,
  colors: Record<string, string>,
  fallback = DEFAULT_SPHERE_PALETTE[0],
): string {
  if (!sphereId) return fallback
  if (colors[sphereId]) return colors[sphereId]!
  const idx = Math.abs(
    [...sphereId].reduce((a, c) => a + c.charCodeAt(0), 0),
  ) % DEFAULT_SPHERE_PALETTE.length
  return DEFAULT_SPHERE_PALETTE[idx]!
}

export type DayTaskOption = {
  key: string
  text: string
  description?: string
  sphereId: string
  yearlyGoalId: string
  monthlyGoalId: string
  weekId: string
  dayTaskId: string
}

export function collectDayTasks(spheres: Sphere[]): DayTaskOption[] {
  const out: DayTaskOption[] = []
  for (const s of spheres) {
    for (const month of Object.values(s.months ?? {})) {
      for (const g of month.goals ?? []) {
        for (const w of g.weeks ?? []) {
          for (const d of w.days ?? []) {
            if (!d.text?.trim()) continue
            out.push({
              key: `${s.id}:${g.id}:${w.id}:${d.id}`,
              text: d.text,
              description: d.description,
              sphereId: s.id,
              yearlyGoalId: g.yearlyGoalId,
              monthlyGoalId: g.id,
              weekId: w.id,
              dayTaskId: d.id,
            })
          }
        }
      }
    }
  }
  return out
}

/** Append a DayTask into the given week inside spheres tree. Returns updated spheres + new task id. */
export function appendDayTaskToWeek(
  spheres: Sphere[],
  refs: {
    sphereId: string
    monthlyGoalId: string
    weekId: string
    text: string
    description?: string
  },
): { spheres: Sphere[]; dayTaskId: string } | null {
  const dayTaskId = `day-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  let found = false
  const next = spheres.map((s) => {
    if (s.id !== refs.sphereId) return s
    const months: Sphere['months'] = {}
    for (const [mk, month] of Object.entries(s.months ?? {})) {
      months[mk] = {
        goals: (month.goals ?? []).map((g) => {
          if (g.id !== refs.monthlyGoalId) return g
          return {
            ...g,
            weeks: (g.weeks ?? []).map((w) => {
              if (w.id !== refs.weekId) return w
              found = true
              const day: DayTask = {
                id: dayTaskId,
                text: refs.text.trim(),
                done: false,
                description: refs.description?.trim() || undefined,
              }
              return { ...w, days: [...(w.days ?? []), day] }
            }),
          }
        }),
      }
    }
    return { ...s, months }
  })
  if (!found) return null
  return { spheres: next, dayTaskId }
}

/** Seed 1–3 events from real local data when calendar is empty. */
export function loadOrSeedCalendarEvents(): CalendarEvent[] {
  const existing = loadJson<CalendarEvent[]>(KEYS.calendarEvents, [])
  if (existing.length) return existing

  const spheres = loadJson<Sphere[]>(KEYS.spheres, [])
  const habits = loadJson<Habit[]>(KEYS.habits, [])
  const now = new Date()
  const mk = monthKey(now.getFullYear(), now.getMonth() + 1)
  const events: CalendarEvent[] = []
  const stamp = () => new Date().toISOString()

  let monthTasks: DayTaskOption[] = []
  for (const s of spheres) {
    const month = s.months[mk]
    if (!month) continue
    for (const g of month.goals ?? []) {
      for (const w of g.weeks ?? []) {
        for (const d of w.days ?? []) {
          if (!d.text?.trim()) continue
          monthTasks.push({
            key: `${s.id}:${g.id}:${w.id}:${d.id}`,
            text: d.text,
            description: d.description,
            sphereId: s.id,
            yearlyGoalId: g.yearlyGoalId,
            monthlyGoalId: g.id,
            weekId: w.id,
            dayTaskId: d.id,
          })
        }
      }
    }
  }
  if (!monthTasks.length) {
    monthTasks = collectDayTasks(spheres)
  }

  const slots = [
    (() => {
      const s = new Date(now)
      s.setHours(9, 0, 0, 0)
      return s
    })(),
    (() => {
      const s = new Date(now)
      s.setDate(s.getDate() + 1)
      s.setHours(10, 0, 0, 0)
      return s
    })(),
  ]

  for (let i = 0; i < Math.min(2, monthTasks.length); i++) {
    const t = monthTasks[i]!
    const start = slots[i]!
    const end = new Date(start)
    end.setHours(start.getHours() + 1)
    events.push({
      id: `cal-seed-task-${t.dayTaskId}-${i}`,
      kind: 'task',
      title: t.text,
      description: t.description,
      start: toLocalIso(start),
      end: toLocalIso(end),
      sphereId: t.sphereId,
      yearlyGoalId: t.yearlyGoalId,
      monthlyGoalId: t.monthlyGoalId,
      weekId: t.weekId,
      dayTaskId: t.dayTaskId,
      status: 'not_started',
      updatedAt: stamp(),
    })
  }

  const habit = habits.find((h) => h.name?.trim())
  if (habit) {
    const start = new Date(now)
    start.setHours(7, 0, 0, 0)
    const end = new Date(start)
    end.setHours(8, 0, 0, 0)
    events.push({
      id: `cal-seed-habit-${habit.id}`,
      kind: 'habit',
      title: habit.name,
      start: toLocalIso(start),
      end: toLocalIso(end),
      habitId: habit.id,
      updatedAt: stamp(),
    })
  }

  if (events.length) saveJson(KEYS.calendarEvents, events)
  return events
}

export function miniMonthCells(viewDate: Date): Array<{ day: number | null; date: Date | null }> {
  const y = viewDate.getFullYear()
  const m = viewDate.getMonth()
  const firstDow = new Date(y, m, 1).getDay()
  const blanks = (firstDow + 6) % 7
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  const cells: Array<{ day: number | null; date: Date | null }> = []
  for (let i = 0; i < blanks; i++) cells.push({ day: null, date: null })
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, date: new Date(y, m, d) })
  }
  while (cells.length % 7 !== 0) cells.push({ day: null, date: null })
  return cells
}

/** Synthetic bucket for habit events without sphereId (C-131). */
export const HABITS_STATS_BUCKET = '__habits__'

export function viewMonthKey(viewDate: Date): string {
  return monthKey(viewDate.getFullYear(), viewDate.getMonth() + 1)
}

export function monthBounds(monthKeyStr: string): { start: Date; end: Date } {
  const [ys, ms] = monthKeyStr.split('-')
  const y = Number(ys)
  const m = Number(ms)
  const start = new Date(y, m - 1, 1, 0, 0, 0, 0)
  const end = new Date(y, m, 1, 0, 0, 0, 0)
  return { start, end }
}

function overlapHours(evStart: Date, evEnd: Date, rangeStart: Date, rangeEnd: Date): number {
  const a = Math.max(evStart.getTime(), rangeStart.getTime())
  const b = Math.min(evEnd.getTime(), rangeEnd.getTime())
  if (b <= a) return 0
  return (b - a) / 3_600_000
}

/**
 * Bucket id for schedule month stats (C-135): tasks by sphere only.
 * Habit / habitId-only events are excluded entirely (no HABITS_STATS_BUCKET).
 */
export function statsBucketForEvent(ev: CalendarEvent): string | null {
  if (ev.kind === 'habit' || ev.habitId) return null
  if (ev.kind === 'event') return null
  return ev.sphereId ?? null
}

export type MonthSphereStats = {
  monthKey: string
  hoursBySphere: Record<string, number>
  completionBySphere: Record<string, { done: number; total: number }>
}

export function computeMonthSphereStats(
  events: CalendarEvent[],
  monthKeyStr: string,
): MonthSphereStats {
  const { start, end } = monthBounds(monthKeyStr)
  const hoursBySphere: Record<string, number> = {}
  const completionBySphere: Record<string, { done: number; total: number }> = {}

  for (const ev of events) {
    const bucket = statsBucketForEvent(ev)
    if (!bucket) continue
    const evStart = new Date(ev.start)
    const evEnd = new Date(ev.end)
    if (Number.isNaN(evStart.getTime()) || Number.isNaN(evEnd.getTime())) continue
    if (evEnd.getTime() <= start.getTime() || evStart.getTime() >= end.getTime()) continue

    const hours = overlapHours(evStart, evEnd, start, end)
    if (hours > 0) {
      hoursBySphere[bucket] = (hoursBySphere[bucket] ?? 0) + hours
    }
    const cur = completionBySphere[bucket] ?? { done: 0, total: 0 }
    cur.total += 1
    if (ev.status === 'done') cur.done += 1
    completionBySphere[bucket] = cur
  }

  // Round hours to 2 decimals for stable snapshots
  for (const k of Object.keys(hoursBySphere)) {
    hoursBySphere[k] = Math.round((hoursBySphere[k] ?? 0) * 100) / 100
  }

  return { monthKey: monthKeyStr, hoursBySphere, completionBySphere }
}

export function upsertCalendarStatsSnapshot(stats: MonthSphereStats): CalendarStatsSnapshot[] {
  const list = loadJson<CalendarStatsSnapshot[]>(KEYS.calendarStatsSnapshots, [])
  const snap: CalendarStatsSnapshot = {
    monthKey: stats.monthKey,
    hoursBySphere: stats.hoursBySphere,
    completionBySphere: stats.completionBySphere,
    capturedAt: new Date().toISOString(),
  }
  const idx = list.findIndex((s) => s.monthKey === stats.monthKey)
  if (idx >= 0) list[idx] = snap
  else list.push(snap)
  list.sort((a, b) => b.monthKey.localeCompare(a.monthKey))
  saveJson(KEYS.calendarStatsSnapshots, list)
  return list
}

export function loadCalendarStatsSnapshots(): CalendarStatsSnapshot[] {
  return loadJson<CalendarStatsSnapshot[]>(KEYS.calendarStatsSnapshots, [])
}

export function formatMonthKeyRu(monthKeyStr: string): string {
  const [ys, ms] = monthKeyStr.split('-')
  const m = Number(ms)
  const y = Number(ys)
  if (!m || m < 1 || m > 12 || !y) return monthKeyStr
  return `${MONTH_TITLE_RU[m - 1]} ${y}`
}
