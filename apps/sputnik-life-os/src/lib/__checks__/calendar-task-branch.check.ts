import assert from 'node:assert/strict'
import {
  appendDayTaskToWeek, collectDayTasks, resolveEventDescription, resolveSchedulingWeek,
  resolveTaskBranch, resolveTaskHover, schedulingGoals, schedulingPeriod,
} from '../../features/temporal/calendarUtils'
import type { CalendarEvent } from '../store'
import type { Goal, Sphere } from '../types'

function copyOfGoal(title: string, parent = 'annual'): Goal {
  return {
    id: 'month', yearlyGoalId: parent, text: title, progress: 0,
    weeks: [{ id: 'w', label: title, progress: 0, days: [
      { id: 'd', text: title, description: title, done: false },
    ] }],
  }
}

const sphere: Sphere = {
  id: 's', name: 'Studio',
  yearlyGoalsArray: {
    2025: [{ id: 'annual', text: 'Last year', progress: 0 }],
    2026: [{ id: 'annual', text: 'This year', progress: 0 }, { id: 'sibling', text: 'Other branch', progress: 0 }],
  },
  months: {
    '2025-01': { goals: [copyOfGoal('Archived')] },
    '2026-01': { goals: [copyOfGoal('Sibling', 'sibling'), copyOfGoal('January')] },
    '2026-02': { goals: [copyOfGoal('February')] },
  },
}
const event: CalendarEvent = {
  kind: 'task', id: 'slot', title: 'Calendar title', start: '2026-01-31T16:00:00',
  end: '2026-01-31T17:00:00', updatedAt: '', sphereId: 's', yearlyGoalId: 'annual',
  monthlyGoalId: 'month', weekId: 'w', dayTaskId: 'd',
}

// Existing events resolve against the source before a drag changes their dates.
const source = resolveTaskBranch(event, [sphere])?.monthKey
assert.equal(source, '2026-01')
const moved = { ...event, goalMonthKey: source, start: '2026-02-01T16:00:00', end: '2026-02-01T17:00:00' }
const view = resolveTaskHover(moved, [sphere])
assert.deepEqual([view.dayText, view.weekLabel, view.monthText, view.yearlyText],
  ['January', 'January', 'January', 'This year'])
assert.equal(resolveEventDescription(moved, [sphere]), 'January')
assert.equal(resolveTaskHover({ ...moved, dayTaskId: 'deleted' }, [sphere]).dayText, event.title)
assert.equal(resolveTaskHover({ ...moved, weekId: 'deleted' }, [sphere]).weekLabel, '')
assert.equal(resolveEventDescription({ ...moved, goalMonthKey: '2026-04' }, [sphere]), '')

// An already-moved legacy event can still recover a unique link outside its slot month.
const legacy = { ...event, start: '2026-03-01T16:00:00', yearlyGoalId: 'sibling' }
assert.equal(resolveEventDescription(legacy, [sphere]), 'Sibling')
assert.equal(resolveEventDescription({ ...legacy, yearlyGoalId: 'annual' }, [sphere]), '')

// A template may reuse the same monthly, weekly and daily IDs under several parents.
const partial: Sphere = {
  ...sphere,
  yearlyGoalsArray: { '2025': [{ id: 'archive', text: 'Archived', progress: 72 }] },
  months: { '2026-01': {goals: [copyOfGoal('No parent', ''), copyOfGoal('Old parent', 'archive')]} },
}
const period = schedulingPeriod(new Date(2026, 0, 31))
const options = schedulingGoals(partial, period)
assert.deepEqual(options.annual.map(a => a.label), ['Без годовой цели'])
assert.notEqual(options.monthly[0].key, options.monthly[1].key)
const tasks = collectDayTasks([partial], period)
assert.deepEqual(tasks.map(t => t.yearlyGoalId), ['', 'archive'])
const added = {id: 'fresh', text: 'New child', done: false}
const after = appendDayTaskToWeek([partial], tasks[1], added, period)
assert.ok(after)
assert.deepEqual(after[0].months['2026-01'].goals[0], partial.months['2026-01'].goals[0])
assert.equal(after[0].months['2026-01'].goals[1].weeks[0].days.at(-1)?.id, 'fresh')
assert.equal(after[0].yearlyGoalsArray, partial.yearlyGoalsArray)
assert.equal(resolveEventDescription({ ...event, goalMonthKey: period.month, yearlyGoalId: '' }, [partial]), 'No parent')

const repaired = { ...partial, yearlyGoalsArray: { ...partial.yearlyGoalsArray,
  '2026': [{id: 'archive', text: 'Current goal', progress: 0}] } }
assert.equal(resolveSchedulingWeek([repaired], tasks[1], period), undefined)
assert.equal(appendDayTaskToWeek([repaired], tasks[1], added, period), null)
const movedToOtherParent = structuredClone(partial)
movedToOtherParent.months[period.month].goals[1].yearlyGoalId = 'another-archived-parent'
assert.equal(appendDayTaskToWeek([movedToOtherParent], tasks[1], added, period), null)
assert.equal(collectDayTasks([repaired], period).find(t => t.yearlyGoalId === 'archive')?.annualKey, 'annual:archive')
console.log('Calendar task links passed')
