const rows = value => Array.isArray(value) ? value : []
const done = day => Boolean(day?.done ?? day?.completed)
const eventStatus = event => event?.status ?? 'not_started'
const hasId = value => typeof value === 'string' && value.length > 0
const isTaskSlot = event => event?.kind === 'task' && hasId(event.id) && hasId(event.dayTaskId)
const linkFields = ['dayTaskId', 'weekId', 'monthlyGoalId', 'yearlyGoalId', 'goalMonthKey', 'sphereId']

function indexTasks(spheres) {
  const byDay = new Map()
  const byPath = new Map()
  for (const sphere of rows(spheres)) {
    for (const [monthKey, month] of Object.entries(sphere?.months ?? {})) {
      for (const goal of rows(month?.goals)) {
        for (const week of rows(goal?.weeks)) {
          for (const day of rows(week?.days)) {
            if (!hasId(day?.id)) continue
            const key = JSON.stringify([sphere.id, monthKey, goal.yearlyGoalId, goal.id, week.id, day.id])
            const task = { key, sphere, monthKey, goal, week, day }
            byPath.set(key, byPath.has(key) ? null : task)
            const peers = byDay.get(day.id)
            if (peers) peers.push(task)
            else byDay.set(day.id, [task])
          }
        }
      }
    }
  }
  return { byDay, byPath }
}

// Legacy links may omit ancestors. A moved slot's start date and title cannot establish identity.
function resolveSlot(event, index) {
  if (event.sphereId && event.goalMonthKey && event.yearlyGoalId && event.monthlyGoalId && event.weekId) {
    const key = JSON.stringify([event.sphereId, event.goalMonthKey, event.yearlyGoalId, event.monthlyGoalId,
      event.weekId, event.dayTaskId])
    return index.byPath.get(key) ?? undefined
  }
  const hasParentLink = Boolean(event.yearlyGoalId) || (Boolean(event.goalMonthKey) && event.yearlyGoalId === '')
  let match
  for (const task of index.byDay.get(event.dayTaskId) ?? []) {
    if (event.sphereId && event.sphereId !== task.sphere.id) continue
    if (event.goalMonthKey && event.goalMonthKey !== task.monthKey) continue
    if (hasParentLink && event.yearlyGoalId !== (task.goal.yearlyGoalId ?? '')) continue
    if (event.monthlyGoalId && event.monthlyGoalId !== task.goal.id) continue
    if (event.weekId && event.weekId !== task.week.id) continue
    if (match) return undefined
    match = task
  }
  return match
}

function indexSlots(events) {
  const byId = new Map()
  for (const event of rows(events)) {
    if (hasId(event?.id)) byId.set(event.id, byId.has(event.id) ? null : event)
  }
  return byId
}

// Keep input references for unchanged branches, including the root arrays.
function mapChanged(list, update) {
  let result = list
  list.forEach((row, index) => {
    const next = update(row)
    if (next === row) return
    if (result === list) result = list.slice()
    result[index] = next
  })
  return result
}

function goalProgress(goal) {
  const weeks = rows(goal.weeks)
  return weeks.length
    ? Math.round(weeks.reduce((sum, week) => sum + (week?.progress ?? 0), 0) / weeks.length)
    : (goal.progress ?? 0)
}

function setProgress(record, progress) {
  return record.progress === progress ? record : { ...record, progress }
}

function applyTaskChanges(spheres, changes) {
  const affectedSpheres = new Map()
  const affectedGoals = new Set()
  const affectedWeeks = new Set()
  const dayStates = new Map()
  for (const [task, state] of changes) {
    let months = affectedSpheres.get(task.sphere)
    if (!months) affectedSpheres.set(task.sphere, months = new Set())
    months.add(task.monthKey)
    affectedGoals.add(task.goal)
    affectedWeeks.add(task.week)
    dayStates.set(task.day, state)
  }
  return mapChanged(spheres, sphere => {
    const touchedMonths = affectedSpheres.get(sphere)
    if (!touchedMonths) return sphere
    let months = sphere.months
    const touchedAnnuals = new Map()
    for (const monthKey of touchedMonths) {
      const month = months[monthKey]
      const year = monthKey.slice(0, 4)
      if (!touchedAnnuals.has(year)) touchedAnnuals.set(year, new Set())
      const goals = mapChanged(month.goals, goal => {
        if (!affectedGoals.has(goal)) return goal
        touchedAnnuals.get(year).add(goal.yearlyGoalId)
        const weeks = mapChanged(goal.weeks, week => {
          if (!affectedWeeks.has(week)) return week
          const days = mapChanged(week.days, day => {
            if (!dayStates.has(day)) return day
            const state = dayStates.get(day)
            const legacy = Object.hasOwn(day, 'completed')
            if (day.done === state && (!legacy || day.completed === state)) return day
            return { ...day, done: state, ...(legacy ? { completed: state } : {}) }
          })
          const progress = Math.round(100 * days.filter(done).length / days.length)
          return setProgress(days === week.days ? week : { ...week, days }, progress)
        })
        const updated = weeks === goal.weeks ? goal : { ...goal, weeks }
        return setProgress(updated, goalProgress(updated))
      })
      if (goals !== month.goals) {
        if (months === sphere.months) months = { ...months }
        months[monthKey] = { ...month, goals }
      }
    }
    let annuals = sphere.yearlyGoalsArray
    for (const [year, ids] of touchedAnnuals) {
      if (!Array.isArray(annuals?.[year])) continue
      const totals = new Map()
      for (let month = 1; month <= 12; month++) {
        const key = year + '-' + String(month).padStart(2, '0')
        for (const goal of rows(months[key]?.goals)) {
          if (!goal || !ids.has(goal.yearlyGoalId)) continue
          const total = totals.get(goal.yearlyGoalId) ?? { sum: 0, count: 0 }
          total.sum += goalProgress(goal)
          total.count++
          totals.set(goal.yearlyGoalId, total)
        }
      }
      const yearly = mapChanged(annuals[year], goal => {
        const total = totals.get(goal?.id)
        return total ? setProgress(goal, Math.round(total.sum / total.count)) : goal
      })
      if (yearly !== annuals[year]) {
        if (annuals === sphere.yearlyGoalsArray) annuals = { ...annuals }
        annuals[year] = yearly
      }
    }
    if (months === sphere.months && annuals === sphere.yearlyGoalsArray) return sphere
    return { ...sphere, months, ...(annuals ? { yearlyGoalsArray: annuals } : {}) }
  })
}

function newerStatus(event, previous) {
  const time = Date.parse(event.updatedAt) || 0
  const earlier = Date.parse(previous.updatedAt) || 0
  return time > earlier || (time === earlier && event.id > previous.id)
}

export function reconcileTaskCompletion(previousSpheres, previousEvents, nextSpheres, nextEvents) {
  const unchanged = { spheres: nextSpheres, calendarEvents: nextEvents }
  if (previousSpheres === nextSpheres && previousEvents === nextEvents) return unchanged

  let current, previous
  const currentIndex = () => current ??= indexTasks(nextSpheres)
  const previousIndex = () => previousSpheres === nextSpheres ? currentIndex() : previous ??= indexTasks(previousSpheres)
  const changes = new Map()
  if (nextSpheres !== previousSpheres) {
    const oldTasks = previousIndex().byPath
    for (const [key, task] of currentIndex().byPath) {
      const before = oldTasks.get(key)
      if (!task || !before) continue
      if (done(task.day) !== done(before.day)) {
        changes.set(task, done(task.day))
      } else if (typeof before.day.completed === 'boolean' && typeof task.day.completed === 'boolean'
        && before.day.completed !== task.day.completed) {
        // Older clients can edit the alias even after a newer client introduced done.
        changes.set(task, task.day.completed)
      }
    }
  }

  if (!changes.size && nextEvents === previousEvents) return unchanged
  const newSlots = indexSlots(nextEvents)
  const inherited = new Map()
  const commands = new Map()
  if (nextEvents !== previousEvents) {
    const oldSlots = indexSlots(previousEvents)
    for (const event of rows(nextEvents)) {
      if (!isTaskSlot(event) || !newSlots.get(event.id)) continue
      const before = oldSlots.get(event.id)
      if (before === null) continue
      const sameLinks = isTaskSlot(before) && linkFields.every(field => before[field] === event[field])
      if (sameLinks && eventStatus(event) === eventStatus(before)) continue
      const task = resolveSlot(event, currentIndex())
      if (!task) continue
      const sameSource = sameLinks || (isTaskSlot(before) && resolveSlot(before, previousIndex())?.key === task.key)
      if (!sameSource) {
        inherited.set(event, task)
      } else if (!changes.has(task) && eventStatus(event) !== eventStatus(before)) {
        const command = commands.get(task)
        if (!command || newerStatus(event, command)) commands.set(task, event)
      }
    }
  }
  for (const [task, event] of commands) changes.set(task, eventStatus(event) === 'done')
  if (!changes.size && !inherited.size) return unchanged

  const spheres = changes.size ? applyTaskChanges(nextSpheres, changes) : nextSpheres
  const calendarEvents = mapChanged(nextEvents, event => {
    if (!isTaskSlot(event) || !newSlots.get(event.id)) return event
    const task = inherited.get(event) ?? resolveSlot(event, currentIndex())
    if (!task || (!changes.has(task) && !inherited.has(event))) return event
    const completed = changes.get(task) ?? done(task.day)
    const status = completed ? 'done' : eventStatus(event) === 'done' ? 'not_started' : eventStatus(event)
    return status === eventStatus(event) ? event : { ...event, status }
  })
  return { spheres, calendarEvents }
}
