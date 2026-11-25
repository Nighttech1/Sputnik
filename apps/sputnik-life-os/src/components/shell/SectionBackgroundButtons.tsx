import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { loadJson, saveJson } from '../../lib/store'
import { cachedUrl, warm } from '../../lib/image-cache'
import './SectionBackground.css'

type MapBg = Record<string, string>

/** Flutter/VPS keys → React routes */
const ROUTE_ALIASES: Record<string, string[]> = {
  '/': ['/', 'objectives'],
  '/biometrics': ['/biometrics', 'biometrics'],
  '/path': ['/path', 'path'],
  '/dreams': ['/dreams', 'dreams'],
  '/cortana': ['/cortana', 'ai_core', 'ai-core'],
  '/temporal': ['/temporal', 'temporal'],
}

function resolveBg(map: MapBg, pathname: string): string | undefined {
  const aliases = ROUTE_ALIASES[pathname] ?? [pathname]
  for (const k of aliases) {
    if (map[k]) return map[k]
  }
  return undefined
}

export function SectionBackgroundButtons() {
  const loc = useLocation()
  const key = loc.pathname || '/'
  const [map, setMap] = useState<MapBg>(() => loadJson('sputnik.sectionBg', {}))

  useEffect(() => {
    const url = resolveBg(map, key)
    if (!url) {
      document.documentElement.style.setProperty('--section-bg', 'none')
      return
    }
    let cancelled = false
    void warm(url).then((ready) => {
      if (cancelled) return
      const src = cachedUrl(ready) || ready
      document.documentElement.style.setProperty('--section-bg', `url(${src})`)
    })
    return () => {
      cancelled = true
    }
  }, [map, key])

  useEffect(() => {
    const onStorage = () => setMap(loadJson('sputnik.sectionBg', {}))
    window.addEventListener('storage', onStorage)
    window.addEventListener('sputnik-section-bg', onStorage)
    window.addEventListener('sputnik-remote-applied', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('sputnik-section-bg', onStorage)
      window.removeEventListener('sputnik-remote-applied', onStorage)
    }
  }, [])

  const onFile = (file: File | null) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const data = String(reader.result || '')
      const next = { ...map, [key]: data }
      setMap(next)
      saveJson('sputnik.sectionBg', next)
      void warm(data)
    }
    reader.readAsDataURL(file)
  }

  const clear = () => {
    const next = { ...map }
    delete next[key]
    setMap(next)
    saveJson('sputnik.sectionBg', next)
  }

  return (
    <div className="section-bg-btns">
      <label className="section-bg-btns__set" title="Section wallpaper">
        🖼
        <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      </label>
      <button type="button" title="Clear section wallpaper" onClick={clear}>
        ⌫
      </button>
    </div>
  )
}
