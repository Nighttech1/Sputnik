import { stampObjectiveTitles } from '../../../../Sputnik шаблон html/backend/objective-titles-v1.mjs'
import { KEYS, loadJson, saveJson } from './store'
import type { Sphere } from './types'

export { newerTitle, titleStamp } from '../../../../Sputnik шаблон html/backend/objective-titles-v1.mjs'

const offsetKey = 'sputnik.serverClockOffsetMs'
let anchor: { local: number; server: number } | undefined

export function observeServerClock(response: Response, start: number) {
  const received = performance.now()
  const elapsed = received - start
  const server = Number(response.headers.get('X-Sputnik-Time'))
  if (!Number.isSafeInteger(server) || server <= 0 || elapsed > 2000) return
  const estimated = server + elapsed / 2
  anchor = {local: received, server: estimated}
  localStorage.setItem(offsetKey, String(Math.round(estimated - Date.now())))
}

export function timestampRenames(previous: Sphere[], next: Sphere[], preserveTimed = false) {
  const now = anchor ? anchor.server + performance.now() - anchor.local :
    Date.now() + (Number(localStorage.getItem(offsetKey)) || 0)
  return stampObjectiveTitles(previous, next, Math.round(now), () => crypto.randomUUID(), preserveTimed)
}

export function saveObjectiveChanges(next: Sphere[]) {
  const stamped = timestampRenames(loadJson<Sphere[]>(KEYS.spheres, []), next)
  saveJson(KEYS.spheres, stamped)
  return stamped
}
