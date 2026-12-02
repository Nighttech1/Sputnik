import type { Goal, Sphere, YearlyGoalItem } from './types'
import { monthKey } from './types'

export function nextMonth(year: number, month: number): { year: number; month: number } {
  if (month >= 12) return { year: year + 1, month: 1 }
  return { year, month: month + 1 }
}

/** Find or create a yearly goal in `targetYear` with the same title as `sourceYearlyId` in `sourceYear`. */
export function ensureYearlyInYear(
  sphere: Sphere,
  sourceYear: number,
  sourceYearlyId: string,
  targetYear: number,
): { sphere: Sphere; yearlyId: string } {
  if (sourceYear === targetYear) {
    return { sphere, yearlyId: sourceYearlyId }
  }
  const sourceList = sphere.yearlyGoalsArray[String(sourceYear)] ?? []
  const source = sourceList.find((y) => y.id === sourceYearlyId)
  const title = source?.text?.trim() || `Цель ${targetYear}`
  const targetKey = String(targetYear)
  const targetList = [...(sphere.yearlyGoalsArray[targetKey] ?? [])]
  const existing = targetList.find((y) => y.text.trim() === title)
  if (existing) {
    return { sphere, yearlyId: existing.id }
  }
  const created: YearlyGoalItem = {
    id: `yg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: title,
    progress: 0,
  }
  return {
    sphere: {
      ...sphere,
      yearlyGoalsArray: {
        ...sphere.yearlyGoalsArray,
        [targetKey]: [...targetList, created],
      },
    },
    yearlyId: created.id,
  }
}

function cloneGoalTree(goal: Goal): Goal {
  return {
    ...goal,
    weeks: (goal.weeks ?? []).map((w) => ({
      ...w,
      days: (w.days ?? []).map((d) => ({ ...d })),
    })),
  }
}

/** Deep clone with fresh goal / week / day ids (for copy-into-next-month). */
export function cloneGoalFreshIds(goal: Goal): Goal {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  return {
    ...goal,
    id: `g-${stamp}`,
    weeks: (goal.weeks ?? []).map((w, wi) => ({
      ...w,
      id: `w-${stamp}-${wi}`,
      days: (w.days ?? []).map((d, di) => ({
        ...d,
        id: `d-${stamp}-${wi}-${di}`,
      })),
    })),
  }
}

function parseMonthKey(key: string): { year: number; month: number } | null {
  const parts = key.split('-')
  if (parts.length !== 2) return null
  const year = Number(parts[0])
  const month = Number(parts[1])
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null
  }
  return { year, month }
}

/**
 * Legacy: move one monthly goal (remove from source) to the next month.
 * Prefer {@link copyGoalAndShiftSubsequent} for the board button (C-160).
 */
export function moveGoalToNextMonth(
  sphere: Sphere,
  year: number,
  month: number,
  goalId: string,
): { sphere: Sphere; destYear: number; destMonth: number } | null {
  const fromKey = monthKey(year, month)
  const fromGoals = [...(sphere.months[fromKey]?.goals ?? [])]
  const idx = fromGoals.findIndex((g) => g.id === goalId)
  if (idx < 0) return null
  const [raw] = fromGoals.splice(idx, 1)
  const dest = nextMonth(year, month)
  let nextSphere: Sphere = {
    ...sphere,
    months: {
      ...sphere.months,
      [fromKey]: { goals: fromGoals },
    },
  }
  const linked = ensureYearlyInYear(nextSphere, year, raw.yearlyGoalId, dest.year)
  nextSphere = linked.sphere
  const moved = cloneGoalTree({ ...raw, yearlyGoalId: linked.yearlyId })
  const toKey = monthKey(dest.year, dest.month)
  const toGoals = [...(nextSphere.months[toKey]?.goals ?? []), moved]
  nextSphere = {
    ...nextSphere,
    months: {
      ...nextSphere.months,
      [toKey]: { goals: toGoals },
    },
  }
  return { sphere: nextSphere, destYear: dest.year, destMonth: dest.month }
}

type GoalSlot = { year: number; month: number; goal: Goal; index: number }

/**
 * C-160: keep current goal in place, copy it into next month, and shift every
 * later monthly goal with the same yearlyGoalId one month to the right.
 */
export function copyGoalAndShiftSubsequent(
  sphere: Sphere,
  year: number,
  month: number,
  goalId: string,
  parentId?: string,
): { sphere: Sphere; destYear: number; destMonth: number; destYearlyId: string } | null {
  const fromKey = monthKey(year, month)
  const fromGoals = sphere.months[fromKey]?.goals ?? []
  const idx = fromGoals.findIndex((g) => g.id === goalId && (parentId === undefined || (g.yearlyGoalId ?? '') === parentId))
  if (idx < 0) return null
  const source = fromGoals[idx]
  const yearlyId = source.yearlyGoalId

  const movers: GoalSlot[] = []
  for (const [key, data] of Object.entries(sphere.months)) {
    const parsed = parseMonthKey(key)
    if (!parsed) continue
    data.goals.forEach((g, gi) => {
      if (g.yearlyGoalId !== yearlyId) return
      const sameMonthAfter = parsed.year === year && parsed.month === month && gi > idx
      const laterMonth =
        parsed.year > year || (parsed.year === year && parsed.month > month)
      if (sameMonthAfter || laterMonth) {
        movers.push({ year: parsed.year, month: parsed.month, goal: g, index: gi })
      }
    })
  }

  movers.sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year
    if (a.month !== b.month) return b.month - a.month
    return b.index - a.index
  })

  let next = sphere

  for (const slot of movers) {
    const srcKey = monthKey(slot.year, slot.month)
    const srcGoals = [...(next.months[srcKey]?.goals ?? [])]
    const removeIdx = srcGoals.indexOf(slot.goal)
    if (removeIdx < 0) continue
    const [raw] = srcGoals.splice(removeIdx, 1)
    next = {
      ...next,
      months: {
        ...next.months,
        [srcKey]: { ...next.months[srcKey], goals: srcGoals },
      },
    }
    const dest = nextMonth(slot.year, slot.month)
    const linked = ensureYearlyInYear(next, slot.year, raw.yearlyGoalId, dest.year)
    next = linked.sphere
    const moved = cloneGoalTree({ ...raw, yearlyGoalId: linked.yearlyId })
    const toKey = monthKey(dest.year, dest.month)
    const existing = next.months[toKey]?.goals ?? []
    // Prepend while walking reverse order → preserve relative sequence
    next = {
      ...next,
      months: {
        ...next.months,
        [toKey]: { ...next.months[toKey], goals: [moved, ...existing] },
      },
    }
  }

  const dest = nextMonth(year, month)
  const linked = ensureYearlyInYear(next, year, source.yearlyGoalId, dest.year)
  next = linked.sphere
  const clone = cloneGoalFreshIds({ ...source, yearlyGoalId: linked.yearlyId })
  const toKey = monthKey(dest.year, dest.month)
  const existing = next.months[toKey]?.goals ?? []
  next = {
    ...next,
    months: {
      ...next.months,
      [toKey]: { ...next.months[toKey], goals: [clone, ...existing] },
    },
  }

  return { sphere: next, destYear: dest.year, destMonth: dest.month, destYearlyId: linked.yearlyId }
}

function belongsToYearlyShift(g: Goal, yearlyGoalId?: string): boolean {
  if (!yearlyGoalId) return true
  if (!g.yearlyGoalId) return true
  return g.yearlyGoalId === yearlyGoalId
}

/**
 * Shift monthly goals in calendar `year` one month forward.
 * When `yearlyGoalId` is set — only that yearly's goals (and orphans without id).
 * Other yearlies stay in their months. Process months 12→1 so destinations are safe.
 */
export function shiftAllGoalsInYear(sphere: Sphere, year: number, yearlyGoalId?: string): Sphere {
  let next = sphere
  const snapshots: { month: number; goals: Goal[] }[] = []

  for (let m = 1; m <= 12; m++) {
    const key = monthKey(year, m)
    const all = next.months[key]?.goals ?? []
    const shift = all.filter((g) => belongsToYearlyShift(g, yearlyGoalId)).map(cloneGoalTree)
    const keep = all.filter((g) => !belongsToYearlyShift(g, yearlyGoalId))
    next = {
      ...next,
      months: {
        ...next.months,
        [key]: { ...next.months[key], goals: keep },
      },
    }
    if (shift.length) snapshots.push({ month: m, goals: shift })
  }

  for (let m = 12; m >= 1; m--) {
    const bucket = snapshots.find((s) => s.month === m)
    if (!bucket?.goals.length) continue
    const dest = nextMonth(year, m)
    for (const g of bucket.goals) {
      const sourceYearlyId = g.yearlyGoalId || yearlyGoalId || ''
      const linked = ensureYearlyInYear(next, year, sourceYearlyId, dest.year)
      next = linked.sphere
      const moved = cloneGoalTree({ ...g, yearlyGoalId: linked.yearlyId })
      const toKey = monthKey(dest.year, dest.month)
      const existing = next.months[toKey]?.goals ?? []
      next = {
        ...next,
        months: {
          ...next.months,
          [toKey]: { ...next.months[toKey], goals: [...existing, moved] },
        },
      }
    }
  }
  return next
}
