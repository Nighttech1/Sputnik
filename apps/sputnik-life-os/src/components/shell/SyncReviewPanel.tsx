import { useEffect, useState } from 'react'
import { completeSyncReview, exportReview, loadSyncReview, type SyncReview } from '../../lib/sync'
import type { CalendarEvent } from '../../lib/store'

const time = (s: string) => new Date(s).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'})
const describe = (e: CalendarEvent) => `${new Date(e.start).toLocaleDateString('ru-RU')} · ${time(e.start)}–${time(e.end)} · ${e.title}`

export function SyncReviewPanel({ onClose }: { onClose: (message?: string) => void }) {
  const [review, setReview] = useState<SyncReview | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [copy, setCopy] = useState(false)
  const [adopt, setAdopt] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    loadSyncReview().then(value => { if (active) setReview(value) }).catch(e => { if (active) setError(String(e.message)) })
    return () => { active = false }
  }, [])
  const today = new Date().toDateString()
  const rows = review?.rows.filter(row => row.local).sort((a,b) =>
    Number(new Date(b.local!.start).toDateString() === today) - Number(new Date(a.local!.start).toDateString() === today)
    || a.local!.start.localeCompare(b.local!.start)) ?? []
  const save = async () => {
    if (!review || busy) return
    setBusy(true)
    try {
      const done = await completeSyncReview(review, chosen, adopt, copy)
      onClose(done ? 'Календарь сверен с VPS. Автосохранение включено.' : 'Календарь сверен с VPS. Другие локальные разделы сохранены на устройстве и ожидают сверки.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось подтвердить сохранение.')
      setBusy(false)
    }
  }
  return <div className="sync-review-wrap"><section className="sync-review" role="dialog" aria-modal="true" aria-label="Сверка календаря">
    <h2>Сверка календаря</h2>
    {error && <p role="alert">{error}</p>}
    {!review && !error && <p>Читаю расписание с VPS…</p>}
    {review && <>
      <p>Отметь записи, которые нужно перенести с этого устройства. Для остальных событий останется версия с VPS.</p>
      <button type="button" disabled={busy || !rows.some(r => !r.remote && new Date(r.local!.start).toDateString() === today)}
        onClick={() => setChosen(old => new Set([...old, ...rows.filter(r => !r.remote && new Date(r.local!.start).toDateString() === today).map(r => r.key)]))}>Выбрать все за сегодня только с устройства</button>
      {rows.length > 0 ? <div className="sync-review-list">{rows.map(row => <label key={row.key}>
        <input type="checkbox" checked={chosen.has(row.key)} disabled={busy} onChange={e => {
          const next = new Set(chosen)
          if (e.target.checked) next.add(row.key)
          else next.delete(row.key)
          setChosen(next)
        }}/>
        <span><strong>{describe(row.local!)}</strong><small>{row.remote ? 'На VPS: '+describe(row.remote) : 'Только на этом устройстве'}</small></span>
      </label>)}</div> : <p>На этом устройстве нет дополнительных или изменённых событий.</p>}
      <p>События, которые есть только на VPS, сохранятся. Можно скачать копию всех локальных правок перед сверкой.</p>
      <button type="button" onClick={() => { exportReview(review); setCopy(true); setError('') }}>Скачать локальную копию</button>
      {review.other.length > 0 && <><p>В других разделах тоже есть различия: {review.other.join(', ')}. Они останутся на устройстве.</p>
        {copy && <label><input type="checkbox" checked={adopt} onChange={e => setAdopt(e.target.checked)} /> Я сохранил копию. Для этих разделов тоже взять данные с VPS.</label>}
      </>}
      <button type="button" disabled={busy || !!error} onClick={save}>{busy ? 'Проверяю сохранение…' : 'Применить выбор и сверить с VPS'}</button>
    </>}
    <button type="button" disabled={busy} onClick={() => onClose()}>Закрыть</button>
  </section></div>
}
