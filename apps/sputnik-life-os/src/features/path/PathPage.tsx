import { useEffect, useRef, useState } from 'react'
import { ArticleView } from '../../components/ui/ArticleView'
import { BlogCard } from '../../components/ui/BlogCard'
import { createLenis, destroyLenis, prefersReducedMotion } from '../../lib/motion'
import { attachSmoothHPan } from '../../lib/smooth-hpan'
import { stockAt, STOCK } from '../../lib/stock'
import { warmMany } from '../../lib/image-cache'
import { KEYS, loadJson, saveJson, type MilestoneData } from '../../lib/store'
import type { Sphere } from '../../lib/types'
import { PathVisionModal } from './PathVisionModal'
import './PathPage.css'

const AGES = Array.from({ length: (150 - 30) / 5 + 1 }, (_, i) => 30 + i * 5)

/** 30 лет = 2028. Дальше каждый шаг возраста +5 = +5 календарных лет. */
function yearForAge(age: number): number {
  return 2028 + (age - 30)
}

function yearLabel(age: number): string {
  return `${yearForAge(age)} год`
}

function defaultSpheres(): Sphere[] {
  return [
    { id: 'work', name: 'Работа', yearlyGoalsArray: {}, months: {} },
    { id: 'finance', name: 'Финансы', yearlyGoalsArray: {}, months: {} },
    { id: 'health', name: 'Здоровье Красота', yearlyGoalsArray: {}, months: {} },
    { id: 'soft', name: 'Софт скиллс', yearlyGoalsArray: {}, months: {} },
    { id: 'bright', name: 'Яркость', yearlyGoalsArray: {}, months: {} },
    { id: 'family', name: 'Семья', yearlyGoalsArray: {}, months: {} },
    { id: 'env', name: 'Окружение', yearlyGoalsArray: {}, months: {} },
    { id: 'logic', name: 'Личное', yearlyGoalsArray: {}, months: {} },
  ]
}

function mediaKey(sphereId: string, slot: string) {
  return `${sphereId}:${slot}`
}

function SphereTimelinePanel({
  sphere,
  milestones,
  onOpenAge,
}: {
  sphere: Sphere
  milestones: Record<string, MilestoneData>
  onOpenAge: (age: number) => void
}) {
  const panelRef = useRef<HTMLElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [trackW, setTrackW] = useState(0)
  const [elevated, setElevated] = useState(false)
  const [panProgress, setPanProgress] = useState(0)

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setTrackW(el.scrollWidth))
    ro.observe(el)
    setTrackW(el.scrollWidth)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    const panel = panelRef.current
    if (!scroller || !track || !panel) return
    return attachSmoothHPan(scroller, track, { onWheelTarget: panel, ease: 0.2 }).destroy
  }, [])

  useEffect(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!scroller || !track) return
    const update = () => {
      const max = Math.max(1, track.scrollWidth - scroller.clientWidth)
      const m = /translate3d\((-?[\d.]+)px/.exec(track.style.transform || '')
      const x = m ? Math.abs(parseFloat(m[1])) : 0
      setPanProgress(Math.min(1, x / max))
    }
    const id = window.setInterval(update, 50)
    return () => clearInterval(id)
  }, [])

  const beamW = 40 + panProgress * Math.max(trackW - 40, 0)
  const beamOpacity = panProgress < 0.05 ? 0.35 + panProgress * 13 : 1

  return (
    <div
      ref={wrapRef}
      className={`path-sphere-wrap${elevated ? ' is-elevated' : ''}`}
    >
      <h2 className="path-sphere__title">{sphere.name}</h2>
      <section
        ref={panelRef}
        className="path-sphere"
        data-path-sphere
        aria-label={`Path — ${sphere.name}`}
      >
        <div className="path-sphere__scroller" ref={scrollerRef} data-lenis-prevent>
          <div className="path-sphere__track path-sphere__track--blog" ref={trackRef}>
            <div className="path-sphere__rail" aria-hidden>
              <div className="path-sphere__rail-bg" />
              <div
                className="path-sphere__rail-beam"
                style={{ width: beamW, opacity: beamOpacity }}
              />
            </div>

            {AGES.map((age, i) => {
              const text = milestones[String(age)]?.spherePaths?.[sphere.id] ?? ''
              const trimmed = text.trim()
              const storedTitle = milestones[String(age)]?.sphereTitles?.[sphere.id]?.trim()
              const firstLine = trimmed.split('\n').map((s) => s.trim()).find(Boolean) ?? ''
              const title = storedTitle || firstLine || 'Заголовок'
              return (
                <div key={age} className="path-blog-slot">
                  <div className="path-blog-slot__marker">
                    <span className="path-blog-slot__dot" aria-hidden />
                    <span className="path-blog-slot__age">{yearForAge(age)}</span>
                  </div>
                  <BlogCard
                    title={title}
                    description={trimmed || 'Открой, чтобы написать путь.'}
                    image={stockAt(i + sphere.id.length)}
                    meta={`${sphere.name} · ${yearLabel(age)}`}
                    onClick={() => onOpenAge(age)}
                    elevateOnHover
                    pathMode
                    onHotChange={setElevated}
                  />
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}

export function PathPage() {
  const [spheres, setSpheres] = useState<Sphere[]>(() => {
    const fromStore = loadJson<Sphere[]>(KEYS.spheres, [])
    if (fromStore.length) return fromStore
    return defaultSpheres()
  })
  const [milestones, setMilestones] = useState<Record<string, MilestoneData>>(() =>
    loadJson(KEYS.milestones, {}),
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { fetchSyncBundle } = await import('../../lib/sync')
      const bundle = await fetchSyncBundle()
      if (cancelled) return
      if (bundle.spheres.length) setSpheres(bundle.spheres)
      if (Object.keys(bundle.milestones).length) {
        setMilestones(bundle.milestones)
        saveJson(KEYS.milestones, bundle.milestones)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
  const [articleAge, setArticleAge] = useState<number | null>(null)
  const [articleSphereId, setArticleSphereId] = useState<string | null>(null)
  const [editingAge, setEditingAge] = useState<number | null>(null)
  const [articleDraft, setArticleDraft] = useState('')
  const [articleTitle, setArticleTitle] = useState('')

  useEffect(() => {
    if (prefersReducedMotion()) return
    const lenis = createLenis()
    return () => destroyLenis(lenis)
  }, [])

  useEffect(() => {
    void warmMany(STOCK)
  }, [])

  const getSpherePath = (age: number, sphereId: string) =>
    milestones[String(age)]?.spherePaths?.[sphereId] ?? ''

  const getSphereTitle = (age: number, sphereId: string) =>
    milestones[String(age)]?.sphereTitles?.[sphereId]?.trim() ?? ''

  const saveSpherePath = (age: number, sphereId: string, text: string, title?: string) => {
    const prev = milestones[String(age)] ?? { spherePaths: {} }
    const next = {
      ...milestones,
      [String(age)]: {
        ...prev,
        spherePaths: { ...prev.spherePaths, [sphereId]: text },
        sphereTitles: {
          ...(prev.sphereTitles ?? {}),
          ...(title != null ? { [sphereId]: title } : {}),
        },
      },
    }
    setMilestones(next)
    saveJson(KEYS.milestones, next)
  }

  const setMedia = (age: number, key: string, url: string) => {
    const prev = milestones[String(age)] ?? { spherePaths: {} }
    const next = {
      ...milestones,
      [String(age)]: {
        ...prev,
        media: { ...(prev.media ?? {}), [key]: url },
      },
    }
    setMilestones(next)
    saveJson(KEYS.milestones, next)
  }

  const openArticle = (age: number, sphereId: string) => {
    setArticleAge(age)
    setArticleSphereId(sphereId)
    setArticleDraft(getSpherePath(age, sphereId))
    setArticleTitle(getSphereTitle(age, sphereId))
  }

  const closeArticle = () => {
    if (articleAge != null && articleSphereId) {
      saveSpherePath(articleAge, articleSphereId, articleDraft, articleTitle)
    }
    setArticleAge(null)
    setArticleSphereId(null)
  }

  const articleSphere = spheres.find((s) => s.id === articleSphereId)
  const ageKey = articleAge != null ? String(articleAge) : ''
  const media = (ageKey && milestones[ageKey]?.media) || {}
  const sid = articleSphereId ?? ''

  const hero =
    media[mediaKey(sid, 'hero')] ||
    (articleAge != null ? stockAt(articleAge) : stockAt(0))

  const extraKeys = Object.keys(media)
    .filter((k) => k.startsWith(`${sid}:img:`) || k.startsWith(`${sid}:extra:`))
    .sort()
  const images = [
    ...[0, 1, 2].map(
      (i) =>
        media[mediaKey(sid, `img:${i}`)] ||
        (articleAge != null ? stockAt(articleAge + i + 1) : stockAt(i)),
    ),
    ...extraKeys.map((k) => media[k]).filter(Boolean),
  ]

  const addImage = (url: string) => {
    if (articleAge == null || !articleSphereId) return
    const id = `extra:${Date.now()}`
    setMedia(articleAge, mediaKey(articleSphereId, id), url)
  }

  return (
    <div className="path">
      <header className="page-head path__head">
        <h1>This Is The Way</h1>
      </header>

      <div className="path__stack">
        {spheres.map((s) => (
          <SphereTimelinePanel
            key={s.id}
            sphere={s}
            milestones={milestones}
            onOpenAge={(age) => openArticle(age, s.id)}
          />
        ))}
      </div>

      <ArticleView
        open={articleAge != null && !!articleSphere}
        article={
          articleAge != null && articleSphere
            ? {
                title: articleTitle,
                ageLabel: yearLabel(articleAge),
                kicker: articleSphere.name,
                body: articleDraft,
                heroImage: hero,
                images,
                editable: true,
              }
            : null
        }
        onTitleChange={setArticleTitle}
        onBodyChange={setArticleDraft}
        onReplaceImage={(slot, url) => {
          if (articleAge == null || !articleSphereId) return
          setMedia(articleAge, mediaKey(articleSphereId, slot), url)
        }}
        onAddImage={addImage}
        onClose={closeArticle}
        footer={
          <>
            <button
              type="button"
              className="hud-btn"
              onClick={() => {
                if (articleAge != null && articleSphereId) {
                  saveSpherePath(articleAge, articleSphereId, articleDraft, articleTitle)
                }
              }}
            >
              Сохранить
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={() => {
                if (articleAge != null) {
                  closeArticle()
                  setEditingAge(articleAge)
                }
              }}
            >
              Все сферы vision
            </button>
          </>
        }
      />

      {editingAge !== null && (
        <PathVisionModal
          age={editingAge}
          spheres={spheres}
          getSpherePath={(id) => getSpherePath(editingAge, id)}
          onSaveSpherePath={(id, text) => saveSpherePath(editingAge, id, text)}
          onClose={() => setEditingAge(null)}
        />
      )}
    </div>
  )
}
