import Lenis from 'lenis'
import gsap from 'gsap'

/** Canonical mobile breakpoint (matches responsive-mobile-web md). */
export const MOBILE_MAX_PX = 767

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function isMobileViewport(): boolean {
  return window.matchMedia(`(max-width: ${MOBILE_MAX_PX}px)`).matches
}

/**
 * Document Lenis on phones often fights the finger — prefer native scroll &lt;768.
 * Nested/wrapper Lenis keeps syncTouch for finger inside scroll containers.
 */
export function createLenis(wrapper?: HTMLElement | null): Lenis | null {
  if (prefersReducedMotion()) return null

  const mobile = isMobileViewport()

  // Page-level: native touch on mobile (touch-action pan-y via .touch-native)
  if (!wrapper && mobile) {
    document.documentElement.classList.add('touch-native')
    document.documentElement.classList.remove('lenis')
    return null
  }

  const content = wrapper?.firstElementChild as HTMLElement | undefined
  const lenis = new Lenis({
    duration: mobile ? 0.95 : 1.1,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    // Lenis 1.3.x — sync finger with scroll when Lenis owns the surface
    syncTouch: Boolean(wrapper) || mobile,
    syncTouchLerp: mobile ? 0.12 : 0.075,
    touchInertiaExponent: 1.35,
    ...(wrapper && content ? { wrapper, content } : {}),
  })

  let rafId = 0
  function raf(time: number) {
    lenis.raf(time)
    rafId = requestAnimationFrame(raf)
  }
  rafId = requestAnimationFrame(raf)
  ;(lenis as Lenis & { __rafId?: number }).__rafId = rafId
  if (!wrapper) {
    document.documentElement.classList.add('lenis')
    document.documentElement.classList.remove('touch-native')
  }
  return lenis
}

export function destroyLenis(lenis: Lenis | null) {
  if (!lenis) {
    document.documentElement.classList.remove('touch-native')
    return
  }
  const id = (lenis as Lenis & { __rafId?: number }).__rafId
  if (id) cancelAnimationFrame(id)
  lenis.destroy()
  document.documentElement.classList.remove('lenis')
  document.documentElement.classList.remove('touch-native')
}

export function animateBoardEnter(root: HTMLElement) {
  // Never leave the board stuck at opacity 0 (crash mid-tween / reduced motion).
  root.style.opacity = '1'
  if (prefersReducedMotion()) {
    root.style.transform = ''
    return
  }
  const cols = root.querySelectorAll('[data-col]')
  gsap.fromTo(
    root,
    { opacity: 0, scale: 0.97 },
    {
      opacity: 1,
      scale: 1,
      duration: 0.18,
      ease: 'power2.out',
      onComplete: () => {
        root.style.opacity = '1'
        root.style.transform = ''
      },
    },
  )
  if (cols.length) {
    gsap.fromTo(
      cols,
      { opacity: 0, y: 16 },
      { opacity: 1, y: 0, duration: 0.2, stagger: 0.06, ease: 'power2.out', delay: 0.05 },
    )
  }
}
