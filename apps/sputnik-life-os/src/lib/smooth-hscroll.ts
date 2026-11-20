/** Smooth horizontal wheel scroll via rAF lerp — avoids janky native jump. */
export function attachSmoothHScroll(
  el: HTMLElement,
  opts?: { ease?: number; onPanel?: HTMLElement },
): () => void {
  const ease = opts?.ease ?? 0.22
  let target = el.scrollLeft
  let current = el.scrollLeft
  let raf = 0
  let running = false

  const maxScroll = () => Math.max(0, el.scrollWidth - el.clientWidth)

  const tick = () => {
    current += (target - current) * ease
    if (Math.abs(target - current) < 0.4) {
      current = target
      el.scrollLeft = current
      running = false
      raf = 0
      return
    }
    el.scrollLeft = current
    raf = requestAnimationFrame(tick)
  }

  const start = () => {
    if (running) return
    running = true
    raf = requestAnimationFrame(tick)
  }

  const onWheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) < 0.5 && Math.abs(e.deltaX) < 0.5) return
    e.preventDefault()
    e.stopPropagation()
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    target = Math.min(maxScroll(), Math.max(0, target + delta * 1.15))
    start()
  }

  const sync = () => {
    // if user dragged scrollbar (hidden) or programmatic
    if (!running) {
      target = el.scrollLeft
      current = el.scrollLeft
    }
  }

  const listenTarget = opts?.onPanel ?? el
  listenTarget.addEventListener('wheel', onWheel, { passive: false })
  el.addEventListener('scroll', sync, { passive: true })

  return () => {
    listenTarget.removeEventListener('wheel', onWheel)
    el.removeEventListener('scroll', sync)
    if (raf) cancelAnimationFrame(raf)
  }
}
