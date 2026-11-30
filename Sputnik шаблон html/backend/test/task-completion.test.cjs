const assert = require('node:assert/strict')
const { before, test } = require('node:test')

let reconcile
before(async () => {
  ;({ reconcileTaskCompletion: reconcile } = await import('../task-completion-v1.mjs'))
})

function goal(id, parent, days) {
  return {
    id, yearlyGoalId: parent, progress: 0, notes: ['keep'],
    weeks: [{ id: 'w', progress: 0, days }, { id: 'w2', progress: 100, days: [{ id: 'ready', done: true }] }],
  }
}

function fixtures() {
  const current = goal('m', 'a', [{ id: 'd', done: false, text: 'Draft' }, { id: 'sibling', done: true }])
  const archived = structuredClone(current)
  return {
    spheres: [{ id: 's', name: 'Studio', yearlyGoalsArray: {
      2025: [{ id: 'a', progress: 12 }], 2026: [{ id: 'a', progress: 0 }, { id: 'b', progress: 77 }],
    }, months: {
      '2025-01': { goals: [archived] },
      '2026-01': { goals: [current, goal('m2', 'b', [{ id: 'd2', done: false }])] },
      '2026-02': { goals: [{ id: 'feb', yearlyGoalId: 'a', weeks: [], progress: 50 }] },
    } }],
    events: [
      slot('one'), slot('two', { status: 'incomplete' }), slot('orphan', { dayTaskId: 'gone' }),
      slot('archive', { goalMonthKey: '2025-01' }), slot('standalone', { kind: 'event' }),
    ],
  }
}
function slot(id, fields = {}) {
  return { id, kind: 'task', status: 'not_started', goalMonthKey: '2026-01', dayTaskId: 'd', weekId: 'w',
    monthlyGoalId: 'm', yearlyGoalId: 'a', sphereId: 's', start: '2028-01-01T17:00:00Z', ...fields }
}
function task(spheres) {
  return spheres[0].months['2026-01'].goals[0].weeks[0].days[0]
}
function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return
  Object.freeze(value)
  Object.values(value).forEach(deepFreeze)
}

test('Objectives check cascades to all slots and only the selected source branch', () => {
  const { spheres, events } = fixtures()
  const edited = structuredClone(spheres)
  task(edited).done = true
  ;[spheres, events, edited].forEach(deepFreeze)
  const result = reconcile(spheres, events, edited, events)
  const studio = result.spheres[0]
  assert.deepEqual(result.calendarEvents.map(e => e.status),
    ['done', 'done', 'not_started', 'not_started', 'not_started'])
  assert.equal(studio.months['2026-01'].goals[0].weeks[0].progress, 100)
  assert.equal(studio.months['2026-01'].goals[0].progress, 100)
  assert.equal(studio.yearlyGoalsArray['2026'][0].progress, 75)
  assert.strictEqual(studio.months['2025-01'], edited[0].months['2025-01'])
  assert.strictEqual(studio.yearlyGoalsArray['2026'][1], edited[0].yearlyGoalsArray['2026'][1])
  assert.equal(task(edited).done, true)
  assert.equal(task(spheres).done, false)
})

test('calendar completion propagates, and an incomplete attempt reopens only done slots', () => {
  const { spheres, events } = fixtures()
  const edited = events.map((event, i) => i === 0 ? { ...event, status: 'done' } : event)
  const closed = reconcile(spheres, events, spheres, edited)
  assert.equal(task(closed.spheres).done, true)
  assert.deepEqual(closed.calendarEvents.slice(0, 2).map(e => e.status), ['done', 'done'])
  const before = [...closed.calendarEvents, slot('retry', { status: 'incomplete' }), slot('planned')]
  const after = before.map((event, i) => i === 1 ? { ...event, status: 'incomplete' } : event)
  const reopened = reconcile(closed.spheres, before, closed.spheres, after)
  assert.equal(task(reopened.spheres).done, false)
  assert.deepEqual(reopened.calendarEvents.map(e => e.status),
    ['not_started', 'incomplete', 'not_started', 'not_started', 'not_started', 'incomplete', 'not_started'])
  const month = reopened.spheres[0].months['2026-01'].goals[0]
  assert.equal(month.weeks[0].progress, 50)
  assert.equal(month.progress, 75)
  assert.equal(reopened.spheres[0].yearlyGoalsArray['2026'][0].progress, 63)
  const retried = reconcile(closed.spheres, before, reopened.spheres, reopened.calendarEvents)
  assert.strictEqual(retried.spheres, reopened.spheres)
  assert.strictEqual(retried.calendarEvents, reopened.calendarEvents)
})

test('new slots inherit completion without changing Objectives, including a submitted done slot on an open task', () => {
  const { spheres } = fixtures()
  const first = reconcile(spheres, [], spheres, [slot('new', { status: 'done' })])
  assert.strictEqual(first.spheres, spheres)
  assert.equal(first.calendarEvents[0].status, 'not_started')
  task(spheres).done = true
  const second = reconcile(spheres, [], spheres, [slot('new'), slot('copy', { status: 'incomplete' })])
  assert.strictEqual(second.spheres, spheres)
  assert.deepEqual(second.calendarEvents.map(e => e.status), ['done', 'done'])
})

test('explicit task check wins when a mixed payload also changes a slot in the opposite direction', () => {
  const { spheres, events } = fixtures()
  const edited = structuredClone(spheres)
  task(edited).done = true
  const opposed = events.map((e, i) => i === 0 ? { ...e, status: 'incomplete' } : e)
  const result = reconcile(spheres, events, edited, opposed)
  assert.equal(task(result.spheres).done, true)
  assert.deepEqual(result.calendarEvents.slice(0, 2).map(e => e.status), ['done', 'done'])
})

test('legacy links use remaining IDs when unique; duplicate IDs and titles alone never select a task', () => {
  const { spheres } = fixtures()
  const entries = [
    { id: 'unique', kind: 'task', dayTaskId: 'sibling' },
    { id: 'ambiguous', kind: 'task', dayTaskId: 'd', start: '2026-01-01' },
    { id: 'title', kind: 'task', title: 'Draft' },
    { id: 'complete-id', kind: 'task', dayTaskId: 'd2' },
  ]
  const after = entries.map(e => ({ ...e, status: 'done' }))
  const result = reconcile(spheres, entries, spheres, after)
  const goals = result.spheres[0].months['2026-01'].goals
  assert.equal(goals[0].weeks[0].days[0].done, false)
  assert.equal(goals[1].weeks[0].days[0].done, true)
  assert.strictEqual(result.spheres[0].months['2025-01'], spheres[0].months['2025-01'])
  const ambiguousResult = reconcile(spheres, entries.slice(0, 3), spheres, after.slice(0, 3))
  assert.strictEqual(ambiguousResult.spheres, spheres)
})

test('field edits, old disagreements, deletion, and duplicate event IDs never rewrite completion', () => {
  const { spheres, events } = fixtures()
  const before = [slot('stale', { status: 'done' }), ...events]
  const edited = structuredClone(spheres)
  edited[0].name = 'New'
  const changed = [{ ...before[0], title: 'Renamed' }, ...before.slice(2)]
  const untouched = reconcile(spheres, before, edited, changed)
  assert.strictEqual(untouched.spheres, edited)
  assert.strictEqual(untouched.calendarEvents, changed)
  const duplicates = [slot('same'), slot('same')]
  const modified = duplicates.map(e => ({ ...e, status: 'done' }))
  assert.strictEqual(reconcile(spheres, duplicates, spheres, modified).spheres, spheres)
})

test('relinking a slot adopts the new source without marking the old one', () => {
  const { spheres } = fixtures()
  task(spheres).done = true
  const previous = [slot('bound', { status: 'done' })]
  const changed = [{ ...previous[0], yearlyGoalId: 'b', monthlyGoalId: 'm2', dayTaskId: 'd2' }]
  const result = reconcile(spheres, previous, spheres, changed)
  assert.strictEqual(result.spheres, spheres)
  assert.equal(result.calendarEvents[0].status, 'not_started')
})

test('mixed slot commands use the latest update independent of array order', () => {
  const { spheres } = fixtures()
  const previous = [slot('a'), slot('b', { status: 'done' })]
  const changed = [{ ...previous[0], status: 'done', updatedAt: '2026-12-01T09:00:00Z' },
    { ...previous[1], status: 'incomplete', updatedAt: '2026-12-01T09:01:00Z' }]
  for (const events of [changed, [...changed].reverse()]) {
    const result = reconcile(spheres, previous, spheres, events)
    assert.equal(task(result.spheres).done, false)
    assert.equal(result.calendarEvents.find(e => e.id === 'a').status, 'not_started')
    assert.equal(result.calendarEvents.find(e => e.id === 'b').status, 'incomplete')
  }
})

test('legacy completed and done stay consistent when either client or a calendar slot checks the task', () => {
  const { spheres, events } = fixtures()
  const day = task(spheres)
  delete day.done
  day.completed = false
  const checked = events.map((e, i) => i === 0 ? { ...e, status: 'done' } : e)
  const result = reconcile(spheres, events, spheres, checked)
  assert.deepEqual([task(result.spheres).done, task(result.spheres).completed], [true, true])

  const oldClient = structuredClone(result.spheres)
  task(oldClient).completed = false
  const reopened = reconcile(result.spheres, result.calendarEvents, oldClient, result.calendarEvents)
  assert.deepEqual([task(reopened.spheres).done, task(reopened.spheres).completed], [false, false])
  assert.equal(reopened.calendarEvents[0].status, 'not_started')

  const modernClient = structuredClone(reopened.spheres)
  task(modernClient).done = true
  const closed = reconcile(reopened.spheres, reopened.calendarEvents, modernClient, reopened.calendarEvents)
  assert.deepEqual([task(closed.spheres).done, task(closed.spheres).completed], [true, true])
})

test('an explicitly unlinked monthly goal keeps its own completion even with identical descendant IDs', () => {
  const { spheres } = fixtures()
  const goals = spheres[0].months['2026-01'].goals
  const unlinked = structuredClone(goals[0])
  delete unlinked.yearlyGoalId
  goals.push(unlinked)
  const anchored = slot('parentless', { yearlyGoalId: '' })
  const legacy = slot('ambiguous')
  delete legacy.yearlyGoalId
  const before = [anchored, legacy]
  const result = reconcile(spheres, before, spheres, [{ ...anchored, status: 'done' }, legacy])
  const current = result.spheres[0].months['2026-01'].goals
  assert.equal(current.at(-1).weeks[0].days[0].done, true)
  assert.equal(current[0].weeks[0].days[0].done, false)
  assert.equal(result.calendarEvents[1].status, 'not_started')
})
