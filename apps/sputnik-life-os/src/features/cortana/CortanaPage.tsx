import { useEffect, useRef, useState } from 'react'
import { loadJson, saveJson } from '../../lib/store'
import { AiSettingsSheet } from './AiSettingsSheet'
import { HitlProposalCard, type HitlProposal } from './HitlProposalCard'
import './CortanaPage.css'
import './HitlProposalCard.css'

type Msg = { id: string; role: 'user' | 'assistant'; text: string; at: string }

type ChatState = { messages: Msg[]; cortanaName: string }

const defaultChat = (): ChatState => ({
  cortanaName: 'Cortana',
  messages: [
    {
      id: 'm0',
      role: 'assistant',
      text: 'На связи. Скажи цель, привычку или слот в календаре — подготовлю draft с HITL.',
      at: new Date().toISOString(),
    },
  ],
})

const SYNC_BASE =
  (import.meta.env.VITE_SYNC_BASE as string | undefined) ?? 'https://sputnik.nighttech.ru'

function speak(text: string, opts: { rate: number; pitch: number; enabled: boolean }) {
  if (!opts.enabled || !('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.rate = opts.rate
  u.pitch = opts.pitch
  u.lang = 'ru-RU'
  window.speechSynthesis.speak(u)
}

export function CortanaPage() {
  const [chat, setChat] = useState<ChatState>(() => loadJson('sputnik.cortanaChat', defaultChat()))
  const [input, setInput] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [voice, setVoice] = useState(false)
  const [browse, setBrowse] = useState(false)
  const [searchInChat, setSearchInChat] = useState(false)
  const [query, setQuery] = useState('')
  const [listening, setListening] = useState(false)
  const [proposals, setProposals] = useState<HitlProposal[]>(() =>
    loadJson('sputnik.hitlProposals', []),
  )
  const endRef = useRef<HTMLDivElement>(null)
  const recogRef = useRef<{ start: () => void; stop?: () => void } | null>(null)

  const aiSettings = loadJson('sputnik.aiSettings', {
    pitch: 1,
    rate: 1,
    autoSpeak: false,
  })

  useEffect(() => {
    saveJson('sputnik.cortanaChat', chat)
  }, [chat])

  useEffect(() => {
    saveJson('sputnik.hitlProposals', proposals)
  }, [proposals])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chat.messages.length, proposals.length])

  const visible =
    searchInChat && query.trim()
      ? chat.messages.filter((m) => m.text.toLowerCase().includes(query.toLowerCase()))
      : chat.messages

  const enqueueProposal = (reason: string, userText: string) => {
    const p: HitlProposal = {
      id: `local-${Date.now()}`,
      status: 'pending',
      reason,
      summary: userText,
      gcalOperations: browse ? [{ op: 'create', title: userText.slice(0, 60) }] : [],
      sputnikOperations: [{ op: 'coach_note', text: userText }],
      createdAt: new Date().toISOString(),
    }
    setProposals((list) => [p, ...list])
    return p
  }

  const resolveProposal = async (
    id: string,
    status: 'approved' | 'rejected' | 'corrected',
    correction?: string,
  ) => {
    const local = proposals.find((p) => p.id === id)
    if (status === 'corrected' && correction && local) {
      setProposals((list) =>
        list.map((p) =>
          p.id === id
            ? { ...p, summary: correction, reason: `Corrected: ${correction}`, status: 'pending' }
            : p,
        ),
      )
      setChat((c) => ({
        ...c,
        messages: [
          ...c.messages,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: `Черновик скорректирован. Подтверди снова: «${correction}».`,
            at: new Date().toISOString(),
          },
        ],
      }))
      return
    }

    // Try live API for non-local ids
    if (!id.startsWith('local-')) {
      try {
        await fetch(`${SYNC_BASE}/api/cortana/proposals/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            status: status === 'approved' ? 'approved' : 'rejected',
            actionId: `ui-${Date.now()}`,
          }),
        })
      } catch {
        /* fall through to local */
      }
    }

    setProposals((list) =>
      list.map((p) => (p.id === id ? { ...p, status: status === 'approved' ? 'approved' : 'rejected' } : p)),
    )
    const msg =
      status === 'approved'
        ? 'Proposal применён (Apply).'
        : 'Proposal отменён (Cancel).'
    setChat((c) => ({
      ...c,
      messages: [
        ...c.messages,
        { id: `a-${Date.now()}`, role: 'assistant', text: msg, at: new Date().toISOString() },
      ],
    }))
  }

  const send = () => {
    const text = input.trim()
    if (!text) return
    const user: Msg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      at: new Date().toISOString(),
    }
    const proposal = enqueueProposal(
      browse ? 'Calendar/browse draft' : 'Sputnik coach draft',
      text,
    )
    const reply: Msg = {
      id: `a-${Date.now()}`,
      role: 'assistant',
      text: `Draft proposal #${proposal.id.slice(-6)}: «${text}». Подтверди кнопками ниже — Apply / Correct / Cancel.`,
      at: new Date().toISOString(),
    }
    setChat((c) => ({ ...c, messages: [...c.messages, user, reply] }))
    setInput('')
    speak(reply.text, {
      enabled: Boolean(aiSettings.autoSpeak) || voice,
      rate: Number(aiSettings.rate) || 1,
      pitch: Number(aiSettings.pitch) || 1,
    })
  }

  const startMic = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        onresult: ((ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null
        onerror: (() => void) | null
        onend: (() => void) | null
        start: () => void
      }
      webkitSpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        onresult: ((ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null
        onerror: (() => void) | null
        onend: (() => void) | null
        start: () => void
      }
    }
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!SR) {
      alert('SpeechRecognition не поддерживается в этом браузере')
      return
    }
    const recog = new SR()
    recog.lang = 'ru-RU'
    recog.interimResults = false
    recog.onresult = (ev) => {
      const t = ev.results[0]?.[0]?.transcript ?? ''
      setInput((prev) => (prev ? `${prev} ${t}` : t))
      setListening(false)
    }
    recog.onerror = () => setListening(false)
    recog.onend = () => setListening(false)
    recogRef.current = recog
    setListening(true)
    recog.start()
  }

  const clearChat = () => {
    if (!confirm('Очистить чат?')) return
    setChat((c) => ({ ...c, messages: [] }))
  }

  const saveSession = () => {
    const blob = new Blob([JSON.stringify({ chat, proposals }, null, 2)], {
      type: 'application/json',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `cortana-session-${Date.now()}.json`
    a.click()
  }

  const pending = proposals.filter((p) => p.status === 'pending')

  return (
    <div className="cortana">
      <header className="page-head cortana__head">
        <div>
          <h1>{chat.cortanaName}</h1>
          <p>CORTANA_ACTIVE — чат + HITL (Apply/Correct/Cancel) + STT/TTS.</p>
        </div>
        <div className="cortana__toolbar">
          <button
            type="button"
            className={voice ? 'is-on' : ''}
            onClick={() => setVoice((v) => !v)}
            title="Voice / TTS mode"
          >
            🎙
          </button>
          <button
            type="button"
            className={browse ? 'is-on' : ''}
            onClick={() => setBrowse((v) => !v)}
            title="Browse"
          >
            🌐
          </button>
          <button type="button" onClick={saveSession} title="Save session">
            💾
          </button>
          <button
            type="button"
            className={searchInChat ? 'is-on' : ''}
            onClick={() => setSearchInChat((v) => !v)}
            title="Search in chat"
          >
            🔍
          </button>
          <button type="button" onClick={clearChat} title="Clear chat">
            🗑
          </button>
          <button type="button" onClick={() => setSettingsOpen(true)} title="Settings">
            ⚙
          </button>
        </div>
      </header>

      {searchInChat && (
        <input
          className="cortana__search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Поиск в чате…"
        />
      )}

      <div className="cortana__timeline">
        {visible.map((m) => (
          <div key={m.id} className={`cortana__bubble cortana__bubble--${m.role}`}>
            <div className="cortana__meta">
              {m.role === 'assistant' ? chat.cortanaName : 'YOU'} ·{' '}
              {new Date(m.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
              {m.role === 'assistant' && (
                <button
                  type="button"
                  className="cortana__tts"
                  onClick={() =>
                    speak(m.text, {
                      enabled: true,
                      rate: Number(aiSettings.rate) || 1,
                      pitch: Number(aiSettings.pitch) || 1,
                    })
                  }
                  title="Speak"
                >
                  🔊
                </button>
              )}
            </div>
            <p>{m.text}</p>
          </div>
        ))}
        {pending.map((p) => (
          <HitlProposalCard key={p.id} proposal={p} onResolve={resolveProposal} />
        ))}
        <div ref={endRef} />
      </div>

      <div className="cortana__composer">
        <button
          type="button"
          title="Mic STT"
          aria-label="Mic"
          className={listening ? 'is-on' : ''}
          onClick={startMic}
        >
          🎤
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
          placeholder="Сообщение Cortana…"
        />
        <button type="button" className="hud-btn" onClick={send}>
          SEND
        </button>
      </div>

      <div className="cortana__links">
        <a href="https://t.me/" target="_blank" rel="noreferrer">
          Open Telegram
        </a>
        <a href="http://localhost:5173" target="_blank" rel="noreferrer">
          Premium UI :5173
        </a>
      </div>

      {settingsOpen && (
        <AiSettingsSheet
          cortanaName={chat.cortanaName}
          onRename={(name) => setChat((c) => ({ ...c, cortanaName: name }))}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  )
}
