import { useEffect, useState } from 'react'
import { SphereBoard } from './SphereBoard'
import { SphereHudIcon } from './SphereHudIcon'
import { loadSpheres } from '../../lib/sync'
import { saveObjectiveChanges } from '../../lib/objective-titles'
import { KEYS, loadJson } from '../../lib/store'
import { cachedUrl, warm } from '../../lib/image-cache'
import type { Sphere } from '../../lib/types'
import { DEMO_SPHERE } from '../../lib/mock-data'
import './ObjectivesPage.css'

export const DEFAULT_SPHERES: Sphere[] = [
  { ...DEMO_SPHERE, id: 'work', name: 'Работа' },
  { id: 'finance', name: 'Финансы', yearlyGoalsArray: {}, months: {} },
  { id: 'health', name: 'Здоровье Красота', yearlyGoalsArray: {}, months: {} },
  { id: 'soft', name: 'Софт скиллс', yearlyGoalsArray: {}, months: {} },
  { id: 'bright', name: 'Яркость', yearlyGoalsArray: {}, months: {} },
  { id: 'family', name: 'Семья', yearlyGoalsArray: {}, months: {} },
  { id: 'env', name: 'Окружение', yearlyGoalsArray: {}, months: {} },
  { id: 'logic', name: 'Личное', yearlyGoalsArray: {}, months: {} },
]

function TrapezoidBar({ pct }: { pct: number }) {
  return (
    <div className="trap-bar" aria-hidden>
      <div className="trap-bar__fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  )
}

function currentMonthKey() {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`
}

export function ObjectivesPage() {
  const [openId, setOpenId] = useState<string | null>(null)
  const [spheres, setSpheres] = useState<Sphere[]>(() => {
    const local = loadJson<Sphere[]>(KEYS.spheres, [])
    return local.length ? local : DEFAULT_SPHERES
  })

  useEffect(() => {
    let alive = true
    loadSpheres().then((res) => {
      if (!alive) return
      if (res.source === 'sync' && res.spheres.length) {
        setSpheres(res.spheres)
      }
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const refresh = () => {
      const next = loadJson<Sphere[]>(KEYS.spheres, [])
      setSpheres(next)
      setOpenId(id => id && next.some(s => s.id === id) ? id : null)
    }
    window.addEventListener('sputnik-remote-applied', refresh)
    const onStorage = (e: StorageEvent) => { if (e.key === KEYS.spheres) refresh() }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('sputnik-remote-applied', refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const active =
    spheres.find((s) => s.id === openId) ??
    (openId === DEMO_SPHERE.id ? DEMO_SPHERE : spheres[0]) ??
    DEMO_SPHERE

  const mk = currentMonthKey()
  const year = String(new Date().getFullYear())

  return (
    <div className="objectives">
      <header className="page-head objectives__head">
        <div>
          <h1>Core Objectives</h1>
        </div>
      </header>

      <div className="objectives__grid">
        {spheres.map((s) => {
          const yearly = s.yearlyGoalsArray[year] ?? Object.values(s.yearlyGoalsArray).flat()
          const monthGoals = s.months[mk]?.goals ?? []
          return (
            <div key={s.id} className="sphere-card-wrap">
              <button
                type="button"
                className={`sphere-card gradient-card${s.image ? ' sphere-card--photo' : ''}`}
                style={
                  s.image
                    ? {
                        backgroundColor: '#010b14',
                        backgroundImage: `linear-gradient(180deg, rgba(1,11,20,.35), rgba(1,11,20,.92)), url(${JSON.stringify(cachedUrl(s.image) || s.image)})`,
                      }
                    : undefined
                }
                onClick={() => {
                  if (s.image) void warm(s.image)
                  setOpenId(s.id)
                }}
                onWheel={(e) => {
                  const el = e.currentTarget.querySelector('.sphere-card__scroll')
                  if (!el) return
                  if ((el as HTMLElement).scrollHeight > (el as HTMLElement).clientHeight) {
                    e.stopPropagation()
                  }
                }}
              >
                <span className="sphere-card__folder" aria-hidden>
                  <SphereHudIcon id={s.id} />
                </span>
                <span className="sphere-card__name">{s.name}</span>
                <div
                  className="sphere-card__scroll"
                  data-lenis-prevent
                  onWheel={(e) => {
                    const t = e.currentTarget
                    if (t.scrollHeight > t.clientHeight) {
                      e.stopPropagation()
                      e.preventDefault()
                      t.scrollTop += e.deltaY
                    }
                  }}
                >
                  <ul className="sphere-card__yearly">
                    {(yearly.length ? yearly : [{ id: 'x', text: 'Нет годовых целей', progress: 0 }])
                      .slice(0, 8)
                      .map((y) => {
                        const childMonths = monthGoals.filter((g) => g.yearlyGoalId === y.id)
                        return (
                          <li key={y.id} className="sphere-card__year-block">
                            <div className="sphere-card__year-row">
                              <span>{y.text}</span>
                              <em>{y.progress ?? 0}%</em>
                            </div>
                            <TrapezoidBar pct={y.progress ?? 0} />
                            {childMonths.length ? (
                              <ul className="sphere-card__monthly">
                                {childMonths.map((g) => (
                                  <li key={g.id}>
                                    <span>{g.text}</span>
                                    <TrapezoidBar pct={g.progress ?? 0} />
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </li>
                        )
                      })}
                  </ul>
                </div>
              </button>
            </div>
          )
        })}
      </div>

      <SphereBoard
        open={openId !== null}
        onClose={() => setOpenId(null)}
        onSphereChange={(s) => {
          const latest = loadJson<Sphere[]>(KEYS.spheres, spheres)
          const next = latest.some(x => x.id === s.id) ? latest.map(x => x.id === s.id ? s : x) : [...latest, s]
          setSpheres(saveObjectiveChanges(next))
        }}
        initial={
          openId && spheres.some((s) => s.id === openId)
            ? active
            : openId === 'sphere-career'
              ? DEMO_SPHERE
              : active
        }
      />
    </div>
  )
}
