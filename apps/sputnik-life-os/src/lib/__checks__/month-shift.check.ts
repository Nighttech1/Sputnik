import assert from 'node:assert/strict'
import {
  copyGoalAndShiftSubsequent,
  ensureYearlyInYear,
  moveGoalToNextMonth,
  nextMonth,
  shiftAllGoalsInYear,
} from '../month-shift'
import type { Sphere } from '../types'
import { monthKey } from '../types'

function sample(): Sphere {
  return {
    id: 's1',
    name: 'Test',
    yearlyGoalsArray: {
      '2026': [{ id: 'yg1', text: 'Launch', progress: 10 }],
    },
    months: {
      [monthKey(2026, 9)]: {
        goals: [
          {
            id: 'g1',
            text: 'Sep goal',
            progress: 50,
            yearlyGoalId: 'yg1',
            weeks: [
              {
                id: 'w1',
                label: 'W1',
                progress: 50,
                days: [{ id: 'd1', text: 'Day', done: true }],
              },
            ],
          },
        ],
      },
      [monthKey(2026, 12)]: {
        goals: [
          {
            id: 'g-dec',
            text: 'Dec goal',
            progress: 20,
            yearlyGoalId: 'yg1',
            weeks: [
              {
                id: 'w-dec',
                label: 'WD',
                progress: 20,
                days: [{ id: 'd-dec', text: 'Dec day', done: false }],
              },
            ],
          },
        ],
      },
    },
  }
}

assert.deepEqual(nextMonth(2026, 9), { year: 2026, month: 10 })
assert.deepEqual(nextMonth(2026, 12), { year: 2027, month: 1 })

{
  const s = sample()
  const r = moveGoalToNextMonth(s, 2026, 9, 'g1')
  assert.ok(r)
  assert.equal(r!.destYear, 2026)
  assert.equal(r!.destMonth, 10)
  assert.equal((r!.sphere.months[monthKey(2026, 9)]?.goals ?? []).length, 0)
  const moved = r!.sphere.months[monthKey(2026, 10)]!.goals[0]
  assert.equal(moved.id, 'g1')
  assert.equal(moved.weeks[0].days[0].text, 'Day')
}

{
  const s = sample()
  const r = moveGoalToNextMonth(s, 2026, 12, 'g-dec')
  assert.ok(r)
  assert.equal(r!.destYear, 2027)
  assert.equal(r!.destMonth, 1)
  const yg2027 = r!.sphere.yearlyGoalsArray['2027'] ?? []
  assert.equal(yg2027.length, 1)
  assert.equal(yg2027[0].text, 'Launch')
  const moved = r!.sphere.months[monthKey(2027, 1)]!.goals[0]
  assert.equal(moved.yearlyGoalId, yg2027[0].id)
  assert.equal(moved.weeks[0].days[0].text, 'Dec day')
}

{
  const s = sample()
  const next = shiftAllGoalsInYear(s, 2026)
  assert.equal((next.months[monthKey(2026, 9)]?.goals ?? []).length, 0)
  assert.equal(next.months[monthKey(2026, 10)]!.goals[0].id, 'g1')
  assert.equal(next.months[monthKey(2027, 1)]!.goals[0].id, 'g-dec')
  assert.equal(next.yearlyGoalsArray['2027']![0].text, 'Launch')
}

{
  const s = sample()
  const a = ensureYearlyInYear(s, 2026, 'yg1', 2027)
  const b = ensureYearlyInYear(a.sphere, 2026, 'yg1', 2027)
  assert.equal(a.yearlyId, b.yearlyId)
  assert.equal((b.sphere.yearlyGoalsArray['2027'] ?? []).length, 1)
}

/* C-160: copy stays + cascade subsequent */
{
  const s: Sphere = {
    id: 's1',
    name: 'Test',
    yearlyGoalsArray: {
      '2026': [{ id: 'yg1', text: 'Launch', progress: 10 }],
    },
    months: {
      [monthKey(2026, 9)]: {
        goals: [
          {
            id: 'g-a',
            text: 'A',
            progress: 10,
            yearlyGoalId: 'yg1',
            weeks: [
              {
                id: 'w-a',
                label: 'WA',
                progress: 10,
                days: [{ id: 'd-a', text: 'Day A', done: false }],
              },
            ],
          },
        ],
      },
      [monthKey(2026, 10)]: {
        goals: [
          {
            id: 'g-b',
            text: 'B',
            progress: 20,
            yearlyGoalId: 'yg1',
            weeks: [],
          },
        ],
      },
      [monthKey(2026, 11)]: {
        goals: [
          {
            id: 'g-c',
            text: 'C',
            progress: 30,
            yearlyGoalId: 'yg1',
            weeks: [],
          },
        ],
      },
    },
  }
  const r = copyGoalAndShiftSubsequent(s, 2026, 9, 'g-a')
  assert.ok(r)
  assert.equal(r!.destMonth, 10)
  const sep = r!.sphere.months[monthKey(2026, 9)]!.goals
  assert.equal(sep.length, 1)
  assert.equal(sep[0].id, 'g-a')
  const oct = r!.sphere.months[monthKey(2026, 10)]!.goals
  assert.equal(oct.length, 1)
  assert.equal(oct[0].text, 'A')
  assert.notEqual(oct[0].id, 'g-a')
  assert.equal(oct[0].weeks[0].days[0].text, 'Day A')
  assert.equal(r!.sphere.months[monthKey(2026, 11)]!.goals[0].id, 'g-b')
  assert.equal(r!.sphere.months[monthKey(2026, 12)]!.goals[0].id, 'g-c')
}

{
  const s: Sphere = {
    id: 's1',
    name: 'Test',
    yearlyGoalsArray: {
      '2026': [{ id: 'yg1', text: 'Launch', progress: 10 }],
    },
    months: {
      [monthKey(2026, 9)]: {
        goals: [
          {
            id: 'g-a',
            text: 'A',
            progress: 0,
            yearlyGoalId: 'yg1',
            weeks: [],
          },
          {
            id: 'g-b',
            text: 'B',
            progress: 0,
            yearlyGoalId: 'yg1',
            weeks: [],
          },
        ],
      },
      [monthKey(2026, 10)]: {
        goals: [
          {
            id: 'g-c',
            text: 'C',
            progress: 0,
            yearlyGoalId: 'yg1',
            weeks: [],
          },
        ],
      },
    },
  }
  const r = copyGoalAndShiftSubsequent(s, 2026, 9, 'g-a')
  assert.ok(r)
  assert.deepEqual(
    r!.sphere.months[monthKey(2026, 9)]!.goals.map((g) => g.id),
    ['g-a'],
  )
  const oct = r!.sphere.months[monthKey(2026, 10)]!.goals
  assert.equal(oct[0].text, 'A')
  assert.notEqual(oct[0].id, 'g-a')
  assert.equal(oct[1].id, 'g-b')
  assert.equal(r!.sphere.months[monthKey(2026, 11)]!.goals[0].id, 'g-c')
}

{
  const s = sample()
  const r = copyGoalAndShiftSubsequent(s, 2026, 12, 'g-dec')
  assert.ok(r)
  assert.equal(r!.destYear, 2027)
  assert.equal(r!.destMonth, 1)
  assert.equal(r!.sphere.months[monthKey(2026, 12)]!.goals[0].id, 'g-dec')
  const jan = r!.sphere.months[monthKey(2027, 1)]!.goals[0]
  assert.notEqual(jan.id, 'g-dec')
  assert.equal(jan.text, 'Dec goal')
  assert.equal(jan.weeks[0].days[0].text, 'Dec day')
}

/* C-160: two yearlies in same months — copy yg1 must not move yg2 */
{
  const s: Sphere = {
    id: 's1',
    name: 'Test',
    yearlyGoalsArray: {
      '2026': [
        { id: 'yg1', text: 'Alpha', progress: 0 },
        { id: 'yg2', text: 'Beta', progress: 0 },
      ],
    },
    months: {
      [monthKey(2026, 9)]: {
        goals: [
          { id: 'g-yg1', text: 'A1', progress: 0, yearlyGoalId: 'yg1', weeks: [] },
          { id: 'g-yg2', text: 'B1', progress: 0, yearlyGoalId: 'yg2', weeks: [] },
        ],
      },
      [monthKey(2026, 10)]: {
        goals: [
          { id: 'g-yg1-next', text: 'A2', progress: 0, yearlyGoalId: 'yg1', weeks: [] },
          { id: 'g-yg2-next', text: 'B2', progress: 0, yearlyGoalId: 'yg2', weeks: [] },
        ],
      },
    },
  }
  const r = copyGoalAndShiftSubsequent(s, 2026, 9, 'g-yg1')
  assert.ok(r)
  assert.equal(r!.sphere.months[monthKey(2026, 9)]!.goals.find((g) => g.id === 'g-yg2')?.text, 'B1')
  assert.equal(r!.sphere.months[monthKey(2026, 10)]!.goals.find((g) => g.id === 'g-yg2-next')?.text, 'B2')
  assert.equal(r!.sphere.months[monthKey(2026, 11)]!.goals.find((g) => g.id === 'g-yg1-next')?.text, 'A2')
}

/* C-160: bulk shift scoped to yg1 */
{
  const s: Sphere = {
    id: 's1',
    name: 'Test',
    yearlyGoalsArray: {
      '2026': [
        { id: 'yg1', text: 'Alpha', progress: 0 },
        { id: 'yg2', text: 'Beta', progress: 0 },
      ],
    },
    months: {
      [monthKey(2026, 3)]: {
        goals: [
          { id: 'g1', text: 'A', progress: 0, yearlyGoalId: 'yg1', weeks: [] },
          { id: 'g2', text: 'B', progress: 0, yearlyGoalId: 'yg2', weeks: [] },
        ],
      },
    },
  }
  const next = shiftAllGoalsInYear(s, 2026, 'yg1')
  assert.equal((next.months[monthKey(2026, 3)]?.goals ?? []).length, 1)
  assert.equal(next.months[monthKey(2026, 3)]!.goals[0].id, 'g2')
  assert.equal(next.months[monthKey(2026, 4)]!.goals[0].id, 'g1')
}

// Moving the second branch must not pick the first monthly record with the same ID.
{
  const s = sample()
  const dec = s.months['2026-12'].goals[0]
  const other = {...dec, text:'Other', yearlyGoalId:'other'}
  s.months['2026-12'].goals.unshift(other)
  s.yearlyGoalsArray['2027'] = [
    {id:'unrelated', text:'Other', progress:0},
    {id:'new-link', text:'Launch', progress:0},
  ]
  const result = copyGoalAndShiftSubsequent(s, 2026, 12, dec.id, dec.yearlyGoalId)
  assert.ok(result)
  assert.equal(result.destYearlyId, 'new-link')
  assert.equal(result.sphere.months['2027-01'].goals[0].text, 'Dec goal')
  assert.deepEqual(result.sphere.months['2026-12'].goals, [other, dec])
}

console.log('month-shift guards: ALL_GREEN')
