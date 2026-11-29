export type DayTask = {
  id: string
  text: string
  done: boolean
  date?: string
  description?: string
}

export type WeekBlock = {
  id: string
  label: string
  progress: number
  days: DayTask[]
  description?: string
}

export type Goal = {
  id: string
  text: string
  progress: number
  yearlyGoalId: string
  weeks: WeekBlock[]
}

export type YearlyGoalItem = {
  id: string
  text: string
  progress: number
}

export type MonthData = {
  goals: Goal[]
}

export type TacticalLogEntry = {
  id: string
  date: string
  createdAt: string
  text: string
  author: 'alik' | 'cortana'
}

export type Sphere = {
  tacticalLog?: TacticalLogEntry[]
  id: string
  name: string
  image?: string
  icon?: string
  yearlyGoalsArray: Record<string, YearlyGoalItem[]>
  months: Record<string, MonthData>
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function rolledProgress(goal: Goal): number {
  const weeks = goal.weeks ?? []
  if (!weeks.length) return goal.progress ?? 0
  const sum = weeks.reduce((a, w) => a + (w.progress ?? 0), 0)
  return Math.round(sum / weeks.length)
}

/** Avg of monthly goals linked to yearlyId; months without such goals are ignored. */
export function yearlyProgressFromMonths(
  sphere: Sphere,
  year: number,
  yearlyId: string,
): number {
  const linked: Goal[] = []
  for (let m = 1; m <= 12; m++) {
    const key = monthKey(year, m)
    for (const g of sphere.months[key]?.goals ?? []) {
      if (g.yearlyGoalId === yearlyId) linked.push(g)
    }
  }
  if (!linked.length) return 0
  const sum = linked.reduce((a, g) => a + rolledProgress(g), 0)
  return Math.round(sum / linked.length)
}

export const MONTH_NAMES = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
] as const
