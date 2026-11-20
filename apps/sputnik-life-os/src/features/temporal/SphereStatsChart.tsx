import { useEffect, useMemo, useState } from 'react'
import type { CalendarEvent, CalendarStatsSnapshot } from '../../lib/store'
import type { Sphere } from '../../lib/types'
import {
  HABITS_STATS_BUCKET,
  computeMonthSphereStats,
  formatMonthKeyRu,
  loadCalendarStatsSnapshots,
  sphereColorFor,
  upsertCalendarStatsSnapshot,
  viewMonthKey,
} from './calendarUtils'

export type StatsYMode = 'hours' | 'completion'

type Props = {
  viewDate: Date
  events: CalendarEvent[]
  spheres: Sphere[]
  sphereColors: Record<string, string>
}

type BarItem = {
  id: string
  name: string
  image?: string
  color: string
  hours: number
  completionPct: number
  done: number
  total: number
}

function initialFor(name: string): string {
  const t = name.trim()
  return t ? t[0]!.toUpperCase() : '?'
}

function buildBars(
  hoursBySphere: Record<string, number>,
  completionBySphere: Record<string, { done: number; total: number }>,
  spheres: Sphere[],
  sphereColors: Record<string, string>,
): BarItem[] {
  const ids = new Set([
    ...Object.keys(hoursBySphere),
    ...Object.keys(completionBySphere),
  ])
  const items: BarItem[] = []
  for (const id of ids) {
    // C-135: never show habits bucket on schedule charts
    if (id === HABITS_STATS_BUCKET) continue
    const hours = hoursBySphere[id] ?? 0
    const c = completionBySphere[id] ?? { done: 0, total: 0 }
    if (hours <= 0 && c.total <= 0) continue
    const sphere = spheres.find((s) => s.id === id)
    items.push({
      id,
      name: sphere?.name ?? id.slice(0, 8),
      image: sphere?.image || sphere?.icon,
      color: sphereColorFor(id, sphereColors),
      hours,
      done: c.done,
      total: c.total,
      completionPct: c.total ? Math.round((c.done / c.total) * 100) : 0,
    })
  }
  items.sort((a, b) => {
    const ia = spheres.findIndex((s) => s.id === a.id)
    const ib = spheres.findIndex((s) => s.id === b.id)
    if (ia >= 0 && ib >= 0) return ia - ib
    if (ia >= 0) return -1
    if (ib >= 0) return 1
    return a.name.localeCompare(b.name, 'ru')
  })
  return items
}

/** C-135: horizontal bars — sphere on left (Y), value to the right (X). */
function ChartBars({
  items,
  mode,
  maxHours,
}: {
  items: BarItem[]
  mode: StatsYMode
  maxHours: number
}) {
  const xMax = mode === 'hours' ? Math.max(maxHours, 1) : 100

  return (
    <div
      className="cal-stats__chart cal-stats__chart--h"
      role="img"
      aria-label={mode === 'hours' ? 'Часы по сферам' : 'Выполнение по сферам'}
    >
      <div className="cal-stats__h-rows">
        {items.map((item) => {
          const value = mode === 'hours' ? item.hours : item.completionPct
          const pct = Math.min(100, (value / xMax) * 100)
          const tip =
            mode === 'hours'
              ? `${item.name}: ${item.hours.toFixed(1)} ч`
              : `${item.name}: ${item.completionPct}% (${item.done}/${item.total})`
          return (
            <div key={item.id} className="cal-stats__h-row" title={tip}>
              <div className="cal-stats__h-label" title={item.name}>
                {item.image ? (
                  <img src={item.image} alt="" className="cal-stats__x-img" />
                ) : (
                  <span
                    className="cal-stats__x-initial"
                    style={{ background: item.color }}
                  >
                    {initialFor(item.name)}
                  </span>
                )}
              </div>
              <div className="cal-stats__h-track">
                <div
                  className="cal-stats__h-bar"
                  style={{
                    width: `${pct}%`,
                    background: item.color,
                  }}
                />
              </div>
              <div className="cal-stats__h-value">
                {mode === 'hours' ? `${item.hours.toFixed(1)} ч` : `${item.completionPct}%`}
              </div>
            </div>
          )
        })}
      </div>
      <div className="cal-stats__h-x-axis" aria-hidden>
        <span>0</span>
        <span>{mode === 'hours' ? `${Math.round(xMax / 2)} ч` : '50%'}</span>
        <span>{mode === 'hours' ? `${Math.round(xMax)} ч` : '100%'}</span>
      </div>
    </div>
  )
}

function SnapshotDualCharts({
  snap,
  spheres,
  sphereColors,
}: {
  snap: CalendarStatsSnapshot
  spheres: Sphere[]
  sphereColors: Record<string, string>
}) {
  const items = useMemo(
    () => buildBars(snap.hoursBySphere, snap.completionBySphere, spheres, sphereColors),
    [snap, spheres, sphereColors],
  )
  const maxHours = Math.max(1, ...items.map((i) => i.hours), 0)
  return (
    <div className="cal-stats-archive__charts">
      <div className="cal-stats-archive__block">
        <div className="cal-stats-archive__block-title">Часы</div>
        <ChartBars items={items} mode="hours" maxHours={maxHours} />
      </div>
      <div className="cal-stats-archive__block">
        <div className="cal-stats-archive__block-title">Выполнение %</div>
        <ChartBars items={items} mode="completion" maxHours={maxHours} />
      </div>
    </div>
  )
}

export function SphereStatsChart({ viewDate, events, spheres, sphereColors }: Props) {
  const [yMode, setYMode] = useState<StatsYMode>('hours')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [snapshots, setSnapshots] = useState<CalendarStatsSnapshot[]>(() =>
    loadCalendarStatsSnapshots(),
  )
  const [archiveMonth, setArchiveMonth] = useState<string | null>(null)

  const monthKeyStr = viewMonthKey(viewDate)

  const liveStats = useMemo(
    () => computeMonthSphereStats(events, monthKeyStr),
    [events, monthKeyStr],
  )

  const items = useMemo(
    () =>
      buildBars(
        liveStats.hoursBySphere,
        liveStats.completionBySphere,
        spheres,
        sphereColors,
      ),
    [liveStats, spheres, sphereColors],
  )

  const maxHours = Math.max(1, ...items.map((i) => i.hours), 0)

  useEffect(() => {
    const t = window.setTimeout(() => {
      const next = upsertCalendarStatsSnapshot(liveStats)
      setSnapshots(next)
    }, 400)
    return () => window.clearTimeout(t)
  }, [liveStats])

  const selectedSnap = useMemo(
    () => (archiveMonth ? snapshots.find((s) => s.monthKey === archiveMonth) ?? null : null),
    [archiveMonth, snapshots],
  )

  const monthKeys = useMemo(
    () =>
      [...new Set(snapshots.map((s) => s.monthKey))].sort((a, b) => b.localeCompare(a)),
    [snapshots],
  )

  return (
    <div className="cal-stats">
      <div className="cal-stats__head">
        <div className="cal-stats__title">Статистика месяца</div>
        <button
          type="button"
          className="cal-stats__archive-btn"
          onClick={() => {
            const snaps = loadCalendarStatsSnapshots()
            setSnapshots(snaps)
            const keys = [...new Set(snaps.map((s) => s.monthKey))].sort((a, b) =>
              b.localeCompare(a),
            )
            setArchiveMonth(keys[0] ?? null)
            setArchiveOpen(true)
          }}
        >
          Архив
        </button>
      </div>

      <div className="cal-stats__toggle" role="group" aria-label="Ось значений">
        <button
          type="button"
          className={`cal-stats__toggle-btn${yMode === 'hours' ? ' is-on' : ''}`}
          onClick={() => setYMode('hours')}
        >
          Часы
        </button>
        <button
          type="button"
          className={`cal-stats__toggle-btn${yMode === 'completion' ? ' is-on' : ''}`}
          onClick={() => setYMode('completion')}
        >
          % выполнения
        </button>
      </div>

      {items.every((i) => i.hours <= 0 && i.total <= 0) ? (
        <p className="cal-stats__empty">Нет событий в этом месяце</p>
      ) : (
        <ChartBars items={items} mode={yMode} maxHours={maxHours} />
      )}

      {archiveOpen && (
        <div
          className="cal-dialog cal-stats-archive"
          role="dialog"
          aria-modal
          aria-label="Архив статистики"
          onMouseDown={() => setArchiveOpen(false)}
        >
          <div
            className="cal-dialog__win cal-stats-archive__win"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <header className="cal-dialog__head">
              <h3>Архив статистики</h3>
              <button
                type="button"
                className="cal-dialog__x"
                onClick={() => setArchiveOpen(false)}
                aria-label="Закрыть"
              >
                ×
              </button>
            </header>

            <div className="cal-stats-archive__body">
              {monthKeys.length === 0 ? (
                <p className="cal-stats-archive__empty">Снимков пока нет</p>
              ) : (
                <>
                  <ul className="cal-stats-archive__months">
                    {monthKeys.map((mk) => (
                      <li key={mk}>
                        <button
                          type="button"
                          className={`cal-stats-archive__month-btn${
                            archiveMonth === mk ? ' is-on' : ''
                          }`}
                          onClick={() => setArchiveMonth(mk)}
                        >
                          {formatMonthKeyRu(mk)}
                        </button>
                      </li>
                    ))}
                  </ul>

                  {selectedSnap ? (
                    <>
                      <div className="cal-stats-archive__label">
                        {formatMonthKeyRu(selectedSnap.monthKey)}
                        <span className="cal-stats-archive__captured">
                          {' '}
                          · снимок{' '}
                          {new Date(selectedSnap.capturedAt).toLocaleString('ru-RU', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <SnapshotDualCharts
                        snap={selectedSnap}
                        spheres={spheres}
                        sphereColors={sphereColors}
                      />
                    </>
                  ) : (
                    <p className="cal-stats-archive__hint">Выберите месяц</p>
                  )}
                </>
              )}
            </div>

            <div className="cal-stats-archive__foot">
              <button
                type="button"
                className="cal__btn"
                onClick={() => setArchiveOpen(false)}
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
