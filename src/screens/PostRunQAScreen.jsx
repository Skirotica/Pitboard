import { useState, useEffect, useRef } from 'react'
import { useStore } from '../store'
import { ChevronLeft, ChevronRight, RotateCcw, Send } from 'lucide-react'
import { calcDetailedStats } from '../utils/lapParser'
import { msToLapTime } from '../utils/buildContext'

const QUESTIONS = [
  {
    id: 'cornering',
    text: 'How was cornering feel?',
    type: 'single',
    options: ['Very Understeer', 'Understeer', 'Neutral', 'Oversteer', 'Very Oversteer'],
  },
  {
    id: 'rearTraction',
    text: 'Rear traction on acceleration?',
    type: 'single',
    options: ['Very Loose', 'Loose', 'Good', 'Hooked Up'],
  },
  {
    id: 'jumpBehavior',
    text: 'Jump behavior?',
    type: 'multi',
    options: ['Nose Heavy', 'Tail Heavy', 'Balanced', 'Unstable', 'Rolling', 'Not Applicable'],
  },
  {
    id: 'crashes',
    text: 'Any crashes or incidents?',
    type: 'single',
    options: ['None', '1', '2', '3+'],
  },
  {
    id: 'crashCauses',
    text: 'If crashes — what caused them?',
    type: 'multi',
    options: ['Driver error', 'Oversteer', 'Understeer', 'Car failure', 'Contact/traffic', 'Jump instability'],
    conditional: (answers) => answers.crashes && answers.crashes !== 'None',
  },
  {
    id: 'braking',
    text: 'Braking feel?',
    type: 'single',
    options: ['Too aggressive', 'Good', 'Not enough', 'Not applicable'],
  },
  {
    id: 'overallPace',
    text: 'Overall pace vs. field?',
    type: 'single',
    options: ['Behind field', 'Mid-pack', 'Front of field', 'Top 3'],
  },
  {
    id: 'lapsToIgnore',
    text: 'Laps to ignore? (lap number and reason)',
    type: 'text',
    placeholder: 'e.g. Lap 3 — missed chicane, Lap 7 — traffic',
  },
  {
    id: 'notes',
    text: 'Additional notes for AI analysis',
    type: 'text',
    placeholder: 'Any other observations about car behaviour, track conditions, etc.',
  },
]

// ── Build a compact stats summary string for the AI prompt ──────────────────
function buildStatsContext(session) {
  if (!session?.laps?.length) return null

  const runMap = new Map()
  for (const lap of session.laps) {
    const key = lap.run ?? '__single__'
    if (!runMap.has(key)) runMap.set(key, [])
    runMap.get(key).push(lap)
  }

  const lines = []
  for (const [key, laps] of runMap) {
    const label = key === '__single__' ? (session.eventName || 'Race') : key
    const s = calcDetailedStats(laps)
    if (!s) continue
    const totalSec = Math.round(s.totalMs / 1000)
    const m = Math.floor(totalSec / 60)
    const sec = String(totalSec % 60).padStart(2, '0')
    const parts = [
      `${s.count} laps / ${m}:${sec}`,
      `Fastest: ${msToLapTime(s.fastest)}`,
      `Avg: ${msToLapTime(Math.round(s.avg))}`,
      s.avgTop5 ? `Top-5 avg: ${msToLapTime(Math.round(s.avgTop5))}` : null,
      `Std Dev: ${msToLapTime(Math.round(s.stdDev))}`,
      `Consistency: ${s.consistency}%`,
    ].filter(Boolean)
    lines.push(`**${label}** — ${parts.join(' | ')}`)
  }
  return lines.length ? lines.join('\n') : null
}

export default function PostRunQAScreen() {
  const activeCarId      = useStore(s => s.activeCarId)
  const fleet            = useStore(s => s.fleet)
  const qaAnswers        = useStore(s => s.qaAnswers)
  const qaFeedback       = useStore(s => s.qaFeedback)
  const setQAAnswer      = useStore(s => s.setQAAnswer)
  const clearQAAnswers   = useStore(s => s.clearQAAnswers)
  const setQAFeedback    = useStore(s => s.setQAFeedback)
  const addMessage       = useStore(s => s.addMessage)
  const setActiveTab     = useStore(s => s.setActiveTab)
  const settings         = useStore(s => s.settings)
  const resultSessions   = useStore(s => s.resultSessions)
  const activeSessionId  = useStore(s => s.activeSessionId)

  const [step, setStep] = useState(0)
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const generatingRef = useRef(false)  // guard against double-fire

  const car      = fleet.find(c => c.id === activeCarId)
  const answers  = qaAnswers[activeCarId] ?? {}
  const feedback = qaFeedback[activeCarId] ?? null

  const visibleQuestions = QUESTIONS.filter(q => !q.conditional || q.conditional(answers))
  const question = visibleQuestions[step]
  const total    = visibleQuestions.length
  const isDone   = step >= total

  const answer = question ? (answers[question.id] ?? (question.type === 'multi' ? [] : '')) : null

  const setAnswer = (val) => {
    if (!question) return
    setQAAnswer(activeCarId, question.id, val)
  }

  const toggleMulti = (opt) => {
    const current = Array.isArray(answer) ? answer : []
    setAnswer(current.includes(opt) ? current.filter(o => o !== opt) : [...current, opt])
  }

  // ── Generate AI feedback when QA is completed ──────────────────────────────
  useEffect(() => {
    if (!isDone || !activeCarId) return
    if (feedback || generatingRef.current) return   // already have feedback or in flight

    const activeSession = resultSessions.find(s => s.id === activeSessionId)
      ?? resultSessions.find(s => s.carId === activeCarId)
      ?? resultSessions[0]
      ?? null

    generatingRef.current = true
    setFeedbackLoading(true)

    ;(async () => {
      try {
        const statsContext = activeSession ? buildStatsContext(activeSession) : null

        // Format QA answers
        const qaLines = QUESTIONS
          .map(q => {
            const a = answers[q.id]
            if (!a || (Array.isArray(a) ? !a.length : !String(a).trim())) return null
            return `${q.text}: ${Array.isArray(a) ? a.join(', ') : a}`
          })
          .filter(Boolean)

        const userContent = [
          statsContext
            ? `## Run Statistics\n${statsContext}`
            : '## Run Statistics\nNo session data available.',
          `## Driver Feedback\n${qaLines.join('\n') || 'No answers recorded.'}`,
        ].join('\n\n')

        const system = [
          'You are Pitboard, an RC racing coach giving post-session feedback.',
          'Write exactly 2 short paragraphs of flowing prose — no bullet points, no headers.',
          'Paragraph 1: describe performance trends across runs, referencing specific numbers (lap times, consistency %, std dev).',
          'Paragraph 2: connect the driver\'s subjective feedback to what the statistics show, and close with one forward-looking observation.',
          'Be concise and direct. Total response must be under 160 words.',
        ].join(' ')

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system,
            messages: [{ role: 'user', content: userContent }],
            apiKey: settings.anthropicApiKey,
          }),
        })

        if (!res.ok) throw new Error(`API error ${res.status}`)
        const data = await res.json()
        if (data.content) setQAFeedback(activeCarId, data.content)
        else throw new Error('Empty response')
      } catch (err) {
        console.warn('[qa-feedback]', err.message)
        setQAFeedback(activeCarId, null)   // leave null so user can retry via reset
      } finally {
        setFeedbackLoading(false)
        generatingRef.current = false
      }
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDone, activeCarId])

  const handleSendToAI = () => {
    const lines = ['I\'ve completed post-run QA. Here are my answers:']
    for (const q of QUESTIONS) {
      const a = answers[q.id]
      if (a && (Array.isArray(a) ? a.length > 0 : a.trim())) {
        lines.push(`**${q.text}** ${Array.isArray(a) ? a.join(', ') : a}`)
      }
    }
    lines.push('\nPlease analyze my results and QA answers, then provide setup recommendations.')
    addMessage(activeCarId, { role: 'user', content: lines.join('\n') })
    setActiveTab('chat')
  }

  if (!car) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="text-4xl">📋</div>
        <p className="text-gray-500 text-sm">No car selected.</p>
        <button onClick={() => setActiveTab('fleet')} className="text-brand-600 font-medium text-sm">Go to Fleet →</button>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col pb-safe">
      {/* Progress bar */}
      <div className="h-1 bg-gray-200">
        <div
          className="h-1 bg-brand-500 transition-all duration-300"
          style={{ width: `${isDone ? 100 : (step / total) * 100}%` }}
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="px-4 py-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-lg font-bold text-gray-900">Post-Run QA</h1>
              <p className="text-xs text-gray-500">{car.label}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-400">{Math.min(step + 1, total)}/{total}</span>
              <button
                onClick={() => { clearQAAnswers(activeCarId); setStep(0) }}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400"
                title="Reset"
              >
                <RotateCcw size={15} />
              </button>
            </div>
          </div>

          {isDone ? (
            <div className="space-y-4 py-4">
              <div className="text-center">
                <div className="text-5xl mb-3">✅</div>
                <h2 className="text-lg font-bold text-gray-900 mb-1">QA Complete</h2>
              </div>

              {/* AI-generated performance feedback */}
              {(feedbackLoading || feedback) && (
                <div className="bg-brand-50 border border-brand-200 rounded-xl p-4 space-y-2">
                  <p className="text-xs font-semibold text-brand-700 uppercase tracking-wide">Post-Run Analysis</p>
                  {feedbackLoading ? (
                    <div className="space-y-2 animate-pulse">
                      <div className="h-3 bg-brand-200 rounded w-full" />
                      <div className="h-3 bg-brand-200 rounded w-5/6" />
                      <div className="h-3 bg-brand-200 rounded w-4/6" />
                      <div className="h-3 bg-brand-200 rounded w-full mt-3" />
                      <div className="h-3 bg-brand-200 rounded w-3/4" />
                    </div>
                  ) : (
                    <div className="text-sm text-brand-900 leading-relaxed whitespace-pre-line">{feedback}</div>
                  )}
                </div>
              )}

              {/* QA answer summary */}
              <div className="bg-gray-50 rounded-xl p-4 text-left space-y-2">
                {QUESTIONS.map(q => {
                  const a = answers[q.id]
                  if (!a || (Array.isArray(a) && !a.length) || (typeof a === 'string' && !a.trim())) return null
                  return (
                    <div key={q.id}>
                      <span className="text-xs text-gray-500">{q.text}</span>
                      <div className="text-sm font-medium text-gray-900">{Array.isArray(a) ? a.join(', ') : a}</div>
                    </div>
                  )
                })}
              </div>

              <button
                onClick={handleSendToAI}
                className="w-full py-3 bg-brand-500 text-gray-900 font-semibold rounded-xl flex items-center justify-center gap-2"
              >
                <Send size={16} /> Send to AI Chat
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <p className="text-xs text-brand-600 font-semibold uppercase tracking-wide mb-2">
                  Question {step + 1} of {total}
                </p>
                <h2 className="text-xl font-bold text-gray-900 leading-snug">{question.text}</h2>
              </div>

              {question.type === 'single' && (
                <div className="space-y-2">
                  {question.options.map(opt => (
                    <button
                      key={opt}
                      onClick={() => setAnswer(opt)}
                      className={`w-full text-left px-4 py-3.5 rounded-xl border-2 text-sm font-medium transition-colors ${
                        answer === opt
                          ? 'border-brand-500 bg-brand-50 text-brand-800'
                          : 'border-gray-200 text-gray-700 hover:border-gray-300'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {question.type === 'multi' && (
                <div className="space-y-2">
                  <p className="text-xs text-gray-400">Select all that apply</p>
                  {question.options.map(opt => {
                    const selected = Array.isArray(answer) && answer.includes(opt)
                    return (
                      <button
                        key={opt}
                        onClick={() => toggleMulti(opt)}
                        className={`w-full text-left px-4 py-3.5 rounded-xl border-2 text-sm font-medium transition-colors ${
                          selected
                            ? 'border-brand-500 bg-brand-50 text-brand-800'
                            : 'border-gray-200 text-gray-700 hover:border-gray-300'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <span className={`w-4 h-4 rounded flex-shrink-0 border-2 ${selected ? 'bg-brand-500 border-brand-500' : 'border-gray-300'}`}>
                            {selected && <svg viewBox="0 0 16 16" className="w-full h-full text-gray-900 fill-current"><path d="M6 11.5L2.5 8l1.4-1.4L6 8.7l6.1-6.1 1.4 1.4z"/></svg>}
                          </span>
                          {opt}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {question.type === 'text' && (
                <textarea
                  className="w-full rounded-xl border-gray-200 text-sm py-3 resize-none"
                  rows={4}
                  placeholder={question.placeholder}
                  value={typeof answer === 'string' ? answer : ''}
                  onChange={e => setAnswer(e.target.value)}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Nav buttons */}
      {!isDone && (
        <div className="border-t border-gray-200 bg-white px-4 py-3 flex gap-3">
          <button
            onClick={() => setStep(s => Math.max(0, s - 1))}
            disabled={step === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 disabled:opacity-30"
          >
            <ChevronLeft size={16} /> Back
          </button>
          <button
            onClick={() => setStep(s => s + 1)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold"
          >
            {step === total - 1 ? 'Finish' : 'Next'} <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  )
}
