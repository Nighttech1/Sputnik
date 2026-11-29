import { stampObjectiveTitles } from '../../../../Sputnik шаблон html/backend/objective-titles-v1.mjs'
import { reconcileTaskCompletion } from '../../../../Sputnik шаблон html/backend/task-completion-v1.mjs'
import { KEYS, loadJson, saveJsonBatch, type CalendarEvent } from './store'
import type { Sphere } from './types'

export { newerTitle, titleStamp } from '../../../../Sputnik шаблон html/backend/objective-titles-v1.mjs'

const offsetKey = 'sputnik.serverClockOffsetMs'
let anchor: { local: number; wall: number; server: number } | undefined

export function observeServerClock(response: Response, start: number) {
  const received = performance.now()
  const elapsed = received - start
  const server = Number(response.headers.get('X-Sputnik-Time'))
  if (!Number.isSafeInteger(server) || server <= 0 || elapsed > 2000) return
  const estimated = server + elapsed / 2
  anchor = {local: received, wall: Date.now(), server: estimated}
  localStorage.setItem(offsetKey, String(Math.round(estimated - anchor.wall)))
}

export function timestampRenames(previous: Sphere[], next: Sphere[], preserveTimed = false) {
  // Some mobile browsers pause their monotonic clock during sleep. Count elapsed
  // wall time as well so an offline rename after waking keeps its actual order.
  const now = anchor ? anchor.server + Math.max(performance.now() - anchor.local, Date.now() - anchor.wall) :
    Date.now() + (Number(localStorage.getItem(offsetKey)) || 0)
  return stampObjectiveTitles(previous, next, Math.round(now), () => crypto.randomUUID(), preserveTimed)
}

function saveLinkedSections(
  previousSpheres: Sphere[], previousEvents: CalendarEvent[],
  nextSpheres: Sphere[], nextEvents: CalendarEvent[],
) {
  const result = reconcileTaskCompletion(previousSpheres, previousEvents, nextSpheres, nextEvents)
  const writes: [string, unknown][] = []
  if (result.spheres !== previousSpheres && (previousSpheres.length || result.spheres.length)) {
    writes.push([KEYS.spheres, result.spheres])
  }
  if (result.calendarEvents !== previousEvents && (previousEvents.length || result.calendarEvents.length)) {
    writes.push([KEYS.calendarEvents, result.calendarEvents])
  }
  saveJsonBatch(writes)
  return result
}

export function saveObjectiveChanges(next: Sphere[]) {
  const previous = loadJson<Sphere[]>(KEYS.spheres, [])
  const events = loadJson<CalendarEvent[]>(KEYS.calendarEvents, [])
  return saveLinkedSections(previous, events, timestampRenames(previous, next), events).spheres
}

export function saveCalendarChanges(edit: (events: CalendarEvent[]) => CalendarEvent[]) {
  const spheres = loadJson<Sphere[]>(KEYS.spheres, [])
  const events = loadJson<CalendarEvent[]>(KEYS.calendarEvents, [])
  return saveLinkedSections(spheres, events, spheres, edit(events))
}
