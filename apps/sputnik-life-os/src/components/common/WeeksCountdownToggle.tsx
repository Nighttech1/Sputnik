import { useEffect, useRef, useState } from 'react'
import { motion, useMotionValue } from 'motion/react'
import { DEFAULT_TARGET_AGE, KEYS, loadJson, saveJson } from '../../lib/store'
import { setTargetAge, useUserStore } from '../../lib/user-store'
import './WeeksCountdownToggle.css'

type PillPos = { x: number; y: number }

export const MILESTONE_AGES = [30, 35, 40] as const

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function addYears(date: Date, years: number): Date {
  const next = new Date(date)
  next.setFullYear(next.getFullYear() + years)
  return next
}

function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export function computeWeeksCountdown(
  birthDateIso: string,
  targetAge: number,
): {
  weeks: number
  past: boolean
} {
  const birth = parseIsoDate(birthDateIso)
  const today = startOfDay(new Date())
  const target = startOfDay(addYears(birth, targetAge))

  if (target < today) {
    return { weeks: 0, past: true }
  }

  const ms = target.getTime() - today.getTime()
  const weeks = Math.max(0, Math.ceil(ms / (7 * 86400000)))
  return { weeks, past: false }
}

function defaultPos(): PillPos {
  const w = typeof window !== 'undefined' ? window.innerWidth : 400
  const h = typeof window !== 'undefined' ? window.innerHeight : 600
  return { x: Math.max(12, w - 420), y: Math.max(12, h - 88) }
}

function loadPos(): PillPos {
  const saved = loadJson<PillPos | null>(KEYS.weeksPillPos, null)
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return saved
  return defaultPos()
}

function clampPos(x: number, y: number, width: number, height: number): PillPos {
  const m = 8
  const maxX = Math.max(m, window.innerWidth - width - m)
  const maxY = Math.max(m, window.innerHeight - height - m)
  return {
    x: Math.min(maxX, Math.max(m, x)),
    y: Math.min(maxY, Math.max(m, y)),
  }
}

function RollingDigit({ digit }: { digit: number }) {
  const d = Math.min(9, Math.max(0, digit))
  return (
    <span className="weeks-pill__digit" aria-hidden>
      <motion.span
        className="weeks-pill__digit-col"
        animate={{ y: `-${d * 10}%` }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      >
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i}>{i}</span>
        ))}
      </motion.span>
    </span>
  )
}

function RollingNumber({ value }: { value: number }) {
  const s = String(Math.max(0, value))
  return (
    <span className="weeks-pill__digits" aria-label={String(value)}>
      {s.split('').map((ch, i) => (
        <RollingDigit key={`${i}-${s.length}`} digit={Number(ch)} />
      ))}
    </span>
  )
}

export function WeeksCountdownToggle() {
  const birthDate = useUserStore((s) => s.birthDate)
  const targetAge = useUserStore((s) => s.targetAge ?? DEFAULT_TARGET_AGE)
  const { weeks } = computeWeeksCountdown(birthDate, targetAge)
  const pillRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const initial = useRef(loadPos())
  const x = useMotionValue(initial.current.x)
  const y = useMotionValue(initial.current.y)

  useEffect(() => {
    const el = pillRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const clamped = clampPos(initial.current.x, initial.current.y, rect.width, rect.height)
    x.set(clamped.x)
    y.set(clamped.y)
  }, [x, y])

  const persistPos = () => {
    const el = pillRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const clamped = clampPos(rect.left, rect.top, rect.width, rect.height)
    x.set(clamped.x)
    y.set(clamped.y)
    saveJson(KEYS.weeksPillPos, clamped)
  }

  return (
    <motion.div
      ref={pillRef}
      className={`weeks-pill${dragging ? ' is-dragging' : ''}`}
      style={{ x, y, left: 0, top: 0 }}
      drag
      dragMomentum={false}
      dragElastic={0}
      onDragStart={() => setDragging(true)}
      onDragEnd={() => {
        setDragging(false)
        persistPos()
      }}
      role="status"
      aria-live="polite"
    >
      <span>До </span>
      <select
        className="weeks-pill__select"
        value={targetAge}
        aria-label="Целевой возраст"
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => setTargetAge(Number(e.target.value))}
      >
        {MILESTONE_AGES.map((age) => (
          <option key={age} value={age}>
            {age}
          </option>
        ))}
      </select>
      <span> осталось </span>
      <RollingNumber value={weeks} />
      <span> недель</span>
    </motion.div>
  )
}
