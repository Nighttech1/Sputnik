import { useSyncExternalStore } from 'react'
import {
  DEFAULT_BIRTH_DATE,
  DEFAULT_TARGET_AGE,
  KEYS,
  loadPlanningSetting,
  savePlanningSetting,
  type UserProfile,
} from './store'

function readProfile(): UserProfile {
  return loadPlanningSetting<UserProfile>(KEYS.profile, {
    birthDate: DEFAULT_BIRTH_DATE, targetAge: DEFAULT_TARGET_AGE,
  })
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
  const refresh = () => {
    profile = readProfile()
    emit()
  }
  window.addEventListener('sputnik-remote-applied', refresh)
  window.addEventListener('storage', (e) => {
    if (e.key === KEYS.profile || e.key === 'sputnik.settings') refresh()
  })
}

export function setBirthDate(birthDate: string) {
  profile = { ...profile, birthDate }
  savePlanningSetting(KEYS.profile, profile)
  emit()
}

export function setTargetAge(targetAge: number) {
  profile = { ...profile, targetAge }
  savePlanningSetting(KEYS.profile, profile)
  emit()
}

export function useUserStore<T>(selector: (s: UserProfile) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(getSnapshot()),
    () => selector(getSnapshot()),
  )
}
