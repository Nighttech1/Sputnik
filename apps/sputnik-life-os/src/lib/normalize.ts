/** Normalize VPS/Flutter sync payloads for the React Life OS. */

import type { Goal, Sphere, WeekBlock, YearlyGoalItem } from './types'
import type { Dream } from './store'

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

export function normalizeWeek(raw: unknown): WeekBlock {
  const w = asRecord(raw)
  const daysRaw = Array.isArray(w.days) ? w.days : []
  return {
    ...w,
    id: String(w.id ?? `w-${Math.random().toString(36).slice(2)}`),
    label: String(w.label ?? w.title ?? 'WEEK'),
    progress: Number(w.progress ?? 0) || 0,
    description: w.description != null ? String(w.description) : undefined,
    days: daysRaw.map((d) => {
      const day = asRecord(d)
      return {
        ...day,
        id: String(day.id ?? `d-${Math.random().toString(36).slice(2)}`),
        text: String(day.text ?? ''),
        done: Boolean(day.done ?? day.completed),
        description: day.description != null ? String(day.description) : undefined,
      }
    }),
  }
}

export function normalizeGoal(raw: unknown, fallbackYearlyId = ''): Goal {
  const g = asRecord(raw)
  const weeksRaw = Array.isArray(g.weeks) ? g.weeks : []
  return {
    ...g,
    id: String(g.id ?? `g-${Math.random().toString(36).slice(2)}`),
    text: String(g.text ?? ''),
    progress: Number(g.progress ?? 0) || 0,
    yearlyGoalId: String(g.yearlyGoalId ?? fallbackYearlyId),
    weeks: weeksRaw.map(normalizeWeek),
  }
}

export function normalizeYearly(raw: unknown): YearlyGoalItem {
  const y = asRecord(raw)
  return {
    ...y,
    id: String(y.id ?? `y-${Math.random().toString(36).slice(2)}`),
    text: String(y.text ?? ''),
    progress: Number(y.progress ?? 0) || 0,
  }
}

export function normalizeSphere(raw: unknown): Sphere {
  const s = asRecord(raw)
  const ygIn = asRecord(s.yearlyGoalsArray)
  const yearlyGoalsArray: Record<string, YearlyGoalItem[]> = {}
  for (const [year, list] of Object.entries(ygIn)) {
    yearlyGoalsArray[year] = Array.isArray(list) ? list.map(normalizeYearly) : []
  }

  const monthsIn = asRecord(s.months)
  const months: Sphere['months'] = {}
  for (const [key, md] of Object.entries(monthsIn)) {
    const m = asRecord(md)
    const goalsRaw = Array.isArray(m.goals) ? m.goals : []
    months[key] = { ...m, goals: goalsRaw.map((g) => normalizeGoal(g)) }
  }

  const image =
    typeof s.image === 'string' && s.image
      ? s.image
      : typeof s.imageUrl === 'string'
        ? s.imageUrl
        : undefined

  return {
    ...s,
    id: String(s.id ?? `s-${Math.random().toString(36).slice(2)}`),
    name: String(s.name ?? 'Sphere'),
    image,
    icon: typeof s.icon === 'string' ? s.icon : undefined,
    yearlyGoalsArray,
    months,
  }
}

export function normalizeDream(raw: unknown): Dream {
  const d = asRecord(raw)
  const imageUrl =
    (typeof d.imageUrl === 'string' && d.imageUrl) ||
    (typeof d.image === 'string' && d.image) ||
    ''
  return {
    ...d,
    id: String(d.id ?? `dream-${Math.random().toString(36).slice(2)}`),
    title: String(d.title ?? ''),
    description: String(d.description ?? ''),
    details: String(d.details ?? ''),
    materials: String(d.materials ?? ''),
    imageUrl,
  }
}

export function ensureGoalWeeks(goal: Goal): Goal {
  if (Array.isArray(goal.weeks)) return goal
  return { ...goal, weeks: [] }
}
