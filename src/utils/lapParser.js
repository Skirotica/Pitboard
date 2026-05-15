/**
 * Parse lap times from pasted text or LiveRC HTML.
 *
 * Accepts formats like:
 *   Lap 1  0:23.456
 *   1  23.456
 *   23.456
 *   1:23.456
 */
export function parseLapText(raw) {
  const lines = raw.split(/\n/).map(l => l.trim()).filter(Boolean)
  const laps = []

  for (const line of lines) {
    // Match patterns: optional "Lap N" prefix, then time
    const match = line.match(
      /(?:lap\s+(\d+)\s+)?(\d+):(\d{2}\.\d{1,3})|(?:lap\s+(\d+)\s+)?(\d+\.\d{1,3})/i
    )
    if (!match) continue

    let lapNum = null
    let timeMs = null

    if (match[2] !== undefined) {
      // m:ss.mmm format
      lapNum = match[1] ? parseInt(match[1]) : null
      timeMs = (parseInt(match[2]) * 60 + parseFloat(match[3])) * 1000
    } else if (match[5] !== undefined) {
      // ss.mmm format
      lapNum = match[4] ? parseInt(match[4]) : null
      timeMs = parseFloat(match[5]) * 1000
    }

    if (timeMs) {
      laps.push({ lap: lapNum ?? laps.length + 1, timeMs, flag: null, note: '' })
    }
  }

  // Fill in missing lap numbers sequentially
  laps.forEach((l, i) => { if (!l.lap) l.lap = i + 1 })

  return laps
}

/**
 * Detailed per-run statistics used in the stats table and trend chart.
 */
export function calcDetailedStats(laps) {
  const active = laps.filter(l => l.flag !== 'ignore' && l.timeMs > 0)
  if (!active.length) return null

  const chrono = active.map(l => l.timeMs)           // original race order
  const sorted = [...chrono].sort((a, b) => a - b)   // fastest first
  const n = sorted.length

  const fastest  = sorted[0]
  const totalMs  = chrono.reduce((s, t) => s + t, 0)
  const avg      = totalMs / n

  const avgTopN = (k) =>
    k <= n ? sorted.slice(0, k).reduce((s, t) => s + t, 0) / k : null

  // Best average of 3 consecutive laps (in race order)
  let bestConsec3 = null
  for (let i = 0; i <= chrono.length - 3; i++) {
    const a = (chrono[i] + chrono[i + 1] + chrono[i + 2]) / 3
    if (bestConsec3 === null || a < bestConsec3) bestConsec3 = a
  }

  // Population std deviation
  const variance = sorted.reduce((s, t) => s + (t - avg) ** 2, 0) / n
  const stdDev   = Math.sqrt(variance)

  // Consistency: 100 = perfectly consistent (inverse of coefficient of variation)
  const consistency = avg > 0
    ? Math.max(0, Math.min(100, Math.round((1 - stdDev / avg) * 100)))
    : 0

  return {
    count: n,
    totalMs,
    fastest,
    avg,
    avgTop5:    avgTopN(5),
    avgTop10:   avgTopN(10),
    avgTop15:   avgTopN(15),
    bestConsec3,
    stdDev,
    consistency,
  }
}

export function calcStats(laps) {
  const active = laps.filter(l => l.flag !== 'ignore' && l.timeMs)
  if (!active.length) return { best: null, avg: null, spread: null, count: 0 }

  const times = active.map(l => l.timeMs)
  const best = Math.min(...times)
  const avg = times.reduce((a, b) => a + b, 0) / times.length
  const spread = Math.max(...times) - best

  return { best, avg, spread, count: active.length }
}

/**
 * Parse LiveRC HTML — extracts driver lap times from results table.
 * Returns array of { driver, laps: [{lap, timeMs}] }
 */
export function parseLiveRCHtml(html) {
  const results = []

  // Find all driver result blocks (simplified — LiveRC layout varies)
  const driverPattern = /<tr[^>]*class="[^"]*driver[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi
  let match
  while ((match = driverPattern.exec(html)) !== null) {
    const row = match[1]
    const nameMatch = row.match(/<td[^>]*class="[^"]*name[^"]*"[^>]*>([\s\S]*?)<\/td>/i)
    const name = nameMatch ? stripTags(nameMatch[1]).trim() : 'Unknown'

    const lapMatches = [...row.matchAll(/(\d+:\d{2}\.\d+|\d+\.\d+)/g)]
    const laps = lapMatches.map((m, i) => ({
      lap: i + 1,
      timeMs: parseTimeToMs(m[1]),
      flag: null,
      note: '',
    }))

    if (laps.length) results.push({ driver: name, laps })
  }

  // Fallback: extract all times from the page generically
  if (!results.length) {
    const allTimes = [...html.matchAll(/(\d+:\d{2}\.\d{3}|\d{2}\.\d{3})/g)]
    const laps = allTimes.map((m, i) => ({
      lap: i + 1,
      timeMs: parseTimeToMs(m[1]),
      flag: null,
      note: '',
    }))
    if (laps.length) results.push({ driver: 'Driver', laps })
  }

  return results
}

function parseTimeToMs(str) {
  if (str.includes(':')) {
    const [m, rest] = str.split(':')
    return (parseInt(m) * 60 + parseFloat(rest)) * 1000
  }
  return parseFloat(str) * 1000
}

function stripTags(html) {
  return html.replace(/<[^>]+>/g, '')
}
