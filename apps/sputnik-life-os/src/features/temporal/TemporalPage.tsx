import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  KEYS,
  loadJson,
  loadPlanningSetting,
  savePlanningSetting,
  type CalendarChecklistItem,
  type CalendarEvent,
  type CalendarEventStatus,
  type Habit,
} from '../../lib/store'
import { saveCalendarChanges, saveObjectiveChanges } from '../../lib/objective-titles'
import type { Sphere } from '../../lib/types'
import { CreateEventDialog } from './CreateEventDialog'
import { EventHoverCard } from './EventHoverCard'
import { SphereStatsChart } from './SphereStatsChart'
import {
  HOUR_START,
  MIN_DURATION_MS,
  PX_PER_HOUR,
  WEEKDAY_SHORT,
  addDays,
  checklistToDescription,
  clampSnapDayMinutes,
  eventLayout,
  gridHeightPx,
  hoursList,
  miniMonthCells,
  minutesFromGridY,
  resolveEventDescription,
  resolveTaskBranch,
  sameDay,
  setDayTime,
  sphereColorFor,
  startOfWeek,
  toLocalIso,
  weekHeaderLabel,
  MONTH_TITLE_RU,
} from './calendarUtils'
import './TemporalPage.css'

type HoverState = {
  pointerPreview: boolean
  event: CalendarEvent
  anchor: { x: number; y: number; w: number; h: number }
}

type DragMode = 'move' | 'resize-start' | 'resize-end'

type DragState = {
  mode: DragMode
  eventId: string
  pointerId: number
  originClientY: number
  originClientX: number
  originStart: Date
  goalMonthKey?: string
  originEnd: Date
  durationMs: number
  dayIndex: number
  moved: boolean
  lastX: number
  lastY: number
}

const STATUS_LABELS: Record<CalendarEventStatus, string> = {
  done: 'Завершено',
  not_started: 'Не начинал',
  incomplete: 'Не успел закончить',
}

const eventClock = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })

function eventTime(value: string): string {
  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) ? eventClock.format(timestamp) : '—'
}

function newChecklistId(): string {
  return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
}

function normalizeChecklist(
  items: CalendarChecklistItem[] | undefined,
  description?: string,
): CalendarChecklistItem[] {
  if (items?.length) {
    return items.map((i) => ({
      id: i.id || newChecklistId(),
      text: i.text ?? '',
      done: !!i.done,
    }))
  }
  const lines = (description ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (!lines.length) return [{ id: newChecklistId(), text: '', done: false }]
  return lines.map((line) => {
    const done = /^[✓✔☑xX]/.test(line) || /^\[[xX]\]/.test(line)
    const text = line.replace(/^[✓✔☑○☐\[\]xX\s-]+/, '').trim() || line
    return { id: newChecklistId(), text, done }
  })
}

type ChecklistEditorProps = {
  event: CalendarEvent
  onSave: (checklist: CalendarChecklistItem[]) => void
  onClose: () => void
}

function ChecklistEditorDialog({ event, onSave, onClose }: ChecklistEditorProps) {
  const [items, setItems] = useState<CalendarChecklistItem[]>(() =>
    normalizeChecklist(event.checklist, event.description),
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const updateItem = (id: string, patch: Partial<CalendarChecklistItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  }

  const removeItem = (id: string) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((i) => i.id !== id)))
  }

  const addItem = () => {
    setItems((prev) => [...prev, { id: newChecklistId(), text: '', done: false }])
  }

  const save = () => {
    const cleaned = items
      .map((i) => ({ ...i, text: i.text.trim() }))
      .filter((i) => i.text.length > 0)
    onSave(cleaned)
    onClose()
  }

  return (
    <div
      className="cal-dialog cal-checklist-dialog"
      role="dialog"
      aria-modal
      aria-label="Описание"
      onMouseDown={onClose}
    >
      <div
        className="cal-dialog__win cal-checklist-dialog__win"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="cal-dialog__head">
          <h3>Описание</h3>
          <button type="button" className="cal-dialog__x" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </header>
        <div className="cal-checklist-dialog__body">
          <p className="cal-checklist-dialog__hint">
            Пункты списка для «{event.title}». Отметьте выполненные.
          </p>
          <ul className="cal-checklist-dialog__list">
            {items.map((item) => (
              <li key={item.id} className="cal-checklist-dialog__row">
                <input
                  type="checkbox"
                  checked={item.done}
                  aria-label="Выполнено"
                  onChange={() => updateItem(item.id, { done: !item.done })}
                />
                <input
                  type="text"
                  className="cal-checklist-dialog__input"
                  value={item.text}
                  placeholder="Пункт…"
                  onChange={(e) => updateItem(item.id, { text: e.target.value })}
                />
                <button
                  type="button"
                  className="cal-checklist-dialog__rm"
                  title="Удалить пункт"
                  aria-label="Удалить пункт"
                  onClick={() => removeItem(item.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="cal__btn" onClick={addItem}>
            + Добавить пункт
          </button>
        </div>
        <div className="cal-checklist-dialog__foot">
          <button type="button" className="cal__btn" onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="cal__btn cal__btn--primary" onClick={save}>
            Сохранить
          </button>
        </div>
      </div>
    </div>
  )
}

function normalizeHabits(list: Habit[]): Habit[] {
  return list.map((h) => ({
    ...h,
    completedDays: h.completedDays && typeof h.completedDays === 'object' ? h.completedDays : {},
    archive: h.archive && typeof h.archive === 'object' ? h.archive : {},
    journal: h.journal ?? '',
    bestStreak: h.bestStreak ?? 0,
    name: h.name ?? '',
  }))
}

function dayIndexFromClientX(
  clientX: number,
  colsEl: HTMLElement | null,
  dayCount: number,
): number | null {
  if (!colsEl) return null
  const rect = colsEl.getBoundingClientRect()
  if (clientX < rect.left || clientX > rect.right) return null
  const rel = clientX - rect.left
  const colW = rect.width / dayCount
  const idx = Math.floor(rel / colW)
  if (idx < 0 || idx >= dayCount) return null
  return idx
}

export function TemporalPage() {
  const [viewDate, setViewDate] = useState(() => new Date())
  const [events, setEvents] = useState<CalendarEvent[]>(() => loadJson(KEYS.calendarEvents, []))
  const [spheres, setSpheres] = useState<Sphere[]>(() => loadJson(KEYS.spheres, []))
  const [habits, setHabits] = useState<Habit[]>(() => normalizeHabits(loadJson(KEYS.habits, [])))
  const [sphereColors, setSphereColors] = useState<Record<string, string>>(() =>
    loadPlanningSetting(KEYS.sphereColors, {}),
  )
  const [hover, setHover] = useState<HoverState | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [slotStart, setSlotStart] = useState<Date | null>(null)
  const [checklistEventId, setChecklistEventId] = useState<string | null>(null)

  const colsRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const skipNextClickRef = useRef(false)
  const eventsRef = useRef(events)
  eventsRef.current = events

  useEffect(() => {
    const refresh = () => {
      setSpheres(loadJson(KEYS.spheres, []))
      setHabits(normalizeHabits(loadJson(KEYS.habits, [])))
      setEvents(loadJson(KEYS.calendarEvents, []))
      setSphereColors(loadPlanningSetting(KEYS.sphereColors, {}))
    }
    const dismissSelection = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || event.target.closest('.cal-hover')) return
      const card = event.target.closest<HTMLElement>('.cal-event')
      if (!card) setSelectedId(null)
      setHover(current => current?.event.id === card?.dataset.eventId ? current : null)
    }
    window.addEventListener('pointerdown', dismissSelection, true)
    window.addEventListener('sputnik-remote-applied', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('pointerdown', dismissSelection, true)
      window.removeEventListener('sputnik-remote-applied', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const weekStart = useMemo(() => startOfWeek(viewDate), [viewDate])
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  )
  const today = useMemo(() => {
    const t = new Date()
    t.setHours(0, 0, 0, 0)
    return t
  }, [])
  const hours = useMemo(() => hoursList(), [])
  const gridH = gridHeightPx()
  const miniCells = useMemo(() => miniMonthCells(viewDate), [viewDate])

  const persist = useCallback((edit: (latest: CalendarEvent[]) => CalendarEvent[]) => {
    const result = saveCalendarChanges(edit)
    eventsRef.current = result.calendarEvents
    setEvents(result.calendarEvents)
    setSpheres(result.spheres)
  }, [])

  const persistSpheres = useCallback((next: Sphere[]) => {
    setSpheres(saveObjectiveChanges(next))
  }, [])

  const persistSphereColors = useCallback((next: Record<string, string>) => {
    setSphereColors(next)
    savePlanningSetting(KEYS.sphereColors, next)
  }, [])

  const goToday = () => setViewDate(new Date())
  const shiftWeek = (dir: -1 | 1) => {
    setViewDate((d) => addDays(d, dir * 7))
  }

  const openCreate = (slot: Date | null) => {
    const start = new Date(slot ?? viewDate)
    if (!slot) start.setHours(9, 0, 0, 0)
    setSlotStart(start)
    setCreateOpen(true)
  }

  const onGridClick = (day: Date, e: ReactMouseEvent<HTMLDivElement>) => {
    if (skipNextClickRef.current) {
      skipNextClickRef.current = false
      return
    }
    if ((e.target as HTMLElement).closest('.cal-event')) return
    const rect = e.currentTarget.getBoundingClientRect()
    const y = e.clientY - rect.top
    const hourOffset = y / PX_PER_HOUR
    const hour = HOUR_START + Math.floor(hourOffset)
    const mins = Math.floor((hourOffset % 1) * 4) * 15
    const slot = new Date(day)
    slot.setHours(Math.min(22, Math.max(HOUR_START, hour)), mins, 0, 0)
    openCreate(slot)
  }

  const showHover = (ev: CalendarEvent, el: HTMLElement, pointerPreview = false) => {
    if (dragRef.current) return
    const r = el.getBoundingClientRect()
    const actions = el.querySelector<HTMLElement>('.cal-event__actions')!
    const grid = el.closest('.cal__main')!.getBoundingClientRect()
    const scroll = el.closest('.cal__scroll')!.getBoundingClientRect()
    const left = Math.max(grid.left, 0)
    const right = Math.min(grid.right, window.innerWidth)
    const x = Math.max(left, Math.min(r.left, right - actions.offsetWidth))
    const above = r.top - actions.offsetHeight
    const actionsY = above >= Math.max(scroll.top, 0)
      ? above
      : Math.min(r.bottom, Math.min(scroll.bottom, window.innerHeight) - actions.offsetHeight)
    el.style.setProperty('--actions-left', `${x - r.left - el.clientLeft}px`)
    el.style.setProperty('--actions-right', 'auto')
    el.style.setProperty('--actions-top', `${actionsY - r.top - el.clientTop}px`)
    el.style.setProperty('--actions-bottom', 'auto')
    const y = Math.min(r.top, actionsY)
    const bottom = Math.max(r.bottom, actionsY + actions.offsetHeight)
    setHover({ event: ev, pointerPreview, anchor: { x: r.left, y, w: r.width, h: bottom - y } })
  }

  const applyDragLive = useCallback(
    (clientX: number, clientY: number, commit = false) => {
      const drag = dragRef.current
      if (!drag) return
      const col = colsRef.current?.querySelector('.cal__col') as HTMLElement | null
      if (!col) return
      const colRect = col.getBoundingClientRect()
      const yInCol = clientY - colRect.top

      let nextStart = new Date(drag.originStart)
      let nextEnd = new Date(drag.originEnd)

      if (drag.mode === 'move') {
        const deltaY = clientY - drag.originClientY
        const deltaMin = (deltaY / PX_PER_HOUR) * 60
        const originStartMin =
          drag.originStart.getHours() * 60 + drag.originStart.getMinutes()
        const newStartMin = clampSnapDayMinutes(originStartMin + deltaMin)
        const durationMin = Math.max(
          15,
          Math.round(drag.durationMs / 60000 / 15) * 15,
        )
        let dayIdx = drag.dayIndex
        const over = dayIndexFromClientX(clientX, colsRef.current, days.length)
        if (over != null) dayIdx = over
        const targetDay = days[dayIdx] ?? days[drag.dayIndex]!
        nextStart = setDayTime(targetDay, newStartMin)
        nextEnd = new Date(nextStart.getTime() + durationMin * 60000)
        const endMin = nextEnd.getHours() * 60 + nextEnd.getMinutes()
        const gridEnd = (22 + 1) * 60
        if (endMin > gridEnd || nextEnd.getDate() !== nextStart.getDate()) {
          const clampedEndMin = Math.min(gridEnd, newStartMin + durationMin)
          nextEnd = setDayTime(targetDay, clampedEndMin)
          if (nextEnd.getTime() - nextStart.getTime() < MIN_DURATION_MS) {
            nextStart = setDayTime(targetDay, clampedEndMin - 15)
          }
        }
      } else if (drag.mode === 'resize-start') {
        const newStartMin = clampSnapDayMinutes(minutesFromGridY(yInCol))
        nextStart = setDayTime(drag.originStart, newStartMin)
        if (nextEnd.getTime() - nextStart.getTime() < MIN_DURATION_MS) {
          nextStart = new Date(nextEnd.getTime() - MIN_DURATION_MS)
        }
      } else if (drag.mode === 'resize-end') {
        // C-134: bottom edge — end time from grid Y (must not stick to origin)
        const newEndMin = clampSnapDayMinutes(minutesFromGridY(yInCol))
        nextEnd = setDayTime(drag.originStart, newEndMin)
        if (nextEnd.getTime() - nextStart.getTime() < MIN_DURATION_MS) {
          nextEnd = new Date(nextStart.getTime() + MIN_DURATION_MS)
        }
        const gridEnd = (22 + 1) * 60
        const endMin = nextEnd.getHours() * 60 + nextEnd.getMinutes()
        if (endMin > gridEnd || nextEnd.getDate() !== nextStart.getDate()) {
          nextEnd = setDayTime(drag.originStart, gridEnd)
          if (nextEnd.getTime() - nextStart.getTime() < MIN_DURATION_MS) {
            nextStart = new Date(nextEnd.getTime() - MIN_DURATION_MS)
          }
        }
      }

      drag.lastX = clientX
      drag.lastY = clientY
      const dx = Math.abs(clientX - drag.originClientX)
      const dy = Math.abs(clientY - drag.originClientY)
      if (dx > 3 || dy > 3) drag.moved = true

      const startIso = toLocalIso(nextStart)
      const endIso = toLocalIso(nextEnd)
      const applyTime = (source: CalendarEvent[]) => source.map(ev => ev.id === drag.eventId ? {
        ...ev,
        ...(drag.goalMonthKey ? { goalMonthKey: drag.goalMonthKey } : {}),
        start: startIso,
        end: endIso,
        ...(commit ? { updatedAt: new Date().toISOString() } : {}),
      } : ev)
      if (commit) persist(applyTime)
      else setEvents(applyTime(eventsRef.current))
    },
    [days, persist],
  )

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      e.preventDefault()
      applyDragLive(e.clientX, e.clientY)
    }
    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      const x = e.type === 'pointercancel' ? drag.lastX : e.clientX
      const y = e.type === 'pointercancel' ? drag.lastY : e.clientY
      if (drag.moved || Math.abs(x - drag.originClientX) > 3 || Math.abs(y - drag.originClientY) > 3) {
        skipNextClickRef.current = true
        setHover(null)
        // Pointerup can arrive before React renders the last pointermove.
        applyDragLive(x, y, true)
      }
      dragRef.current = null
      document.body.classList.remove('cal-dragging')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [applyDragLive])

  const beginDrag = (
    mode: DragMode,
    ev: CalendarEvent,
    dayIdx: number,
    e: ReactPointerEvent,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    setHover(null)
    setSelectedId(ev.id)
    const start = new Date(ev.start)
    const end = new Date(ev.end)
    dragRef.current = {
      mode,
      eventId: ev.id,
      pointerId: e.pointerId,
      originClientY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      originClientX: e.clientX,
      originStart: start,
      goalMonthKey: ev.goalMonthKey ?? resolveTaskBranch(ev, spheres)?.monthKey,
      originEnd: end,
      durationMs: Math.max(MIN_DURATION_MS, end.getTime() - start.getTime()),
      dayIndex: dayIdx,
      moved: false,
    }
    document.body.classList.add('cal-dragging')
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      /* ignore if capture unsupported */
    }
  }

  const saveChecklist = useCallback(
    (id: string, checklist: CalendarChecklistItem[]) => {
      const description = checklistToDescription(checklist)
      persist(latest => latest.map(ev => ev.id === id
        ? { ...ev, checklist, description, updatedAt: new Date().toISOString() }
        : ev))
    },
    [persist],
  )

  const setStatus = (id: string, status: CalendarEventStatus) => {
    persist(latest => latest.map(ev => ev.id === id && (ev.status ?? 'not_started') !== status
      ? { ...ev, status, updatedAt: new Date().toISOString() }
      : ev))
  }

  const copyEvent = (ev: CalendarEvent) => {
    const id = `cal-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    persist(latest => {
      const original = latest.find(item => item.id === ev.id)
      if (!original) return latest
      const start = new Date(original.start)
      const duration = Math.max(MIN_DURATION_MS, new Date(original.end).getTime() - start.getTime())
      const newStart = new Date(start.getTime() + 60 * 60 * 1000)
      const copy: CalendarEvent = {
        ...original, id,
        start: toLocalIso(newStart),
        end: toLocalIso(new Date(newStart.getTime() + duration)),
        updatedAt: new Date().toISOString(),
      }
      return [...latest, copy]
    })
    if (eventsRef.current.some(item => item.id === id)) setSelectedId(id)
  }

  const deleteEvent = (id: string) => {
    persist(latest => latest.filter(e => e.id !== id))
    if (selectedId === id) setSelectedId(null)
    if (hover?.event.id === id) setHover(null)
  }

  const eventAccent = (ev: CalendarEvent): string => {
    if (ev.kind === 'habit') return 'var(--cal-habit, #81c995)'
    if (ev.kind === 'event') return 'var(--cal-event, #5eb8c9)'
    return sphereColorFor(ev.sphereId, sphereColors)
  }

  const statusClass = (ev: CalendarEvent): string => {
    if (!ev.status) return ''
    return ` cal-event--status-${ev.status}`
  }

  const hoverEvent = hover && events.find(ev => ev.id === hover.event.id)
  const checklistEv = checklistEventId
    ? events.find((e) => e.id === checklistEventId)
    : null

  return (
    <div className="cal">
      <header className="page-head cal__toolbar">
        <div className="cal__title-row">
          <h1>Calendar</h1>
          <span className="cal__badge">Неделя</span>
        </div>
        <div className="cal__nav">
          <button type="button" className="cal__btn" onClick={goToday}>
            Сегодня
          </button>
          <div className="cal__arrows">
            <button type="button" className="cal__icon-btn" onClick={() => shiftWeek(-1)} aria-label="Предыдущая неделя">
              ‹
            </button>
            <button type="button" className="cal__icon-btn" onClick={() => shiftWeek(1)} aria-label="Следующая неделя">
              ›
            </button>
          </div>
          <div className="cal__month-label">{weekHeaderLabel(viewDate)}</div>
          <button type="button" className="cal__btn cal__btn--primary" onClick={() => openCreate(null)}>
            Создать
          </button>
        </div>
      </header>

      <div className="cal__body">
        <aside className="cal__sidebar">
          <div className="cal__mini">
            <div className="cal__mini-title">
              {MONTH_TITLE_RU[viewDate.getMonth()]} {viewDate.getFullYear()}
            </div>
            <div className="cal__mini-week">
              {WEEKDAY_SHORT.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="cal__mini-grid">
              {miniCells.map((c, i) => {
                if (!c.date || c.day == null) {
                  return <span key={`b-${i}`} className="cal__mini-blank" />
                }
                const isToday = sameDay(c.date, today)
                const inWeek = days.some((d) => sameDay(d, c.date!))
                return (
                  <button
                    key={c.date.toISOString()}
                    type="button"
                    className={`cal__mini-day${isToday ? ' is-today' : ''}${inWeek ? ' is-week' : ''}`}
                    onClick={() => setViewDate(new Date(c.date!))}
                  >
                    {c.day}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="cal__sphere-colors">
            <div className="cal__sphere-colors-title">Цвета сфер</div>
            {spheres.length === 0 ? (
              <p className="cal__hint">Нет сфер</p>
            ) : (
              <ul className="cal__sphere-colors-list">
                {spheres.map((s) => {
                  const color = sphereColorFor(s.id, sphereColors)
                  return (
                    <li key={s.id} className="cal__sphere-color-row">
                      <label className="cal__sphere-color-swatch" title={`Цвет: ${s.name}`}>
                        <span
                          className="cal__sphere-color-chip"
                          style={{ background: color }}
                        />
                        <input
                          type="color"
                          value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#f6c344'}
                          aria-label={`Цвет сферы ${s.name}`}
                          onChange={(e) => {
                            persistSphereColors({ ...sphereColors, [s.id]: e.target.value })
                          }}
                        />
                      </label>
                      <span className="cal__sphere-color-name">{s.name}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <SphereStatsChart
            viewDate={viewDate}
            events={events}
            spheres={spheres}
            sphereColors={sphereColors}
          />

          {!events.length && (
            <p className="cal__hint">Создайте событие</p>
          )}
        </aside>

        <div className="cal__main">
          <div className="cal__day-heads">
            <div className="cal__gutter-head" />
            {days.map((d) => {
              const isToday = sameDay(d, today)
              return (
                <div key={d.toISOString()} className={`cal__day-head${isToday ? ' is-today' : ''}`}>
                  <span className="cal__dow">{WEEKDAY_SHORT[(d.getDay() + 6) % 7]}</span>
                  <span className={`cal__dom${isToday ? ' is-today' : ''}`}>{d.getDate()}</span>
                </div>
              )
            })}
          </div>

          <div className="cal__scroll">
            <div className="cal__grid" style={{ height: gridH }}>
              <div className="cal__hours">
                {hours.map((h) => (
                  <div key={h} className="cal__hour" style={{ height: gridH / hours.length }}>
                    <span>{String(h).padStart(2, '0')}:00</span>
                  </div>
                ))}
              </div>

              <div className="cal__cols" ref={colsRef}>
                {days.map((day, dayIdx) => {
                  const isToday = sameDay(day, today)
                  const dayEvents = events.filter((ev) => {
                    const s = new Date(ev.start)
                    return sameDay(s, day)
                  })
                  return (
                    <div
                      key={day.toISOString()}
                      className={`cal__col${isToday ? ' is-today' : ''}`}
                      onClick={(e) => onGridClick(day, e)}
                      role="presentation"
                    >
                      {hours.map((h) => (
                        <div
                          key={h}
                          className="cal__slot"
                          style={{ height: gridH / hours.length }}
                        />
                      ))}
                      <div className="cal__events">
                        {dayEvents.map((ev) => {
                          const layout = eventLayout(ev, day)
                          if (!layout) return null
                          const desc = resolveEventDescription(ev, spheres)
                          const selected = selectedId === ev.id
                          const compact = layout.height < 44
                          const startTime = eventTime(ev.start)
                          const endTime = eventTime(ev.end)
                          return (
                            <div
                              key={ev.id}
                              className={`cal-event cal-event--${ev.kind}${statusClass(ev)}${compact ? ' cal-event--compact' : ''}${selected ? ' is-selected' : ''}`}
                              style={{
                                top: layout.top,
                                height: layout.height,
                                '--event-accent': eventAccent(ev),
                              } as CSSProperties}
                              data-event-id={ev.id}
                              tabIndex={0}
                              role="group"
                              aria-label={`${ev.title}, ${startTime}–${endTime}${ev.status ? `, ${STATUS_LABELS[ev.status]}` : ''}`}
                              onFocus={(e) => {
                                if (e.target === e.currentTarget && e.currentTarget.matches(':focus-visible')) showHover(ev, e.currentTarget)
                              }}
                              onBlur={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget)) {
                                  setHover(current => current?.event.id === ev.id ? null : current)
                                }
                              }}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (skipNextClickRef.current) {
                                  skipNextClickRef.current = false
                                  return
                                }
                                setSelectedId(ev.id)
                                showHover(ev, e.currentTarget, e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType === 'mouse')
                              }}
                              title={ev.title}
                            >
                              <div className="cal-event__surface"
                                onPointerEnter={e => {
                                  if (e.pointerType === 'mouse') showHover(ev, e.currentTarget.parentElement!, true)
                                }}
                                onPointerLeave={e => {
                                  if (e.pointerType === 'mouse') setHover(current => current?.event.id === ev.id ? null : current)
                                }}
                              >
                                <div
                                  className="cal-event__resize cal-event__resize--top"
                                  onPointerDown={(e) => beginDrag('resize-start', ev, dayIdx, e)}
                                />
                                <div
                                  className="cal-event__body"
                                  onPointerDown={(e) => beginDrag('move', ev, dayIdx, e)}
                                >
                                  <span className="cal-event__time" aria-hidden="true">
                                    {startTime}<span className="cal-event__end">–{endTime}</span>
                                  </span>
                                  <span className={`cal-event__title${/\s/.test(ev.title) ? '' : ' cal-event__title--word'}`}>
                                    {ev.title}
                                  </span>
                                  {desc ? (
                                    <span className="cal-event__desc">{desc}</span>
                                  ) : null}
                                </div>
                                <div
                                  className="cal-event__resize cal-event__resize--bottom"
                                  onPointerDown={(e) => beginDrag('resize-end', ev, dayIdx, e)}
                                />
                                {ev.kind === 'task' && (
                                  <div className="cal-event__marks" data-live-view="true" onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
                                    {(['done', 'incomplete'] as const).map(status => {
                                      const label = status === 'done' ? 'Задача выполнена' : 'Начата, но не завершена'
                                      return (
                                        <label key={status} className={`cal-event__mark cal-event__mark--${status}`} title={label}>
                                          <input type="checkbox" checked={ev.status === status} aria-label={label}
                                            onChange={e => setStatus(ev.id, e.target.checked ? status : 'not_started')} />
                                          <span aria-hidden="true">{status === 'done' ? '✓' : '△'}</span>
                                        </label>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>

                              <div className="cal-event__actions">
                                <div className="cal-event__toolbar">
                                  <button
                                    type="button"
                                    className="cal-event__tool"
                                    title="Копировать"
                                    aria-label="Копировать"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      copyEvent(ev)
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                  >
                                    Копировать
                                  </button>
                                  <button
                                    type="button"
                                    className="cal-event__tool"
                                    title="Описание"
                                    aria-label="Описание"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setHover(null)
                                      setChecklistEventId(ev.id)
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                  >
                                    Описание
                                  </button>
                                  <button
                                    type="button"
                                    className="cal-event__tool"
                                    title="Удалить из календаря"
                                    aria-label="Удалить"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      deleteEvent(ev.id)
                                    }}
                                    onPointerDown={(e) => e.stopPropagation()}
                                  >
                                    Удалить
                                  </button>
                                </div>

                                {ev.kind !== 'task' && <div
                                  className="cal-event__status"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {(Object.keys(STATUS_LABELS) as CalendarEventStatus[]).map(
                                    (st) => (
                                      <button
                                        key={st}
                                        type="button"
                                        className={`cal-event__status-btn${ev.status === st ? ' is-on' : ''}`}
                                        aria-pressed={ev.status === st}
                                        onClick={() => setStatus(ev.id, st)}
                                      >
                                        {STATUS_LABELS[st]}
                                      </button>
                                    ),
                                  )}
                                </div>}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {hover && hoverEvent && !dragRef.current && (
        <EventHoverCard
          event={hoverEvent}
          pointerPreview={hover.pointerPreview}
          accent={eventAccent(hoverEvent)}
          timeRange={`${eventTime(hoverEvent.start)}–${eventTime(hoverEvent.end)}`}
          anchor={hover.anchor}
          spheres={spheres}
          habits={habits}
          onClose={() => setHover(null)}
          onChecklistChange={saveChecklist}
        />
      )}

      {checklistEv && (
        <ChecklistEditorDialog
          event={checklistEv}
          onClose={() => setChecklistEventId(null)}
          onSave={(checklist) => saveChecklist(checklistEv.id, checklist)}
        />
      )}

      <CreateEventDialog
        open={createOpen}
        slotStart={slotStart}
        spheres={spheres}
        habits={habits}
        sphereColors={sphereColors}
        onClose={() => setCreateOpen(false)}
        onCreate={ev => {
          persist(latest => latest.some(item => item.id === ev.id) ? latest : [...latest, ev])
        }}
        onSpheresChange={persistSpheres}
      />
    </div>
  )
}

/** Kept for any leftover imports; GCal iframe HTML parsing removed from UI. */
export function parseIframeHtml(html: string): {
  src: string
  width: number
  height: number
} {
  let src = ''
  let width = 0
  let height = 0
  const srcMatch = html.match(/src\s*=\s*["']([^"']+)["']/i)
  if (srcMatch) src = srcMatch[1] ?? ''
  const widthMatch = html.match(/width\s*=\s*["']?(\d+)/i)
  if (widthMatch) width = Number(widthMatch[1]) || 0
  const heightMatch = html.match(/height\s*=\s*["']?(\d+)/i)
  if (heightMatch) height = Number(heightMatch[1]) || 0
  return { src, width, height }
}
