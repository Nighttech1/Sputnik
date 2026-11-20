/**
 * Build Cortana agent context from Sputnik sync dump.
 * Maps sync keys to Objectives / Biometrics / Path / Temporal (ТЗ §1).
 * C-29: keep full sphere payloads (months, yearlyGoals*, notes) for goal Q&A.
 */
function buildCortanaContext(dump) {
  const settings = dump?.settings && typeof dump.settings === 'object' ? dump.settings : {};
  const spheres = Array.isArray(dump?.spheres) ? dump.spheres : [];
  const habits = Array.isArray(dump?.habits) ? dump.habits : [];
  const dreams = Array.isArray(dump?.dreams) ? dump.dreams : [];
  const milestones =
    dump?.milestones && typeof dump.milestones === 'object' ? dump.milestones : {};

  let goalCount = 0;
  for (const s of spheres) {
    const months = s?.months && typeof s.months === 'object' ? s.months : {};
    for (const md of Object.values(months)) {
      const goals = Array.isArray(md?.goals) ? md.goals : [];
      goalCount += goals.filter((g) => g && String(g.text || '').trim()).length;
    }
  }
  let pathFilled = 0;
  for (const m of Object.values(milestones)) {
    const sp = m?.spherePaths && typeof m.spherePaths === 'object' ? m.spherePaths : {};
    if (Object.values(sp).some((t) => typeof t === 'string' && t.trim())) pathFilled += 1;
  }

  const calendarEvents = Array.isArray(dump?.calendar_events) ? dump.calendar_events : [];

  return {
    objectives: spheres,
    biometrics: habits,
    path: {
      milestones,
      dreams,
    },
    /** Internal Sputnik calendar (C-120 / C-124) — distinct from Google Calendar. */
    calendar_events: calendarEvents,
    temporal: {
      calendarId: settings.calendarId ?? null,
      calendarEmbedSrc: settings.calendarEmbedSrc ?? null,
      calendarSecretIcalUrl: settings.calendarSecretIcalUrl ?? null,
      calendarWidth: settings.calendarWidth ?? null,
      calendarHeight: settings.calendarHeight ?? null,
      timezone: settings.timezone ?? null,
      calendar_events: calendarEvents,
    },
    meta: {
      sphereCount: spheres.length,
      habitCount: habits.length,
      dreamCount: dreams.length,
      monthGoalCount: goalCount,
      pathMilestonesFilled: pathFilled,
      calendarEventCount: calendarEvents.length,
    },
  };
}

module.exports = { buildCortanaContext };
