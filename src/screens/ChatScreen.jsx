import { useState, useRef, useEffect } from 'react'
import { useStore } from '../store'
import { buildSystemPrompt, parseAIBlocks } from '../utils/buildContext'
import { Send, Trash2, GitPullRequest, Loader } from 'lucide-react'

function MessageBubble({ msg }) {
  const isUser = msg.role === 'user'
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
          isUser
            ? 'bg-brand-500 text-gray-900 rounded-br-sm'
            : 'bg-white border border-gray-200 text-gray-800 rounded-bl-sm'
        }`}
      >
        {msg.content}
        {msg.changesCount > 0 && (
          <div className="mt-2 pt-2 border-t border-black/10 text-[11px] font-medium opacity-80 flex items-center gap-1">
            <GitPullRequest size={11} />
            {msg.changesCount} recommendation{msg.changesCount !== 1 ? 's' : ''} sent to Changes tab
          </div>
        )}
        {msg.loading && (
          <span className="inline-flex items-center gap-1 text-gray-400 text-xs mt-1">
            <Loader size={11} className="animate-spin" /> thinking…
          </span>
        )}
      </div>
    </div>
  )
}

export default function ChatScreen() {
  const store = useStore()
  const { activeCarId, fleet, chatHistory, settings } = store
  const addMessage = store.addMessage
  const updateLastMessage = store.updateLastMessage
  const clearChat = store.clearChat
  const addChanges = store.addChanges
  const setActiveTab = store.setActiveTab

  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)
  const textareaRef = useRef(null)

  const car = fleet.find(c => c.id === activeCarId)
  const history = chatHistory[activeCarId] ?? []

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [history])

  const send = async (text) => {
    const trimmed = (text ?? input).trim()
    if (!trimmed || loading || !activeCarId) return

    setInput('')
    setLoading(true)

    addMessage(activeCarId, { role: 'user', content: trimmed })
    addMessage(activeCarId, { role: 'assistant', content: '', loading: true })

    const systemPrompt = buildSystemPrompt(store)
    const messages = [
      ...(chatHistory[activeCarId] ?? [])
        .filter(m => !m.loading)
        .slice(-20) // keep last 20 for context window
        .map(m => ({ role: m.role, content: m.content })),
      { role: 'user', content: trimmed },
    ]

    try {
      // Always route through the proxy server — pass the user's API key in the
      // request body so the server uses it instead of the env variable.
      const apiKey = settings.anthropicApiKey?.trim() || null

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ system: systemPrompt, messages, apiKey }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error ?? `Server error ${res.status}`)
      }
      const data = await res.json()
      const fullText = data.content

      const { cleanText, changes } = parseAIBlocks(fullText)

      if (changes.length) {
        // Enrich from → current setup value
        const sheets = store.sheets
        const sheet = sheets[activeCarId] ?? {}
        const enriched = changes.map(c => {
          const [sec, fk] = c.field.split('.')
          const current = sec && fk ? (sheet[sec]?.[fk] ?? '') : ''
          return { ...c, from: c.from || current || '(unset)' }
        })
        addChanges(activeCarId, enriched)
      }

      updateLastMessage(activeCarId, { content: cleanText, loading: false, changesCount: changes.length })
    } catch (err) {
      updateLastMessage(activeCarId, {
        content: `Error: ${err.message}. Check your API key in Settings or ensure the proxy server is running.`,
        loading: false,
      })
    } finally {
      setLoading(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  if (!car) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="text-4xl">💬</div>
        <p className="text-gray-500 text-sm">No car selected.</p>
        <button onClick={() => setActiveTab('fleet')} className="text-brand-600 font-medium text-sm">Go to Fleet →</button>
      </div>
    )
  }

  const noApiConfig = !settings.anthropicApiKey
  const hasProxy = true // server may or may not be running — we try and show error if not

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 bg-white flex-shrink-0">
        <div>
          <span className="text-sm font-semibold text-gray-900">{car.label}</span>
          <span className="text-xs text-gray-400 ml-2">AI Chat</span>
        </div>
        {history.length > 0 && (
          <button onClick={() => clearChat(activeCarId)} className="text-xs text-gray-400 flex items-center gap-1">
            <Trash2 size={13} /> Clear
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {history.length === 0 && (
          <div className="text-center py-10 space-y-3">
            <div className="text-5xl">🤖</div>
            <p className="text-gray-500 text-sm max-w-xs mx-auto">
              Ask me about your setup, race results, or anything else. Full context is injected automatically.
            </p>
            <div className="flex flex-wrap gap-2 justify-center pt-2">
              {[
                'Analyze my last results',
                'What should I adjust for more front grip?',
                'Explain my current setup',
              ].map(prompt => (
                <button
                  key={prompt}
                  onClick={() => send(prompt)}
                  className="text-xs bg-gray-100 text-gray-700 px-3 py-1.5 rounded-full hover:bg-gray-200"
                >
                  {prompt}
                </button>
              ))}
            </div>
            {noApiConfig && (
              <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-2">
                No API key set. Add yours in Settings, or start the proxy server.
              </p>
            )}
          </div>
        )}

        {history.map(msg => <MessageBubble key={msg.id} msg={msg} />)}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 border-t border-gray-200 bg-white px-3 py-2.5 flex items-end gap-2">
        <textarea
          ref={textareaRef}
          className="flex-1 rounded-xl border-gray-200 text-sm resize-none py-2.5 px-3 max-h-32 min-h-[44px]"
          placeholder="Ask about your setup…"
          rows={1}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onInput={e => {
            e.target.style.height = 'auto'
            e.target.style.height = Math.min(e.target.scrollHeight, 128) + 'px'
          }}
        />
        <button
          onClick={() => send()}
          disabled={!input.trim() || loading}
          className="flex-shrink-0 w-10 h-10 rounded-xl bg-brand-500 text-gray-900 flex items-center justify-center disabled:opacity-40 transition-opacity"
        >
          {loading ? <Loader size={16} className="animate-spin" /> : <Send size={16} strokeWidth={2.5} />}
        </button>
      </div>
    </div>
  )
}
