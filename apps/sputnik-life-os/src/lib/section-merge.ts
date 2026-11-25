import { newerTitle, titleStamp } from './objective-titles'
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const aa = Object.entries(a), bb = Object.entries(b)
  return aa.length === bb.length && aa.every(([k,v]) =>
    Object.hasOwn(b, k) && sameValue(v, (b as Record<string, unknown>)[k]))
}


export type Value = string | number | boolean | null | Value[] | { [key: string]: Value }
type Part = Value | undefined
type Row = { [key: string]: Value }
function object(v: Part): v is Row { return v != null && typeof v === 'object' && !Array.isArray(v) }
function rows(v: Value[]): v is Row[] {
  return v.every(x => object(x) && typeof x.id === 'string' && x.id.length > 0) && new Set(v.map(x => (x as Row).id)).size === v.length
}
// Stable IDs distinguish an insertion/deletion from a positional shift in a list.
function walk(base: Part, local: Part, server: Part, goals:boolean, preferLocal:boolean): Part {
  if (sameValue(local, server) || sameValue(local, base)) return server
  if (sameValue(server, base)) return local
  if (Array.isArray(local) && Array.isArray(server) && (Array.isArray(base) || base === undefined) &&
      rows(local) && rows(server) && (base === undefined || Array.isArray(base) && rows(base))) {
    const byId = (items:Row[]) => new Map(items.map(x => [String(x.id),x]))
    const b = byId((base ?? []) as Row[]), l = byId(local), r = byId(server)
    const result:Value[] = []
    for (const id of new Set([...r.keys(), ...l.keys()])) {
      const next = walk(b.get(id),l.get(id),r.get(id),goals,preferLocal)
      if (next !== undefined) result.push(next)
    }
    return result
  }
  if (object(local) && object(server) && (object(base) || base === undefined)) {
    const result: Row = { ...server }
    // Resolve the displayed name and its timestamp together, independently of
    // checkboxes, progress and every other field on the same record.
    const field = goals && typeof local.id === 'string' && local.id === server.id
      ? ['name','label','text'].find(k => typeof local[k] === 'string' && typeof server[k] === 'string')
      : undefined
    if (field) {
      const left = titleStamp(local, field)
      const right = titleStamp(server, field)
      let stamp
      if (left && right) {
        stamp = newerTitle(left, right)
        result[field] = stamp.value
      } else {
        result[field] = walk(object(base) ? base[field] : undefined, local[field], server[field],
          goals, preferLocal)!
        stamp = result[field] === local[field] && left ? left : result[field] === server[field] ? right : undefined
      }
      if (stamp) result.titleEdit = {...stamp}
      else delete result.titleEdit
    }
    for (const k of new Set([...Object.keys(base ?? {}), ...Object.keys(local)])) {
      if (field && (k === field || k === 'titleEdit')) continue
      if (['__proto__','constructor','prototype'].includes(k)) continue
      const next = walk(object(base) ? base[k] : undefined,local[k],server[k],goals,preferLocal)
      if (next === undefined) delete result[k]
      else result[k] = next
    }
    return result
  }
  return preferLocal ? local : server
}

export function mergeSection(base: Value, local: Value, server: Value, goals=false, preferLocal=false): Value {
  return walk(base, local, server, goals, preferLocal) as Value
}
