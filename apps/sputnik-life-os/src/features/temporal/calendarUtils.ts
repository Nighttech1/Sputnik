import {
  KEYS,
  loadJson,
  saveJson,
  type CalendarEvent,
  type CalendarStatsSnapshot,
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

type TaskBranch = {
  monthKey: string
  goal: Goal
  week?: WeekBlock
  day?: DayTask
}

/** Legacy records lack the goal month. Prefer an exact branch in the slot month,
 * otherwise use only a unique match at the most specific known level. */
export function resolveTaskBranch(ev: CalendarEvent, spheres: Sphere[]): TaskBranch | undefined {
  if (ev.kind !== 'task' || !ev.sphereId) return
  const sphere = spheres.find(s => s.id === ev.sphereId)
  if (!sphere) return
  const months = sphere.months ?? {}
  const slotMonth = viewMonthKey(new Date(ev.start))
  const monthsToCheck = ev.goalMonthKey
    ? [ev.goalMonthKey]
    : [slotMonth, ...Object.keys(months).filter(month => month !== slotMonth)]
  const matchedGoals: TaskBranch[] = []
  const matchedWeeks: TaskBranch[] = []
  const matchedDays: TaskBranch[] = []
  const hasParentLink = Boolean(ev.yearlyGoalId) || (Boolean(ev.goalMonthKey) && ev.yearlyGoalId === '')
  for (const monthKey of monthsToCheck) {
    for (const goal of months[monthKey]?.goals ?? []) {
      if (hasParentLink && ev.yearlyGoalId !== (goal.yearlyGoalId ?? '')) continue
      if (ev.monthlyGoalId && ev.monthlyGoalId !== goal.id) continue
      if (ev.monthlyGoalId) matchedGoals.push({ monthKey, goal })
      for (const week of goal.weeks ?? []) {
        if (ev.weekId && ev.weekId !== week.id) continue
        if (ev.weekId) matchedWeeks.push({ monthKey, goal, week })
        for (const day of week.days ?? []) {
          if (ev.dayTaskId ? day.id === ev.dayTaskId : day.text === ev.title) {
            matchedDays.push({ monthKey, goal, week, day })
          }
        }
      }
    }
    if (monthKey === slotMonth && matchedDays.length === 1) return matchedDays[0]
  }
  for (const matches of [matchedDays, matchedWeeks, matchedGoals]) {
    if (!matches.length) continue
    if (matches.length === 1) return matches[0]
    const inSlotMonth = matches.filter(branch => branch.monthKey === slotMonth)
    if (inSlotMonth.length === 1) return inSlotMonth[0]
    // Ambiguous descendants may still have a single identifiable parent.
  }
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

  const branch = resolveTaskBranch(ev, spheres)
  const year = (branch?.monthKey ?? ev.goalMonthKey ?? viewMonthKey(new Date(ev.start))).slice(0, 4)
  const annualId = branch?.goal.yearlyGoalId ?? ev.yearlyGoalId
  const annual = sphere.yearlyGoalsArray?.[year]?.find(goal => goal.id === annualId)
  return {
    ...fallback,
    dayText: branch?.day?.text ?? fallback.dayText,
    dayDescription: fallback.dayDescription || branch?.day?.description || '',
    weekLabel: branch?.week?.label ?? '',
    weekProgress: branch?.week?.progress ?? 0,
    monthText: branch?.goal.text ?? '',
    monthProgress: branch ? rolledProgress(branch.goal) : 0,
    yearlyText: annual?.text ?? '',
    yearlyProgress: annual ? yearlyProgressFromMonths(sphere, Number(year), annual.id) : 0,
    sphereName: sphere.name,
    sphereImage: sphere.image,
    missing: false,
  }
}

/** Prefer checklist-derived / event.description, else DayTask.description from Objectives. */
export function resolveEventDescription(ev: CalendarEvent, spheres: Sphere[]): string {
  const fromChecklist = checklistToDescription(ev.checklist)
  if (fromChecklist) return fromChecklist
  if (ev.description?.trim()) return ev.description.trim()
  if (ev.kind !== 'task') return ''
  const branch = resolveTaskBranch(ev, spheres)
  return branch?.day?.description?.trim() ?? ''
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

export type WeekTarget = {
  sphereId: string
  yearlyGoalId: string
  monthKey: string
  monthlyGoalId: string
  weekId: string
  annualKey: string
}

export type DayTaskOption = WeekTarget & {
  key: string
  monthlyKey: string
  dayTaskId: string
  text: string
  description?: string
}

export function schedulingPeriod(date: Date, sourceMonth?: string) {
  const day = toLocalIso(date).slice(0, 10)
  const month = sourceMonth || day.slice(0, 7)
  return {
    day,
    month,
    year: month.slice(0, 4),
    monday: toLocalIso(startOfWeek(date)).slice(0, 10),
  }
}

export type SchedulingPeriod = ReturnType<typeof schedulingPeriod>

export function schedulingGoals(sphere: Sphere, period: SchedulingPeriod) {
  const yearly = sphere.yearlyGoalsArray?.[period.year] ?? []
  const parentIds = new Set(yearly.map(goal => goal.id))
  const annual = yearly.map(goal => ({ key: 'annual:' + goal.id, label: goal.text, detail: period.year }))
  const monthly = (sphere.months?.[period.month]?.goals ?? []).map(goal => {
    const parent = goal.yearlyGoalId ?? ''
    return {
      key: JSON.stringify([parent, goal.id]),
      annualKey: parent && parentIds.has(parent) ? 'annual:' + parent : 'unlinked',
      goal,
    }
  })
  if (monthly.some(item => item.annualKey === 'unlinked')) {
    annual.push({ key: 'unlinked', label: 'Без годовой цели', detail: '' })
  }
  return { annual, monthly }
}

function validIsoDay(value: string) {
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : undefined
}

export function schedulingWeeks(goal: Goal, period: SchedulingPeriod) {
  const weeks = goal.weeks ?? []
  if (period.month !== period.day.slice(0, 7)) return weeks
  return weeks.filter(week => {
    // Director plans prefix a week label with its Monday. Other labels are free text.
    const prefix = /^(\d{4}-\d{2}-\d{2})(?=$|[\s:–—-])/.exec(week.label)?.[1]
    return !prefix || prefix === period.monday || validIsoDay(prefix)?.getUTCDay() !== 1
  })
}

export function schedulingDays(week: WeekBlock, period: SchedulingPeriod) {
  return (week.days ?? []).filter(day => {
    if (!day.text?.trim()) return false
    if (period.month !== period.day.slice(0, 7)) return true
    const assigned = typeof day.date === 'string' && /^(\d{4}-\d{2}-\d{2})(?=$|[T ])/.exec(day.date)?.[1]
    return !assigned || assigned === period.day || !validIsoDay(assigned)
  })
}

export function collectDayTasks(spheres: Sphere[], period: SchedulingPeriod): DayTaskOption[] {
  const out: DayTaskOption[] = []
  for (const s of spheres) {
    for (const {key: monthlyKey, annualKey, goal} of schedulingGoals(s, period).monthly) {
      for (const w of schedulingWeeks(goal, period)) {
        for (const d of schedulingDays(w, period)) {
          out.push({
            key: JSON.stringify([s.id, monthlyKey, w.id, d.id]),
            monthlyKey, annualKey, monthKey: period.month,
            text: d.text,
            description: d.description,
            sphereId: s.id,
            yearlyGoalId: goal.yearlyGoalId ?? '',
            monthlyGoalId: goal.id,
            weekId: w.id,
            dayTaskId: d.id,
          })
        }
      }
    }
  }
  return out
}

/** Revalidate the selected branch against the latest local sync snapshot before writing. */
export function resolveSchedulingWeek(spheres: Sphere[], target: WeekTarget, period: SchedulingPeriod) {
  const matchingSpheres = spheres.filter(sphere => sphere.id === target.sphereId)
  if (matchingSpheres.length !== 1 || period.month !== target.monthKey) return
  const sphere = matchingSpheres[0]
  const month = sphere.months?.[period.month]
  if (!month) return
  const matches = schedulingGoals(sphere, period).monthly.filter(item => item.annualKey === target.annualKey &&
    item.goal.id === target.monthlyGoalId && (item.goal.yearlyGoalId ?? '') === target.yearlyGoalId)
  if (matches.length !== 1) return
  const goal = matches[0].goal
  const weeks = schedulingWeeks(goal, period).filter(week => week.id === target.weekId)
  if (weeks.length === 1) return { sphere, month, goal, week: weeks[0] }
}

export function appendDayTaskToWeek(spheres: Sphere[], target: WeekTarget, day: DayTask, period: SchedulingPeriod): Sphere[] | null {
  const branch = resolveSchedulingWeek(spheres, target, period)
  if (!branch) return null
  const {sphere, month, goal, week} = branch
  const previousDays = week.days ?? []
  if (previousDays.some(d => d.id === day.id)) return spheres

  const days = [...previousDays, day]
  const nextWeek = {...week, days, progress: Math.round(days.filter(d=>d.done).length * 100 / days.length)}
  const nextGoal = {...goal, weeks: goal.weeks.map(w=>w === week ? nextWeek : w)}
  nextGoal.progress = rolledProgress(nextGoal)
  const nextMonth = {...month, goals: month.goals.map(g=>g === goal ? nextGoal : g)}
  const next = {...sphere, months: {...sphere.months, [target.monthKey]: nextMonth}}
  const annual = sphere.yearlyGoalsArray?.[period.year]
  if (annual?.some(g => target.yearlyGoalId && g.id === target.yearlyGoalId)) {
    const progress = yearlyProgressFromMonths(next, Number(period.year), target.yearlyGoalId)
    next.yearlyGoalsArray = {...sphere.yearlyGoalsArray, [period.year]: annual.map(g =>
      g.id === target.yearlyGoalId ? {...g, progress} : g)}
  }
  return spheres.map(s => s === sphere ? next : s)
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
