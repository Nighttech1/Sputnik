/** One-shot image warm cache — blob URLs for data:/http(s) sources. */
const blobBySrc = new Map<string, string>()
const inflight = new Map<string, Promise<string>>()

function isCacheable(src: string): boolean {
  return Boolean(src) && (src.startsWith('data:') || src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:'))
}

/** Return cached blob: URL if ready, else original src (warm in background). */
export function cachedUrl(src: string | undefined | null): string {
  if (!src) return ''
  if (src.startsWith('blob:')) return src
  const hit = blobBySrc.get(src)
  if (hit) return hit
  void warm(src)
  return src
}

export async function warm(src: string | undefined | null): Promise<string> {
  if (!src || !isCacheable(src)) return src || ''
  if (src.startsWith('blob:')) return src
  const hit = blobBySrc.get(src)
  if (hit) return hit
  const pending = inflight.get(src)
  if (pending) return pending

  const job = (async () => {
    try {
      const res = await fetch(src)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      blobBySrc.set(src, url)
      // Decode once so first paint is instant
      await new Promise<void>((resolve) => {
        const img = new Image()
        img.onload = () => resolve()
        img.onerror = () => resolve()
        img.src = url
      })
      return url
    } catch {
      return src
    } finally {
      inflight.delete(src)
    }
  })()

  inflight.set(src, job)
  return job
}

export async function warmMany(srcs: Array<string | undefined | null>): Promise<void> {
  const uniq = [...new Set(srcs.filter((s): s is string => Boolean(s)))]
  await Promise.all(uniq.map((s) => warm(s)))
}

export function revokeAllImageCache(): void {
  for (const url of blobBySrc.values()) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      /* ignore */
    }
  }
  blobBySrc.clear()
  inflight.clear()
}
