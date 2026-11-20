import { useEffect, useMemo, useRef, useState } from 'react'
import {
  KEYS,
  loadJson,
  saveJson,
  type Habit,
  type HabitChartSnapshot,
} from '../../lib/store'
import './HabitCharts.css'

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

function daysInMonth(y: number, m: number) {
  return new Date(y, m, 0).getDate()
}

/** Completed day count in month (not %). */
export function monthDayCount(h: Habit, y: number, m: number): number {
  const completed = h?.completedDays ?? {}
  const last = daysInMonth(y, m)
  let done = 0
  for (let d = 1; d <= last; d++) {
    const k = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (completed[k]) done++
  }
  return done
}

/** Full-month % — for glow / donut. */
export function monthCompletionPct(h: Habit, y: number, m: number): number {
  const last = daysInMonth(y, m)
  return Math.round((monthDayCount(h, y, m) / Math.max(last, 1)) * 100)
}

function lastNMonths(n: number): Array<{ y: number; m: number; label: string }> {
  const out: Array<{ y: number; m: number; label: string }> = []
  const now = new Date()
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    out.push({
      y: d.getFullYear(),
      m: d.getMonth() + 1,
      label: d.toLocaleString('ru-RU', { month: 'short' }),
    })
  }
  return out
}

/** Completions per weekday in current calendar month. Max domain 5. */
function weekdayCountsCurrentMonth(h: Habit): number[] {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  const last = daysInMonth(y, m)
  const counts = Array.from({ length: 7 }, () => 0)
  for (let d = 1; d <= last; d++) {
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (!h.completedDays[key]) continue
    const wd = (new Date(y, m - 1, d).getDay() + 6) % 7
    counts[wd]++
  }
  return counts
}

export function currentMonthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function buildHabitMonthSeries(
  habit: Habit,
  n = 8,
): Array<{ label: string; value: number }> {
  return lastNMonths(n).map(({ y, m, label }) => ({
    label,
    value: monthDayCount(habit, y, m),
  }))
}

export function loadHabitChartSnapshots(): HabitChartSnapshot[] {
  return loadJson<HabitChartSnapshot[]>(KEYS.habitChartSnapshots, [])
}

/** Upsert snapshot for habit + monthKey; never deletes older months. */
export function upsertHabitChartSnapshot(
  snap: Omit<HabitChartSnapshot, 'capturedAt'> & { capturedAt?: string },
): HabitChartSnapshot[] {
  const list = loadHabitChartSnapshots()
  const next: HabitChartSnapshot = {
    monthKey: snap.monthKey,
    habitId: snap.habitId,
    habitName: snap.habitName,
    series: snap.series,
    capturedAt: snap.capturedAt ?? new Date().toISOString(),
  }
  const idx = list.findIndex(
    (s) => s.monthKey === next.monthKey && s.habitId === next.habitId,
  )
  if (idx >= 0) list[idx] = next
  else list.push(next)
  list.sort((a, b) => {
    const mk = b.monthKey.localeCompare(a.monthKey)
    if (mk !== 0) return mk
    return a.habitName.localeCompare(b.habitName, 'ru')
  })
  saveJson(KEYS.habitChartSnapshots, list)
  return list
}

function LineChart({
  values,
  labels,
  yMax,
  gradId,
  unit,
}: {
  values: number[]
  labels: string[]
  yMax: number
  gradId: string
  unit: string
}) {
  const [tip, setTip] = useState<{ x: number; y: number; label: string; value: number } | null>(
    null,
  )
  const wrapRef = useRef<HTMLDivElement>(null)
  const w = 280
  const h = 120
  const padL = 28
  const padR = 12
  const padT = 14
  const padB = 22
  const max = Math.max(yMax, 1)
  const pts = values.map((v, i) => {
    const x = padL + (i * (w - padL - padR)) / Math.max(values.length - 1, 1)
    const y = h - padB - (Math.min(v, max) / max) * (h - padT - padB)
    return { x, y, v, label: labels[i] }
  })
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')
  const area = `${line} L${pts[pts.length - 1]?.x ?? padL},${h - padB} L${padL},${h - padB} Z`
  const ticks = [0, Math.round(max / 2), max]

  return (
    <div
      className="habit-chart__plot"
      ref={wrapRef}
      onMouseLeave={() => setTip(null)}
    >
      <svg className="habit-chart__svg" viewBox={`0 0 ${w} ${h}`} role="img">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(0,229,255,0.35)" />
            <stop offset="100%" stopColor="rgba(0,229,255,0)" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const y = h - padB - (tick / max) * (h - padT - padB)
          return (
            <g key={tick}>
              <line x1={padL} x2={w - padR} y1={y} y2={y} className="habit-chart__grid" />
              <text x={4} y={y + 3} className="habit-chart__tick">
                {tick}
              </text>
            </g>
          )
        })}
        <path d={area} fill={`url(#${gradId})`} />
        <path d={line} className="habit-chart__line" />
        {pts.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={4}
            className="habit-chart__dot"
            onMouseEnter={(e) => {
              const rect = wrapRef.current?.getBoundingClientRect()
              if (!rect) return
              const sx = ((e.clientX - rect.left) / rect.width) * 100
              const sy = ((e.clientY - rect.top) / rect.height) * 100
              setTip({ x: sx, y: sy, label: p.label, value: p.v })
            }}
            onMouseMove={(e) => {
              const rect = wrapRef.current?.getBoundingClientRect()
              if (!rect) return
              setTip({
                x: ((e.clientX - rect.left) / rect.width) * 100,
                y: ((e.clientY - rect.top) / rect.height) * 100,
                label: p.label,
                value: p.v,
              })
            }}
          />
        ))}
        {labels.map((lb, i) => (
          <text
            key={lb + i}
            x={pts[i].x}
            y={h - 4}
            textAnchor="middle"
            className="habit-chart__label"
          >
            {lb}
          </text>
        ))}
      </svg>
      {tip ? (
        <div
          className="habit-chart__tip"
          style={{ left: `${tip.x}%`, top: `${tip.y}%` }}
        >
          <strong>{tip.label}</strong>
          <span>
            {tip.value} {unit}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function HabitCharts({ habit }: { habit: Habit }) {
  const [mode, setMode] = useState<'months' | 'weekdays'>('months')
  const now = new Date()
  const monthStamp = `${now.getFullYear()}-${now.getMonth()}`
  const months = useMemo(() => lastNMonths(8), [monthStamp])
  const monthValues = useMemo(
    () => months.map(({ y, m }) => monthDayCount(habit, y, m)),
    [habit, months],
  )
  const weekdayValues = useMemo(
    () => weekdayCountsCurrentMonth(habit),
    [habit, monthStamp],
  )
  const gradId = `habitChartFill-${habit.id}`

  // C-136: persist monthly chart snapshot for current YYYY-MM (upsert; keep older months)
  useEffect(() => {
    const t = window.setTimeout(() => {
      upsertHabitChartSnapshot({
        monthKey: currentMonthKey(),
        habitId: habit.id,
        habitName: habit.name,
        series: buildHabitMonthSeries(habit),
      })
    }, 400)
    return () => window.clearTimeout(t)
  }, [habit.id, habit.name, habit.completedDays])

  return (
    <div className="habit-chart">
      <div className="habit-chart__top">
        <span className="habit-chart__title">
          {mode === 'months' ? 'Дни / месяц' : 'Дни / неделя (текущий месяц)'}
        </span>
        <button
          type="button"
          className="habit-chart__toggle"
          onClick={() => setMode((m) => (m === 'months' ? 'weekdays' : 'months'))}
        >
          {mode === 'months' ? 'Дни недели' : 'Месяцы'}
        </button>
      </div>
      {mode === 'months' ? (
        <LineChart
          values={monthValues}
          labels={months.map((m) => m.label)}
          yMax={31}
          gradId={gradId}
          unit="дн."
        />
      ) : (
        <LineChart
          values={weekdayValues}
          labels={WEEKDAYS}
          yMax={5}
          gradId={`${gradId}-wd`}
          unit="дн."
        />
      )}
    </div>
  )
}
