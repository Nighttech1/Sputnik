import assert from 'node:assert/strict'
import { resolveEventDescription, resolveTaskBranch, resolveTaskHover } from '../../features/temporal/calendarUtils'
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
console.log('Calendar task links passed')
