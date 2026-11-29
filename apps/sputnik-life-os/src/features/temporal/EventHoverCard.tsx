import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
  calcStreak,
  dateKey,
  type CalendarChecklistItem,
  type CalendarEvent,
  type Habit,
} from '../../lib/store'
import type { Sphere } from '../../lib/types'
import { monthCompletionPct } from '../biometrics/HabitCharts'
import { resolveTaskHover } from './calendarUtils'

type Anchor = { x: number; y: number; w: number; h: number }

type Props = {
  event: CalendarEvent
  accent: string
  timeRange: string
  pointerPreview: boolean
  anchor: Anchor
  spheres: Sphere[]
  habits: Habit[]
  onClose: () => void
  onChecklistChange?: (eventId: string, checklist: CalendarChecklistItem[]) => void
}

/** Green SVG donut for week / month / yearly progress (C-133). */
function GreenDonut({ pct, label }: { pct: number; label?: string }) {
  const r = 14
  const c = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(100, pct))
  const offset = c * (1 - clamped / 100)
  return (
    <div className="cal-task-hover__donut" title={label ?? `${clamped}%`} aria-label={`${clamped}%`}>
      <svg viewBox="0 0 36 36" width="36" height="36">
        <circle cx="18" cy="18" r={r} className="cal-task-hover__donut-track" />
        <circle
          cx="18"
          cy="18"
          r={r}
          className="cal-task-hover__donut-ring"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform="rotate(-90 18 18)"
        />
      </svg>
      <span>{clamped}%</span>
    </div>
  )
}

function HabitMiniCal({ habit }: { habit: Habit }) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const firstDow = new Date(y, m, 1).getDay()
  const days = new Date(y, m + 1, 0).getDate()
  const blanks = (firstDow + 6) % 7
  const cells: Array<number | null> = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ]
  const trail = (7 - (cells.length % 7)) % 7
  if (trail) cells.push(...Array.from({ length: trail }, () => null))

  return (
    <div className="cal-habit-hover__cal">
      <div className="cal-habit-hover__week">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="cal-habit-hover__grid">
        {cells.map((d, i) => {
          if (d == null) return <span key={`b-${i}`} className="cal-habit-hover__blank" />
          const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
          const on = !!(habit.completedDays ?? {})[key]
          const isToday = key === dateKey()
          return (
            <span
              key={key}
              className={`cal-habit-hover__day${on ? ' is-on' : ''}${isToday ? ' is-today' : ''}`}
            >
              {d}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function SphereThumb({ src, name }: { src?: string; name: string }) {
  if (src) {
    return <img className="cal-task-hover__img" src={src} alt={name || 'Сфера'} />
  }
  const letter = (name || '?').trim().charAt(0).toUpperCase() || '?'
  return (
    <div className="cal-task-hover__img-ph" aria-hidden>
      {letter}
    </div>
  )
}

function ChecklistPreview({
  items,
  onToggle,
}: {
  items: CalendarChecklistItem[]
  onToggle?: (id: string) => void
}) {
  if (!items.length) return null
  return (
    <ul className="cal-task-hover__checklist">
      {items.map((item) => (
        <li key={item.id} className={item.done ? 'is-done' : ''}>
          <label>
            <input
              type="checkbox"
              checked={item.done}
              disabled={!onToggle}
              onChange={() => onToggle?.(item.id)}
            />
            <span>{item.text || '—'}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}

export function EventHoverCard({
  event,
  accent,
  timeRange,
  pointerPreview,
  anchor,
  spheres,
  habits,
  onClose,
  onChecklistChange,
}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // C-133: align left edge with event; only shift if overflows viewport right
  const [pos, setPos] = useState({ left: anchor.x, top: anchor.y + anchor.h + 8 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    let left = anchor.x
    let top = anchor.y + anchor.h + 8
    if (left + rect.width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - rect.width - 12)
    }
    if (top + rect.height > window.innerHeight - 12) {
      top = Math.max(12, anchor.y - rect.height - 8)
    }
    setPos({ left, top })
  }, [anchor.x, anchor.y, anchor.h, event.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest<HTMLElement>('.cal-event')?.dataset.eventId === event.id) return
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [event.id, onClose])

  const task = useMemo(
    () => (event.kind === 'task' ? resolveTaskHover(event, spheres) : null),
    [event, spheres],
  )

  const habit = useMemo(
    () => (event.kind === 'habit' ? habits.find((h) => h.id === event.habitId) : null),
    [event, habits],
  )

  const checklist = event.checklist ?? []

  const now = new Date()
  const habitPct = habit ? monthCompletionPct(habit, now.getFullYear(), now.getMonth() + 1) : 0
  const streak = habit ? calcStreak(habit.completedDays ?? {}) : 0

  const toggleItem = (id: string) => {
    if (!onChecklistChange) return
    const next = checklist.map((i) => (i.id === id ? { ...i, done: !i.done } : i))
    onChecklistChange(event.id, next)
  }

  const descText =
    !checklist.length && task?.dayDescription
      ? task.dayDescription
      : !checklist.length
        ? event.description?.trim() || ''
        : ''

  return createPortal(
    <div
      ref={ref}
      className={`cal-hover${event.kind === 'habit' ? ' cal-hover--habit' : ''}`}
      style={{ left: pos.left, top: pos.top, '--event-accent': accent } as CSSProperties}
      role="dialog"
      aria-label={event.title}
      data-pointer-preview={pointerPreview || undefined}
    >
      <div className="cal-hover__time">{timeRange}</div>
      {event.kind === 'task' && task && (
        <div className="cal-task-hover">
          <div className="cal-task-hover__layout">
            <div className="cal-task-hover__left">
              <div className="cal-task-hover__day">{task.dayText}</div>

              <div className="cal-task-hover__desc-block">
                {checklist.length > 0 ? (
                  <ChecklistPreview
                    items={checklist}
                    onToggle={onChecklistChange ? toggleItem : undefined}
                  />
                ) : descText ? (
                  <p className="cal-task-hover__desc">{descText}</p>
                ) : null}
              </div>

              {task.missing ? (
                <p className="cal-task-hover__miss">задача удалена из Objectives</p>
              ) : (
                <div className="cal-task-hover__parents">
                  <div className="cal-task-hover__row">
                    <div className="cal-task-hover__row-main">
                      <span className="cal-task-hover__label">Задача недели</span>
                      <span className="cal-task-hover__val">{task.weekLabel || '—'}</span>
                    </div>
                    <GreenDonut pct={task.weekProgress} label={`Неделя ${task.weekProgress}%`} />
                  </div>
                  <div className="cal-task-hover__row">
                    <div className="cal-task-hover__row-main">
                      <span className="cal-task-hover__label">Задача месяца</span>
                      <span className="cal-task-hover__val">{task.monthText || '—'}</span>
                    </div>
                    <GreenDonut pct={task.monthProgress} label={`Месяц ${task.monthProgress}%`} />
                  </div>
                  <div className="cal-task-hover__row cal-task-hover__row--yearly">
                    <div className="cal-task-hover__row-main">
                      <span className="cal-task-hover__label">Годовая цель</span>
                      <span className="cal-task-hover__val">{task.yearlyText || '—'}</span>
                    </div>
                    <GreenDonut pct={task.yearlyProgress} label={`Год ${task.yearlyProgress}%`} />
                  </div>
                </div>
              )}
            </div>
            <div className="cal-task-hover__right">
              <SphereThumb src={task.sphereImage} name={task.sphereName} />
            </div>
          </div>
        </div>
      )}

      {event.kind === 'habit' && (
        <div className="cal-habit-hover">
          {habit ? (
            <>
              <div className="cal-habit-hover__head">
                <div>
                  <div className="cal-habit-hover__name">{habit.name}</div>
                  <div className="cal-habit-hover__meta">
                    STREAK {streak} · BEST {habit.bestStreak}
                  </div>
                </div>
                <GreenDonut pct={habitPct} label={`Привычка ${habitPct}%`} />
              </div>
              <HabitMiniCal habit={habit} />
            </>
          ) : (
            <div className="cal-habit-hover__name">{event.title}</div>
          )}
        </div>
      )}

      {event.kind === 'event' && (
        <div className="cal-task-hover">
          <div className="cal-task-hover__day">{event.title}</div>
          <div className="cal-task-hover__desc-block">
            {checklist.length > 0 ? (
              <ChecklistPreview
                items={checklist}
                onToggle={onChecklistChange ? toggleItem : undefined}
              />
            ) : event.description?.trim() ? (
              <p className="cal-task-hover__desc">{event.description.trim()}</p>
            ) : null}
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
