import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import {
  KEYS,
  calcBestStreak,
  calcStreak,
  dateKey,
  loadJson,
  saveJson,
  type Habit,
} from '../../lib/store'
import { createLenis, destroyLenis, prefersReducedMotion } from '../../lib/motion'
import { attachSmoothHPan } from '../../lib/smooth-hpan'
import {
  AgentPlanJournal,
  parsePlan,
  serializePlan,
  type PlanSection,
} from './AgentPlanJournal'
import { HabitCharts, monthCompletionPct } from './HabitCharts'
import './BiometricsPage.css'

function seedHabits(): Habit[] {
  return [
    { id: 'h1', name: 'Sleep 7h+', completedDays: {}, bestStreak: 0, journal: '', archive: {} },
    { id: 'h2', name: 'Protein target', completedDays: {}, bestStreak: 0, journal: '', archive: {} },
    { id: 'h3', name: 'Walk 8k steps', completedDays: {}, bestStreak: 0, journal: '', archive: {} },
    { id: 'h4', name: 'Cold shower', completedDays: {}, bestStreak: 0, journal: '', archive: {} },
    { id: 'h5', name: 'Read 20m', completedDays: {}, bestStreak: 0, journal: '', archive: {} },
  ]
}

function MonthCalendar({
  habit,
  onToggle,
}: {
  habit: Habit
  onToggle: (key: string) => void
}) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const firstDow = new Date(y, m, 1).getDay()
  const days = new Date(y, m + 1, 0).getDate()
  const blanks = (firstDow + 6) % 7 // Mon-start
  const cells: Array<number | null> = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ]
  const trail = (7 - (cells.length % 7)) % 7
  if (trail) cells.push(...Array.from({ length: trail }, () => null))

  return (
    <div className="habit-cal" key={`${y}-${m}`}>
      <div className="habit-cal__week">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="habit-cal__grid">
        {cells.map((d, i) => {
          if (d == null) return <span key={`b-${i}`} className="habit-cal__blank" aria-hidden />
          const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
          const on = !!habit.completedDays[key]
          const isToday = key === dateKey()
          return (
            <button
              key={key}
              type="button"
              className={`habit-cal__day${on ? ' is-on' : ''}${isToday ? ' is-today' : ''}`}
              onClick={() => onToggle(key)}
            >
              {d}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function HabitNameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      className="habit-card__name-input"
      value={value}
      rows={1}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Название привычки"
    />
  )
}

function glowStyle(pct: number): CSSProperties {
  if (pct <= 0) return {}
  const t = Math.min(1, pct / 100)
  const a = 0.28 + t * 0.62
  const blur = 14 + t * 36
  return {
    boxShadow: `0 0 ${blur}px rgba(0, 255, 136, ${a}), 0 0 ${blur * 1.8}px rgba(0, 255, 136, ${a * 0.5}), inset 0 0 ${14 + t * 24}px rgba(0, 255, 136, ${0.06 + t * 0.16})`,
    borderColor: `rgba(0, 255, 136, ${0.35 + t * 0.55})`,
  }
}

export function BiometricsPage() {
  const [habits, setHabits] = useState<Habit[]>(() => loadJson(KEYS.habits, seedHabits()))
  useEffect(() => {
    const refresh = () => {
      setHabits(loadJson(KEYS.habits, []))
    }
    window.addEventListener('sputnik-remote-applied', refresh)
    return () => window.removeEventListener('sputnik-remote-applied', refresh)
  }, [])
  const [search, setSearch] = useState('')
  const [journalId, setJournalId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const scrollerRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const panRef = useRef<ReturnType<typeof attachSmoothHPan> | null>(null)
  const pendingPanEnd = useRef(false)

  const [deleteId, setDeleteId] = useState<string | null>(null)

  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  const today = dateKey()

  const persist = (next: Habit[]) => {
    setHabits(next)
    saveJson(KEYS.habits, next)
  }

  const renameHabit = (id: string, name: string) => {
    persist(habits.map((h) => (h.id === id ? { ...h, name } : h)))
  }

  const deleteHabit = (id: string) => {
    persist(habits.filter((h) => h.id !== id))
    if (journalId === id) setJournalId(null)
    setDeleteId(null)
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return habits
    return habits.filter((h) => h.name.toLowerCase().includes(q))
  }, [habits, search])

  useEffect(() => {
    if (prefersReducedMotion()) return
    const lenis = createLenis()
    return () => destroyLenis(lenis)
  }, [])

  useEffect(() => {
    const el = scrollerRef.current
    const track = trackRef.current
    if (!el || !track) return

    let handle: ReturnType<typeof attachSmoothHPan> | null = null
    const mq = window.matchMedia('(max-width: 767px)')

    const sync = () => {
      handle?.destroy()
      handle = null
      panRef.current = null
      if (mq.matches) return
      handle = attachSmoothHPan(el, track, { ease: 0.2 })
      panRef.current = handle
    }

    sync()
    mq.addEventListener('change', sync)
    return () => {
      mq.removeEventListener('change', sync)
      handle?.destroy()
      panRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!pendingPanEnd.current) return
    pendingPanEnd.current = false
    requestAnimationFrame(() => {
      requestAnimationFrame(() => panRef.current?.panToEnd(true))
    })
  }, [habits.length, filtered.length])

  const toggleDay = (id: string, key: string) => {
    persist(
      habits.map((h) => {
        if (h.id !== id) return h
        const completedDays = { ...h.completedDays, [key]: !h.completedDays[key] }
        const bestStreak = Math.max(h.bestStreak, calcBestStreak(completedDays))
        return { ...h, completedDays, bestStreak }
      }),
    )
  }

  const markToday = (id: string) => {
    const h = habits.find((x) => x.id === id)
    if (!h) return
    if (h.completedDays[today]) return
    toggleDay(id, today)
  }

  const addHabit = () => {
    const name = newName.trim()
    if (!name) return
    pendingPanEnd.current = true
    persist([
      ...habits,
      { id: `h-${Date.now()}`, name, completedDays: {}, bestStreak: 0, journal: '', archive: {} },
    ])
    setNewName('')
    setAddOpen(false)
  }

  const journalHabit = habits.find((h) => h.id === journalId)
  const journalSections = journalHabit ? parsePlan(journalHabit.journal) : []

  const setJournalSections = (sections: PlanSection[]) => {
    if (!journalId) return
    persist(
      habits.map((h) =>
        h.id === journalId ? { ...h, journal: serializePlan(sections) } : h,
      ),
    )
  }

  return (
    <div className="bio">
      <header className="page-head bio__head">
        <div>
          <h1>Habit Tracker</h1>
        </div>
        <div className="bio__tools">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск…"
            aria-label="Search habits"
          />
          <button type="button" className="hud-btn" onClick={() => setAddOpen(true)}>
            + Привычка
          </button>
        </div>
      </header>

      <div className="bio__scroller" ref={scrollerRef} data-lenis-prevent>
        <div className="bio__track" ref={trackRef}>
          {filtered.map((h) => {
            const pct = monthCompletionPct(h, y, m)
            const streak = calcStreak(h.completedDays)
            return (
              <article
                key={h.id}
                className={`habit-card${pct > 0 ? ' has-glow' : ''}`}
                style={glowStyle(pct)}
                data-month-pct={pct}
              >
                <header className="habit-card__head">
                  <div className="habit-card__plan">
                    <div className="habit-card__name-row">
                      <HabitNameField value={h.name} onChange={(name) => renameHabit(h.id, name)} />
                    </div>
                    <span className="habit-card__meta">
                      STREAK {streak} · BEST {h.bestStreak}
                    </span>
                    <div className="habit-card__bar-row">
                      <div className="habit-card__bar" aria-hidden>
                        <div className="habit-card__bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="habit-card__pct">{pct}%</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="habit-card__journal-btn"
                    onClick={() => setJournalId(h.id)}
                    aria-label="Журнал"
                    title="Журнал"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d="M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2V4z" />
                      <path d="M8 4v16" />
                      <path d="M12 8h4M12 12h4M12 16h3" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="habit-card__del"
                    onClick={() => setDeleteId(h.id)}
                    aria-label="Удалить привычку"
                    title="Удалить"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d="M4 7h16" />
                      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                      <path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13" />
                      <path d="M10 11v7M14 11v7" />
                    </svg>
                  </button>
                </header>
                <div className="habit-card__body">
                  <MonthCalendar habit={h} onToggle={(k) => toggleDay(h.id, k)} />
                </div>
                <footer className="habit-card__foot">
                  <button
                    type="button"
                    className={`hud-btn${h.completedDays[today] ? ' is-done' : ''}`}
                    onClick={() => markToday(h.id)}
                  >
                    {h.completedDays[today] ? 'Сегодня ✓' : 'Отметить сегодня'}
                  </button>
                  <HabitCharts habit={h} />
                </footer>
              </article>
            )
          })}
        </div>
      </div>

      {addOpen && (
        <div
          className="bio-modal"
          role="dialog"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAddOpen(false)
          }}
        >
          <div className="bio-modal__win" onMouseDown={(e) => e.stopPropagation()}>
            <h3>Новая привычка</h3>
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addHabit()}
            />
            <div className="bio-modal__actions">
              <button type="button" onClick={() => setAddOpen(false)}>
                Отмена
              </button>
              <button type="button" className="hud-btn" onClick={addHabit}>
                Добавить
              </button>
            </div>
          </div>
        </div>
      )}

      <AgentPlanJournal
        open={Boolean(journalHabit)}
        habitName={journalHabit?.name ?? ''}
        sections={journalSections}
        onChange={setJournalSections}
        onClose={() => setJournalId(null)}
      />

      <ConfirmModal
        open={Boolean(deleteId)}
        title="Удалить привычку?"
        message="Все отметки и журнал этой привычки будут удалены с устройства."
        danger
        confirmLabel="Удалить"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => deleteId && deleteHabit(deleteId)}
      />
    </div>
  )
}
