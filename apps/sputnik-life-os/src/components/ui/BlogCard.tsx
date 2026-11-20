import { useEffect, useState } from 'react'
import { cachedUrl, warm } from '../../lib/image-cache'
import './BlogCard.css'

/** Idle Path board card — Client-tuned so 3-line title fits */
export const PATH_CARD_IDLE = { w: 320, h: 312 } as const
/** Hover elevate ≈ idle × 1.3 (was 338×305 when idle was 260×236) */
export const PATH_CARD_HOT = { w: 416, h: 406 } as const

type Props = {
  title: string
  description: string
  image: string
  meta?: string
  onClick?: () => void
  elevateOnHover?: boolean
  pathMode?: boolean
  onHotChange?: (hot: boolean) => void
}

export function BlogCard({
  title,
  description,
  image,
  meta,
  onClick,
  elevateOnHover,
  pathMode,
  onHotChange,
}: Props) {
  const [hot, setHot] = useState(false)
  const [imgSrc, setImgSrc] = useState(() => cachedUrl(image) || image)
  useEffect(() => {
    let alive = true
    setImgSrc(cachedUrl(image) || image)
    void warm(image).then((u) => {
      if (alive) setImgSrc(cachedUrl(u) || u)
    })
    return () => {
      alive = false
    }
  }, [image])
  return (
    <button
      type="button"
      className={[
        'blog-card',
        elevateOnHover ? 'blog-card--elevate' : '',
        pathMode ? 'blog-card--path' : '',
        hot ? 'is-hot' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
      onMouseEnter={() => {
        setHot(true)
        onHotChange?.(true)
      }}
      onMouseLeave={() => {
        setHot(false)
        onHotChange?.(false)
      }}
      style={
        hot && pathMode
          ? { width: PATH_CARD_HOT.w, height: PATH_CARD_HOT.h }
          : undefined
      }
    >
      <div className="blog-card__media">
        <img
          src={imgSrc}
          alt=""
          decoding="async"
          loading={pathMode ? 'eager' : 'lazy'}
        />
      </div>
      <div className="blog-card__body">
        {meta && !pathMode ? <div className="blog-card__meta">{meta}</div> : null}
        <h3 className="blog-card__title">{title || 'Без названия'}</h3>
        {!pathMode ? <p className="blog-card__desc">{description}</p> : null}
      </div>
    </button>
  )
}
