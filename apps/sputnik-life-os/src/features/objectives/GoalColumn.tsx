import { useEffect, useMemo, useRef, useState } from 'react'
import type { Goal, WeekBlock } from '../../lib/types'
import { rolledProgress } from '../../lib/types'
import './GoalColumn.css'

type Props = {
  goal: Goal
  onChange: (g: Goal) => void
  onDelete: () => void
  onRequestDeleteWeek: (weekId: string) => void
  onLogs: () => void
  onMoveNext?: () => void
}

function weekFromDays(week: WeekBlock): number {
  if (!week.days.length) return week.progress
  const done = week.days.filter((d) => d.done).length
  return Math.round((done / week.days.length) * 100)
}

function copyLabel(label: string): string {
  const base = label.trim() || 'Недельная цель'
  return base.includes('(копия)') ? base : `${base} (копия)`
}

export function GoalColumn({
  goal,
  onChange,
  onDelete,
  onRequestDeleteWeek,
  onLogs,
  onMoveNext,
}: Props) {
  const [open, setOpen] = useState(true)
  const [openWeeks, setOpenWeeks] = useState<Record<string, boolean>>({})
  const bodyRef = useRef<HTMLDivElement>(null)
  const weeks = goal.weeks ?? []
  const progress = rolledProgress({ ...goal, weeks })
  const done = progress >= 100

  const commitWeeks = (nextWeeks: WeekBlock[]) => {
    onChange({
      ...goal,
      weeks: nextWeeks,
      progress: Math.round(
        nextWeeks.reduce((a, w) => a + w.progress, 0) / (nextWeeks.length || 1),
      ),
    })
  }

  /** Native wheel: beat smooth-hpan + Lenis before bubble reaches parent. */
  useEffect(() => {
    const el = bodyRef.current
    if (!el || !open) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollHeight <= el.clientHeight) return
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.stopPropagation()
      e.preventDefault()
      el.scrollTop += e.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [open, weeks.length])

  const toggleDay = (weekId: string, dayId: string) => {
    commitWeeks(
      weeks.map((w) => {
        if (w.id !== weekId) return w
        const days = w.days.map((d) => (d.id === dayId ? { ...d, done: !d.done } : d))
        return { ...w, days, progress: weekFromDays({ ...w, days }) }
      }),
    )
  }

  const addWeek = () => {
    const id = `w-${Date.now()}`
    commitWeeks([
      ...weeks,
      {
        id,
        label: `Недельная цель ${weeks.length + 1}`,
        progress: 0,
        days: [{ id: `d-${Date.now()}`, text: 'Daily task', done: false }],
      },
    ])
    setOpenWeeks((s) => ({ ...s, [id]: true }))
  }

  const copyWeek = (weekId: string) => {
    const src = weeks.find((w) => w.id === weekId)
    if (!src) return
    const stamp = Date.now()
    const clone: WeekBlock = {
      id: `w-${stamp}`,
      label: copyLabel(src.label),
      progress: src.progress,
      description: src.description,
      days: src.days.map((d, i) => ({
        id: `d-${stamp}-${i}`,
        text: d.text,
        done: d.done,
      })),
    }
    const idx = weeks.findIndex((w) => w.id === weekId)
    const next = [...weeks]
    next.splice(idx + 1, 0, clone)
    commitWeeks(next)
    setOpenWeeks((s) => ({ ...s, [clone.id]: true }))
  }

  const addDay = (weekId: string) => {
    commitWeeks(
      weeks.map((w) =>
        w.id === weekId
          ? {
              ...w,
              days: [...w.days, { id: `d-${Date.now()}`, text: 'Новая дневная', done: false }],
            }
          : w,
      ),
    )
    setOpenWeeks((s) => ({ ...s, [weekId]: true }))
  }

  const removeDay = (weekId: string, dayId: string) => {
    commitWeeks(
      weeks.map((w) =>
        w.id === weekId
          ? {
              ...w,
              days: w.days.filter((d) => d.id !== dayId),
              progress: weekFromDays({
                ...w,
                days: w.days.filter((d) => d.id !== dayId),
              }),
            }
          : w,
      ),
    )
  }

  const title = useMemo(() => goal.text || '', [goal.text])

  return (
    <article data-col className={`goal-col${done ? ' goal-col--done' : ''}`}>
      <header className="goal-col__head">
        <button type="button" className="goal-col__toggle" onClick={() => setOpen((v) => !v)}>
          <span className="goal-col__chev">{open ? '▾' : '▸'}</span>
        </button>
        <textarea
          className="goal-col__title-input"
          value={title}
          rows={2}
          onChange={(e) => onChange({ ...goal, text: e.target.value, weeks })}
          aria-label="Monthly goal title"
          placeholder="Месячная цель"
        />
        <span className="goal-col__pct">{progress}%</span>
        {onMoveNext ? (
          <button
            type="button"
            className="goal-col__shift"
            onClick={onMoveNext}
            aria-label="Сдвинуть вправо на месяц"
            title="Оставить здесь, скопировать на следующий месяц и сдвинуть все цели после этой на +1 месяц"
          >
            →
          </button>
        ) : null}
        <button
          type="button"
          className="goal-col__del"
          onClick={onDelete}
          aria-label="Удалить месячную цель"
          title="Удалить месячную цель"
        >
          ×
        </button>
      </header>

      <div className="goal-col__bar" aria-hidden>
        <div
          className={`goal-col__fill${done ? ' goal-col__fill--done' : ''}`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="goal-col__toolbar">
        <button type="button" className="goal-col__logs" onClick={onLogs}>
          Tactical logs ↗
        </button>
        <div className="goal-col__toolbar-actions">
          <button type="button" className="goal-col__mini" onClick={addWeek}>
            + Неделя
          </button>
        </div>
      </div>

      {open && (
        <div
          ref={bodyRef}
          className="goal-col__body"
          data-lenis-prevent
          tabIndex={0}
        >
          {weeks.length === 0 ? (
            <p className="goal-col__empty-weeks">Нет недель — добавь недельную цель.</p>
          ) : null}
          {weeks.map((week) => {
            const wOpen = openWeeks[week.id] ?? true
            return (
              <div key={week.id} className="week-block">
                <div className="week-block__head-row">
                  <button
                    type="button"
                    className="week-block__chev"
                    onClick={() => setOpenWeeks((s) => ({ ...s, [week.id]: !wOpen }))}
                    aria-label="Toggle week"
                  >
                    {wOpen ? '▾' : '▸'}
                  </button>
                  <textarea
                    className="week-block__label-input"
                    value={week.label}
                    rows={1}
                    onChange={(e) =>
                      commitWeeks(
                        weeks.map((w) => (w.id === week.id ? { ...w, label: e.target.value } : w)),
                      )
                    }
                    placeholder="Название недели"
                    aria-label="Название недельной цели"
                  />
                  <span className="week-block__pct">{week.progress}%</span>
                  <button
                    type="button"
                    className="goal-col__mini"
                    onClick={() => copyWeek(week.id)}
                    title="Копировать неделю со всеми дневными"
                    aria-label="Копировать неделю"
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    className="goal-col__mini goal-col__mini--danger"
                    onClick={() => onRequestDeleteWeek(week.id)}
                    title="Удалить неделю со всеми дневными"
                    aria-label="Удалить неделю"
                  >
                    −
                  </button>
                </div>
                <div className="week-block__bar">
                  <div style={{ width: `${week.progress}%` }} />
                </div>
                {wOpen && (
                  <div className="week-block__body">
                    <ul className="day-list">
                      {week.days.map((day) => (
                        <li key={day.id}>
                          <label className={`day-item${day.done ? ' day-item--done' : ''}`}>
                            <span className="hud-check">
                              <input
                                type="checkbox"
                                checked={day.done}
                                onChange={() => toggleDay(week.id, day.id)}
                              />
                              <span className="hud-check__box" aria-hidden>
                                {day.done ? (
                                  <svg viewBox="0 0 16 16">
                                    <path d="M3.5 8.5l3 3 6-7" />
                                  </svg>
                                ) : null}
                              </span>
                            </span>
                            <textarea
                              className="day-item__text"
                              value={day.text}
                              rows={1}
                              onChange={(e) =>
                                commitWeeks(
                                  weeks.map((w) =>
                                    w.id === week.id
                                      ? {
                                          ...w,
                                          days: w.days.map((d) =>
                                            d.id === day.id ? { ...d, text: e.target.value } : d,
                                          ),
                                        }
                                      : w,
                                  ),
                                )
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="goal-col__mini"
                            onClick={() => removeDay(week.id, day.id)}
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button type="button" className="goal-col__mini" onClick={() => addDay(week.id)}>
                      + День
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </article>
  )
}
