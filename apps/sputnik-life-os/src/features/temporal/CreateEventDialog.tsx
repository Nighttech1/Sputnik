import { useEffect, useMemo, useState } from 'react'
import {
  type CalendarEvent,
  type CalendarEventKind,
  type Habit,
} from '../../lib/store'
import {
  monthKey,
  type Goal,
  type Sphere,
  type WeekBlock,
  type YearlyGoalItem,
} from '../../lib/types'
import {
  appendDayTaskToWeek,
  collectDayTasks,
  sphereColorFor,
  toLocalIso,
} from './calendarUtils'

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

type CascadeStep = 'sphere' | 'yearly' | 'monthly' | 'week' | 'day'

type CascadeSel = {
  sphereId: string | null
  yearlyGoalId: string | null
  yearlyText: string | null
  monthlyGoalId: string | null
  monthlyText: string | null
  monthKeyLabel: string | null
  weekId: string | null
  weekLabel: string | null
}

const EMPTY_SEL: CascadeSel = {
  sphereId: null,
  yearlyGoalId: null,
  yearlyText: null,
  monthlyGoalId: null,
  monthlyText: null,
  monthKeyLabel: null,
  weekId: null,
  weekLabel: null,
}

function initialSphereId(spheres: Sphere[]): string | null {
  if (spheres.length === 1) return spheres[0]!.id
  return null
}

function yearlyListForSphere(sphere: Sphere, year: number): YearlyGoalItem[] {
  const forYear = sphere.yearlyGoalsArray[String(year)] ?? []
  if (forYear.length) return forYear
  const all: YearlyGoalItem[] = []
  for (const list of Object.values(sphere.yearlyGoalsArray ?? {})) {
    for (const y of list ?? []) all.push(y)
  }
  return all
}

type MonthlyOption = {
  goal: Goal
  monthKey: string
}

function monthlyOptionsForYearly(
  sphere: Sphere,
  yearlyGoalId: string,
  preferMk: string,
): MonthlyOption[] {
  const linked: MonthlyOption[] = []
  for (const [mk, month] of Object.entries(sphere.months ?? {})) {
    for (const g of month.goals ?? []) {
      if (g.yearlyGoalId === yearlyGoalId) linked.push({ goal: g, monthKey: mk })
    }
  }
  const preferred = linked.filter((o) => o.monthKey === preferMk)
  if (preferred.length) return preferred
  return linked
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
  const [sel, setSel] = useState<CascadeSel>(EMPTY_SEL)
  const [newDayName, setNewDayName] = useState('')
  const [newDayDesc, setNewDayDesc] = useState('')
  const [addDayOpen, setAddDayOpen] = useState(false)
  const [eventTitle, setEventTitle] = useState('')
  const [eventDesc, setEventDesc] = useState('')

  const now = useMemo(() => new Date(), [open])
  const currentYear = now.getFullYear()
  const preferMk = monthKey(currentYear, now.getMonth() + 1)

  useEffect(() => {
    if (!open) return
    setKind(defaultKind)
    setQuery('')
    setSel({ ...EMPTY_SEL, sphereId: initialSphereId(spheres) })
    setNewDayName('')
    setNewDayDesc('')
    setAddDayOpen(false)
    setEventTitle('')
    setEventDesc('')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- spheres snapshot at open
  }, [open, defaultKind])

  const tasks = useMemo(() => collectDayTasks(spheres), [spheres])

  const searchActive = query.trim().length > 0

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return tasks.filter((t) => t.text.toLowerCase().includes(q)).slice(0, 40)
  }, [tasks, query])

  const filteredHabits = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = habits.filter((h) => h.name?.trim())
    if (!q) return list.slice(0, 40)
    return list.filter((h) => h.name.toLowerCase().includes(q)).slice(0, 40)
  }, [habits, query])

  const sphere = useMemo(
    () => spheres.find((s) => s.id === sel.sphereId) ?? null,
    [spheres, sel.sphereId],
  )

  const step: CascadeStep = useMemo(() => {
    if (!sel.sphereId) return 'sphere'
    if (!sel.yearlyGoalId) return 'yearly'
    if (!sel.monthlyGoalId) return 'monthly'
    if (!sel.weekId) return 'week'
    return 'day'
  }, [sel])

  const yearlies = useMemo(
    () => (sphere ? yearlyListForSphere(sphere, currentYear) : []),
    [sphere, currentYear],
  )

  const monthlies = useMemo(
    () =>
      sphere && sel.yearlyGoalId
        ? monthlyOptionsForYearly(sphere, sel.yearlyGoalId, preferMk)
        : [],
    [sphere, sel.yearlyGoalId, preferMk],
  )

  const weeks: WeekBlock[] = useMemo(() => {
    if (!sphere || !sel.monthlyGoalId) return []
    for (const month of Object.values(sphere.months ?? {})) {
      const g = (month.goals ?? []).find((x) => x.id === sel.monthlyGoalId)
      if (g) return g.weeks ?? []
    }
    return []
  }, [sphere, sel.monthlyGoalId])

  const days = useMemo(() => {
    const w = weeks.find((x) => x.id === sel.weekId)
    return (w?.days ?? []).filter((d) => d.text?.trim())
  }, [weeks, sel.weekId])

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
    const start = startBase
    const end = makeEnd(start)
    const color = sphereColorFor(t.sphereId, sphereColors)
    onCreate({
      id: `cal-${Date.now()}-${t.dayTaskId}`,
      kind: 'task',
      title: t.text,
      description: t.description,
      color,
      status: 'not_started',
      start: toLocalIso(start),
      end: toLocalIso(end),
      sphereId: t.sphereId,
      yearlyGoalId: t.yearlyGoalId,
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

  const pickDayFromCascade = (dayId: string, text: string, description?: string) => {
    if (!sel.sphereId || !sel.yearlyGoalId || !sel.monthlyGoalId || !sel.weekId) return
    pickTask({
      key: `${sel.sphereId}:${sel.monthlyGoalId}:${sel.weekId}:${dayId}`,
      text,
      description,
      sphereId: sel.sphereId,
      yearlyGoalId: sel.yearlyGoalId,
      monthlyGoalId: sel.monthlyGoalId,
      weekId: sel.weekId,
      dayTaskId: dayId,
    })
  }

  const submitNewDayTask = () => {
    const text = newDayName.trim()
    if (!text) return
    if (!sel.sphereId || !sel.yearlyGoalId || !sel.monthlyGoalId || !sel.weekId) return
    const result = appendDayTaskToWeek(spheres, {
      sphereId: sel.sphereId,
      monthlyGoalId: sel.monthlyGoalId,
      weekId: sel.weekId,
      text,
      description: newDayDesc,
    })
    if (!result) return
    onSpheresChange(result.spheres)
    const color = sphereColorFor(sel.sphereId, sphereColors)
    const start = startBase
    const end = makeEnd(start)
    onCreate({
      id: `cal-${Date.now()}-${result.dayTaskId}`,
      kind: 'task',
      title: text,
      description: newDayDesc.trim() || undefined,
      color,
      status: 'not_started',
      start: toLocalIso(start),
      end: toLocalIso(end),
      sphereId: sel.sphereId,
      yearlyGoalId: sel.yearlyGoalId,
      monthlyGoalId: sel.monthlyGoalId,
      weekId: sel.weekId,
      dayTaskId: result.dayTaskId,
      updatedAt: new Date().toISOString(),
    })
    setNewDayName('')
    setNewDayDesc('')
    setAddDayOpen(false)
    onClose()
  }

  const switchKind = (next: CalendarEventKind) => {
    setKind(next)
    setQuery('')
    setSel({ ...EMPTY_SEL, sphereId: initialSphereId(spheres) })
    setAddDayOpen(false)
    setEventTitle('')
    setEventDesc('')
  }

  const goBack = () => {
    setQuery('')
    setAddDayOpen(false)
    if (step === 'day') {
      setSel((s) => ({ ...s, weekId: null, weekLabel: null }))
      return
    }
    if (step === 'week') {
      setSel((s) => ({
        ...s,
        monthlyGoalId: null,
        monthlyText: null,
        monthKeyLabel: null,
        weekId: null,
        weekLabel: null,
      }))
      return
    }
    if (step === 'monthly') {
      setSel((s) => ({
        ...s,
        yearlyGoalId: null,
        yearlyText: null,
        monthlyGoalId: null,
        monthlyText: null,
        monthKeyLabel: null,
      }))
      return
    }
    if (step === 'yearly') {
      if (spheres.length <= 1) return
      setSel(EMPTY_SEL)
    }
  }

  const jumpToCrumb = (target: CascadeStep) => {
    setQuery('')
    setAddDayOpen(false)
    if (target === 'sphere') {
      setSel(EMPTY_SEL)
      return
    }
    if (target === 'yearly') {
      setSel((s) => ({
        ...EMPTY_SEL,
        sphereId: s.sphereId,
      }))
      return
    }
    if (target === 'monthly') {
      setSel((s) => ({
        ...EMPTY_SEL,
        sphereId: s.sphereId,
        yearlyGoalId: s.yearlyGoalId,
        yearlyText: s.yearlyText,
      }))
      return
    }
    if (target === 'week') {
      setSel((s) => ({
        ...s,
        weekId: null,
        weekLabel: null,
      }))
    }
  }

  const canGoBack =
    kind === 'task' &&
    !searchActive &&
    (step === 'day' ||
      step === 'week' ||
      step === 'monthly' ||
      (step === 'yearly' && spheres.length > 1))

  const stepTitleRu: Record<CascadeStep, string> = {
    sphere: 'Выберите сферу',
    yearly: 'Выберите годовую цель',
    monthly: 'Выберите месячную цель',
    week: 'Выберите неделю',
    day: 'Выберите дневную задачу',
  }

  const crumbs: Array<{ key: CascadeStep; label: string }> = []
  if (kind === 'task' && !searchActive) {
    if (sel.sphereId) {
      const name = spheres.find((s) => s.id === sel.sphereId)?.name ?? 'Сфера'
      crumbs.push({ key: 'sphere', label: name })
    }
    if (sel.yearlyText) crumbs.push({ key: 'yearly', label: sel.yearlyText })
    if (sel.monthlyText) {
      const mk = sel.monthKeyLabel ? ` (${sel.monthKeyLabel})` : ''
      crumbs.push({ key: 'monthly', label: `${sel.monthlyText}${mk}` })
    }
    if (sel.weekLabel) crumbs.push({ key: 'week', label: sel.weekLabel })
  }

  const renderCascadeList = () => {
    if (step === 'sphere') {
      if (!spheres.length) {
        return <li className="cal-dialog__empty">Нет сфер в Objectives</li>
      }
      return spheres.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            onClick={() => setSel({ ...EMPTY_SEL, sphereId: s.id })}
          >
            {s.name}
          </button>
        </li>
      ))
    }

    if (step === 'yearly') {
      if (!yearlies.length) {
        return (
          <li className="cal-dialog__empty">
            Нет годовых целей за {currentYear} год (и в других годах тоже пусто)
          </li>
        )
      }
      return yearlies.map((y) => (
        <li key={y.id}>
          <button
            type="button"
            onClick={() =>
              setSel((s) => ({
                ...s,
                yearlyGoalId: y.id,
                yearlyText: y.text,
                monthlyGoalId: null,
                monthlyText: null,
                monthKeyLabel: null,
                weekId: null,
                weekLabel: null,
              }))
            }
          >
            {y.text}
          </button>
        </li>
      ))
    }

    if (step === 'monthly') {
      if (!monthlies.length) {
        return (
          <li className="cal-dialog__empty">
            Нет месячных целей, связанных с этой годовой
          </li>
        )
      }
      return monthlies.map(({ goal, monthKey: mk }) => (
        <li key={`${mk}:${goal.id}`}>
          <button
            type="button"
            onClick={() =>
              setSel((s) => ({
                ...s,
                monthlyGoalId: goal.id,
                monthlyText: goal.text,
                monthKeyLabel: mk,
                weekId: null,
                weekLabel: null,
              }))
            }
          >
            <span className="cal-dialog__item-main">{goal.text}</span>
            <span className="cal-dialog__item-meta">{mk}</span>
          </button>
        </li>
      ))
    }

    if (step === 'week') {
      if (!weeks.length) {
        return <li className="cal-dialog__empty">Нет недель в этой месячной цели</li>
      }
      return weeks.map((w) => (
        <li key={w.id}>
          <button
            type="button"
            onClick={() =>
              setSel((s) => ({
                ...s,
                weekId: w.id,
                weekLabel: w.label || 'Неделя',
              }))
            }
          >
            {w.label || 'Неделя'}
          </button>
        </li>
      ))
    }

    // day
    if (!days.length && !addDayOpen) {
      return <li className="cal-dialog__empty">Нет дневных задач в этой неделе</li>
    }
    return days.map((d) => (
      <li key={d.id}>
        <button type="button" onClick={() => pickDayFromCascade(d.id, d.text, d.description)}>
          {d.text}
        </button>
      </li>
    ))
  }

  const showAddDay = kind === 'task' && !searchActive && step === 'day' && !!sel.weekId

  return (
    <div
      className="cal-dialog"
      role="dialog"
      aria-modal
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

        {kind === 'task' && crumbs.length > 0 && (
          <nav className="cal-dialog__crumbs" aria-label="Путь выбора">
            {crumbs.map((c, i) => (
              <span key={c.key} className="cal-dialog__crumb">
                {i > 0 && <span className="cal-dialog__crumb-sep">›</span>}
                <button type="button" onClick={() => jumpToCrumb(c.key)} title="Вернуться к шагу">
                  {c.label}
                </button>
              </span>
            ))}
          </nav>
        )}

        {kind === 'task' && !searchActive && (
          <div className="cal-dialog__stepbar">
            {canGoBack && (
              <button type="button" className="cal-dialog__back" onClick={goBack}>
                ← Назад
              </button>
            )}
            <span className="cal-dialog__step-title">{stepTitleRu[step]}</span>
          </div>
        )}

        {kind !== 'event' && (
          <input
            className="cal-dialog__search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              kind === 'task'
                ? 'Поиск дневной задачи…'
                : 'Поиск привычки…'
            }
            autoFocus
          />
        )}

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
          <>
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

              {kind === 'task' && !searchActive && renderCascadeList()}
            </ul>

            {showAddDay && (
              <div className="cal-dialog__add-day">
                {!addDayOpen ? (
                  <button
                    type="button"
                    className="cal-dialog__add-day-btn"
                    onClick={() => setAddDayOpen(true)}
                  >
                    + Добавить дневную задачу
                  </button>
                ) : (
                  <div className="cal-dialog__add-day-form">
                    <label className="cal-dialog__field">
                      <span>Название</span>
                      <input
                        value={newDayName}
                        onChange={(e) => setNewDayName(e.target.value)}
                        placeholder="Новая дневная задача"
                      />
                    </label>
                    <label className="cal-dialog__field">
                      <span>Описание</span>
                      <textarea
                        value={newDayDesc}
                        onChange={(e) => setNewDayDesc(e.target.value)}
                        placeholder="Кратко, что сделать…"
                        rows={3}
                      />
                    </label>
                    <div className="cal-dialog__add-day-actions">
                      <button type="button" className="cal__btn" onClick={() => setAddDayOpen(false)}>
                        Отмена
                      </button>
                      <button
                        type="button"
                        className="cal__btn cal__btn--primary"
                        disabled={!newDayName.trim()}
                        onClick={submitNewDayTask}
                      >
                        Создать
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
