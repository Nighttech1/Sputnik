import { useEffect, useMemo, useRef, useState } from 'react'
import { loadJson, saveJson } from '../../lib/store'
import './LogsWorkspace.css'

type Props = {
  goalTitle: string
  goalId?: string
  year: number
  month: number
  open: boolean
  onClose: () => void
}

function readNote(key: string) {
  const settings = loadJson<{objectiveNotes?:Record<string,string>}>('sputnik.settings',{})
  return settings.objectiveNotes?.[key] ?? loadJson(key,'')
}

function saveNote(key:string, value:string) {
  const settings = loadJson<{objectiveNotes?:Record<string,string>}>('sputnik.settings',{})
  saveJson('sputnik.settings',{...settings,objectiveNotes:{...settings.objectiveNotes,[key]:value}})
  saveJson(key,value)
}

export function LogsWorkspace({
  goalTitle,
  goalId = 'default',
  year,
  month,
  open,
  onClose,
}: Props) {
  const storageKey = `sputnik.notes.${goalId}.${year}-${String(month).padStart(2, '0')}`
  const [period, setPeriod] = useState({ y: year, m: month })
  const periodKey = `sputnik.notes.${goalId}.${period.y}-${String(period.m).padStart(2, '0')}`
  const [text, setText] = useState(() => readNote(periodKey))
  const [history, setHistory] = useState<string[]>([readNote(periodKey)])
  const [histIdx, setHistIdx] = useState(0)
  const visibleText = useRef(text)
  const taRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open) return
    setPeriod({ y: year, m: month })
  }, [open, year, month, goalId])

  useEffect(() => {
    if (!open) return
    const reset = (value: string) => {
      visibleText.current = value
      setText(value)
      setHistory([value])
      setHistIdx(0)
    }
    const refresh = () => {
      const loaded = readNote(periodKey)
      if (loaded !== visibleText.current) reset(loaded)
    }
    reset(readNote(periodKey))
    window.addEventListener('sputnik-remote-applied',refresh)
    return () => window.removeEventListener('sputnik-remote-applied',refresh)
  }, [open, periodKey])

  const monthLabel = useMemo(
    () => `${String(period.m).padStart(2, '0')}.${period.y}`,
    [period],
  )

  if (!open) return null

  const pushHist = (next: string) => {
    const h = history.slice(0, histIdx + 1)
    h.push(next)
    setHistory(h)
    setHistIdx(h.length - 1)
    visibleText.current = next
    setText(next)
    saveNote(periodKey, next)
  }

  const undo = () => {
    if (histIdx <= 0) return
    const i = histIdx - 1
    setHistIdx(i)
    visibleText.current = history[i]
    setText(history[i])
    saveNote(periodKey, history[i])
  }
  const redo = () => {
    if (histIdx >= history.length - 1) return
    const i = histIdx + 1
    setHistIdx(i)
    visibleText.current = history[i]
    setText(history[i])
    saveNote(periodKey, history[i])
  }

  const shiftMonth = (dir: -1 | 1) => {
    let m = period.m + dir
    let y = period.y
    if (m < 1) {
      m = 12
      y -= 1
    }
    if (m > 12) {
      m = 1
      y += 1
    }
    setPeriod({ y, m })
  }

  return (
    <div className="logs-fs" role="dialog" data-live-view="true" aria-modal="true" aria-label="Tactical logs">
      <header className="logs-fs__top">
        <div>
          <div className="logs-fs__label">TACTICAL LOGS · {storageKey.split('.').slice(-1)[0]}</div>
          <h2>{goalTitle}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close logs">
          ×
        </button>
      </header>

      <div className="logs-fs__period">
        <button type="button" onClick={() => shiftMonth(-1)}>
          ‹
        </button>
        <span>{monthLabel}</span>
        <button type="button" onClick={() => shiftMonth(1)}>
          ›
        </button>
        <div className="logs-fs__editbar">
          <button type="button" onClick={undo}>
            Undo
          </button>
          <button type="button" onClick={redo}>
            Redo
          </button>
        </div>
      </div>

      <textarea
        ref={taRef}
        className="logs-fs__editor"
        value={text}
        onChange={(e) => pushHist(e.target.value)}
        placeholder="Detailed notes / tactical log for this month…"
      />
    </div>
  )
}
