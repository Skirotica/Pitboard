import { useState } from 'react'
import { msToLapTime } from '../utils/buildContext'
import { calcDetailedStats } from '../utils/lapParser'

// ── Chart metric definitions ───────────────────────────────────────────────────
const METRICS = [
  { key: 'count',       label: 'Laps',        color: '#6366f1', higherBetter: true  },
  { key: 'fastest',     label: 'Fastest Lap',  color: '#10b981', higherBetter: false },
  { key: 'avg',         label: 'Avg Lap',      color: '#f59e0b', higherBetter: false },
  { key: 'stdDev',      label: 'Std Dev',      color: '#ef4444', higherBetter: false },
  { key: 'consistency', label: 'Consistency',  color: '#8b5cf6', higherBetter: true  },
]

// Format a stat value for display
function fmtStat(key, val) {
  if (val === null || val === undefined) return '—'
  if (key === 'count')       return String(val)
  if (key === 'consistency') return `${val}%`
  return msToLapTime(Math.round(val))
}

// Format total race time as M:SS (no ms — it's a cumulative sum)
function fmtTotal(ms) {
  const s = Math.round(ms / 1000)
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

// Normalize a value within [min, max] so that "better" → higher on chart (smaller SVG y)
function toY(val, min, max, higherBetter, padTop, plotH) {
  if (max === min) return padTop + plotH / 2
  const ratio = (val - min) / (max - min)
  return padTop + (higherBetter ? 1 - ratio : ratio) * plotH
}

// ── Trend Line Chart ───────────────────────────────────────────────────────────
function RunChart({ runs }) {
  const [visible, setVisible] = useState(
    () => Object.fromEntries(METRICS.map(m => [m.key, true]))
  )
  const toggle = (key) => setVisible(v => ({ ...v, [key]: !v[key] }))

  if (runs.length < 2) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-4 text-center">
        <p className="text-xs text-gray-400">Load multiple heats to see the trend chart.</p>
      </div>
    )
  }

  const PAD = { top: 20, right: 16, bottom: 36, left: 16 }
  // Scale viewBox width with number of runs so labels never crowd each other
  const W  = Math.max(300, runs.length * 90)
  const H  = 180
  const pw = W  - PAD.left - PAD.right
  const ph = H  - PAD.top  - PAD.bottom

  // Pre-compute normalised points for each metric
  const series = METRICS.map(metric => {
    const vals = runs.map(r => r.stats?.[metric.key] ?? null)
    const valid = vals.filter(v => v !== null)
    if (!valid.length) return { ...metric, points: [] }
    const min = Math.min(...valid)
    const max = Math.max(...valid)
    const points = runs.map((r, i) => {
      const val = r.stats?.[metric.key] ?? null
      if (val === null) return null
      const x = runs.length > 1
        ? PAD.left + (i / (runs.length - 1)) * pw
        : PAD.left + pw / 2
      const y = toY(val, min, max, metric.higherBetter, PAD.top, ph)
      return { x, y, val }
    })
    return { ...metric, points, min, max }
  })

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
      <div className="text-xs font-semibold text-gray-700">Performance Trends</div>

      {/* Chart */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{ height: 180, display: 'block' }}
        aria-label="Performance trend chart"
      >
        {/* Subtle grid */}
        {[0.25, 0.5, 0.75, 1].map(t => (
          <line
            key={t}
            x1={PAD.left} y1={PAD.top + t * ph}
            x2={W - PAD.right} y2={PAD.top + t * ph}
            stroke="#f3f4f6" strokeWidth="1"
          />
        ))}

        {/* X-axis run labels */}
        {runs.map((r, i) => (
          <text
            key={i}
            x={runs.length > 1 ? PAD.left + (i / (runs.length - 1)) * pw : PAD.left + pw / 2}
            y={H - 6}
            textAnchor="middle"
            fontSize="9"
            fill="#9ca3af"
          >
            {(r.label || `R${i + 1}`).slice(0, 14)}
          </text>
        ))}

        {/* One line + dots per metric */}
        {series.map(metric => {
          if (!visible[metric.key]) return null
          const pts = metric.points.filter(Boolean)
          if (pts.length < 1) return null
          const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
          return (
            <g key={metric.key}>
              {pts.length > 1 && (
                <path
                  d={d}
                  fill="none"
                  stroke={metric.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {pts.map((p, i) => (
                <g key={i}>
                  <circle cx={p.x} cy={p.y} r="4" fill={metric.color} />
                  {/* Value label above the dot */}
                  <text
                    x={p.x}
                    y={p.y - 7}
                    textAnchor="middle"
                    fontSize="8"
                    fill={metric.color}
                    fontWeight="600"
                  >
                    {fmtStat(metric.key, p.val)}
                  </text>
                </g>
              ))}
            </g>
          )
        })}
      </svg>

      {/* Toggle pills */}
      <div className="flex flex-wrap gap-1.5">
        {METRICS.map(metric => (
          <button
            key={metric.key}
            onClick={() => toggle(metric.key)}
            style={{
              backgroundColor: `${metric.color}18`,
              color: metric.color,
              opacity: visible[metric.key] ? 1 : 0.35,
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-opacity"
          >
            <span
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: metric.color }}
            />
            {metric.label}
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Stats table ────────────────────────────────────────────────────────────────
function RunStatsTable({ runs, driverName }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-gray-100">
        <span className="text-xs font-semibold text-gray-700">Run Statistics</span>
      </div>

      {/* Horizontally scrollable on narrow screens */}
      <div className="overflow-x-auto">
        <table className="text-xs min-w-max">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              {[
                ['Run',      'text-left   pl-4'],
                ['Pos',      'text-center'],
                ['Driver',   'text-left'],
                ['Qual',     'text-center'],
                ['Laps / Time', 'text-center'],
                ['Behind',   'text-center'],
                ['Fastest',  'text-right'],
                ['Avg',      'text-right'],
                ['Top 5',    'text-right'],
                ['Top 10',   'text-right'],
                ['Top 15',   'text-right'],
                ['Consec 3', 'text-right'],
                ['Std Dev',  'text-right'],
                ['Consist.', 'text-right pr-4'],
              ].map(([col, cls]) => (
                <th key={col} className={`px-2 py-2 font-semibold text-gray-500 whitespace-nowrap ${cls}`}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100">
            {runs.map((run, i) => {
              const s = run.stats
              if (!s) return null
              return (
                <tr key={i} className="hover:bg-gray-50">
                  <td className="pl-4 px-2 py-2.5 font-medium text-gray-900 whitespace-nowrap">{run.label}</td>
                  <td className="px-2 py-2.5 text-center text-gray-400">—</td>
                  <td className="px-2 py-2.5 text-gray-700 whitespace-nowrap">{driverName}</td>
                  <td className="px-2 py-2.5 text-center text-gray-400">—</td>
                  <td className="px-2 py-2.5 text-center font-mono text-gray-900 whitespace-nowrap">
                    {s.count} / {fmtTotal(s.totalMs)}
                  </td>
                  <td className="px-2 py-2.5 text-center text-gray-400">—</td>
                  <td className="px-2 py-2.5 text-right font-mono text-gray-900">{msToLapTime(s.fastest)}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-gray-700">{msToLapTime(Math.round(s.avg))}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-gray-600">{fmtStat('avg', s.avgTop5)}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-gray-600">{fmtStat('avg', s.avgTop10)}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-gray-600">{fmtStat('avg', s.avgTop15)}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-gray-600">{fmtStat('avg', s.bestConsec3)}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-gray-600">{fmtStat('stdDev', s.stdDev)}</td>
                  <td className="pr-4 px-2 py-2.5 text-right">
                    <span className={`font-semibold tabular-nums ${
                      s.consistency >= 95 ? 'text-emerald-600'
                      : s.consistency >= 85 ? 'text-amber-600'
                      : 'text-red-500'
                    }`}>
                      {s.consistency}%
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Main export ────────────────────────────────────────────────────────────────
export default function ResultsStats({ session, feedback }) {
  if (!session?.laps?.length) return null

  // Group laps into runs using CONSECUTIVE grouping — same logic as the lap list.
  // Using a Map (keyed on label) incorrectly merges non-adjacent runs that share a label.
  const rawRuns = []
  for (const lap of session.laps) {
    const label = lap.run ?? null
    const last  = rawRuns[rawRuns.length - 1]
    if (!last || last.label !== label) rawRuns.push({ label, laps: [lap] })
    else last.laps.push(lap)
  }

  const runs = rawRuns.map(r => ({
    label: r.label ?? (session.eventName || 'Race'),
    laps:  r.laps,
    stats: calcDetailedStats(r.laps),
  }))

  const driverName = session.driverName || '—'

  return (
    <div className="space-y-3">
      {/* Post-Run Analysis — shown when QA feedback has been generated */}
      {feedback && (
        <div className="bg-brand-50 border border-brand-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs font-semibold text-brand-700 uppercase tracking-wide">Post-Run Analysis</p>
          <p className="text-sm text-brand-900 leading-relaxed whitespace-pre-line">{feedback}</p>
        </div>
      )}
      <RunStatsTable runs={runs} driverName={driverName} />
      <RunChart runs={runs} />
    </div>
  )
}
