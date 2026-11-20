import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import type { HabitChartSnapshot } from '../../lib/store'
import { formatMonthKeyRu } from '../temporal/calendarUtils'
import { loadHabitChartSnapshots } from './HabitCharts'
import './AgentPlanJournal.css'

export type PlanSection = {
  id: string
  title: string
  subtitle?: string
  body: string
  collapsed?: boolean
}

type Props = {
  open: boolean
  habitName: string
  sections: PlanSection[]
  onChange: (sections: PlanSection[]) => void
  onClose: () => void
}

function SnapshotBars({ snap }: { snap: HabitChartSnapshot }) {
  const max = Math.max(1, ...snap.series.map((s) => s.value), 0)
  return (
    <div className="plan-archive__habit">
      <div className="plan-archive__habit-name">{snap.habitName}</div>
      <div className="plan-archive__bars" role="img" aria-label={`График ${snap.habitName}`}>
        {snap.series.map((pt) => {
          const pct = Math.min(100, (pt.value / max) * 100)
          return (
            <div
              key={pt.label}
              className="plan-archive__bar-col"
              title={`${pt.label}: ${pt.value} дн.`}
            >
              <div className="plan-archive__bar-track">
                <div className="plan-archive__bar-fill" style={{ height: `${pct}%` }} />
              </div>
              <span className="plan-archive__bar-val">{pt.value}</span>
              <span className="plan-archive__bar-lbl">{pt.label}</span>
            </div>
          )
        })}
      </div>
      <div className="plan-archive__habit-meta">
        снимок{' '}
        {new Date(snap.capturedAt).toLocaleString('ru-RU', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </div>
    </div>
  )
}

function HabitChartArchiveModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [snapshots, setSnapshots] = useState<HabitChartSnapshot[]>([])
  const [archiveMonth, setArchiveMonth] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const snaps = loadHabitChartSnapshots()
    setSnapshots(snaps)
    const keys = [...new Set(snaps.map((s) => s.monthKey))].sort((a, b) =>
      b.localeCompare(a),
    )
    setArchiveMonth(keys[0] ?? null)
  }, [open])

  const monthKeys = useMemo(
    () =>
      [...new Set(snapshots.map((s) => s.monthKey))].sort((a, b) => b.localeCompare(a)),
    [snapshots],
  )

  const monthSnaps = useMemo(
    () =>
      archiveMonth
        ? snapshots
            .filter((s) => s.monthKey === archiveMonth)
            .sort((a, b) => a.habitName.localeCompare(b.habitName, 'ru'))
        : [],
    [archiveMonth, snapshots],
  )

  if (!open) return null

  return createPortal(
    <div
      className="plan-archive"
      role="dialog"
      aria-modal
      aria-label="Архив графиков привычек"
      onMouseDown={onClose}
    >
      <div className="plan-archive__win" onMouseDown={(e) => e.stopPropagation()}>
        <header className="plan-archive__head">
          <h3>Архив графиков</h3>
          <button type="button" className="plan-archive__x" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </header>

        <div className="plan-archive__body">
          {monthKeys.length === 0 ? (
            <p className="plan-archive__empty">Снимков пока нет</p>
          ) : (
            <>
              <ul className="plan-archive__months">
                {monthKeys.map((mk) => (
                  <li key={mk}>
                    <button
                      type="button"
                      className={`plan-archive__month-btn${
                        archiveMonth === mk ? ' is-on' : ''
                      }`}
                      onClick={() => setArchiveMonth(mk)}
                    >
                      {formatMonthKeyRu(mk)}
                    </button>
                  </li>
                ))}
              </ul>

              {archiveMonth ? (
                <>
                  <div className="plan-archive__label">{formatMonthKeyRu(archiveMonth)}</div>
                  {monthSnaps.length === 0 ? (
                    <p className="plan-archive__hint">Нет снимков за этот месяц</p>
                  ) : (
                    <div className="plan-archive__charts">
                      {monthSnaps.map((snap) => (
                        <SnapshotBars key={`${snap.monthKey}-${snap.habitId}`} snap={snap} />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="plan-archive__hint">Выберите месяц</p>
              )}
            </>
          )}
        </div>

        <div className="plan-archive__foot">
          <button type="button" className="plan-archive__close" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function AgentPlanJournal({ open, habitName, sections, onChange, onClose }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const m: Record<string, boolean> = {}
    for (const s of sections) m[s.id] = !s.collapsed
    return m
  })
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [archiveOpen, setArchiveOpen] = useState(false)

  if (!open) return null

  const toggle = (id: string) => setExpanded((e) => ({ ...e, [id]: !e[id] }))

  const update = (id: string, patch: Partial<PlanSection>) => {
    onChange(sections.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  const addSection = () => {
    const id = `s-${Date.now()}`
    onChange([
      ...sections,
      { id, title: 'Новый заголовок', subtitle: 'Подзаголовок', body: '', collapsed: false },
    ])
    setExpanded((e) => ({ ...e, [id]: true }))
  }

  const remove = (id: string) => {
    setPendingDelete(id)
  }

  return createPortal(
    <>
      <div
        className="plan-fs"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <header className="plan-fs__top" onMouseDown={(e) => e.stopPropagation()}>
          <div>
            <div className="plan-fs__label">HABIT JOURNAL · AGENT PLAN</div>
            <h2>{habitName}</h2>
          </div>
          <div className="plan-fs__actions">
            <button type="button" className="hud-btn" onClick={() => setArchiveOpen(true)}>
              Архив
            </button>
            <button type="button" className="hud-btn" onClick={addSection}>
              + Секция
            </button>
            <button type="button" className="plan-fs__x" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
        </header>

        <ul className="plan-fs__list" onMouseDown={(e) => e.stopPropagation()}>
          {sections.map((s) => {
            const openS = expanded[s.id] ?? true
            return (
              <li key={s.id} className="plan-item">
                <div className="plan-item__row">
                  <button type="button" className="plan-item__toggle" onClick={() => toggle(s.id)}>
                    {openS ? '▾' : '▸'}
                  </button>
                  <input
                    className="plan-item__title"
                    value={s.title}
                    onChange={(e) => update(s.id, { title: e.target.value })}
                  />
                  <button type="button" className="plan-item__hide" onClick={() => toggle(s.id)}>
                    {openS ? 'Скрыть' : 'Показать'}
                  </button>
                  <button type="button" className="plan-item__del" onClick={() => remove(s.id)}>
                    ×
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {openS && (
                    <motion.div
                      className="plan-item__body"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.2, 0.65, 0.3, 0.9] }}
                    >
                      <input
                        className="plan-item__sub"
                        value={s.subtitle ?? ''}
                        placeholder="Подзаголовок"
                        onChange={(e) => update(s.id, { subtitle: e.target.value })}
                      />
                      <textarea
                        rows={4}
                        value={s.body}
                        placeholder="Запись журнала…"
                        onChange={(e) => update(s.id, { body: e.target.value })}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            )
          })}
        </ul>
      </div>
      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Удалить секцию?"
        message="Секция журнала будет удалена."
        danger
        confirmLabel="Удалить"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) onChange(sections.filter((s) => s.id !== pendingDelete))
          setPendingDelete(null)
        }}
      />
      <HabitChartArchiveModal open={archiveOpen} onClose={() => setArchiveOpen(false)} />
    </>,
    document.body,
  )
}

export function parsePlan(raw: string): PlanSection[] {
  try {
    const j = JSON.parse(raw) as { sections?: PlanSection[] }
    if (j?.sections?.length) return j.sections
  } catch {
    /* plain text */
  }
  if (!raw.trim()) {
    return [
      {
        id: 's1',
        title: 'Сегодня',
        subtitle: 'Заметки',
        body: '',
      },
    ]
  }
  return [{ id: 's1', title: 'Журнал', subtitle: '', body: raw }]
}

export function serializePlan(sections: PlanSection[]): string {
  return JSON.stringify({ sections })
}
