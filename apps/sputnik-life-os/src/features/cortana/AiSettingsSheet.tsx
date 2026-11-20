import { useState } from 'react'
import { loadJson, saveJson } from '../../lib/store'
import './AiSettingsSheet.css'

type Settings = {
  provider: string
  apiKey: string
  model: string
  tavilyKey: string
  searxUrl: string
  endpoint: string
  systemPrompt: string
  voice: string
  pitch: number
  rate: number
  autoSpeak: boolean
  piperWeb: boolean
  memoryUrl: string
  memoryPassword: string
  memoryPath: string
}

const DEFAULTS: Settings = {
  provider: 'polza',
  apiKey: '',
  model: 'gpt-4o-mini',
  tavilyKey: '',
  searxUrl: '',
  endpoint: '',
  systemPrompt: 'Ты Cortana — боевая подруга и коуч Sputnik Life OS.',
  voice: 'default',
  pitch: 1,
  rate: 1,
  autoSpeak: false,
  piperWeb: false,
  memoryUrl: '',
  memoryPassword: '',
  memoryPath: '',
}

type Props = {
  cortanaName: string
  onRename: (name: string) => void
  onClose: () => void
}

export function AiSettingsSheet({ cortanaName, onRename, onClose }: Props) {
  const [s, setS] = useState<Settings>(() => loadJson('sputnik.aiSettings', DEFAULTS))
  const [name, setName] = useState(cortanaName)

  const save = () => {
    saveJson('sputnik.aiSettings', s)
    onRename(name.trim() || 'Cortana')
    onClose()
  }

  return (
    <div className="ai-sheet" role="dialog" aria-modal="true">
      <div className="ai-sheet__window">
        <header>
          <h2>AI Settings</h2>
          <button type="button" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="ai-sheet__body">
          <label>
            Cortana name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Provider
            <select value={s.provider} onChange={(e) => setS({ ...s, provider: e.target.value })}>
              <option value="polza">Polza</option>
              <option value="openai">OpenAI</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          <label>
            API key
            <input
              type="password"
              value={s.apiKey}
              onChange={(e) => setS({ ...s, apiKey: e.target.value })}
            />
          </label>
          <label>
            Model
            <input value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })} />
          </label>
          <label>
            Tavily key
            <input value={s.tavilyKey} onChange={(e) => setS({ ...s, tavilyKey: e.target.value })} />
          </label>
          <label>
            SearXNG URL
            <input value={s.searxUrl} onChange={(e) => setS({ ...s, searxUrl: e.target.value })} />
          </label>
          <label>
            Custom endpoint
            <input value={s.endpoint} onChange={(e) => setS({ ...s, endpoint: e.target.value })} />
          </label>
          <label>
            System prompt
            <textarea
              rows={4}
              value={s.systemPrompt}
              onChange={(e) => setS({ ...s, systemPrompt: e.target.value })}
            />
          </label>
          <label>
            TTS voice
            <input value={s.voice} onChange={(e) => setS({ ...s, voice: e.target.value })} />
          </label>
          <label>
            Pitch {s.pitch.toFixed(2)}
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={s.pitch}
              onChange={(e) => setS({ ...s, pitch: Number(e.target.value) })}
            />
          </label>
          <label>
            Rate {s.rate.toFixed(2)}
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={s.rate}
              onChange={(e) => setS({ ...s, rate: Number(e.target.value) })}
            />
          </label>
          <label className="ai-sheet__check">
            <input
              type="checkbox"
              checked={s.autoSpeak}
              onChange={(e) => setS({ ...s, autoSpeak: e.target.checked })}
            />
            Auto-speak
          </label>
          <label className="ai-sheet__check">
            <input
              type="checkbox"
              checked={s.piperWeb}
              onChange={(e) => setS({ ...s, piperWeb: e.target.checked })}
            />
            Piper on web
          </label>
          <label>
            Memory API URL
            <input value={s.memoryUrl} onChange={(e) => setS({ ...s, memoryUrl: e.target.value })} />
          </label>
          <label>
            Memory password
            <input
              type="password"
              value={s.memoryPassword}
              onChange={(e) => setS({ ...s, memoryPassword: e.target.value })}
            />
          </label>
          <label>
            Memory local path
            <input value={s.memoryPath} onChange={(e) => setS({ ...s, memoryPath: e.target.value })} />
          </label>
        </div>
        <footer>
          <button type="button" className="hud-btn" onClick={save}>
            Сохранить
          </button>
        </footer>
      </div>
    </div>
  )
}
