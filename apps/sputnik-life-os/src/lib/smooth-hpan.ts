/** Smooth horizontal pan via transform — wheel + finger with fling inertia. */
export type SmoothHPanHandle = {
  destroy: () => void
  panTo: (x: number, instant?: boolean) => void
  panToEnd: (instant?: boolean) => void
  maxPan: () => number
}

export function attachSmoothHPan(
  viewport: HTMLElement,
  track: HTMLElement,
  opts?: { ease?: number; onWheelTarget?: HTMLElement },
): SmoothHPanHandle {
  const ease = opts?.ease ?? 0.18
  let target = 0
  let current = 0
  let velocity = 0
  let raf = 0
  let running = false
  let lastMoveX = 0
  let lastMoveT = 0

  let pointerId: number | null = null
  let originX = 0
  let originY = 0
  let originTarget = 0
  let axis: 'x' | 'y' | null = null
  const AXIS_LOCK = 8
  const FRICTION = 0.95
  const MIN_V = 0.08

  const maxPan = () => {
    const cs = getComputedStyle(viewport)
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
    const view = Math.max(0, viewport.clientWidth - padX)
    return Math.max(0, track.scrollWidth - view)
  }

  const apply = () => {
    track.style.transform = `translate3d(${-current}px, 0, 0)`
  }

  const tick = () => {
    const max = maxPan()
    // Fling coast — always hard-clamp to content end (add-card)
    if (Math.abs(velocity) > MIN_V && pointerId === null) {
      target += velocity
      if (target < 0) {
        target = 0
        velocity = 0
      } else if (target > max) {
        target = max
        velocity = 0
      } else {
        velocity *= FRICTION
      }
    } else if (pointerId === null) {
      velocity = 0
    }

    target = Math.min(max, Math.max(0, target))
    current += (target - current) * ease
    if (current < 0) current = 0
    if (current > max) current = max
    if (Math.abs(target - current) < 0.35 && Math.abs(velocity) <= MIN_V) {
      current = target
      velocity = 0
      apply()
      running = false
      raf = 0
      return
    }
    apply()
    raf = requestAnimationFrame(tick)
  }

  const start = () => {
    if (running) return
    running = true
    raf = requestAnimationFrame(tick)
  }

  const panTo = (x: number, instant?: boolean) => {
    velocity = 0
    target = Math.min(maxPan(), Math.max(0, x))
    if (instant) {
      current = target
      apply()
      return
    }
    start()
  }

  const panToEnd = (instant?: boolean) => {
    requestAnimationFrame(() => {
      panTo(maxPan(), instant)
    })
  }

  const onWheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) < 0.5 && Math.abs(e.deltaX) < 0.5) return
    e.preventDefault()
    e.stopPropagation()
    velocity = 0
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    target = Math.min(maxPan(), Math.max(0, target + delta * 1.15))
    start()
  }

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const t = e.target as HTMLElement | null
    if (t?.closest?.('input, textarea, select, button, a, [contenteditable="true"]')) return
    pointerId = e.pointerId
    originX = e.clientX
    originY = e.clientY
    originTarget = target
    axis = null
    velocity = 0
    lastMoveX = e.clientX
    lastMoveT = performance.now()
  }

  const onPointerMove = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return
    const dx = e.clientX - originX
    const dy = e.clientY - originY
    if (!axis) {
      if (Math.abs(dx) < AXIS_LOCK && Math.abs(dy) < AXIS_LOCK) return
      axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'
      if (axis === 'x') {
        try {
          viewport.setPointerCapture(e.pointerId)
        } catch {
          /* ignore */
        }
      } else {
        pointerId = null
        axis = null
        return
      }
    }
    if (axis !== 'x') return
    e.preventDefault()
    const now = performance.now()
    const dt = Math.max(8, now - lastMoveT)
    const moveDx = e.clientX - lastMoveX
    // px per frame-ish velocity for fling (finger left → content moves right → target decreases)
    velocity = (-moveDx / dt) * 16
    lastMoveX = e.clientX
    lastMoveT = now
    const next = Math.min(maxPan(), Math.max(0, originTarget - dx))
    target = next
    // Soft follow while dragging (less discrete than hard snap)
    current += (next - current) * 0.55
    apply()
    start()
  }

  const endPointer = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return
    if (axis === 'x') {
      try {
        viewport.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      // Amplify fling for finger feel — never past content end
      if (Math.abs(velocity) > 0.5) {
        const max = maxPan()
        velocity *= 10
        target = Math.min(max, Math.max(0, target + velocity * 3.2))
        velocity *= 0.28
        if (target >= max || target <= 0) velocity = 0
      }
      start()
    }
    pointerId = null
    axis = null
  }

  const ro = new ResizeObserver(() => {
    target = Math.min(maxPan(), target)
    current = Math.min(maxPan(), current)
    apply()
  })
  ro.observe(track)
  ro.observe(viewport)

  track.style.willChange = 'transform'
  const prevTouchAction = viewport.style.touchAction
  viewport.style.touchAction = 'pan-y'
  viewport.style.userSelect = 'none'
  apply()

  const listen = opts?.onWheelTarget ?? viewport
  listen.addEventListener('wheel', onWheel, { passive: false })
  viewport.addEventListener('pointerdown', onPointerDown, { passive: true })
  viewport.addEventListener('pointermove', onPointerMove, { passive: false })
  viewport.addEventListener('pointerup', endPointer)
  viewport.addEventListener('pointercancel', endPointer)

  const destroy = () => {
    listen.removeEventListener('wheel', onWheel)
    viewport.removeEventListener('pointerdown', onPointerDown)
    viewport.removeEventListener('pointermove', onPointerMove)
    viewport.removeEventListener('pointerup', endPointer)
    viewport.removeEventListener('pointercancel', endPointer)
    ro.disconnect()
    if (raf) cancelAnimationFrame(raf)
    track.style.transform = ''
    track.style.willChange = ''
    viewport.style.touchAction = prevTouchAction
    viewport.style.userSelect = ''
  }

  return { destroy, panTo, panToEnd, maxPan }
}
