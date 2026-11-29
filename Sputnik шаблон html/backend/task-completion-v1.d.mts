export function reconcileTaskCompletion<S, E>(
  previousSpheres: S[],
  previousEvents: E[],
  nextSpheres: S[],
  nextEvents: E[],
): { spheres: S[], calendarEvents: E[] }
