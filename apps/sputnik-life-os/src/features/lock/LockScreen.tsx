import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatedShaderBackground } from '../../components/ui/animated-shader-background'
import { loadJson, saveJson } from '../../lib/store'
import './LockScreen.css'

/** Same as Flutter `defaultAppPassword` in lock_screen.dart */
export const DEFAULT_APP_PASSWORD = 'forward unto dawn'

type LockCfg = { bgDataUrl: string }

export function LockScreen() {
  const nav = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [cfg, setCfg] = useState<LockCfg>(() => loadJson('sputnik.lock', { bgDataUrl: '' }))
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')

  const customBg = Boolean(cfg.bgDataUrl && cfg.bgDataUrl.startsWith('data:'))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const entered = password.trim()
    if (entered === DEFAULT_APP_PASSWORD) {
      setError('')
      sessionStorage.setItem('sputnik.unlocked', '1')
      nav('/', { replace: true })
    } else {
      setError('Неверный пароль')
    }
  }

  const onBg = (file: File | null) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const next = { bgDataUrl: String(reader.result || '') }
      setCfg(next)
      saveJson('sputnik.lock', next)
    }
    reader.readAsDataURL(file)
  }

  const clearBg = () => {
    const next = { bgDataUrl: '' }
    setCfg(next)
    saveJson('sputnik.lock', next)
  }

  return (
    <div
      className="lock"
      style={
        customBg
          ? {
              backgroundImage: `linear-gradient(rgba(5,5,5,.45), rgba(5,5,5,.62)), url(${cfg.bgDataUrl})`,
              backgroundColor: '#010b14',
            }
          : undefined
      }
    >
      {!customBg ? <AnimatedShaderBackground /> : null}
      <div className="lock__veil" aria-hidden />
      <form className="lock__panel" onSubmit={submit}>
        <div className="lock__brand">SPUTNIK</div>
        <div className="lock__sub">LIFE OS</div>

        <div className="lock__row">
          <input
            className="lock__input"
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (error) setError('')
            }}
            placeholder="Пароль"
            autoFocus
            autoComplete="current-password"
            aria-label="Пароль"
          />

          <button
            type="button"
            className="lock__icon-btn"
            title={
              customBg
                ? 'Фон экрана входа (долгое нажатие — вернуть живую заставку)'
                : 'Фон экрана входа'
            }
            aria-label="Сменить обои"
            onClick={() => fileRef.current?.click()}
            onContextMenu={(e) => {
              e.preventDefault()
              if (customBg) clearBg()
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              const t = window.setTimeout(() => {
                if (customBg) clearBg()
              }, 650)
              const clear = () => window.clearTimeout(t)
              window.addEventListener('pointerup', clear, { once: true })
              window.addEventListener('pointercancel', clear, { once: true })
            }}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <path
                fill="currentColor"
                d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v12h14V6H5zm2.5 2.5a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5zM6 17l3.2-4.2 2.1 2.7 2.9-3.8L18 17H6z"
              />
            </svg>
          </button>

          <button
            type="button"
            className="lock__icon-btn"
            title={show ? 'Скрыть пароль' : 'Показать пароль'}
            aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}
            onClick={() => setShow((v) => !v)}
          >
            {show ? (
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
                <path
                  fill="currentColor"
                  d="M12 6a9.8 9.8 0 0 1 9.5 6.5 9.8 9.8 0 0 1-19 0A9.8 9.8 0 0 1 12 6zm0 2a7.8 7.8 0 0 0-7.3 4.5A7.8 7.8 0 0 0 12 17a7.8 7.8 0 0 0 7.3-4.5A7.8 7.8 0 0 0 12 8zm0 2.5A2.5 2.5 0 1 1 9.5 13 2.5 2.5 0 0 1 12 10.5z"
                />
                <path fill="currentColor" d="M3 4.3 4.3 3 21 19.7 19.7 21z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
                <path
                  fill="currentColor"
                  d="M12 6a9.8 9.8 0 0 1 9.5 6.5 9.8 9.8 0 0 1-19 0A9.8 9.8 0 0 1 12 6zm0 2a7.8 7.8 0 0 0-7.3 4.5A7.8 7.8 0 0 0 12 17a7.8 7.8 0 0 0 7.3-4.5A7.8 7.8 0 0 0 12 8zm0 2.5A2.5 2.5 0 1 1 9.5 13 2.5 2.5 0 0 1 12 10.5z"
                />
              </svg>
            )}
          </button>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => onBg(e.target.files?.[0] ?? null)}
          />
        </div>

        {error && <p className="lock__err">{error}</p>}

        <button type="submit" className="lock__enter">
          Войти
        </button>
      </form>
    </div>
  )
}
