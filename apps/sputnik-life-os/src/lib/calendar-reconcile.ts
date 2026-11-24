import type { CalendarEvent } from './store'

export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const aa = Object.entries(a), bb = Object.entries(b)
  return aa.length === bb.length && aa.every(([k,v]) =>
    Object.hasOwn(b, k) && sameValue(v, (b as Record<string, unknown>)[k]))
}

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
    if (!sameValue(now, was)) return null
    if (!wanted) merged.delete(id)
    else {
      if (remote.some(other => other.id !== id && sameSlot(wanted, other))) return null
      merged.set(id, wanted)
    }
  }
  return [...merged.values()]
}

export type Difference = { local?: CalendarEvent; remote?: CalendarEvent; key: string }

// Without a trustworthy ancestor, a missing record could be an intentional deletion.
// Require a choice for changes to the server. Default to keeping every remote record.
export function calendarDifferences(local: CalendarEvent[], remote: CalendarEvent[]): Difference[] {
  const device = index(local), server = index(remote), matched = new Set<string>()
  const rows: Difference[] = []
  for (const item of local) {
    const exact = server.get(item.id)
    const similar = exact ? [] : remote.filter(other => !device.has(other.id) && !matched.has(other.id) && sameSlot(item, other))
    const other = exact ?? similar[0]
    if (other) matched.add(other.id)
    if (!other || !sameValue({ ...item, id: other.id }, other)) rows.push({key:'l:'+item.id, local:item, remote:other})
  }
  for (const item of remote) if (!matched.has(item.id)) rows.push({key:'r:'+item.id, remote:item})
  return rows
}

export function reviewedCalendar(remote: CalendarEvent[], rows: Difference[], selected: Set<string>) {
  const merged = index(remote)
  for (const row of rows) {
    if (!selected.has(row.key)) continue
    if (row.local) {
      const id = row.remote?.id ?? row.local.id
      merged.set(id, { ...row.remote, ...row.local, id })
    }
    // Remote-only events remain intact during recovery of an old local copy.
  }
  return [...merged.values()]
}
