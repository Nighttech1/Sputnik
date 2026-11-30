import { useRef, useState, type KeyboardEvent } from 'react'
import type { Sphere } from '../../lib/types'
import { schedulingDays, schedulingGoals, schedulingWeeks, type DayTaskOption, type SchedulingPeriod, type WeekTarget } from './calendarUtils'
import './TaskCascade.css'

type Option = { key: string; label: string; detail?: string }

type Props = {
  spheres: Sphere[]
  period: SchedulingPeriod
  path: string[]
  onPathChange: (path: string[]) => void
  onPick: (task: DayTaskOption) => void
  onCreate: (target: WeekTarget, id: string, text: string, description: string) => boolean
}

const levels = ['sphere', 'yearly', 'monthly', 'week', 'day'] as const
const headings = ['Сферы', 'Годовые цели', 'Месячные цели', 'Недели', 'Дневные задачи']
const empty = ['Нет сфер', 'Нет годовых целей на выбранный год', 'Нет связанных целей на выбранный месяц', 'Нет недель для выбранной даты', 'Нет дневных задач для выбранной даты']

// The first four columns navigate; only a deliberate action in the last one writes.
export function TaskCascade({spheres, period, path, onPathChange, onPick, onCreate}: Props) {
  const [draft, setDraft] = useState<{id: string; target: WeekTarget; trail: string} | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const nav = useRef<HTMLDivElement>(null)
  const submitting = useRef(false)

  const sphere = spheres.find(s => s.id === path[0])
  const available = sphere ? schedulingGoals(sphere, period) : { annual: [], monthly: [] }
  const annuals = available.annual
  const annual = annuals.find(g => g.key === path[1])
  const monthly = available.monthly.filter(item => item.annualKey === annual?.key)
    .map(item => ({key:item.key, label:item.goal.text, detail:period.month, goal:item.goal}))
  const goal = monthly.find(g => g.key === path[2])
  const weeks = goal ? schedulingWeeks(goal.goal, period) : []
  const week = weeks.find(w => w.id === path[3])
  const days = week ? schedulingDays(week, period) : []

  const columns: Option[][] = [spheres.map(s => ({key:s.id, label:s.name}))]
  if (sphere) columns.push(annuals)
  if (annual) columns.push(monthly)
  if (goal) columns.push(weeks.map(w => ({key:w.id, label:w.label || 'Неделя'})))
  if (week) columns.push(days.map(d => ({key:d.id, label:d.text})))
  const last = columns.length - 1
  const trail = columns.slice(0,-1).map((items,i) => items.find(o => o.key === path[i])?.label).join(' › ')
  const target = sphere && annual && goal && week ? {
    sphereId:sphere.id, yearlyGoalId:goal.goal.yearlyGoalId ?? '', annualKey:annual.key,
    monthKey:period.month, monthlyGoalId:goal.goal.id, weekId:week.id,
  } : null

  function focusColumn(level: number, selected?: string) {
    requestAnimationFrame(() => {
      const items = nav.current?.querySelectorAll<HTMLButtonElement>(
        `[data-task-level="${levels[level]}"] button`)
      const active = Array.from(items ?? []).find(b => b.dataset.key === selected) ?? items?.[0]
      active?.focus()
    })
  }

  function browse(level: number, key: string, focusChild: boolean) {
    if (focusChild || path[level] !== key) onPathChange([...path.slice(0,level), key])
    if (focusChild) focusColumn(level+1)
  }

  function back(level: number) {
    if (level < 1) return
    onPathChange(path.slice(0,level-1))
    focusColumn(level-1,path[level-1])
  }

  function handleKeys(event: KeyboardEvent<HTMLButtonElement>, level: number, item?: Option) {
    const siblings = Array.from(event.currentTarget.closest('section')!.querySelectorAll('button'))
    const i = siblings.indexOf(event.currentTarget)
    switch (event.key) {
      case 'ArrowDown': siblings[(i + 1) % siblings.length]?.focus(); break
      case 'ArrowUp': siblings[(i + siblings.length - 1) % siblings.length]?.focus(); break
      case 'Home': siblings[0]?.focus(); break
      case 'End': siblings.at(-1)?.focus(); break
      case 'ArrowRight':
        if (!item || level === 4) return
        browse(level,item.key,true)
        break
      case 'ArrowLeft':
        if (!level) return
        back(level)
        break
      default: return
    }
    event.preventDefault()
  }

  if (draft) {
    return <form className="task-cascade__form cal-dialog__add-day-form" data-sync-editing="true" aria-label="Новая дневная задача"
      onSubmit={e => {
        e.preventDefault()
        if (!title.trim() || submitting.current) return
        submitting.current = true
        try {
          if (!onCreate(draft.target, draft.id, title.trim(), description.trim())) {
            setError('Эта неделя была изменена. Вернись и выбери неделю заново.')
          }
        } catch { setError('Не удалось сохранить задачу. Попробуй ещё раз.') }
        finally { submitting.current = false }
      }}>
      <div className="task-cascade__trail">{draft.trail}</div>
      <label className="cal-dialog__field"><span>Название</span>
        <input autoFocus value={title} onChange={e=>setTitle(e.target.value)} placeholder="Новая дневная задача" required/>
      </label>
      <label className="cal-dialog__field"><span>Описание</span>
        <textarea value={description} onChange={e=>setDescription(e.target.value)} rows={3}/>
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="cal-dialog__add-day-actions">
        <button type="button" className="cal__btn" onClick={() => { setDraft(null); focusColumn(last) }}>Отмена</button>
        <button type="submit" className="cal__btn cal__btn--primary" disabled={!title.trim()}>Создать</button>
      </div>
    </form>
  }

  return <div className="task-cascade" ref={nav}>
    {last > 0 && <div className="task-cascade__backbar">
      <button type="button" className="cal-dialog__back" aria-label="Назад" onClick={() => back(last)}>← Назад</button>
      <span>{trail}</span>
    </div>}
    <div className="task-cascade__columns">
      {columns.map((items, level) => <section key={levels[level] + (path[level-1] ?? '')}
        className="task-cascade__column" data-task-level={levels[level]} aria-label={headings[level]}>
        <h4>{headings[level]}</h4>
        <ul>{items.map(item => <li key={item.key}>
          <button type="button" className="task-cascade__option" data-key={item.key} aria-expanded={level < 4 ? path[level] === item.key : undefined}
            onPointerEnter={e => {
              if (e.pointerType === 'mouse' && level < 4 && window.matchMedia('(min-width: 820px)').matches) browse(level,item.key,false)
            }}
            onKeyDown={e => handleKeys(e,level,item)}
            onClick={() => {
              if (level < 4) return browse(level,item.key,true)
              const d = days.find(day => day.id === item.key)
              if (d && goal && target) onPick({...target, key:d.id, monthlyKey:goal.key, dayTaskId:d.id, text:d.text, description:d.description})
            }}>
            <span>{item.label}{item.detail && <small>{item.detail}</small>}</span>
            {level < 4 && <span className="task-cascade__arrow" aria-hidden>›</span>}
          </button>
        </li>)}</ul>
        {!items.length && <p className="task-cascade__empty">{empty[level]}</p>}
        {level === 4 && target && <button type="button" className="cal-dialog__add-day-btn"
          onKeyDown={e=>handleKeys(e,level)} onClick={() => {
            setTitle(''); setDescription(''); setError('')
            setDraft({id:crypto.randomUUID(), target, trail})
          }}>Создать новую</button>}
      </section>)}
    </div>
  </div>
}
