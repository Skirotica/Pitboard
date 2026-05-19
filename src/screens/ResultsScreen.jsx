import { useState } from 'react'
import { useStore } from '../store'
import { parseLapText, calcStats } from '../utils/lapParser'
import { msToLapTime } from '../utils/buildContext'
import { Flag, EyeOff, StickyNote, Trash2, Link, ClipboardPaste, Keyboard, Plus, Tag, Pencil, X, CheckCircle } from 'lucide-react'
import ResultsStats from '../components/ResultsStats'

function StatBadge({ label, value }) {
  return (
    <div className="flex-1 bg-gray-50 rounded-xl p-3 text-center">
      <div className="text-lg font-bold font-mono text-gray-900">{value}</div>
      <div className="text-[10px] text-gray-500 font-medium mt-0.5">{label}</div>
    </div>
  )
}

function SessionCard({ session, isActive, fleet, onClick }) {
  const car = fleet.find(c => c.id === session.carId)
  const times = session.laps.filter(l => l.flag !== 'ignore' && l.timeMs).map(l => l.timeMs)
  const best = times.length ? Math.min(...times) : null
  const date = new Date(session.createdAt)
  const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-4 py-3 rounded-xl border transition-colors ${
        isActive ? 'border-brand-400 bg-brand-50' : 'border-gray-200 bg-white hover:border-gray-300'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-gray-900 truncate">
            {session.eventName || 'Unnamed Session'}
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xs text-gray-400">{dateStr}</span>
            {car && <span className="text-xs text-brand-600 font-medium">· {car.label}</span>}
            {!car && session.driverName && <span className="text-xs text-gray-400">· {session.driverName}</span>}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          {best != null && <div className="text-sm font-mono font-medium text-gray-900">{msToLapTime(best)}</div>}
          <div className="text-xs text-gray-400">{session.laps.length} laps</div>
        </div>
      </div>
    </button>
  )
}

export default function ResultsScreen() {
  const fleet = useStore(s => s.fleet)
  const activeCarId = useStore(s => s.activeCarId)
  const resultSessions = useStore(s => s.resultSessions)
  const activeSessionId = useStore(s => s.activeSessionId)
  const setActiveSession = useStore(s => s.setActiveSession)
  const addResultSession = useStore(s => s.addResultSession)
  const deleteResultSession = useStore(s => s.deleteResultSession)
  const tagSessionCar = useStore(s => s.tagSessionCar)
  const renameSession = useStore(s => s.renameSession)
  const flagLap = useStore(s => s.flagLap)
  const setLapNote = useStore(s => s.setLapNote)
  const setActiveTab = useStore(s => s.setActiveTab)
  const qaAnswers  = useStore(s => s.qaAnswers)
  const qaFeedback = useStore(s => s.qaFeedback)

  const [showAddSheet, setShowAddSheet] = useState(false)
  const [mode, setMode] = useState('paste')
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [driverPicker, setDriverPicker] = useState(null)
  const [racePicker, setRacePicker] = useState(null)
  const [selectedRaces, setSelectedRaces] = useState([])
  const [raceFilter, setRaceFilter] = useState('')
  const [pendingUrl, setPendingUrl] = useState('')
  const [noteTarget, setNoteTarget] = useState(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [renameTarget, setRenameTarget] = useState(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [showTagPicker, setShowTagPicker] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // The "identity" car — used for transponder/livercName matching during import
  const identityCar = fleet.find(c => c.id === activeCarId)

  // Active session — fall back to most recent if activeSessionId not set
  const activeSession = resultSessions.find(s => s.id === activeSessionId) ?? resultSessions[0] ?? null
  const sessionCar = activeSession?.carId ? fleet.find(c => c.id === activeSession.carId) : null
  const sessionCarId = activeSession?.carId || activeCarId
  const hasQA = Object.keys(qaAnswers[sessionCarId] ?? {}).some(k => qaAnswers[sessionCarId][k])

  // ── Session creation ───────────────────────────────────────────────
  const createSession = (data) => {
    addResultSession({ ...data, carId: activeCarId || null })
    setShowAddSheet(false)
    setInput('')
    setError('')
  }

  const findMyDriver = (drivers) => {
    const livercName = (identityCar?.livercName || identityCar?.driver || '').toLowerCase().trim()
    const transponder = (identityCar?.transponder || '').trim()

    // 1. Both match — most specific, avoids false positives when names overlap
    if (transponder && livercName) {
      const both = drivers.find(d =>
        (d.transponder || '').trim() === transponder &&
        (d.driver || '').toLowerCase().includes(livercName)
      )
      if (both) return both
    }
    // 2. Transponder only
    if (transponder) {
      const byTx = drivers.find(d => (d.transponder || '').trim() === transponder)
      if (byTx) return byTx
    }
    // 3. Name only
    if (livercName) {
      const byName = drivers.find(d => (d.driver || '').toLowerCase().includes(livercName))
      if (byName) return byName
    }
    // 4. Single driver on the page — unambiguous
    return drivers.length === 1 ? drivers[0] : null
  }

  const pickDriver = (entry, url) => {
    createSession({ laps: entry.laps, url: url || input, rawText: '', driverName: entry.driver })
    setDriverPicker(null)
    setRacePicker(null)
    setSelectedRaces([])
  }

  const loadPaste = () => {
    const laps = parseLapText(input)
    if (!laps.length) { setError('No lap times found. Check format: one time per line.'); return }
    createSession({ laps, rawText: input, url: null })
  }

  const loadManual = () => {
    const laps = input.split('\n').map(l => l.trim()).filter(Boolean).map((t, i) => {
      const m = t.match(/^(\d+):(\d{2}\.\d+)$/)
      const ms = m ? (parseInt(m[1]) * 60 + parseFloat(m[2])) * 1000 : parseFloat(t) * 1000
      return { lap: i + 1, timeMs: isNaN(ms) ? null : ms, flag: null, note: '' }
    }).filter(l => l.timeMs)
    if (!laps.length) { setError('No valid times found.'); return }
    createSession({ laps, rawText: input, url: null })
  }

  const applyDrivers = (drivers, url) => {
    if (!drivers.length) throw new Error('No lap times found on that page.')
    const matched = findMyDriver(drivers)
    if (matched) {
      pickDriver(matched, url)
    } else {
      setDriverPicker(drivers)
      setPendingUrl(url)
    }
  }

  const fetchURL = async (url) => {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/liverc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, transponder: identityCar?.transponder || null }),
      })
      if (!res.ok) {
        if (res.status >= 500) throw new Error('Proxy server not running — run: npm run server')
        throw new Error(`Server error: ${res.status}`)
      }
      const data = await res.json()
      if (data.drivers?.length) { applyDrivers(data.drivers, url); return }
      if (data.raceLinks?.length) {
        setRacePicker(data.raceLinks)
        setSelectedRaces([])
        setPendingUrl(url)
        return
      }
      throw new Error("No lap times found. Try pasting your lap times manually using the Paste tab.")
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const loadSelectedRaces = async () => {
    if (!selectedRaces.length) return
    const isMain = (label) => /\b[abcd]-?\s*main\b/i.test(label)

    // Extract the primary numeric ID from a LiveRC URL for chronological sorting.
    // Rocky Mountain LiveRC uses ?p=view_heat_sheet&id=XXXXXXXX — IDs increase over
    // time, so ascending sort = chronological order.
    const getRaceNum = (url) => {
      // Match any param ending in "id=" (covers id=, race_id=, round_id=, heat_id=, etc.)
      const qm = url.match(/[?&](?:\w+_)?id=(\d+)/i)
      if (qm) return parseInt(qm[1])
      // Fallback: last numeric path segment (e.g. /results/view_race_result/12345/)
      const pm = url.match(/\/(\d+)\/?(?:[?#]|$)/)
      return pm ? parseInt(pm[1]) : 0
    }

    const picks = racePicker
      .filter(r => selectedRaces.includes(r.url))
      .sort((a, b) => {
        const aMain = isMain(a.label) ? 1 : 0
        const bMain = isMain(b.label) ? 1 : 0
        if (aMain !== bMain) return aMain - bMain  // qualifiers (0) before mains (1)
        if (aMain === 0) return getRaceNum(a.url) - getRaceNum(b.url)  // qualifiers: chronological
        return 0  // mains: preserve original order among themselves
      })
    setRacePicker(null)
    setSelectedRaces([])
    setRaceFilter('')
    setShowAddSheet(false)
    setLoading(true)
    setError('')

    const allLaps = []
    const unmatchedRaces = []
    let sessionDriverName = null
    let qualN = 0  // sequential qualifier counter — never reset, never reused

    // Cumulative-time constants for splitting a page that holds > 1 heat
    const MAX_RUN_MS  = 525000  // 8:45 — above this a page almost certainly has 2+ heats
    const MAX_HEAT_MS = 310000  // 5:10 — budget per heat before advancing the counter

    // Push laps into allLaps, splitting by cumulative time if the page is too long.
    // Labels are purely sequential (Qualifier Round N) — LiveRC race names are never used.
    const pushLaps = (laps, runLabel) => {
      laps.forEach(l => allLaps.push({ ...l, run: runLabel }))
    }

    const pushQualifier = (laps) => {
      const totalMs = laps.reduce((s, l) => s + (l.timeMs ?? 0), 0)
      if (totalMs <= MAX_RUN_MS) {
        pushLaps(laps, `Qualifier Round ${++qualN}`)
        return
      }
      // Page spans multiple heats — split by cumulative time, each gets its own round
      let cum = 0, bucket = []
      for (const l of laps) {
        if (cum > MAX_HEAT_MS && bucket.length) {
          pushLaps(bucket, `Qualifier Round ${++qualN}`)
          bucket = []
          cum = 0
        }
        bucket.push(l)
        cum += l.timeMs ?? 0
      }
      if (bucket.length) pushLaps(bucket, `Qualifier Round ${++qualN}`)
    }

    for (const race of picks) {
      try {
        const res = await fetch('/api/liverc', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: race.url, transponder: identityCar?.transponder || null }),
        })
        if (!res.ok) continue
        const data = await res.json()
        if (!data.drivers?.length) continue

        // Match by transponder + name, then transponder, then name — never carry across heats
        const entry = findMyDriver(data.drivers)

        if (entry) {
          if (!sessionDriverName) sessionDriverName = entry.driver
          const mainMatch = isMain(race.label) ? race.label.match(/\b([abcd])-?\s*main\b/i) : null
          if (mainMatch) {
            // Main events keep a descriptive label (A Main, B Main…) but never a LiveRC race name
            pushLaps(entry.laps, `${mainMatch[1].toUpperCase()} Main`)
          } else {
            pushQualifier(entry.laps)
          }
        } else if (data.drivers.length > 1) {
          unmatchedRaces.push({ drivers: data.drivers, label: race.label })
        }
      } catch { /* skip */ }
    }

    setLoading(false)

    // If we found laps from some races, that's a success — skip heats where the driver
    // simply wasn't entered (e.g., Heat 2/2 when user only ran Heat 1/2).
    if (allLaps.length) {
      createSession({
        laps: allLaps.map((l, i) => ({ ...l, lap: i + 1 })),
        url: picks.map(r => r.url).join(','),
        rawText: '',
        driverName: sessionDriverName || identityCar?.livercName || identityCar?.driver || '',
        eventName: picks.length === 1 ? picks[0].label : '',
      })
      return
    }

    // Nothing matched at all — show picker from first unmatched race so user can identify
    if (unmatchedRaces.length) {
      const first = unmatchedRaces[0]
      setDriverPicker(first.drivers.map(d => ({
        ...d,
        _onPick: async (chosen) => {
          setDriverPicker(null)
          const resumedLaps = []
          chosen.laps.forEach(l => resumedLaps.push({ ...l, run: `Qualifier Round ${++qualN}` }))
          for (const ur of unmatchedRaces.slice(1)) {
            const match = ur.drivers.find(dd =>
            (identityCar?.transponder && dd.transponder === identityCar.transponder) ||
            (chosen.driver && (dd.driver || '').toLowerCase() === (chosen.driver || '').toLowerCase())
          )
            if (match) match.laps.forEach(l => resumedLaps.push({ ...l, run: `Qualifier Round ${++qualN}` }))
          }
          if (resumedLaps.length) {
            createSession({
              laps: resumedLaps.map((l, i) => ({ ...l, lap: i + 1 })),
              url: picks.map(r => r.url).join(','),
              rawText: '',
              driverName: chosen.driver,
            })
          } else {
            setLoadError('No lap times found in selected races.')
          }
        },
      })))
      setPendingUrl('')
      return
    }

    setLoadError('No lap times found. Go to Fleet → Edit Car → set your LiveRC Name to auto-match your driver.')
  }

  const stats = activeSession ? calcStats(activeSession.laps) : null

  const saveNote = (lapIndex) => {
    setLapNote(activeSession.id, lapIndex, noteDraft)
    setNoteTarget(null)
  }

  const saveRename = () => {
    if (renameDraft.trim()) renameSession(activeSession.id, renameDraft.trim())
    setRenameTarget(null)
  }

  // ── Render ─────────────────────────────────────────────────────────
  return (
    <div className="flex-1 overflow-y-auto pb-safe">
      <div className="px-4 py-4 space-y-4">

        {/* Header */}
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-gray-900">Results</h1>
          <button
            onClick={() => { setShowAddSheet(true); setError(''); setInput('') }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-500 text-gray-900 text-xs font-semibold"
          >
            <Plus size={13} /> Add Session
          </button>
        </div>

        {/* Load error banner */}
        {loadError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start justify-between gap-2">
            <p className="text-xs text-red-700">{loadError}</p>
            <button onClick={() => setLoadError('')} className="text-red-400 hover:text-red-600 flex-shrink-0 text-xs font-bold">✕</button>
          </div>
        )}

        {/* Loading indicator */}
        {loading && (
          <div className="text-center py-6 text-sm text-gray-400">Fetching races…</div>
        )}

        {/* Empty state */}
        {resultSessions.length === 0 && !loading && (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center space-y-3">
            <div className="text-3xl">⏱️</div>
            <p className="text-sm text-gray-500">No results yet. Add your first session to get started.</p>
            <button
              onClick={() => setShowAddSheet(true)}
              className="px-4 py-2 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold"
            >
              Add Results
            </button>
          </div>
        )}

        {/* Session list */}
        {resultSessions.length > 0 && (
          <div className="space-y-2">
            {resultSessions.map(session => (
              <SessionCard
                key={session.id}
                session={session}
                isActive={session.id === (activeSession?.id)}
                fleet={fleet}
                onClick={() => setActiveSession(session.id)}
              />
            ))}
          </div>
        )}

        {/* Active session detail */}
        {activeSession && (
          <div className="space-y-3">
            {/* Session meta controls */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 truncate">
                      {activeSession.eventName || 'Unnamed Session'}
                    </span>
                    <button
                      onClick={() => { setRenameTarget(activeSession.id); setRenameDraft(activeSession.eventName || '') }}
                      className="text-gray-300 hover:text-gray-500 flex-shrink-0"
                    >
                      <Pencil size={12} />
                    </button>
                  </div>
                  {activeSession.driverName && (
                    <p className="text-xs text-gray-400 mt-0.5">{activeSession.driverName}</p>
                  )}
                </div>
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="text-xs text-red-400 hover:text-red-600 flex items-center gap-1 flex-shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              </div>

              {/* Car tag */}
              <div className="flex items-center gap-2">
                <Tag size={12} className="text-gray-400 flex-shrink-0" />
                {sessionCar ? (
                  <span className="text-xs font-medium text-brand-700">{sessionCar.label}</span>
                ) : (
                  <span className="text-xs text-gray-400">No car tagged</span>
                )}
                <button
                  onClick={() => setShowTagPicker(true)}
                  className="ml-auto text-xs text-brand-600 font-medium"
                >
                  {sessionCar ? 'Change' : 'Tag car'}
                </button>
              </div>
            </div>

            {/* Stats */}
            {stats && (
              <div className="flex gap-2">
                <StatBadge label="Best" value={msToLapTime(stats.best)} />
                <StatBadge label="Avg" value={msToLapTime(stats.avg)} />
                <StatBadge label="Spread" value={msToLapTime(stats.spread)} />
                <StatBadge label="Laps" value={stats.count} />
              </div>
            )}

            {/* QA nudge */}
            {!hasQA && (
              <div className="bg-brand-50 border border-brand-200 rounded-xl p-3 flex items-center justify-between gap-2">
                <p className="text-xs text-brand-800 font-medium">Complete Post-Run QA to improve AI analysis.</p>
                <button onClick={() => setActiveTab('qa')} className="text-xs text-brand-700 font-semibold whitespace-nowrap">Start QA →</button>
              </div>
            )}

            {/* Detailed stats table + trend chart */}
            <ResultsStats
              session={activeSession}
              feedback={qaFeedback[sessionCarId] ?? null}
            />

            {/* Lap list */}
            {activeSession.laps.length > 0 && (() => {
              const runs = []
              for (const lap of activeSession.laps) {
                const label = lap.run || null
                const last = runs[runs.length - 1]
                if (!last || last.label !== label) runs.push({ label, laps: [lap] })
                else last.laps.push(lap)
              }
              const isMultiRun = runs.length > 1 || runs[0]?.label

              const LapRow = ({ lap, globalIndex }) => {
                const isCrash = lap.flag === 'crash'
                const isIgnore = lap.flag === 'ignore'
                return (
                  <div className={`flex items-center px-4 py-2.5 gap-3 ${isCrash ? 'bg-red-50' : isIgnore ? 'bg-gray-50 opacity-60' : ''}`}>
                    <span className="text-xs font-medium text-gray-400 w-8 flex-shrink-0">L{lap.lap}</span>
                    <span className={`flex-1 font-mono text-sm font-medium ${isCrash ? 'text-red-600' : isIgnore ? 'line-through text-gray-400' : 'text-gray-900'}`}>
                      {lap.timeMs ? msToLapTime(lap.timeMs) : '—'}
                    </span>
                    {lap.note && <span className="text-[10px] text-gray-400 italic truncate max-w-[80px]">{lap.note}</span>}
                    <div className="flex gap-1 flex-shrink-0">
                      <button onClick={() => flagLap(activeSession.id, globalIndex, 'crash')} title="Flag crash"
                        className={`p-1.5 rounded-lg transition-colors ${isCrash ? 'bg-red-100 text-red-600' : 'text-gray-300 hover:text-red-400'}`}>
                        <Flag size={13} />
                      </button>
                      <button onClick={() => flagLap(activeSession.id, globalIndex, 'ignore')} title="Ignore lap"
                        className={`p-1.5 rounded-lg transition-colors ${isIgnore ? 'bg-gray-200 text-gray-500' : 'text-gray-300 hover:text-gray-500'}`}>
                        <EyeOff size={13} />
                      </button>
                      <button onClick={() => { setNoteTarget(globalIndex); setNoteDraft(lap.note ?? '') }} title="Add note"
                        className={`p-1.5 rounded-lg transition-colors ${lap.note ? 'text-brand-500' : 'text-gray-300 hover:text-brand-400'}`}>
                        <StickyNote size={13} />
                      </button>
                    </div>
                  </div>
                )
              }

              let globalIdx = 0
              return (
                <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-gray-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-700">Lap Times</span>
                    <span className="text-xs text-gray-400">{activeSession.laps.length} laps{isMultiRun ? ` · ${runs.length} runs` : ''}</span>
                  </div>
                  <div className="divide-y divide-gray-100">
                    {runs.map((run, ri) => (
                      <div key={ri}>
                        {isMultiRun && run.label && (
                          <div className="px-4 py-1.5 bg-gray-50 border-b border-gray-100">
                            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">{run.label}</span>
                          </div>
                        )}
                        {run.laps.map((lap) => {
                          const idx = globalIdx++
                          return <LapRow key={idx} lap={lap} globalIndex={idx} />
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}
          </div>
        )}
      </div>

      {/* ── Add Session Sheet ─────────────────────────────────────── */}
      {showAddSheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => { setShowAddSheet(false); setError('') }} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Add Results</h3>
              <button onClick={() => { setShowAddSheet(false); setError('') }} className="text-gray-400 hover:text-gray-600">
                <X size={16} />
              </button>
            </div>

            <div className="flex gap-2">
              {[
                { id: 'paste', icon: ClipboardPaste, label: 'Paste' },
                { id: 'url', icon: Link, label: 'LiveRC URL' },
                { id: 'manual', icon: Keyboard, label: 'Manual' },
              ].map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  onClick={() => { setMode(id); setError(''); setInput('') }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    mode === id ? 'bg-brand-500 text-gray-900' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>

            {mode === 'url' ? (
              <input
                className="w-full rounded-lg border-gray-200 text-sm py-2.5"
                placeholder="https://rockymountainrc.liverc.com/results/..."
                value={input}
                onChange={e => setInput(e.target.value)}
              />
            ) : (
              <textarea
                className="w-full rounded-lg border-gray-200 text-sm py-2.5 font-mono resize-none"
                rows={5}
                placeholder={
                  mode === 'paste'
                    ? 'Paste lap times — one per line\nLap 1  0:23.456\nLap 2  0:22.891\n...'
                    : 'One lap time per line\n23.456\n22.891\n...'
                }
                value={input}
                onChange={e => setInput(e.target.value)}
              />
            )}

            {error && <p className="text-xs text-red-500">{error}</p>}

            <button
              disabled={!input.trim() || loading}
              onClick={mode === 'paste' ? loadPaste : mode === 'url' ? () => fetchURL(input) : loadManual}
              className="w-full py-2.5 bg-brand-500 text-gray-900 font-semibold rounded-xl text-sm disabled:opacity-40"
            >
              {loading ? 'Loading…' : 'Load Results'}
            </button>
          </div>
        </div>
      )}

      {/* ── Race picker ───────────────────────────────────────────── */}
      {racePicker && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => { setRacePicker(null); setSelectedRaces([]); setRaceFilter('') }} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-sm">Select runs to load</h3>
                <p className="text-xs text-gray-400 mt-0.5">Pick one or more — laps will be combined.</p>
              </div>
              <button
                onClick={() => {
                  const visible = racePicker.filter(r => !raceFilter || r.label.toLowerCase().includes(raceFilter.toLowerCase()))
                  const allVisibleSelected = visible.every(r => selectedRaces.includes(r.url))
                  setSelectedRaces(allVisibleSelected ? selectedRaces.filter(u => !visible.find(r => r.url === u)) : [...new Set([...selectedRaces, ...visible.map(r => r.url)])])
                }}
                className="text-xs text-brand-600 font-medium"
              >
                {(() => {
                  const visible = racePicker.filter(r => !raceFilter || r.label.toLowerCase().includes(raceFilter.toLowerCase()))
                  return visible.every(r => selectedRaces.includes(r.url)) ? 'Deselect all' : 'Select all'
                })()}
              </button>
            </div>
            <input
              className="w-full rounded-lg border-gray-200 text-sm py-2"
              placeholder="Filter races… e.g. Modified 2wd"
              value={raceFilter}
              onChange={e => setRaceFilter(e.target.value)}
            />
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {racePicker.filter(r => !raceFilter || r.label.toLowerCase().includes(raceFilter.toLowerCase())).map((r, i) => {
                const checked = selectedRaces.includes(r.url)
                return (
                  <label key={i} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors ${checked ? 'border-brand-400 bg-brand-50' : 'border-gray-200 hover:border-gray-300'}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={e => setSelectedRaces(v => e.target.checked ? [...v, r.url] : v.filter(u => u !== r.url))}
                      className="rounded border-gray-300 text-brand-500 flex-shrink-0"
                    />
                    <span className="text-sm font-medium text-gray-900 flex-1">{r.label}</span>
                  </label>
                )
              })}
            </div>
            <button
              disabled={selectedRaces.length === 0 || loading}
              onClick={loadSelectedRaces}
              className="w-full py-2.5 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold disabled:opacity-40"
            >
              {loading ? 'Loading…' : `Load${selectedRaces.length > 0 ? ` ${selectedRaces.length}` : ''} Selected`}
            </button>
            <button onClick={() => { setRacePicker(null); setSelectedRaces([]); setRaceFilter('') }} className="w-full py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── Driver picker ─────────────────────────────────────────── */}
      {driverPicker && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDriverPicker(null)} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3">
            <div>
              <h3 className="font-semibold text-sm">Select your driver</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Multiple drivers found. Pick yours.{' '}
                <button onClick={() => { setDriverPicker(null); setActiveTab('fleet') }} className="text-brand-600 font-medium underline">
                  Set your LiveRC name in Fleet
                </button>{' '}
                to auto-select next time.
              </p>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {driverPicker.map((d, i) => (
                <button
                  key={i}
                  onClick={() => d._onPick ? d._onPick(d) : pickDriver(d, pendingUrl)}
                  className="w-full text-left px-3 py-2.5 rounded-xl border border-gray-200 hover:border-brand-400 hover:bg-brand-50 transition-colors"
                >
                  <div className="text-sm font-medium text-gray-900">{d.driver}</div>
                  <div className="text-xs text-gray-400">{d.laps.length} laps</div>
                </button>
              ))}
            </div>
            <button onClick={() => setDriverPicker(null)} className="w-full py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600">Cancel</button>
          </div>
        </div>
      )}

      {/* ── Note modal ────────────────────────────────────────────── */}
      {noteTarget !== null && activeSession && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setNoteTarget(null)} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3">
            <h3 className="font-semibold text-sm">Lap {activeSession.laps[noteTarget]?.lap} — Note</h3>
            <input
              autoFocus
              className="w-full rounded-lg border-gray-200 text-sm py-2.5"
              placeholder="Reason (e.g. traffic, missed chicane)"
              value={noteDraft}
              onChange={e => setNoteDraft(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveNote(noteTarget)}
            />
            <div className="flex gap-3">
              <button onClick={() => setNoteTarget(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm">Cancel</button>
              <button onClick={() => saveNote(noteTarget)} className="flex-1 py-2.5 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Rename modal ──────────────────────────────────────────── */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setRenameTarget(null)} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3">
            <h3 className="font-semibold text-sm">Rename Session</h3>
            <input
              autoFocus
              className="w-full rounded-lg border-gray-200 text-sm py-2.5"
              placeholder="e.g. RMRC April Fools Race — A Main"
              value={renameDraft}
              onChange={e => setRenameDraft(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveRename()}
            />
            <div className="flex gap-3">
              <button onClick={() => setRenameTarget(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm">Cancel</button>
              <button onClick={saveRename} className="flex-1 py-2.5 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Car tag picker ────────────────────────────────────────── */}
      {showTagPicker && activeSession && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowTagPicker(false)} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3">
            <h3 className="font-semibold text-sm">Tag a car to this session</h3>
            <p className="text-xs text-gray-400">The tagged car's setup is used by the AI advisor.</p>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {fleet.filter(c => !c.archived).map(c => {
                const isTagged = activeSession.carId === c.id
                return (
                  <button
                    key={c.id}
                    onClick={() => { tagSessionCar(activeSession.id, c.id); setShowTagPicker(false) }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border flex items-center gap-2 transition-colors ${
                      isTagged ? 'border-brand-400 bg-brand-50' : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <span className="flex-1 text-sm font-medium text-gray-900">{c.label}</span>
                    {isTagged && <CheckCircle size={14} className="text-brand-500 flex-shrink-0" />}
                  </button>
                )
              })}
            </div>
            {activeSession.carId && (
              <button
                onClick={() => { tagSessionCar(activeSession.id, activeSession.carId); setShowTagPicker(false) }}
                className="w-full py-2 text-xs text-red-500 font-medium"
              >
                Remove car tag
              </button>
            )}
            <button onClick={() => setShowTagPicker(false)} className="w-full py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600">Cancel</button>
          </div>
        </div>
      )}

      {/* ── Delete confirm ────────────────────────────────────────── */}
      {confirmDelete && activeSession && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setConfirmDelete(false)} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3">
            <h3 className="font-semibold text-sm">Delete session?</h3>
            <p className="text-xs text-gray-500">
              "{activeSession.eventName || 'Unnamed Session'}" and all its lap data will be permanently removed.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDelete(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm">Cancel</button>
              <button
                onClick={() => { deleteResultSession(activeSession.id); setConfirmDelete(false) }}
                className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
