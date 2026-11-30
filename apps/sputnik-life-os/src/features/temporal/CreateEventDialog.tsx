import { useEffect, useMemo, useState } from 'react'
import {
  KEYS,
  loadJson,
  type CalendarEvent,
  type CalendarEventKind,
  type Habit,
} from '../../lib/store'
import type { Sphere } from '../../lib/types'
import { TaskCascade } from './TaskCascade'
import {
  appendDayTaskToWeek,
  type WeekTarget,
  collectDayTasks,
  sphereColorFor,
  toLocalIso,
  schedulingGoals,
  schedulingPeriod,
  resolveSchedulingWeek,
  schedulingDays,
} from './calendarUtils'

const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' })
const slotLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

type Props = {
  open: boolean
  defaultKind?: CalendarEventKind
  slotStart: Date | null
  spheres: Sphere[]
  habits: Habit[]
  sphereColors: Record<string, string>
  onClose: () => void
  onCreate: (ev: CalendarEvent) => void
  onSpheresChange: (spheres: Sphere[]) => void
}

export function CreateEventDialog({
  open,
  defaultKind = 'task',
  slotStart,
  spheres,
  habits,
  sphereColors,
  onClose,
  onCreate,
  onSpheresChange,
}: Props) {
  const [kind, setKind] = useState<CalendarEventKind>(defaultKind)
  const [query, setQuery] = useState('')
  const [sourceMonth, setSourceMonth] = useState('')
  const [taskError, setTaskError] = useState('')
  const [taskPath, setTaskPath] = useState<string[]>([])
  const [eventTitle, setEventTitle] = useState('')
  const [eventDesc, setEventDesc] = useState('')

  useEffect(() => {
    if (!open) return
    setKind(defaultKind)
    setSourceMonth('')
    setTaskPath([])
    setTaskError('')
    setQuery('')
    setEventTitle('')
    setEventDesc('')
  }, [open, defaultKind])

  const period = useMemo(() => schedulingPeriod(slotStart ?? new Date(), sourceMonth), [slotStart, sourceMonth])
  const [sphereId, annualKey] = taskPath
  const monthChoices = useMemo(() => {
    const scope = sphereId ? spheres.filter(s => s.id === sphereId) : spheres
    const counts = new Map<string, number>()
    for (const sphere of scope) {
      for (const month of Object.keys(sphere.months ?? {})) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue
        const options = schedulingGoals(sphere, {...period, month, year:month.slice(0, 4)})
        const count = options.monthly.filter(item => !annualKey || item.annualKey === annualKey).length
        if (count) counts.set(month, (counts.get(month) ?? 0) + count)
      }
    }
    for (const month of [period.month, period.day.slice(0, 7)]) {
      if (!counts.has(month)) counts.set(month, 0)
    }
    return Array.from(counts).sort(([a], [b]) => a.localeCompare(b))
  }, [spheres, sphereId, annualKey, period])
  const tasks = useMemo(() => collectDayTasks(spheres, period), [spheres, period])

  const searchActive = query.trim().length > 0

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const [sphere, annual, monthly, week] = taskPath
    return tasks.filter(t =>
      (!sphere || t.sphereId === sphere) &&
      (!annual || t.annualKey === annual) &&
      (!monthly || t.monthlyKey === monthly) &&
      (!week || t.weekId === week) &&
      t.text.toLowerCase().includes(q)
    )
  }, [tasks, query, taskPath])

  const filteredHabits = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = habits.filter((h) => h.name?.trim())
    if (!q) return list.slice(0, 40)
    return list.filter((h) => h.name.toLowerCase().includes(q)).slice(0, 40)
  }, [habits, query])

  if (!open) return null

  const startBase = slotStart
    ? new Date(slotStart)
    : (() => {
        const d = new Date()
        d.setHours(9, 0, 0, 0)
        return d
      })()

  const makeEnd = (start: Date) => {
    const end = new Date(start)
    end.setHours(start.getHours() + 1)
    return end
  }

  const pickTask = (t: (typeof tasks)[number]) => {
    const latest = loadJson<Sphere[]>(KEYS.spheres, spheres)
    const branch = resolveSchedulingWeek(latest, t, period)
    const matches = branch && schedulingDays(branch.week, period).filter(day => day.id === t.dayTaskId)
    if (matches?.length !== 1) {
      setTaskError('Задача или её привязка изменилась. Выбери её заново.')
      return
    }
    const day = matches[0]
    const start = startBase
    const end = makeEnd(start)
    const color = sphereColorFor(t.sphereId, sphereColors)
    onCreate({
      id: `cal-${crypto.randomUUID()}`,
      kind: 'task',
      title: day.text,
      description: day.description,
      color,
      status: 'not_started',
      start: toLocalIso(start),
      end: toLocalIso(end),
      sphereId: t.sphereId,
      yearlyGoalId: t.yearlyGoalId,
      goalMonthKey: period.month,
      monthlyGoalId: t.monthlyGoalId,
      weekId: t.weekId,
      dayTaskId: t.dayTaskId,
      updatedAt: new Date().toISOString(),
    })
    setQuery('')
    onClose()
  }

  const pickHabit = (h: Habit) => {
    const start = startBase
    const end = makeEnd(start)
    onCreate({
      id: `cal-${Date.now()}-${h.id}`,
      kind: 'habit',
      title: h.name,
      start: toLocalIso(start),
      end: toLocalIso(end),
      habitId: h.id,
      updatedAt: new Date().toISOString(),
    })
    setQuery('')
    onClose()
  }

  const submitEvent = () => {
    const title = eventTitle.trim()
    if (!title) return
    const start = startBase
    const end = makeEnd(start)
    onCreate({
      id: `cal-${Date.now()}-event`,
      kind: 'event',
      title,
      description: eventDesc.trim() || undefined,
      status: 'not_started',
      start: toLocalIso(start),
      end: toLocalIso(end),
      updatedAt: new Date().toISOString(),
    })
    setEventTitle('')
    setEventDesc('')
    onClose()
  }

  function createDay(target: WeekTarget, id: string, text: string, description: string) {
    const current = loadJson<Sphere[]>(KEYS.spheres, spheres)
    const updated = appendDayTaskToWeek(current, target, {id, text, description, date:period.day, done:false}, period)
    if (!updated) return false
    onSpheresChange(updated)
    onCreate({
      id: `cal-${id}`,
      kind: 'task',
      title: text,
      description: description || undefined,
      color: sphereColorFor(target.sphereId, sphereColors),
      status: 'not_started',
      start: toLocalIso(startBase),
      end: toLocalIso(makeEnd(startBase)),
      sphereId: target.sphereId,
      yearlyGoalId: target.yearlyGoalId,
      goalMonthKey: target.monthKey,
      monthlyGoalId: target.monthlyGoalId,
      weekId: target.weekId,
      dayTaskId: id,
      updatedAt: new Date().toISOString(),
    })
    onClose()
    return true
  }

  const switchKind = (next: CalendarEventKind) => {
    setKind(next)
    setSourceMonth('')
    setTaskPath([])
    setTaskError('')
    setQuery('')
    setEventTitle('')
    setEventDesc('')
  }

  return (
    <div
      className="cal-dialog"
      role="dialog"
      data-live-view={kind === 'task' ? true : undefined}
      data-lenis-prevent
      aria-modal
      aria-label="Создать событие"
      onKeyDown={e => {
        if (e.key === 'Escape') { e.stopPropagation(); onClose() }
        if (e.key !== 'Tab') return
        const focusable = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)',
        )).filter(el => el.getClientRects().length)
        const edge = e.shiftKey ? focusable[0] : focusable.at(-1)
        if (edge && document.activeElement === edge) {
          e.preventDefault()
          ;(e.shiftKey ? focusable.at(-1) : focusable[0])?.focus()
        }
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="cal-dialog__win" onMouseDown={(e) => e.stopPropagation()}>
        <header className="cal-dialog__head">
          <h3>Создать событие</h3>
          <button type="button" className="cal-dialog__x" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </header>

        <div className="cal-dialog__kinds">
          <button
            type="button"
            className={kind === 'task' ? 'is-on' : ''}
            onClick={() => switchKind('task')}
          >
            Задача
          </button>
          <button
            type="button"
            className={kind === 'habit' ? 'is-on' : ''}
            onClick={() => switchKind('habit')}
          >
            Привычка
          </button>
          <button
            type="button"
            className={kind === 'event' ? 'is-on' : ''}
            onClick={() => switchKind('event')}
          >
            Мероприятие
          </button>
        </div>

        {kind === 'task' && <div className="cal-dialog__period">
          <label>Месяц плана
            <select value={period.month} onChange={e => {
              const month = e.target.value
              setSourceMonth(month)
              setTaskPath(path => path.slice(0, month.slice(0, 4) === period.year ? 2 : 1))
              setTaskError('')
            }}>
              {monthChoices.map(([month, count]) => <option key={month} value={month}>
                {monthLabel.format(new Date(month + '-01T12:00:00'))} · {count}
              </option>)}
            </select>
          </label>
          <span>В расписание на {slotLabel.format(startBase)}</span>
        </div>}

        {kind !== 'event' && (
          <input
            className="cal-dialog__search"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setTaskError('') }}
            placeholder={
              kind === 'task'
                ? 'Поиск дневной задачи…'
                : 'Поиск привычки…'
            }
            autoFocus
          />
        )}

        {kind === 'task' && taskError && <p className="cal-dialog__empty" role="alert">{taskError}</p>}

        {kind === 'event' ? (
          <div className="cal-dialog__body">
            <div className="cal-dialog__add-day-form">
              <label className="cal-dialog__field">
                <span>Название</span>
                <input
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Название мероприятия"
                  autoFocus
                />
              </label>
              <label className="cal-dialog__field">
                <span>Описание</span>
                <textarea
                  value={eventDesc}
                  onChange={(e) => setEventDesc(e.target.value)}
                  placeholder="Кратко, о чём мероприятие…"
                  rows={4}
                />
              </label>
              <div className="cal-dialog__add-day-actions">
                <button
                  type="button"
                  className="cal__btn cal__btn--primary"
                  disabled={!eventTitle.trim()}
                  onClick={submitEvent}
                >
                  Создать
                </button>
              </div>
            </div>
          </div>
        ) : (
          kind === 'task' && !searchActive ? (
            <TaskCascade key={period.day + '/' + period.month} spheres={spheres} period={period} path={taskPath} onPathChange={path => { setTaskPath(path); setTaskError('') }} onPick={pickTask} onCreate={createDay}/>
          ) : (
            <ul className="cal-dialog__list">
              {kind === 'habit' &&
                (filteredHabits.length ? (
                  filteredHabits.map((h) => (
                    <li key={h.id}>
                      <button type="button" onClick={() => pickHabit(h)}>
                        {h.name}
                      </button>
                    </li>
                  ))
                ) : (
                  <li className="cal-dialog__empty">Нет привычек</li>
                ))}

              {kind === 'task' &&
                searchActive &&
                (filteredTasks.length ? (
                  filteredTasks.map((t) => (
                    <li key={t.key}>
                      <button type="button" onClick={() => pickTask(t)}>
                        {t.text}
                      </button>
                    </li>
                  ))
                ) : (
                  <li className="cal-dialog__empty">Ничего не найдено</li>
                ))}

            </ul>
          )
        )}
      </div>
    </div>
  )
}
