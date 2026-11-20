import {
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type MouseEvent,
} from 'react'
import './card-3d.css'

type Props = {
  children: ReactNode
  className?: string
  maxTilt?: number
}

/** Aceternity-style 3D tilt on hover */
export function Card3D({ children, className = '', maxTilt = 12 }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [style, setStyle] = useState<CSSProperties>({})

  const onMove = (e: MouseEvent) => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    const rx = (0.5 - y) * maxTilt
    const ry = (x - 0.5) * maxTilt
    setStyle({
      transform: `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) scale3d(1.02,1.02,1.02)`,
    })
  }

  const onLeave = () => {
    setStyle({ transform: 'perspective(900px) rotateX(0) rotateY(0) scale3d(1,1,1)' })
  }

  return (
    <div
      ref={ref}
      className={`card-3d ${className}`.trim()}
      style={style}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
    >
      <div className="card-3d__inner">{children}</div>
    </div>
  )
}
