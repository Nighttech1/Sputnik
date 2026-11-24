import { newerTitle, titleStamp } from './objective-titles'
import { sameValue } from './calendar-reconcile'

export type Value = string | number | boolean | null | Value[] | { [key: string]: Value }
type Part = Value | undefined
type Row = { [key: string]: Value }
export type GoalChoice = { key: string; context: string; device: string; server: string }
function object(v: Part): v is Row { return v != null && typeof v === 'object' && !Array.isArray(v) }
function rows(v: Value[]): v is Row[] {
  return v.every(x => object(x) && typeof x.id === 'string' && x.id.length > 0) && new Set(v.map(x => (x as Row).id)).size === v.length
}
function label(v: Part) {
  if (v === undefined) return 'Отсутствует'
  if (object(v)) return String(v.text ?? v.label ?? v.name ?? v.title ?? v.id ?? 'Запись')
  return String(v ?? '')
}
const names: Record<string,string> = {text:'Название',name:'Название',label:'Название',done:'Выполнено',description:'Описание',progress:'Прогресс',yearlyGoalsArray:'Годовые цели',months:'Месяцы',goals:'Цели',weeks:'Недели',days:'Задачи'}
type Resolve = (path:string[], local:Part, server:Part, context:string[])=>Part

// Stable IDs distinguish an insertion/deletion from a positional shift in a list.
function walk(base: Part, local: Part, server: Part, path:string[], context:string[], resolve:Resolve, review:boolean, goals:boolean): Part {
  if (sameValue(local, server) || (!review && sameValue(local, base))) return server
  if (!review && sameValue(server, base)) return local
  if (review && local === undefined) return server
  if (Array.isArray(local) && Array.isArray(server) && (Array.isArray(base) || review) &&
      rows(local) && rows(server) && (base === undefined || Array.isArray(base) && rows(base))) {
    const byId = (items:Row[]) => new Map(items.map(x => [String(x.id),x]))
    const b = byId((base ?? []) as Row[]), l = byId(local), r = byId(server)
    const result:Value[] = []
    for (const id of new Set([...r.keys(), ...l.keys()])) {
      const next = walk(b.get(id),l.get(id),r.get(id),[...path,id],[...context,label(l.get(id) ?? r.get(id))],resolve,review,goals)
      if (next !== undefined) result.push(next)
    }
    return result
  }
  if (object(local) && object(server) && (object(base) || review)) {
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
          [...path, field], [...context, names[field]], resolve, review, goals)!
        stamp = result[field] === local[field] && left ? left : result[field] === server[field] ? right : undefined
      }
      if (stamp) result.titleEdit = {...stamp}
      else delete result.titleEdit
    }
    for (const k of new Set([...Object.keys(base ?? {}), ...Object.keys(local)])) {
      if (field && (k === field || k === 'titleEdit')) continue
      if (['__proto__','constructor','prototype'].includes(k)) continue
      const next = walk(object(base) ? base[k] : undefined,local[k],server[k],[...path,k],[...context,names[k]??k],resolve,review,goals)
      if (next === undefined) delete result[k]
      else result[k] = next
    }
    return result
  }
  return resolve(path,local,server,context)
}

export function mergeSection(base: Value, local: Value, server: Value, goals=false): Value {
  return walk(base,local,server,[],[],(path,_l,remote) => {
    if (goals && path.at(-1)==='progress') return remote
    throw new Error('Одно поле изменено в двух версиях: '+path.map(k=>names[k]??k).join(' / '))
  },false,goals) as Value
}

export function reviewGoals(local:Value, server:Value, selected = new Set<string>()) {
  const choices:GoalChoice[] = []
  const value = walk(undefined,local,server,[],[],(path,device,remote,context) => {
    const key=JSON.stringify(path)
    choices.push({key,context:context.join(' → '),device:label(device),server:label(remote)})
    return selected.has(key) ? device : remote
  },true,true)
  return {choices,value}
}
