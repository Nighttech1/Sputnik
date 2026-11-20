import { useSyncExternalStore } from 'react'
import {
  DEFAULT_BIRTH_DATE,
  DEFAULT_TARGET_AGE,
  KEYS,
  loadJson,
  saveJson,
  type UserProfile,
} from './store'

function readProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(KEYS.profile)
    if (raw) {
      const parsed = JSON.parse(raw) as UserProfile
      if (parsed.birthDate) return parsed
    }
  } catch {
    /* seed below */
  }
  const seeded: UserProfile = { birthDate: DEFAULT_BIRTH_DATE, targetAge: DEFAULT_TARGET_AGE }
  saveJson(KEYS.profile, seeded)
  return seeded
}

let profile: UserProfile = readProfile()
const listeners = new Set<() => void>()

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

function getSnapshot(): UserProfile {
  return profile
}

function emit() {
  for (const cb of listeners) cb()
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEYS.profile) return
    profile = loadJson<UserProfile>(KEYS.profile, {
      birthDate: DEFAULT_BIRTH_DATE,
      targetAge: DEFAULT_TARGET_AGE,
    })
    emit()
  })
}

export function setBirthDate(birthDate: string) {
  profile = { ...profile, birthDate }
  saveJson(KEYS.profile, profile)
  emit()
}

export function setTargetAge(targetAge: number) {
  profile = { ...profile, targetAge }
  saveJson(KEYS.profile, profile)
  emit()
}

export function useUserStore<T>(selector: (s: UserProfile) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(getSnapshot()),
    () => selector(getSnapshot()),
  )
}
