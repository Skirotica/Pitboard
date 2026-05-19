import { useState, useRef, useEffect } from 'react'
import { useStore } from '../store'
import { buildSystemPrompt, parseAIBlocks } from '../utils/buildContext'
import { Send, Trash2, GitPullRequest, Loader, Camera, X } from 'lucide-react'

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
        {msg.imagePreview && (
          <img
            src={msg.imagePreview}
            alt="Setup sheet"
            className="w-full max-h-48 object-contain rounded-xl mb-2 bg-black/10"
          />
        )}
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
  const [pendingImage, setPendingImage] = useState(null)
  // pendingImage: { preview: dataUrl, base64: string, mediaType: string }
  const bottomRef = useRef(null)
  const textareaRef = useRef(null)
  const fileInputRef = useRef(null)

  const car = fleet.find(c => c.id === activeCarId)
  const history = chatHistory[activeCarId] ?? []

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [history])

  // Attach image from File object (from paste or file picker)
  const attachImageFile = (file) => {
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target.result
      const commaIdx = dataUrl.indexOf(',')
      const base64 = dataUrl.slice(commaIdx + 1)
      const mimeMatch = dataUrl.match(/data:(image\/\w+)/)
      const mediaType = mimeMatch ? mimeMatch[1] : 'image/jpeg'
      setPendingImage({ preview: dataUrl, base64, mediaType })
    }
    reader.readAsDataURL(file)
  }

  // Global paste listener — captures image paste anywhere on the chat screen
  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          attachImageFile(item.getAsFile())
          break
        }
      }
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  })

  const send = async (text) => {
    const trimmed = (text ?? input).trim()
    const imageToSend = pendingImage
    if (!trimmed && !imageToSend) return
    if (loading || !activeCarId) return

    setInput('')
    setPendingImage(null)
    setLoading(true)

    // Default message when only an image is sent
    const userText = trimmed || 'Please read this setup sheet and extract all the values into my setup.'

    // Store message in history — preview URL for display, NOT base64 (keeps history small)
    addMessage(activeCarId, { role: 'user', content: userText, imagePreview: imageToSend?.preview ?? null })
    addMessage(activeCarId, { role: 'assistant', content: '', loading: true })

    const systemPrompt = buildSystemPrompt(store)

    // History messages are text-only — images aren't re-sent on follow-up turns
    const historyMsgs = (chatHistory[activeCarId] ?? [])
      .filter(m => !m.loading)
      .slice(-20)
      .map(m => ({ role: m.role, content: m.content }))

    // Current message: include image as vision content block if attached
    const currentContent = imageToSend
      ? [
          { type: 'image', source: { type: 'base64', media_type: imageToSend.mediaType, data: imageToSend.base64 } },
          { type: 'text', text: userText },
        ]
      : userText

    const messages = [...historyMsgs, { role: 'user', content: currentContent }]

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
      <div className="flex-shrink-0 border-t border-gray-200 bg-white">
        {/* Pending image thumbnail */}
        {pendingImage && (
          <div className="px-3 pt-2 flex items-start gap-2">
            <div className="relative inline-block">
              <img src={pendingImage.preview} alt="Attached" className="h-16 w-auto rounded-lg object-cover border border-gray-200" />
              <button
                onClick={() => setPendingImage(null)}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-gray-700 text-white rounded-full flex items-center justify-center"
              >
                <X size={10} />
              </button>
            </div>
          </div>
        )}
        <div className="px-3 py-2.5 flex items-end gap-2">
          {/* Camera / file picker button */}
          <button
            onClick={() => fileInputRef.current?.click()}
            title="Attach setup sheet photo"
            className="flex-shrink-0 w-10 h-10 rounded-xl border border-gray-200 text-gray-400 flex items-center justify-center hover:bg-gray-50 hover:text-gray-600"
          >
            <Camera size={16} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={e => { attachImageFile(e.target.files?.[0]); e.target.value = '' }}
          />
          <textarea
            ref={textareaRef}
            className="flex-1 rounded-xl border-gray-200 text-sm resize-none py-2.5 px-3 max-h-32 min-h-[44px]"
            placeholder={pendingImage ? 'Ask about this setup sheet… (or send as-is)' : 'Ask about your setup…'}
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
            disabled={(!input.trim() && !pendingImage) || loading}
            className="flex-shrink-0 w-10 h-10 rounded-xl bg-brand-500 text-gray-900 flex items-center justify-center disabled:opacity-40 transition-opacity"
          >
            {loading ? <Loader size={16} className="animate-spin" /> : <Send size={16} strokeWidth={2.5} />}
          </button>
        </div>
      </div>
    </div>
  )
}
