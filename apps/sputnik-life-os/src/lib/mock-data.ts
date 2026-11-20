import type { Sphere } from './types'

export const DEMO_SPHERE: Sphere = {
  id: 'sphere-career',
  name: 'Career',
  yearlyGoalsArray: {
    '2026': [
      { id: 'yg-1', text: 'Market entry & product launch', progress: 54 },
      { id: 'yg-2', text: 'Team scaling to 12', progress: 28 },
    ],
  },
  months: {
    '2026-09': {
      goals: [
        {
          id: 'g-1',
          text: 'Competitor Analysis',
          progress: 60,
          yearlyGoalId: 'yg-1',
          weeks: [
            {
              id: 'w1',
              label: 'WEEK 1',
              progress: 60,
              description: 'Map top 5 competitors and pricing grids.',
              days: [
                { id: 'd1', text: 'Scrape pricing pages', done: true },
                { id: 'd2', text: 'Interview 2 users', done: false },
                { id: 'd3', text: 'Draft matrix', done: false },
              ],
            },
            {
              id: 'w2',
              label: 'WEEK 2',
              progress: 40,
              days: [
                { id: 'd4', text: 'SWOT draft', done: false },
                { id: 'd5', text: 'Share with lead', done: false },
              ],
            },
          ],
        },
        {
          id: 'g-2',
          text: 'Product Dev Sprint',
          progress: 75,
          yearlyGoalId: 'yg-1',
          weeks: [
            {
              id: 'w3',
              label: 'WEEK 1',
              progress: 80,
              days: [
                { id: 'd6', text: 'Ship auth', done: true },
                { id: 'd7', text: 'Polish onboarding', done: true },
              ],
            },
            {
              id: 'w4',
              label: 'WEEK 2',
              progress: 70,
              description: 'Detailed description of sprint scope.',
              days: [
                { id: 'd8', text: 'API contract', done: true },
                { id: 'd9', text: 'UI polish', done: false },
              ],
            },
          ],
        },
        {
          id: 'g-3',
          text: 'Team Expansion: Hire Lead Dev',
          progress: 100,
          yearlyGoalId: 'yg-1',
          weeks: [
            {
              id: 'w5',
              label: 'WEEK 1',
              progress: 100,
              days: [
                { id: 'd10', text: 'Post JD', done: true },
                { id: 'd11', text: 'Interview finalist', done: true },
                { id: 'd12', text: 'Offer signed', done: true },
              ],
            },
          ],
        },
      ],
    },
    '2026-08': {
      goals: [
        {
          id: 'g-aug',
          text: 'August foundation',
          progress: 90,
          yearlyGoalId: 'yg-1',
          weeks: [
            {
              id: 'wa',
              label: 'WEEK 4',
              progress: 90,
              days: [{ id: 'da', text: 'Close backlog', done: true }],
            },
          ],
        },
      ],
    },
    '2026-10': {
      goals: [
        {
          id: 'g-oct',
          text: 'October beta',
          progress: 10,
          yearlyGoalId: 'yg-1',
          weeks: [
            {
              id: 'wo',
              label: 'WEEK 1',
              progress: 10,
              days: [{ id: 'do', text: 'Beta checklist', done: false }],
            },
          ],
        },
      ],
    },
  },
}

export const TACTICAL_LOG = [
  { t: '14:32:01', who: 'SYS', msg: 'Sphere CAREER context loaded' },
  { t: '14:33:18', who: 'USER', msg: 'Updated WEEK 1 progress → 60%' },
  { t: '14:34:02', who: 'AI', msg: 'Optimization suggestion: batch interviews' },
  { t: '14:35:11', who: 'SYS', msg: 'DATA_INTEGRITY check — OPTIMAL' },
  { t: '14:35:22', who: 'SYNC', msg: 'Last sync acknowledged' },
]

export const VELOCITY = [22, 38, 45, 52, 48, 61, 58, 70, 66, 74, 71, 80]
export const CATEGORY_BARS = [42, 55, 38, 70, 48, 62]
