import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { KEYS, loadJson } from '../../lib/store'
import { SyncReviewPanel } from './SyncReviewPanel'
import { reviewRequired, syncOnResume, pullFromServer, pushLocalToServer } from '../../lib/sync'
import { warmMany } from '../../lib/image-cache'
import type { Sphere } from '../../lib/types'
import { WeeksCountdownToggle } from '../common/WeeksCountdownToggle'
import { SectionBackgroundButtons } from './SectionBackgroundButtons'
import { BackupSettingsModal } from './BackupSettingsModal'
import { SputnikMarkIcon } from '../../features/objectives/SphereHudIcon'
import './AppShell.css'
import './SectionBackground.css'

const NAV = [
  { to: '/', label: 'Objectives', end: true },
  { to: '/temporal', label: 'Temporal' },
  { to: '/biometrics', label: 'Biometrics' },
  { to: '/path', label: 'Path' },
  { to: '/dreams', label: 'Dreams' },
  { to: '/cortana', label: 'Cortana' },
]

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')
  const [needsReview, setNeedsReview] = useState(reviewRequired)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [startWithGoals,setStartWithGoals] = useState(false)
  useEffect(() => {
    const open=() => { setStartWithGoals(true); setReviewOpen(true) }
    window.addEventListener('sputnik-review-goals',open)
    return () => window.removeEventListener('sputnik-review-goals',open)
  }, [])
  useEffect(() => {
    const refresh = () => setNeedsReview(reviewRequired())
    window.addEventListener('sputnik-review', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('sputnik-review', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  const meta = loadJson<{ lastSync?: string }>(KEYS.syncMeta, {})
  const [sync, setSync] = useState(meta.lastSync ?? 'ещё не было')

  useEffect(() => {
    const onSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ ok?: boolean; message?: string }>).detail
      const ok = detail?.ok !== false
      const t = new Date().toLocaleTimeString('en-GB', { hour12: false })
      if (ok) {
        setSync(t)
        setSyncMsg(`Сохранено на сервер ${t}`)
      } else {
        const msg = detail?.message?.trim()
        setSyncMsg(msg || 'Не удалось сохранить на сервер')
      }
    }
    window.addEventListener('sputnik-sync', onSync)
    return () => window.removeEventListener('sputnik-sync', onSync)
  }, [])

  useEffect(() => {
    let running = false
    let mounted = true
    const refresh = async () => {
      if (running || document.hidden) return
      running = true
      try {
        const result = await syncOnResume()
        if (mounted && result?.applied) {
          const t = new Date().toLocaleTimeString('en-GB', { hour12: false })
          setSync(t)
          setSyncMsg(`Новые данные с сервера ${t}`)
        }
      } catch (err) {
        if (mounted) setSyncMsg(err instanceof Error ? err.message : 'Правки ожидают отправки')
      } finally {
        running = false
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 2000)
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      mounted = false
      window.clearInterval(timer)
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  // Warm images once after unlock / shell mount
  useEffect(() => {
    const spheres = loadJson<Sphere[]>(KEYS.spheres, [])
    const sectionMap = loadJson<Record<string, string>>('sputnik.sectionBg', {})
    const lock = loadJson<{ bgDataUrl?: string }>('sputnik.lock', {})
    const dreams = loadJson<{ image?: string }[]>(KEYS.dreams, [])
    void warmMany([
      ...Object.values(sectionMap),
      lock.bgDataUrl,
      ...spheres.map((s) => s.image),
      ...dreams.map((d) => d.image),
    ])
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    const onResize = () => {
      if (window.matchMedia('(min-width: 901px)').matches) setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [menuOpen])

  const pull = async () => {
    setSyncMsg('Скачиваю с сервера…')
    try {
      await pullFromServer()
      const t = new Date().toLocaleTimeString('en-GB', { hour12: false })
      setSync(t)
      setSyncMsg(`С сервера загружено ${t}`)
      window.location.reload()
    } catch (e) {
      setSyncMsg(`Не скачалось — ${(e as Error).message}`)
    }
  }

  const push = async () => {
    setSyncMsg('Отправляю на сервер…')
    try {
      const t = await pushLocalToServer()
      setSync(t)
      setSyncMsg(`Отправлено на сервер ${t}`)
    } catch (e) {
      setSyncMsg(`Не отправилось — ${(e as Error).message}`)
    }
  }

  return (
    <div className={`shell${menuOpen ? ' shell--menu-open' : ''}`}>
      {menuOpen && (
        <button
          type="button"
          className="shell__backdrop"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <nav
        id="shell-primary-nav"
        className={`shell__nav${menuOpen ? ' shell__nav--open' : ''}`}
        aria-label="Primary"
      >
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              isActive ? 'shell__link shell__link--active' : 'shell__link'
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <header className="shell__top">
        <div className="shell__brand">
          <button
            type="button"
            className="shell__burger"
            aria-label="Menu"
            aria-expanded={menuOpen}
            aria-controls="shell-primary-nav"
            onClick={() => setMenuOpen((v) => !v)}
          >
            ☰
          </button>
          <SputnikMarkIcon className="shell__logo" />
          <div>
            <div className="shell__title" data-short="SPUTNIK">
              Sputnik Life OS
            </div>
            <div className="shell__sub">Objectives Kanban & Goal Tracking</div>
          </div>
        </div>
        <div className="shell__actions">
          <div className="shell__actions-desktop-extra">
            <SectionBackgroundButtons />
          </div>
          <button
            type="button"
            className="shell__icon-btn"
            title="Настройки"
            aria-label="Настройки"
            onClick={() => setSettingsOpen(true)}
          >
            ⚙
          </button>
          <button type="button" className="shell__icon-btn" title="Скачать данные с сервера" onClick={pull}>
            ☁
          </button>
          <button type="button" className="shell__icon-btn" title="Отправить данные на сервер" onClick={push}>
            ⬆
          </button>
        </div>
      </header>

      {needsReview && <div className="shell__toast">Есть локальные изменения, требующие сверки. <button type="button" onClick={() => {setStartWithGoals(window.location.pathname === '/'); setReviewOpen(true)}}>Сверить изменения</button></div>}
      {reviewOpen && <SyncReviewPanel startWithGoals={startWithGoals} onClose={(message) => { setReviewOpen(false); if (message) setSyncMsg(message) }} />}
      {syncMsg && <div className="shell__toast">{syncMsg}</div>}
      <BackupSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <main className="shell__main">
        <Outlet />
      </main>

      <footer className="shell__foot">
        <span className="shell__mono">LAST_SYNC: {sync}</span>
        <span className="shell__mono shell__ok">{needsReview ? 'ОЖИДАЕТ СВЕРКИ' : 'SPUTNIK'}</span>
      </footer>

      <WeeksCountdownToggle />
    </div>
  )
}
