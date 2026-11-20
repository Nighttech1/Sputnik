import { useEffect, useState } from 'react'
import type { Sphere } from '../../lib/types'
import './PathVisionModal.css'

type Props = {
  age: number
  spheres: Sphere[]
  getSpherePath: (sphereId: string) => string
  onSaveSpherePath: (sphereId: string, text: string) => void
  onClose: () => void
}

const QUOTE =
  'The foundation you build now defines the empire of your future. – Path Vision'

export function PathVisionModal({
  age,
  spheres,
  getSpherePath,
  onSaveSpherePath,
  onClose,
}: Props) {
  const [selected, setSelected] = useState(0)
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {}
    for (const s of spheres) m[s.id] = getSpherePath(s.id)
    return m
  })
  const [dirty, setDirty] = useState(false)
  const sync = new Date().toLocaleTimeString('en-GB', { hour12: false })

  const commit = () => {
    for (const s of spheres) {
      onSaveSpherePath(s.id, drafts[s.id] ?? '')
    }
    setDirty(false)
  }

  const flushClose = () => {
    commit()
    onClose()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') flushClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, spheres, age])

  const sphere = spheres[selected] ?? spheres[0]

  return (
    <div
      className="path-vision"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) flushClose()
      }}
    >
      <div className="path-vision__window" onMouseDown={(e) => e.stopPropagation()}>
        <header className="path-vision__top">
          <h2>{2028 + (age - 30)} год</h2>
          <button type="button" onClick={flushClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="path-vision__body">
          <nav className="path-vision__rail" aria-label="Spheres">
            {spheres.map((s, i) => (
              <button
                key={s.id}
                type="button"
                className={i === selected ? 'is-active' : ''}
                onClick={() => setSelected(i)}
              >
                {s.name}
              </button>
            ))}
          </nav>

          <div className="path-vision__main">
            <blockquote>{QUOTE}</blockquote>
            {sphere ? (
              <>
                <div className="path-vision__sphere-label">{sphere.name}</div>
                <textarea
                  value={drafts[sphere.id] ?? ''}
                  onChange={(e) => {
                    setDrafts({ ...drafts, [sphere.id]: e.target.value })
                    setDirty(true)
                  }}
                  placeholder="Vision for this sphere at this age…"
                  rows={10}
                />
              </>
            ) : (
              <p className="path-vision__empty">Нет сфер — создай на Objectives.</p>
            )}
          </div>
        </div>

        <footer className="path-vision__foot">
          <span>LAST_SYNC: {sync}</span>
          <div className="path-vision__actions">
            <button type="button" className="hud-btn" onClick={commit} disabled={!dirty && false}>
              COMMIT_CHANGES
            </button>
            <button type="button" className="path-vision__ghost">
              ACTIVE
            </button>
            <button type="button" className="path-vision__ghost" onClick={flushClose}>
              CLOSE
            </button>
          </div>
          <span className="ok">DATA_INTEGRITY: OPTIMAL</span>
        </footer>
      </div>
    </div>
  )
}
