import { mergeSection, sameValue, type Value } from './section-merge'
import type { CalendarEvent } from './store'

function index(events: CalendarEvent[]) {
  const map = new Map(events.map(e => [e.id, e]))
  if (map.size !== events.length || events.some(e => !e.id || typeof e.title !== 'string')) {
    throw new Error('Обнаружены события без уникального идентификатора. Обе версии сохранены.')
  }
  return map
}

function sameSlot(a: CalendarEvent, b: CalendarEvent) {
  const title = (s: string) => s.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
  return title(a.title) === title(b.title) && Date.parse(a.start) === Date.parse(b.start)
    && Date.parse(a.end) === Date.parse(b.end)
}

// Apply only a change relative to the verified ancestor. Changes to distinct IDs commute.
export function mergeCalendar(base: CalendarEvent[], local: CalendarEvent[], remote: CalendarEvent[]) {
  const original = index(base), device = index(local), merged = index(remote)
  for (const id of new Set([...original.keys(), ...device.keys()])) {
    const was = original.get(id), wanted = device.get(id), now = merged.get(id)
    if (sameValue(wanted, was) || sameValue(wanted, now)) continue
    if (!wanted) {
      if (sameValue(now, was)) merged.delete(id)
    } else if (!was) {
      if (!now && !remote.some(other => !original.has(other.id) && sameSlot(wanted, other))) merged.set(id, wanted)
    } else if (now) {
      const preferLocal = Date.parse(wanted.updatedAt) > Date.parse(now.updatedAt)
      const value = mergeSection(was as unknown as Value, wanted as unknown as Value,
        now as unknown as Value, false, preferLocal) as unknown as CalendarEvent
      // Start and end describe one interval. Keep a valid interval on a concurrent move.
      if (Date.parse(value.end) < Date.parse(value.start)) {
        const winner = preferLocal ? wanted : now
        value.start = winner.start
        value.end = winner.end
      }
      merged.set(id, value)
    }
  }
  return [...merged.values()]
}
