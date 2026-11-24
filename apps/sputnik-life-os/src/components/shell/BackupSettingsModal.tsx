import { useEffect, useState } from 'react'
import {
  fetchBackupSettings,
  saveBackupSettings,
  type BackupFrequency,
  type BackupSettings,
} from '../../lib/sync'
import { downloadCalendarCopies } from '../../lib/calendar-recovery-copy'
import './BackupSettingsModal.css'

const OPTIONS: { value: BackupFrequency; label: string }[] = [
  { value: '6h', label: 'Каждые 6 часов' },
  { value: '12h', label: 'Каждые 12 часов' },
  { value: '24h', label: 'Раз в сутки (рекомендуется)' },
  { value: 'off', label: 'Выключено' },
]

type Props = {
  open: boolean
  onClose: () => void
}

export function BackupSettingsModal({ open, onClose }: Props) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [cfg, setCfg] = useState<BackupSettings | null>(null)
  const [freq, setFreq] = useState<BackupFrequency>('24h')

  useEffect(() => {
    if (!open) return
    setError('')
    setOk('')
    setLoading(true)
    void fetchBackupSettings()
      .then((s) => {
        setCfg(s)
        setFreq(s.frequency)
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => setLoading(false))
  }, [open])

  if (!open) return null

  const onSave = async () => {
    setSaving(true)
    setError('')
    setOk('')
    try {
      const next = await saveBackupSettings(freq)
      setCfg(next)
      setOk('Сохранено. Резервные копии БД на сервере по выбранному расписанию.')
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="bak-modal" role="dialog" aria-modal="true" aria-labelledby="bak-modal-title">
      <button type="button" className="bak-modal__scrim" aria-label="Закрыть" onClick={onClose} />
      <div className="bak-modal__panel">
        <header className="bak-modal__head">
          <h2 id="bak-modal-title">Настройки</h2>
          <button type="button" className="bak-modal__x" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </header>
        <section className="bak-modal__body">
          <h3 className="bak-modal__section-title">Резервная копия БД на сервере</h3>
          <p className="bak-modal__hint">
            Сервер сам сохраняет снимок базы по расписанию. Если данные повредились — можно
            восстановить из этих копий.
          </p>
          {loading ? (
            <p className="bak-modal__muted">Загрузка…</p>
          ) : (
            <>
              <label className="bak-modal__label" htmlFor="bak-freq">
                Частота сохранения
              </label>
              <select
                id="bak-freq"
                className="bak-modal__select"
                value={freq}
                onChange={(e) => setFreq(e.target.value as BackupFrequency)}
              >
                {OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {cfg?.lastBackupAt && (
                <p className="bak-modal__muted">
                  Последний бэкап: {new Date(cfg.lastBackupAt).toLocaleString('ru-RU')}
                </p>
              )}
            </>
          )}
          <button type="button" className="bak-modal__btn" onClick={() => void downloadCalendarCopies().catch(e => setError(e.message))}>Скачать календари до сверки</button>
          {error && <p className="bak-modal__err">{error}</p>}
          {ok && <p className="bak-modal__ok">{ok}</p>}
        </section>
        <footer className="bak-modal__foot">
          <button type="button" className="bak-modal__btn" onClick={onClose}>
            Закрыть
          </button>
          <button
            type="button"
            className="bak-modal__btn bak-modal__btn--primary"
            disabled={loading || saving}
            onClick={() => void onSave()}
          >
            {saving ? 'Сохраняю…' : 'Сохранить'}
          </button>
        </footer>
      </div>
    </div>
  )
}
