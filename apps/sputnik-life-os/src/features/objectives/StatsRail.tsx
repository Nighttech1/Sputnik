import { useEffect, useMemo, useState } from 'react'
import { loadPlanningSetting, savePlanningSetting } from '../../lib/store'
import type { Sphere } from '../../lib/types'
import { rolledProgress } from '../../lib/types'
import './StatsRail.css'

type LogRow = { t: string; who: string; msg: string }

type Props = {
  sphere: Sphere
  year: number
  month: number
  annualPct: number
}

function sphereMonthPct(sphere: Sphere, year: number, month: number): number {
  const key = `${year}-${String(month).padStart(2, '0')}`
  const goals = sphere.months[key]?.goals ?? []
  if (!goals.length) return 0
  const sum = goals.reduce((a, g) => a + rolledProgress(g), 0)
  return Math.round(sum / goals.length)
}

function buildVelocity(sphere: Sphere, year: number): number[] {
  return Array.from({ length: 6 }, (_, i) => {
    const m = i + 1
    return sphereMonthPct(sphere, year, m)
  })
}

export function StatsRail({ sphere, year, month, annualPct }: Props) {
  const storageKey = `sputnik.tactical.${sphere.id}`
  const [logText, setLogText] = useState(() => loadPlanningSetting(storageKey, ''))
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    const refresh = () => setLogText(loadPlanningSetting(storageKey, ''))
    refresh()
    setEditing(false)
    window.addEventListener('sputnik-remote-applied', refresh)
    return () => window.removeEventListener('sputnik-remote-applied', refresh)
  }, [storageKey])

  const monthPct = useMemo(() => sphereMonthPct(sphere, year, month), [sphere, year, month])
  const velocity = useMemo(() => buildVelocity(sphere, year), [sphere, year])
  const pct = Math.max(0, Math.min(100, annualPct))

  const rows: LogRow[] = useMemo(() => {
    const lines = logText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (!lines.length) {
      return [
        {
          t: new Date().toLocaleTimeString('en-GB', { hour12: false }).slice(0, 5),
          who: 'SYS',
          msg: 'Пустой тактикал — открой редактор.',
        },
      ]
    }
    return lines.map((msg, i) => ({
      t: `${String(i + 1).padStart(2, '0')}:00`,
      who: i % 2 ? 'AI' : 'YOU',
      msg,
    }))
  }, [logText])

  const r = 42
  const c = 2 * Math.PI * r
  const offset = c * (1 - pct / 100)
  const velW = 200
  const velH = 72
  const pts = velocity.map((v, i) => {
    const x = (i / Math.max(velocity.length - 1, 1)) * velW
    const y = velH - (v / 100) * (velH - 8)
    return `${x},${y}`
  }).join(' ')

  return (
    <aside className="stats-rail" data-col>
      <section className="stats-panel">
        <div className="stats-panel__head">
          <h3 className="stats-panel__title">Tactical Log</h3>
          <button type="button" className="stats-panel__edit" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Готово' : 'Edit'}
          </button>
        </div>
        {editing ? (
          <textarea
            className="tactical-log__editor"
            rows={8}
            value={logText}
            onChange={(e) => {
              setLogText(e.target.value)
              savePlanningSetting(storageKey, e.target.value)
            }}
            placeholder="Строка = запись тактикала сферы…"
          />
        ) : (
          <ul className="tactical-log">
            {rows.map((row) => (
              <li key={`${row.t}-${row.msg}`}>
                <span className="tactical-log__t">{row.t}</span>
                <span className={`tactical-log__who tactical-log__who--${row.who.toLowerCase()}`}>
                  {row.who}
                </span>
                <span>{row.msg}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="stats-panel">
        <h3 className="stats-panel__title">Sphere Dynamics</h3>
        <div className="chart-block">
          <div className="chart-block__label">
            Yearly completion · {pct}% · month {monthPct}%
          </div>
          <div className="donut">
            <svg viewBox="0 0 120 120" width="120" height="120">
              <circle cx="60" cy="60" r={r} className="donut__track" />
              <circle
                cx="60"
                cy="60"
                r={r}
                className="donut__ring"
                strokeDasharray={c}
                strokeDashoffset={offset}
              />
              <circle cx="60" cy="60" r={r - 10} className="donut__inner" />
            </svg>
            <div className="donut__value">{pct}%</div>
          </div>
        </div>

        <div className="chart-block">
          <div className="chart-block__label">Monthly velocity (YTD)</div>
          <svg className="velocity" viewBox={`0 0 ${velW} ${velH}`} width="100%" height={velH}>
            <polyline points={pts} className="velocity__line" />
          </svg>
        </div>
      </section>
    </aside>
  )
}
