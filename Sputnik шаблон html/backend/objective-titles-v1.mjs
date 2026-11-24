// The stamp belongs to one exact title, so an old client cannot accidentally
// transfer the time of a previous name to its next rename.
export function titleStamp(row, field) {
  const stamp = row?.titleEdit
  return stamp && stamp.value === row[field] && Number.isSafeInteger(stamp.at) &&
    stamp.at > 0 && typeof stamp.op === 'string' && stamp.op ? stamp : undefined
}

export function newerTitle(a, b) {
  if (a.at !== b.at) return a.at > b.at ? a : b
  if (a.op !== b.op) return a.op > b.op ? a : b
  return a.value >= b.value ? a : b
}

// The month record and the yearly map have no ID. Match their contents by
// month/year, then match the actual goals, weeks and days by stable ID.
export function stampObjectiveTitles(previous, next, now, newId, server = false) {
  function list(oldRows, rows, field, children) {
    if (!Array.isArray(rows)) return rows
    const oldById = new Map((Array.isArray(oldRows) ? oldRows : []).map(row => [row?.id, row]))
    return rows.map(row => {
      if (!row || typeof row[field] !== 'string') return row
      const old = oldById.get(row.id)
      const prior = titleStamp(old, field)
      let stamp = titleStamp(row, field)
      if (server && stamp && stamp.at > now + 5000) stamp = undefined
      if (old && old[field] !== row[field]) {
        if (!server || !stamp) {
          stamp = {value: row[field], at: Math.max(now, (prior?.at ?? 0) + 1), op: newId()}
        } else if (prior) {
          stamp = newerTitle(stamp, prior)
        }
      } else if (prior) {
        stamp = stamp ? newerTitle(stamp, prior) : prior
      }
      const result = {...row}
      if (stamp) {
        result[field] = stamp.value
        result.titleEdit = stamp
      } else {
        delete result.titleEdit
      }
      if (children) children(old, result)
      return result
    })
  }
  return list(previous, next, 'name', (old, sphere) => {
    if (sphere.yearlyGoalsArray) sphere.yearlyGoalsArray = Object.fromEntries(
      Object.entries(sphere.yearlyGoalsArray).map(([year, rows]) =>
        [year, list(old?.yearlyGoalsArray?.[year], rows, 'text')]))
    if (sphere.months) sphere.months = Object.fromEntries(Object.entries(sphere.months).map(([key, month]) => {
      if (!month || !Array.isArray(month.goals)) return [key, month]
      const goals = list(old?.months?.[key]?.goals, month.goals, 'text', (g, goal) => {
        if (goal.weeks) goal.weeks = list(g?.weeks, goal.weeks, 'label', (w, week) => {
          if (week.days) week.days = list(w?.days, week.days, 'text')
        })
      })
      return [key, {...month, goals}]
    }))
  })
}
