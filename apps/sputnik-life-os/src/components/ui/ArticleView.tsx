import { createPortal } from 'react-dom'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ImageReplaceBtn, readFileAsDataUrl } from './image-replace-btn'
import { stockAt, splitParagraphs } from '../../lib/stock'
import './ArticleView.css'

export type ArticleBlock = {
  title: string
  ageLabel?: string
  kicker?: string
  body: string
  heroImage?: string
  images?: string[]
  editable?: boolean
}

type Props = {
  open: boolean
  article: ArticleBlock | null
  onClose: () => void
  footer?: ReactNode
  onBodyChange?: (body: string) => void
  onTitleChange?: (title: string) => void
  onReplaceImage?: (slot: string, dataUrl: string) => void
  onAddImage?: (dataUrl: string) => void
}

export function ArticleView({
  open,
  article,
  onClose,
  footer,
  onBodyChange,
  onTitleChange,
  onReplaceImage,
  onAddImage,
}: Props) {
  const [lightbox, setLightbox] = useState<string | null>(null)
  const addRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      setLightbox(null)
      return
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightbox) setLightbox(null)
        else onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    document.body.classList.add('overflow-hidden')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('overflow-hidden')
    }
  }, [open, onClose, lightbox])

  if (!open || !article) return null

  const paras = splitParagraphs(article.body)
  const floats = article.images?.length
    ? article.images
    : [stockAt(1), stockAt(3), stockAt(5)].filter(Boolean)
  const hero = article.heroImage || floats[0] || stockAt(0)

  return createPortal(
    <div
      className="article-fs"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onWheel={(e) => e.stopPropagation()}
    >
      <button type="button" className="article-fs__close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <article
        className="article-fs__sheet"
        onMouseDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <div className="article-fs__hero" style={{ backgroundImage: `url(${hero})` }}>
          <button
            type="button"
            className="article-fs__hero-hit"
            aria-label="Open image"
            onClick={() => setLightbox(hero)}
          />
          {onReplaceImage ? (
            <ImageReplaceBtn onReplace={(url) => onReplaceImage('hero', url)} />
          ) : null}
        </div>
        <div className="article-fs__inner">
          {article.kicker ? <p className="article-fs__kicker">{article.kicker}</p> : null}
          {article.editable && onTitleChange ? (
            <label className="article-fs__title-label" htmlFor="article-title-field">
              Заголовок
            </label>
          ) : null}
          <div className="article-fs__title-row">
            {article.editable && onTitleChange ? (
              <textarea
                id="article-title-field"
                className="article-fs__title article-fs__title-input"
                value={article.title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder="Заголовок карточки на странице Путь"
                rows={2}
              />
            ) : (
              <h1 className="article-fs__title">{article.title}</h1>
            )}
            {article.ageLabel ? <span className="article-fs__age">{article.ageLabel}</span> : null}
          </div>
          <div className="article-fs__body">
            {article.editable && onBodyChange ? (
              <textarea
                className="article-fs__editor"
                value={article.body}
                onChange={(e) => onBodyChange(e.target.value)}
                placeholder="Опиши видение этого возраста…"
                rows={12}
              />
            ) : paras.length === 0 ? (
              <p className="article-fs__empty">Текст пока пуст — добавь описание цели.</p>
            ) : (
              paras.map((p, i) => (
                <div key={i} className="article-fs__block">
                  <p>{p}</p>
                </div>
              ))
            )}

            <div className="article-fs__gallery">
              {floats.map((src, i) => (
                <div key={`slot-${i}`} className="article-fs__slot">
                  <button
                    type="button"
                    className="article-fs__slot-open"
                    onClick={() => setLightbox(src)}
                  >
                    <img src={src} alt="" />
                  </button>
                  {onReplaceImage ? (
                    <ImageReplaceBtn onReplace={(url) => onReplaceImage(`img:${i}`, url)} />
                  ) : null}
                </div>
              ))}
              {onAddImage ? (
                <button
                  type="button"
                  className="article-fs__add"
                  onClick={() => addRef.current?.click()}
                >
                  + Картинка
                  <input
                    ref={addRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (!f) return
                      onAddImage(await readFileAsDataUrl(f))
                    }}
                  />
                </button>
              ) : null}
            </div>
          </div>
          {footer ? <div className="article-fs__foot">{footer}</div> : null}
        </div>

        {lightbox ? (
          <div
            className="article-fs__lightbox"
            role="dialog"
            aria-label="Image preview"
            onMouseDown={(e) => {
              e.stopPropagation()
              setLightbox(null)
            }}
          >
            <img
              src={lightbox}
              alt=""
              onMouseDown={(e) => e.stopPropagation()}
            />
            <button
              type="button"
              className="article-fs__lightbox-x"
              onClick={() => setLightbox(null)}
              aria-label="Close preview"
            >
              ×
            </button>
          </div>
        ) : null}
      </article>
    </div>,
    document.body,
  )
}
