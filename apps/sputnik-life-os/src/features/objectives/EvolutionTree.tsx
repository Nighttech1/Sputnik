import { useMemo, useRef, useState } from 'react'
import type { Goal, Sphere, YearlyGoalItem } from '../../lib/types'
import { MONTH_NAMES } from '../../lib/types'
import './EvolutionTree.css'

/** Port of Flutter Neural Synapse EvolutionTree (VPS prod). */
const BASE_W = 900
const SEG = 2
const MONTH_COL = 56 * SEG
const YEARLY_COL = 100 * SEG

type Props = {
  sphere: Sphere
  year: number
}

function ProgressCircle({
  size,
  progress,
  fontSize,
}: {
  size: number
  progress: number
  fontSize: number
}) {
  const r = (size - 6) / 2
  const c = 2 * Math.PI * r
  const offset = c * (1 - Math.max(0, Math.min(100, progress)) / 100)
  return (
    <div className="evo-pc" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="#0f172a"
          stroke="rgba(0,229,255,0.2)"
          strokeWidth="2"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--cyan)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ filter: 'drop-shadow(0 0 6px rgba(0,229,255,0.55))' }}
        />
      </svg>
      <span style={{ fontSize }}>{progress}%</span>
    </div>
  )
}

function YearTimelineBar({
  year,
  yearlyGoal,
  goalsByMonth,
  scale,
}: {
  year: number
  yearlyGoal: YearlyGoalItem | null
  goalsByMonth: Goal[][]
  scale: number
}) {
  const now = new Date()
  const isCurrentYear = year === now.getFullYear()
  const yearProgress = isCurrentYear
    ? (now.getMonth() +
        now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) /
      12
    : 0
  const contentW = BASE_W * SEG * scale
  const monthCol = MONTH_COL * scale
  const yearlyCol = YEARLY_COL * scale
  const monthCircle = 48 * scale
  const yearlyCircle = 80 * scale
  const lineH = 4
  const centerY = yearlyCircle / 2
  const fillW = contentW * Math.max(0, Math.min(1, yearProgress))
  const yProg = yearlyGoal?.progress ?? 0

  return (
    <div className="evo-bar" style={{ width: contentW }}>
      <div
        className="evo-bar__line"
        style={{ top: centerY - lineH / 2, height: lineH }}
      >
        <div className="evo-bar__track" />
        {isCurrentYear ? (
          <div className="evo-bar__fill" style={{ width: fillW }} />
        ) : null}
      </div>
      <div className="evo-bar__row">
        {MONTH_NAMES.map((name, mIdx) => {
          const goals = goalsByMonth[mIdx] ?? []
          const prog = goals.length
            ? Math.round(goals.reduce((a, g) => a + (g.progress ?? 0), 0) / goals.length)
            : 0
          return (
            <div key={name} className="evo-bar__month" style={{ width: monthCol }}>
              <div className="evo-bar__circle-slot" style={{ height: yearlyCircle }}>
                {goals.length === 0 ? (
                  <div
                    className="evo-bar__empty-dot"
                    style={{ width: monthCircle, height: monthCircle }}
                  />
                ) : (
                  <ProgressCircle size={monthCircle} progress={prog} fontSize={Math.max(6, 10 * scale)} />
                )}
              </div>
              <div className="evo-bar__mname" style={{ fontSize: Math.max(6, 7 * scale) }}>
                {name.slice(0, 3)}
              </div>
              {goals.map((g) => (
                <div key={g.id} className="evo-bar__goal" style={{ fontSize: Math.max(6, 8 * scale) }}>
                  <span>{g.text || '—'}</span>
                  <em>{g.progress ?? 0}%</em>
                </div>
              ))}
            </div>
          )
        })}
        <div className="evo-bar__yearly" style={{ width: yearlyCol }}>
          <div className="evo-bar__circle-slot" style={{ height: yearlyCircle }}>
            <ProgressCircle size={yearlyCircle} progress={yProg} fontSize={Math.max(8, 12 * scale)} />
          </div>
          <div className="evo-bar__yname" style={{ fontSize: Math.max(7, 9 * scale) }}>
            {yearlyGoal?.text || `${year} GOAL`}
          </div>
        </div>
      </div>
    </div>
  )
}

export function EvolutionTree({ sphere, year: initialYear }: Props) {
  const [year, setYear] = useState(initialYear)
  const [scale, setScale] = useState(1)
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number } | null>(null)

  const yearly = sphere.yearlyGoalsArray[String(year)] ?? []

  const hasAnyData = useMemo(() => {
    if (yearly.length) return true
    for (let m = 1; m <= 12; m++) {
      const key = `${year}-${String(m).padStart(2, '0')}`
      if ((sphere.months[key]?.goals ?? []).length) return true
    }
    return false
  }, [sphere, year, yearly.length])

  const onPointerDown = (e: React.PointerEvent) => {
    if (!scroller.current) return
    drag.current = { x: e.clientX, left: scroller.current.scrollLeft }
    scroller.current.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !scroller.current) return
    scroller.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x)
  }
  const onPointerUp = () => {
    drag.current = null
  }

  return (
    <section className="evo-tree">
      <div className="evo-tree__toolbar">
        <label className="evo-tree__scale">
          Масштаб
          <input
            type="range"
            min={100}
            max={250}
            step={25}
            value={Math.round(scale * 100)}
            onChange={(e) => setScale(Number(e.target.value) / 100)}
          />
          <span>{Math.round(scale * 100)}%</span>
        </label>
        <div className="evo-tree__year">
          <button type="button" onClick={() => setYear((y) => y - 1)}>
            ‹
          </button>
          <span>{year}</span>
          <button type="button" onClick={() => setYear((y) => y + 1)}>
            ›
          </button>
        </div>
      </div>

      {!hasAnyData ? (
        <p className="evo-tree__empty">No Evolutionary Data Recorded for {year}</p>
      ) : (
        <div
          className="evo-tree__scroller"
          ref={scroller}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          data-lenis-prevent
        >
          <div className="evo-tree__label">{year} GOAL</div>
          {(yearly.length ? yearly : [null]).map((yg, idx) => {
            const goalsByMonth = MONTH_NAMES.map((_, mIdx) => {
              const key = `${year}-${String(mIdx + 1).padStart(2, '0')}`
              const all = sphere.months[key]?.goals ?? []
              if (!yg) return all
              return all.filter((g) => g.yearlyGoalId === yg.id)
            })
            return (
              <div key={yg?.id ?? `empty-${idx}`} className="evo-year-block">
                <YearTimelineBar
                  year={year}
                  yearlyGoal={yg}
                  goalsByMonth={goalsByMonth}
                  scale={scale}
                />
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
