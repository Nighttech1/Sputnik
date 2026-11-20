import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ConfirmModal } from '../../components/ui/ConfirmModal'
import { HudSwitcher } from '../../components/ui/HudSwitcher'
import { DEMO_SPHERE } from '../../lib/mock-data'
import { animateBoardEnter, createLenis, destroyLenis } from '../../lib/motion'
import { normalizeSphere } from '../../lib/normalize'
import { attachSmoothHPan } from '../../lib/smooth-hpan'
import { KEYS, loadJson, saveJson } from '../../lib/store'
import { copyGoalAndShiftSubsequent, shiftAllGoalsInYear } from '../../lib/month-shift'
import type { Goal, Sphere, YearlyGoalItem } from '../../lib/types'
import { MONTH_NAMES, monthKey, rolledProgress, yearlyProgressFromMonths } from '../../lib/types'
import { EvolutionTree } from './EvolutionTree'
import { GoalColumn } from './GoalColumn'
import { LogsWorkspace } from './LogsWorkspace'
import { SphereHudIcon } from './SphereHudIcon'
import { StatsRail } from './StatsRail'
import './SphereBoard.css'

type Props = {
  open: boolean
  onClose: () => void
  initial?: Sphere
  onSphereChange?: (sphere: Sphere) => void
}

function pickInitialYear(sphere: Sphere): number {
  const years = Object.keys(sphere.yearlyGoalsArray)
    .map(Number)
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => b - a)
  if (years.includes(new Date().getFullYear())) return new Date().getFullYear()
  return years[0] ?? new Date().getFullYear()
}

function pickInitialMonth(sphere: Sphere, year: number): number {
  const now = new Date()
  const prefer = year === now.getFullYear() ? now.getMonth() + 1 : 1
  const key = monthKey(year, prefer)
  if (sphere.months[key]?.goals?.length) return prefer
  for (let m = 12; m >= 1; m--) {
    const k = monthKey(year, m)
    if (sphere.months[k]?.goals?.length) return m
  }
  return prefer
}

function syncAllYearlyProgress(sphere: Sphere, year: number): Sphere {
  const list = sphere.yearlyGoalsArray[String(year)] ?? []
  if (!list.length) return sphere
  const nextList = list.map((yg) => ({
    ...yg,
    progress: yearlyProgressFromMonths(sphere, year, yg.id),
  }))
  return {
    ...sphere,
    yearlyGoalsArray: {
      ...sphere.yearlyGoalsArray,
      [String(year)]: nextList,
    },
  }
}

export function SphereBoard({ open, onClose, initial = DEMO_SPHERE, onSphereChange }: Props) {
  const [sphere, setSphere] = useState<Sphere>(() => normalizeSphere(initial))
  const [year, setYear] = useState(() => pickInitialYear(normalizeSphere(initial)))
  const [month, setMonth] = useState(() => {
    const s = normalizeSphere(initial)
    return pickInitialMonth(s, pickInitialYear(s))
  })
  const [yearlyId, setYearlyId] = useState<string | null>(null)
  const [logsGoalId, setLogsGoalId] = useState<string | null>(null)
  const [confirmYearlyDel, setConfirmYearlyDel] = useState(false)
  const [confirmMonthlyDel, setConfirmMonthlyDel] = useState<string | null>(null)
  const [confirmWeekDel, setConfirmWeekDel] = useState<{ goalId: string; weekId: string } | null>(
    null,
  )
  const [confirmShiftAll, setConfirmShiftAll] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const colsRef = useRef<HTMLDivElement>(null)
  const colsTrackRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const panRef = useRef<ReturnType<typeof attachSmoothHPan> | null>(null)

  const commitSphere = (next: Sphere, syncYears?: number[]) => {
    const years = syncYears?.length ? syncYears : [year]
    let withYearly = next
    for (const y of [...new Set(years)]) {
      withYearly = syncAllYearlyProgress(withYearly, y)
    }
    setSphere(withYearly)
    onSphereChange?.(withYearly)
    const all = loadJson<Sphere[]>(KEYS.spheres, [])
    const mapped = all.length
      ? all.map((s) => (s.id === withYearly.id ? withYearly : s))
      : [withYearly]
    if (!all.some((s) => s.id === withYearly.id)) mapped.push(withYearly)
    saveJson(KEYS.spheres, mapped)
  }

  useEffect(() => {
    if (!open) return
    const next = normalizeSphere(initial)
    const y = pickInitialYear(next)
    const m = pickInitialMonth(next, y)
    setSphere(next)
    setYear(y)
    setMonth(m)
    setYearlyId(next.yearlyGoalsArray[String(y)]?.[0]?.id ?? null)
    setLogsGoalId(null)
    if (boardRef.current) boardRef.current.style.opacity = '1'
    // only re-init when opening / switching sphere — not on parent live updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial.id])

  const yearlyList = sphere.yearlyGoalsArray[String(year)] ?? []
  const yearlyIdx = Math.max(
    0,
    yearlyList.findIndex((y) => y.id === yearlyId),
  )
  const yearly = yearlyList[yearlyIdx]

  const key = monthKey(year, month)
  const goals = useMemo(() => {
    const all = (sphere.months[key]?.goals ?? []).map((g) => ({
      ...g,
      weeks: g.weeks ?? [],
    }))
    if (!yearlyId) return all
    // keep orphans + goals for active yearly — never hide prior month goals
    return all.filter((g) => !g.yearlyGoalId || g.yearlyGoalId === yearlyId)
  }, [sphere, key, yearlyId])

  const annualPct = useMemo(() => {
    if (!yearlyId) return 0
    return yearlyProgressFromMonths(sphere, year, yearlyId)
  }, [sphere, year, yearlyId])

  useEffect(() => {
    if (!open || !scrollRef.current) return
    const lenis = createLenis(scrollRef.current)
    const id = requestAnimationFrame(() => {
      if (boardRef.current) animateBoardEnter(boardRef.current)
    })
    return () => {
      cancelAnimationFrame(id)
      destroyLenis(lenis)
      if (boardRef.current) boardRef.current.style.opacity = '1'
    }
  }, [open, sphere.id])

  useEffect(() => {
    const cols = colsRef.current
    const track = colsTrackRef.current
    if (!cols || !track || !open) return
    const handle = attachSmoothHPan(cols, track, { ease: 0.2 })
    panRef.current = handle
    return () => {
      handle.destroy()
      panRef.current = null
    }
  }, [open])

  useEffect(() => {
    const list = sphere.yearlyGoalsArray[String(year)] ?? []
    if (!list.length) {
      setYearlyId(null)
      return
    }
    if (!yearlyId || !list.some((y) => y.id === yearlyId)) {
      setYearlyId(list[0].id)
    }
  }, [year, sphere, yearlyId])

  if (!open) return null

  const replaceGoal = (updated: Goal) => {
    const existing = sphere.months[key] ?? { goals: [] }
    const withRolled: Goal = {
      ...updated,
      progress: rolledProgress(updated),
    }
    const nextGoals = existing.goals.map((g) => (g.id === withRolled.id ? withRolled : g))
    commitSphere({
      ...sphere,
      months: { ...sphere.months, [key]: { goals: nextGoals } },
    })
  }

  const doDeleteGoal = (id: string) => {
    const existing = sphere.months[key] ?? { goals: [] }
    commitSphere({
      ...sphere,
      months: {
        ...sphere.months,
        [key]: { goals: existing.goals.filter((g) => g.id !== id) },
      },
    })
    setConfirmMonthlyDel(null)
  }

  const doDeleteWeek = (goalId: string, weekId: string) => {
    const existing = sphere.months[key] ?? { goals: [] }
    const nextGoals = existing.goals.map((g) => {
      if (g.id !== goalId) return g
      const nextWeeks = (g.weeks ?? []).filter((w) => w.id !== weekId)
      const updated: Goal = { ...g, weeks: nextWeeks }
      return { ...updated, progress: rolledProgress(updated) }
    })
    commitSphere({
      ...sphere,
      months: { ...sphere.months, [key]: { goals: nextGoals } },
    })
    setConfirmWeekDel(null)
  }

  const addGoal = () => {
    let yid = yearlyId ?? yearlyList[0]?.id
    let nextSphere = sphere
    if (!yid) {
      const yg: YearlyGoalItem = {
        id: `yg-${Date.now()}`,
        text: `Годовой план ${year}`,
        progress: 0,
      }
      yid = yg.id
      nextSphere = {
        ...sphere,
        yearlyGoalsArray: {
          ...sphere.yearlyGoalsArray,
          [String(year)]: [...(sphere.yearlyGoalsArray[String(year)] ?? []), yg],
        },
      }
      setYearlyId(yid)
    }
    const goal: Goal = {
      id: `g-${Date.now()}`,
      text: 'Новая месячная цель',
      progress: 0,
      yearlyGoalId: yid,
      weeks: [
        {
          id: `w-${Date.now()}`,
          label: 'Недельная цель 1',
          progress: 0,
          days: [{ id: `d-${Date.now()}`, text: 'Daily task', done: false }],
        },
      ],
    }
    const existing = nextSphere.months[key] ?? { goals: [] }
    commitSphere({
      ...nextSphere,
      months: { ...nextSphere.months, [key]: { goals: [...existing.goals, goal] } },
    })
    requestAnimationFrame(() => {
      requestAnimationFrame(() => panRef.current?.panToEnd())
    })
  }

  const addYearly = () => {
    const yg: YearlyGoalItem = {
      id: `yg-${Date.now()}`,
      text: `Цель ${year}`,
      progress: 0,
    }
    commitSphere({
      ...sphere,
      yearlyGoalsArray: {
        ...sphere.yearlyGoalsArray,
        [String(year)]: [...yearlyList, yg],
      },
    })
    setYearlyId(yg.id)
  }

  const doDeleteYearly = () => {
    if (!yearlyId) return
    const next = yearlyList.filter((y) => y.id !== yearlyId)
    commitSphere({
      ...sphere,
      yearlyGoalsArray: { ...sphere.yearlyGoalsArray, [String(year)]: next },
    })
    setYearlyId(next[0]?.id ?? null)
    setConfirmYearlyDel(false)
  }

  const renameYearly = (text: string) => {
    if (!yearlyId) return
    commitSphere({
      ...sphere,
      yearlyGoalsArray: {
        ...sphere.yearlyGoalsArray,
        [String(year)]: yearlyList.map((y) => (y.id === yearlyId ? { ...y, text } : y)),
      },
    })
  }

  const cycleYearly = (dir: -1 | 1) => {
    if (!yearlyList.length) return
    const next = (yearlyIdx + dir + yearlyList.length) % yearlyList.length
    setYearlyId(yearlyList[next].id)
  }

  const shiftMonth = (dir: -1 | 1) => {
    let m = month + dir
    let y = year
    if (m < 1) {
      m = 12
      y -= 1
    }
    if (m > 12) {
      m = 1
      y += 1
    }
    setMonth(m)
    setYear(y)
  }

  const moveGoalNext = (goalId: string) => {
    const result = copyGoalAndShiftSubsequent(sphere, year, month, goalId)
    if (!result) return
    commitSphere(result.sphere, [year, result.destYear])
    setYear(result.destYear)
    setMonth(result.destMonth)
  }

  const doShiftAllMonths = () => {
    const next = shiftAllGoalsInYear(sphere, year, yearlyId ?? undefined)
    commitSphere(next, [year, year + 1])
    setConfirmShiftAll(false)
    shiftMonth(1)
  }

  const logsGoal = goals.find((g) => g.id === logsGoalId)

  return createPortal(
    <div className="sphere-overlay" role="dialog" aria-modal="true" aria-label="Sphere objectives">
      <div className="sphere-window" ref={boardRef}>
        <header className="sphere-window__top">
          <div className="sphere-window__identity">
            <span className="sphere-window__sat" aria-hidden>
              <SphereHudIcon id={sphere.id} />
            </span>
            <div className="sphere-window__name">{sphere.name}</div>
          </div>

          <div className="sphere-window__corner-actions">
            <button
              type="button"
              className="sphere-window__icon-btn"
              onClick={() => setConfirmShiftAll(true)}
              title="Сдвинуть все месячные цели на +1 месяц"
              aria-label="Сдвинуть все месячные цели на следующий месяц"
            >
              ≫
            </button>
            <button type="button" className="sphere-window__icon-btn" onClick={addYearly} title="Добавить годовую">
              +
            </button>
            <button
              type="button"
              className="sphere-window__icon-btn is-danger"
              onClick={() => yearlyId && setConfirmYearlyDel(true)}
              title="Удалить годовую"
            >
              −
            </button>
            <button type="button" className="sphere-window__close" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>

          <div className="sphere-window__switchers">
            <HudSwitcher
              label="Year"
              value={String(year)}
              onPrev={() => setYear((y) => y - 1)}
              onNext={() => setYear((y) => y + 1)}
            />
            <HudSwitcher
              label="Month"
              value={`${MONTH_NAMES[month - 1]} ${year}`}
              onPrev={() => shiftMonth(-1)}
              onNext={() => shiftMonth(1)}
            />
            <div className="sphere-window__yearly-switch desktop-only">
              <HudSwitcher
                label="Yearly goal"
                value={yearly?.text ?? '—'}
                onPrev={() => cycleYearly(-1)}
                onNext={() => cycleYearly(1)}
                title={yearly?.text}
              />
            </div>
          </div>

          <div className="sphere-window__yearly-field">
            {yearly ? (
              <input
                className="sphere-window__ctx-input"
                value={yearly.text}
                onChange={(e) => renameYearly(e.target.value)}
                aria-label="Название годовой цели"
                placeholder="Годовая цель"
              />
            ) : (
              <div className="sphere-window__ctx">Нет годовой цели — нажми +</div>
            )}
            <div className="sphere-window__yearly-cycle mobile-only">
              <button type="button" className="sphere-window__icon-btn" onClick={() => cycleYearly(-1)} aria-label="Prev yearly">
                ‹
              </button>
              <button type="button" className="sphere-window__icon-btn" onClick={() => cycleYearly(1)} aria-label="Next yearly">
                ›
              </button>
            </div>
          </div>
        </header>

        <div className="sphere-window__scroll" ref={scrollRef}>
          <div className="sphere-window__scroll-inner">
            <div className="sphere-window__board">
              <div className="sphere-window__columns" ref={colsRef} data-lenis-prevent>
                <div className="sphere-window__columns-track" ref={colsTrackRef}>
                  {goals.length === 0 ? (
                    <p className="sphere-window__empty">
                      Нет месячных целей. Создай кнопкой «+ Месячная».
                    </p>
                  ) : (
                    goals.map((g) => (
                      <GoalColumn
                        key={g.id}
                        goal={g}
                        onChange={replaceGoal}
                        onDelete={() => setConfirmMonthlyDel(g.id)}
                        onRequestDeleteWeek={(weekId) =>
                          setConfirmWeekDel({ goalId: g.id, weekId })
                        }
                        onLogs={() => setLogsGoalId(g.id)}
                        onMoveNext={() => moveGoalNext(g.id)}
                      />
                    ))
                  )}
                  <button type="button" className="sphere-window__add" onClick={addGoal}>
                    <span>+</span>
                    <span>Месячная цель</span>
                  </button>
                </div>
              </div>
              <StatsRail sphere={sphere} year={year} month={month} annualPct={annualPct} />
            </div>

            <EvolutionTree sphere={sphere} year={year} />
          </div>
        </div>

        <footer className="sphere-window__foot">
          <span>LAST_SYNC: {new Date().toLocaleTimeString('en-GB', { hour12: false })}</span>
          <button
            type="button"
            className="hud-btn"
            onClick={() => {
              onSphereChange?.(sphere)
              onClose()
            }}
          >
            COMMIT_CHANGES
          </button>
          <span className="ok">DATA_INTEGRITY: OPTIMAL</span>
        </footer>

        <LogsWorkspace
          open={Boolean(logsGoal)}
          goalTitle={logsGoal?.text ?? ''}
          goalId={logsGoal?.id}
          year={year}
          month={month}
          onClose={() => setLogsGoalId(null)}
        />

        <ConfirmModal
          open={confirmYearlyDel}
          title="Удалить годовую цель?"
          message="Цель и связанные месячные планы останутся на устройстве до ручной чистки. Продолжить?"
          danger
          confirmLabel="Удалить"
          onCancel={() => setConfirmYearlyDel(false)}
          onConfirm={doDeleteYearly}
        />
        <ConfirmModal
          open={confirmShiftAll}
          title="Сдвинуть месячные цели годовой?"
          message={`Месячные цели текущей годовой «${yearly?.text?.trim() || '—'}» за ${year} год со своими неделями и днями перейдут на месяц вперёд. Другие годовые не затронуты. Цели декабря попадут в январь ${year + 1}.`}
          confirmLabel="Сдвинуть →"
          onCancel={() => setConfirmShiftAll(false)}
          onConfirm={doShiftAllMonths}
        />
        <ConfirmModal
          open={Boolean(confirmMonthlyDel)}
          title="Удалить месячную цель?"
          message="Действие нельзя отменить из этого окна."
          danger
          confirmLabel="Удалить"
          onCancel={() => setConfirmMonthlyDel(null)}
          onConfirm={() => confirmMonthlyDel && doDeleteGoal(confirmMonthlyDel)}
        />
        <ConfirmModal
          open={Boolean(confirmWeekDel)}
          title="Удалить недельную задачу?"
          message="Удалить недельную задачу со всеми дневными?"
          danger
          confirmLabel="Удалить"
          onCancel={() => setConfirmWeekDel(null)}
          onConfirm={() =>
            confirmWeekDel && doDeleteWeek(confirmWeekDel.goalId, confirmWeekDel.weekId)
          }
        />
      </div>
    </div>,
    document.body,
  )
}
