import { useEffect, useMemo, useRef, useState } from 'react'
import { KEYS, loadJson, loadPlanningSetting, savePlanningSetting } from '../../lib/store'
import type { Sphere, TacticalLogEntry } from '../../lib/types'
import { miniMonthCells, MONTH_TITLE_RU, WEEKDAY_SHORT } from '../temporal/calendarUtils'
import './TacticalJournal.css'

const moscowDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' })
const dateLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateText = (day: string) => dateLabel.format(new Date(day + 'T12:00:00Z'))
const authorName = (entry: TacticalLogEntry) => entry.author === 'cortana' ? 'Кортана' : 'Алик'

type Props = { sphere: Sphere; onSphereChange: (updated: Sphere) => void }

export function TacticalJournal({ sphere, onSphereChange }: Props) {
  const legacyKey = 'sputnik.tactical.' + sphere.id
  const [legacy, setLegacy] = useState(() => loadPlanningSetting(legacyKey, ''))
  const [open, setOpen] = useState(false)
  const drafts = useRef(new Map<string, string>())
  const editButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const refresh = () => setLegacy(loadPlanningSetting(legacyKey, ''))
    refresh()
    window.addEventListener('sputnik-remote-applied', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('sputnik-remote-applied', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [legacyKey])

  const entries = useMemo(() => [...(sphere.tacticalLog ?? [])].sort((a, b) =>
    b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)), [sphere.tacticalLog])

  function save(entry: TacticalLogEntry, isEdit: boolean) {
    const latest = loadJson<Sphere[]>(KEYS.spheres, [sphere]).find(item => item.id === sphere.id)
    if (!latest) throw new Error('Сфера уже удалена.')
    const log = latest.tacticalLog ?? []
    if (isEdit && !log.some(item => item.id === entry.id)) throw new Error('Запись уже удалена.')
    const next = isEdit ? log.map(item => item.id === entry.id ? { ...item, text: entry.text } : item) : [...log, entry]
    onSphereChange({ ...latest, tacticalLog: next })
  }

  return <section className="stats-panel">
    <div className="stats-panel__head">
      <h3 className="stats-panel__title">Tactical Log</h3>
      <button type="button" className="stats-panel__edit" ref={editButton} onClick={() => setOpen(true)}>Edit</button>
    </div>
    <ul className="tactical-log">
      {entries.slice(0, 3).map(entry => <li key={entry.id}>
        <small>{dateText(entry.date)} · {authorName(entry)}</small><span>{entry.text}</span>
      </li>)}
      {!entries.length && <li>{legacy.trim() ? <><small>Без даты</small><span>{legacy}</span></> : 'Записей пока нет.'}</li>}
    </ul>
    {open && <JournalDialog sphereName={sphere.name} drafts={drafts.current} entries={entries} legacy={legacy} onSave={save}
      onSaveLegacy={text => { savePlanningSetting(legacyKey, text); setLegacy(text) }}
      onClose={() => { setOpen(false); editButton.current?.focus() }} />}
  </section>
}

type DialogProps = {
  sphereName: string
  drafts: Map<string, string>
  entries: TacticalLogEntry[]
  legacy: string
  onSave: (entry: TacticalLogEntry, isEdit: boolean) => void
  onSaveLegacy: (text: string) => void
  onClose: () => void
}

function JournalDialog({ sphereName, drafts, entries, legacy, onSave, onSaveLegacy, onClose }: DialogProps) {
  const today = moscowDay.format(new Date())
  const [selection, setSelection] = useState<string>('all')
  const [month, setMonth] = useState(() => new Date(today + 'T12:00:00'))
  const [editId, setEditId] = useState<string | null>(null)
  const [draft, setDraft] = useState(() => drafts.get('new:' + today) ?? '')
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const byDate = useMemo(() => {
    const groups = new Map<string, TacticalLogEntry[]>()
    for (const entry of entries) {
      const group = groups.get(entry.date)
      if (group) group.push(entry)
      else groups.set(entry.date, [entry])
    }
    return groups
  }, [entries])
  const activeDays = selection === 'all' ? [...byDate.keys()] : byDate.has(selection) ? [selection] : []
  const hasLegacy = Boolean(legacy.trim())
  const editingLegacy = editId === 'legacy'
  const draftDay = entries.find(entry => entry.id === editId)?.date ?? (selection === 'all' || selection === 'legacy' ? today : selection)

  const draftKey = editId ? 'edit:' + editId : 'new:' + draftDay

  useEffect(() => {
    if (editId) editor.current?.focus()
  }, [editId])

  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])

  function select(value: string) {
    setSelection(value)
    setEditId(null)
    setError('')
    const day = value === 'all' || value === 'legacy' ? today : value
    setDraft(drafts.get('new:' + day) ?? '')
  }

  function beginEdit(entry?: TacticalLogEntry) {
    setEditId(entry?.id ?? 'legacy')
    setError('')
    setDraft(drafts.get('edit:' + (entry?.id ?? 'legacy')) ?? entry?.text ?? legacy)
  }

  function submit() {
    if (!draft.trim()) return
    try {
      if (editingLegacy) {
        onSaveLegacy(draft)
      } else {
        const old = entries.find(entry => entry.id === editId)
        if (editId && !old) throw new Error('Запись уже удалена.')
        const updated = old ? { ...old, text: draft.trim() } : {
          id: crypto.randomUUID(), date: draftDay, createdAt: new Date().toISOString(),
          author: 'alik' as const, text: draft.trim(),
        }
        onSave(updated, Boolean(old))
        setMonth(new Date(draftDay + 'T12:00:00'))
      }
      drafts.delete(draftKey)
      select(editingLegacy ? 'legacy' : draftDay)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить запись.')
    }
  }

  return <dialog ref={dialog} className="tactical-journal" role="dialog" aria-label="Tactical Log"
    data-live-view="true" onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }} onCancel={e => { e.preventDefault(); onClose() }}>
    <header className="tactical-journal__header">
      <div><p>{sphereName}</p><h2>Tactical Log</h2></div>
      <button type="button" aria-label="Закрыть журнал" onClick={onClose}>×</button>
    </header>
    <div className="tactical-journal__body" data-lenis-prevent>
      <nav className="tactical-journal__calendar" aria-label="Календарь записей">
        <div className="tactical-journal__month">
          <button type="button" aria-label="Предыдущий месяц" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button>
          <strong>{MONTH_TITLE_RU[month.getMonth()]} {month.getFullYear()}</strong>
          <button type="button" aria-label="Следующий месяц" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button>
        </div>
        <div className="tactical-journal__grid">
          {WEEKDAY_SHORT.map(d => <small key={d}>{d}</small>)}
          {miniMonthCells(month).map(({day}, i) => {
            if (!day) return <span key={'empty-' + i} />
            const date = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2,'0')}-${String(day).padStart(2,'0')}`
            const marked = byDate.has(date)
            return <button key={date} type="button" data-date={date} data-has-entries={marked}
              aria-label={dateText(date) + (marked ? ', есть записи' : '')} aria-current={date === today ? 'date' : undefined}
              aria-pressed={selection === date} onClick={() => select(date)}>{day}</button>
          })}
        </div>
        <div className="tactical-journal__filters">
          <button type="button" onClick={() => select('all')} aria-pressed={selection === 'all'}>Все даты</button>
          {hasLegacy && <button type="button" onClick={() => select('legacy')} aria-pressed={selection === 'legacy'}>Без даты</button>}
        </div>
      </nav>

      <div className="tactical-journal__content" data-lenis-prevent>
        {(selection !== 'legacy' || editingLegacy) && <form className="tactical-journal__form" onSubmit={event => { event.preventDefault(); submit() }}>
          <label htmlFor="tactical-entry-text">{editingLegacy ? 'Запись без даты' : dateText(draftDay)}</label>
          <textarea id="tactical-entry-text" ref={editor} aria-label="Текст записи" className="tactical-log__editor" rows={3}
            value={draft} onChange={e => {
              setDraft(e.target.value)
              drafts.set(draftKey, e.target.value)
            }} placeholder="Записать мысль или идею…" />
          <div className="tactical-journal__actions">
            {editId && <button type="button" onClick={() => { drafts.delete(draftKey); select(selection) }}>Отмена</button>}
            <button type="submit" disabled={!draft.trim()}>{editId ? 'Сохранить изменения' : 'Добавить запись'}</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>}
        {activeDays.map(date => <section className="tactical-journal__group" key={date}>
          <h3>{dateText(date)}</h3>
          {byDate.get(date)!.map(entry => <article key={entry.id}>
            <header><span>{authorName(entry)}</span><button type="button" onClick={() => beginEdit(entry)}>Изменить запись</button></header>
            <p>{entry.text}</p>
          </article>)}
        </section>)}
        {hasLegacy && (selection === 'legacy' || selection === 'all') && <section className="tactical-journal__group">
          <h3>Без даты</h3><article><header><span>Прежние записи</span>
            <button type="button" onClick={() => beginEdit()}>Изменить запись</button></header><p>{legacy}</p></article>
        </section>}
        {!activeDays.length && !(hasLegacy && ['all', 'legacy'].includes(selection)) &&
          <p className="tactical-journal__empty">{selection === 'all' ? 'В журнале пока нет записей.' : 'В этот день записей пока нет.'}</p>}
      </div>
    </div>
  </dialog>
}
