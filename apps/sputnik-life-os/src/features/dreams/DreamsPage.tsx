import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatedTabs } from '../../components/ui/animated-tabs'
import { Card3D } from '../../components/ui/card-3d'
import { ImageReplaceBtn } from '../../components/ui/image-replace-btn'
import {
  Dialog,
  DialogClose,
  DialogContainer,
  DialogContent,
  DialogImage,
  DialogTitle,
  DialogTrigger,
  useDialogOpen,
} from '../../components/ui/linear-modal'
import { stockAt } from '../../lib/stock'
import {
  KEYS,
  loadJson,
  migrateDreamTabs,
  saveJson,
  type Dream,
  type DreamTab,
} from '../../lib/store'
import './DreamsPage.css'

const PLACEHOLDER =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#0A1622"/><stop offset="1" stop-color="#003848"/>
      </linearGradient></defs>
      <rect width="800" height="500" fill="url(#g)"/>
      <circle cx="400" cy="250" r="48" fill="none" stroke="#00E5FF" stroke-opacity="0.35" stroke-width="2"/>
    </svg>`,
  )

const SEED: Dream[] = [
  {
    id: 'd1',
    title: 'Studio loft by the sea',
    description: 'Свет, воздух, океан',
    details: '',
    materials: '',
    imageUrl: '',
  },
  {
    id: 'd2',
    title: 'Ship open-source HUD kit',
    description: 'Craft for the fleet',
    details: '',
    materials: '',
    imageUrl: '',
  },
]

function dreamSrc(d: Dream, i = 0) {
  const tabs = migrateDreamTabs(d)
  const firstTabImg = tabs[0]?.imageUrl?.trim()
  if (firstTabImg) return firstTabImg
  if (d.imageUrl?.trim()) return d.imageUrl
  return stockAt(i)
}

function DreamLinearCard({
  dream,
  index,
  isNew,
  onOpen,
  onSave,
}: {
  dream: Dream
  index: number
  isNew?: boolean
  onOpen: (d: Dream) => void
  onSave: (d: Dream) => void
}) {
  if (isNew) {
    return (
      <div className="dreams__cell">
        <Card3D>
          <Dialog transition={{ type: 'spring', bounce: 0.05, duration: 0.5 }}>
            <DialogTrigger className="dream-lc">
              <DialogImage src={PLACEHOLDER} alt="Add" className="dream-lc__img" />
              <div className="dream-lc__meta">
                <span className="dream-lc__tag">NEW</span>
                <DialogTitle className="dream-lc__title">+ Add dream</DialogTitle>
              </div>
            </DialogTrigger>
            <DialogContainer>
              <DialogContent className="dream-lc-open">
                <DialogClose />
                <NewDreamForm onSave={onSave} />
              </DialogContent>
            </DialogContainer>
          </Dialog>
        </Card3D>
      </div>
    )
  }

  return (
    <div className="dreams__cell">
      <Card3D>
        <button type="button" className="dream-lc" onClick={() => onOpen(dream)}>
          <img src={dreamSrc(dream, index)} alt="" className="dream-lc__img" />
          <div className="dream-lc__meta">
            <h2 className="dream-lc__title">{dream.title || 'Без названия'}</h2>
            {dream.description ? <p className="dream-lc__sub">{dream.description}</p> : null}
          </div>
        </button>
      </Card3D>
    </div>
  )
}

function NewDreamForm({ onSave }: { onSave: (d: Dream) => void }) {
  const { setIsOpen } = useDialogOpen()
  const [draft, setDraft] = useState<Dream>({
    id: `dream-${Date.now()}`,
    title: '',
    description: '',
    details: '',
    materials: '',
    imageUrl: '',
    tabs: [{ id: `t-${Date.now()}`, label: 'Главное', body: '', imageUrl: '' }],
  })

  return (
    <div className="dream-lc-open__body">
      <label>
        Title
        <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      </label>
      <label>
        Описание
        <input
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </label>
      <button
        type="button"
        className="hud-btn"
        onClick={() => {
          onSave(draft)
          setIsOpen(false)
        }}
      >
        Сохранить
      </button>
    </div>
  )
}

function DreamTabsModal({
  dream,
  onSave,
  onClose,
  onDelete,
}: {
  dream: Dream
  onSave: (d: Dream) => void
  onClose: () => void
  onDelete: () => void
}) {
  const [draft, setDraft] = useState<Dream>(() => ({
    ...dream,
    tabs: migrateDreamTabs(dream),
  }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') flushAndClose()
    }
    document.addEventListener('keydown', onKey)
    document.body.classList.add('overflow-hidden')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('overflow-hidden')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  const flushAndClose = () => {
    const tabs = draft.tabs ?? migrateDreamTabs(draft)
    const synced = {
      ...draft,
      tabs,
      imageUrl: tabs[0]?.imageUrl?.trim() || draft.imageUrl || '',
    }
    onSave(synced)
    onClose()
  }

  const tabs = draft.tabs ?? []

  const setTab = (id: string, patch: Partial<DreamTab>) => {
    setDraft((d) => ({
      ...d,
      tabs: (d.tabs ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }))
  }

  const addTab = () => {
    const id = `t-${Date.now()}`
    setDraft((d) => ({
      ...d,
      tabs: [...(d.tabs ?? []), { id, label: `Вкладка ${(d.tabs?.length ?? 0) + 1}`, body: '', imageUrl: '' }],
    }))
  }

  const removeTab = (id: string) => {
    setDraft((d) => ({
      ...d,
      tabs: (d.tabs ?? []).filter((t) => t.id !== id),
    }))
  }

  const animTabs = useMemo(
    () =>
      tabs.map((t) => ({
        id: t.id,
        label: t.label,
          content: (
          <div className="dream-tab-pane">
            <div className="dream-tab-pane__media">
              <img src={t.imageUrl || draft.imageUrl || PLACEHOLDER} alt="" />
              <ImageReplaceBtn
                onReplace={(url) => {
                  setTab(t.id, { imageUrl: url })
                  const isFirst = (draft.tabs ?? [])[0]?.id === t.id
                  if (isFirst) setDraft((d) => ({ ...d, imageUrl: url }))
                }}
              />
            </div>
            <div className="dream-tab-pane__fields">
              <input
                className="dream-tab-pane__tab-title"
                value={t.label}
                onChange={(e) => setTab(t.id, { label: e.target.value })}
                placeholder="Название вкладки"
              />
              <textarea
                className="dream-tab-pane__body"
                rows={12}
                value={t.body}
                onChange={(e) => setTab(t.id, { body: e.target.value })}
                placeholder="Текст вкладки…"
              />
              <div className="dream-tab-pane__row">
                <button type="button" className="dream-lc-open__danger" onClick={() => removeTab(t.id)}>
                  Удалить вкладку
                </button>
              </div>
            </div>
          </div>
        ),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tabs, draft.imageUrl],
  )

  return createPortal(
    <div
      className="dream-fs"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) flushAndClose()
      }}
    >
      <div
        className="dream-fs__sheet"
        onWheel={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="dream-fs__head">
          <div className="dream-fs__titles">
            <input
              className="dream-fs__title"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Название мечты"
            />
            <input
              className="dream-fs__sub"
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="Краткое описание"
            />
          </div>
          <div className="dream-fs__actions">
            <button
              type="button"
              className="dream-fs__icon-btn is-danger"
              onClick={onDelete}
              title="Удалить"
              aria-label="Удалить мечту"
            >
              🗑
            </button>
            <button
              type="button"
              className="dream-fs__icon-btn"
              onClick={flushAndClose}
              title="Закрыть"
              aria-label="Закрыть"
            >
              ×
            </button>
          </div>
        </header>
        <AnimatedTabs tabs={animTabs} onAddTab={addTab} layoutGroup={`dream-${dream.id}`} />
      </div>
    </div>,
    document.body,
  )
}

export function DreamsPage() {
  const [dreams, setDreams] = useState<Dream[]>(() => loadJson(KEYS.dreams, SEED))
  useEffect(() => {
    const refresh = () => {
      setDreams(loadJson(KEYS.dreams, []))
    }
    window.addEventListener('sputnik-remote-applied', refresh)
    return () => window.removeEventListener('sputnik-remote-applied', refresh)
  }, [])
  const [addKey, setAddKey] = useState(0)
  const [open, setOpen] = useState<Dream | null>(null)

  const persist = (next: Dream[]) => {
    setDreams(next)
    saveJson(KEYS.dreams, next)
  }

  const saveDream = (dream: Dream) => {
    const withTabs = { ...dream, tabs: migrateDreamTabs(dream) }
    const exists = dreams.some((d) => d.id === withTabs.id)
    persist(exists ? dreams.map((d) => (d.id === withTabs.id ? withTabs : d)) : [...dreams, withTabs])
    setAddKey((k) => k + 1)
    setOpen(withTabs)
  }

  const deleteDream = (id: string) => {
    if (!confirm('Удалить мечту?')) return
    persist(dreams.filter((d) => d.id !== id))
    setOpen(null)
  }

  const clearAll = () => {
    if (!confirm('Очистить все мечты?')) return
    persist([])
  }

  const blank: Dream = {
    id: `dream-${Date.now()}-${addKey}`,
    title: '',
    description: '',
    details: '',
    materials: '',
    imageUrl: '',
  }

  return (
    <div className="dreams">
      <header className="page-head dreams__head">
        <div>
          <h1>Dreams</h1>
        </div>
        <button type="button" className="dreams__clear" onClick={clearAll}>
          Очистить всё
        </button>
      </header>

      <div className="dreams__board">
        {dreams.map((d, i) => (
          <DreamLinearCard
            key={d.id}
            dream={d}
            index={i}
            onOpen={setOpen}
            onSave={saveDream}
          />
        ))}
        <DreamLinearCard
          key={`add-${addKey}`}
          dream={blank}
          index={dreams.length}
          isNew
          onOpen={() => undefined}
          onSave={saveDream}
        />
      </div>

      {open ? (
        <DreamTabsModal
          dream={open}
          onSave={(d) => {
            const exists = dreams.some((x) => x.id === d.id)
            persist(exists ? dreams.map((x) => (x.id === d.id ? d : x)) : [...dreams, d])
            setOpen(d)
          }}
          onClose={() => setOpen(null)}
          onDelete={() => deleteDream(open.id)}
        />
      ) : null}
    </div>
  )
}
