'use strict'

const express = require('express')
const cors = require('cors')
const path = require('path')
const puppeteer = require('puppeteer')

// Singleton browser — launched on first use, reused across requests
let _browser = null
async function getBrowser() {
  if (!_browser || !_browser.connected) {
    _browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    })
  }
  return _browser
}

async function fetchWithPuppeteer(url) {
  const browser = await getBrowser()
  const page = await browser.newPage()
  try {
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36')
    // Block ads/analytics to speed up load and avoid infinite network activity
    await page.setRequestInterception(true)
    page.on('request', req => {
      const type = req.resourceType()
      const u = req.url()
      if (type === 'image' || type === 'font' || type === 'media') { req.abort(); return }
      if (/google-analytics|googletagmanager|doubleclick|facebook\.net|adservice/i.test(u)) { req.abort(); return }
      req.continue()
    })
    // domcontentloaded fires once the HTML is parsed — doesn't wait for ads/analytics
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 })
    // Brief pause for any synchronous JS that renders table content
    await new Promise(r => setTimeout(r, 800))
    return await page.content()
  } finally {
    await page.close()
  }
}

const app = express()
const PORT = process.env.PORT || 3001

app.use(cors())
app.use(express.json())

// ── Helpers ───────────────────────────────────────────────────────────────────

function stripTags(html) {
  // Remove superscript/subscript content first (lap number annotations like 18.221^11)
  return html.replace(/<su[bp][^>]*>[\s\S]*?<\/su[bp]>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function decodeEntities(str) {
  return str.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
}

function parseTimeToMs(str) {
  str = str.trim()
  if (str.includes(':')) {
    const [m, rest] = str.split(':')
    return Math.round((parseInt(m) * 60 + parseFloat(rest)) * 1000)
  }
  return Math.round(parseFloat(str) * 1000)
}

// Extract links that look like individual race/heat result pages.
// If transponder is provided, only return links for heats the user is in
// (detected by the transponder appearing nearby in the HTML).
function extractRaceLinks(html, baseUrl, transponder) {
  const base = new URL(baseUrl)
  const seen = new Set()
  const links = []

  // Find all positions of the transponder number in the HTML
  const txPositions = []
  if (transponder) {
    const escaped = transponder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const txRe = new RegExp(escaped, 'g')
    let tx
    while ((tx = txRe.exec(html)) !== null) txPositions.push(tx.index)
  }

  const anchorRe = /<a\b[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m
  while ((m = anchorRe.exec(html)) !== null) {
    let href = decodeEntities(m[1]).trim()
    const rawLabel = stripTags(m[2]).trim()
    const linkPos = m.index

    if (!href || href.startsWith('#') || href.startsWith('javascript')) continue
    if (!rawLabel) continue

    try {
      href = new URL(href, base.origin).href
    } catch { continue }

    if (!href.includes('liverc.com')) continue
    if (seen.has(href)) continue

    // Exclude pure ranking/summary pages — they don't contain individual lap data
    const isRankingPage = /view_round_ranking|view_event_ranking|view_standings/i.test(href)
    if (isRankingPage) continue

    const looksLikeRace =
      /view_race_result|view_heat_sheet|view_multi_main_result/i.test(href) ||
      /view_race|view_result|race_id|heat_id|round_id|qualifier|p=results/i.test(href) ||
      /view.?results/i.test(rawLabel) ||
      /heat|qualifier|q-?main|a-?main|b-?main|round|race\s*\d/i.test(rawLabel)

    if (!looksLikeRace) continue

    // If filtering by transponder, check that the transponder appears within
    // ~4000 chars of this link (same heat section in the HTML)
    if (transponder && txPositions.length > 0) {
      const WINDOW = 4000
      const nearTx = txPositions.some(pos => Math.abs(pos - linkPos) < WINDOW)
      if (!nearTx) continue
    }

    seen.add(href)
    links.push({ label: rawLabel, url: href })
  }

  // If transponder filter yielded nothing, fall back to all race links
  if (transponder && links.length === 0) {
    return extractRaceLinks(html, baseUrl, null)
  }

  return links
}

// Scan visible page text for calendar dates and return them in order of appearance.
// Used to label heat splits when a single race page covers multiple sessions.
function extractPageDates(html) {
  const text = stripTags(html).replace(/\s+/g, ' ')
  const seen  = new Set()
  const dates = []
  // Matches "April 24", "April 24, 2026", "Apr 24", etc.
  const re = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:,?\s+\d{4})?\b/gi
  let m
  while ((m = re.exec(text)) !== null) {
    const key = `${m[1].slice(0, 3)} ${parseInt(m[2])}`
    if (!seen.has(key)) { seen.add(key); dates.push(key) }
  }
  return dates
}

// Given an array of {lapNum, timeMs} entries, return the indices where a new
// heat/session begins.  Two detection methods in priority order:
//
//   1. lapNum reset  — curr ≤ 3 while prev was meaningfully higher.
//      Works when LiveRC stores lapNum in each lap object.
//
//   2. Cumulative time overflow  — when the running total of lap times
//      exceeds MAX_HEAT_MS (5:30), the next lap starts a new heat.
//      Kicks in only when total duration clearly suggests ≥ 2 heats (> 8 min).
//      This handles pages where lapNum is absent or never resets.
function detectHeatBoundaries(entries) {
  const boundaries = [0]

  // ── Method 1: lap-number reset ───────────────────────────────────────────────
  const hasLapNums = entries.some(e => e.lapNum !== null)
  if (hasLapNums) {
    for (let i = 1; i < entries.length; i++) {
      const prev = entries[i - 1].lapNum
      const curr = entries[i].lapNum
      if (prev !== null && curr !== null && curr <= 3 && prev > 4) {
        boundaries.push(i)
      }
    }
    if (boundaries.length > 1) return boundaries
  }

  // ── Method 2: cumulative lap-time overflow ───────────────────────────────────
  const MAX_HEAT_MS  = 330000  // 5:30 — generous cap for a 5-min qualifier format
  const MIN_TOTAL_MS = 480000  // 8:00 — below this, treat as a single heat/main
  const totalMs = entries.reduce((s, e) => s + (e.timeMs ?? 0), 0)
  console.log(`[liverc] boundary Method 2: totalMs=${(totalMs/1000).toFixed(1)}s, threshold=${MIN_TOTAL_MS/1000}s, entries=${entries.length}`)
  if (totalMs > MIN_TOTAL_MS) {
    let cumMs = 0
    for (let i = 0; i < entries.length - 1; i++) {
      cumMs += entries[i].timeMs ?? 0
      if (cumMs > MAX_HEAT_MS) {
        console.log(`[liverc] Method 2 split at lap index ${i + 1} (cumMs=${(cumMs/1000).toFixed(1)}s)`)
        boundaries.push(i + 1)
        cumMs = 0
      }
    }
  }

  return boundaries
}

// Extract lap times from a race result page.
// If transponder is provided, attempt to return only that driver's laps.
// Returns array of { driver, laps: [{lap, timeMs, subRun?}] }
function extractDriverResults(html, transponder) {
  const timeRe = /^(\d{1,2}:\d{2}\.\d{1,3}|\d{1,2}\.\d{1,3})$/

  // Strategy 1a: LiveRC racerLaps JS object format
  // racerLaps[txId] = { 'driverName': '...', 'fastLap': '...', ..., 'laps': [...] }
  {
    const scriptRe = /<script[^>]*>([\s\S]*?)<\/script>/gi
    let sm
    while ((sm = scriptRe.exec(html)) !== null) {
      const src = sm[1]
      if (!src.includes('racerLaps')) continue

      // Normalise to single-quoted keys so the rest of the parsing only needs one path.
      // LiveRC sometimes serves double-quoted JS objects ("driverName": "...") and
      // sometimes single-quoted ('driverName': '...'); canonicalise to single quotes.
      const normSrc = src.replace(/"([^"\\]*)"/g, (_, p) => `'${p}'`)

      // Log a representative block so we can see the live structure
      const firstEntry = normSrc.indexOf('racerLaps[')
      if (firstEntry >= 0) {
        console.log('[liverc] racerLaps block sample:', normSrc.slice(firstEntry, firstEntry + 1200).replace(/\s+/g, ' '))
      }

      const racerLapsDrivers = []
      // Match each racerLaps[id] = { ... }; using brace counting
      const assignRe = /racerLaps\s*\[(\d+)\]\s*=\s*\{/g
      let am
      while ((am = assignRe.exec(normSrc)) !== null) {
        const txId = am[1]
        const braceStart = am.index + am[0].length - 1
        let depth = 1, i = braceStart + 1
        while (i < normSrc.length && depth > 0) {
          if (normSrc[i] === '{') depth++
          else if (normSrc[i] === '}') depth--
          i++
        }
        const objBody = normSrc.slice(braceStart + 1, i - 1)

        const nameMatch = objBody.match(/'driverName'\s*:\s*'([^']+)'/)
        if (!nameMatch) continue
        const driverName = nameMatch[1]

        // Option A: 'laps' array of objects { lapNum, time, ... }
        // Extract each lap object individually using brace counting so that
        // nested 'segments' arrays don't pollute the lap-level 'time' values.
        const lapsKeyIdx = objBody.indexOf("'laps'")
        if (lapsKeyIdx >= 0) {
          const bracketOpen = objBody.indexOf('[', lapsKeyIdx)
          if (bracketOpen >= 0) {
            // Walk to the matching ] for the laps array
            let bd = 1, bi = bracketOpen + 1
            while (bi < objBody.length && bd > 0) {
              if (objBody[bi] === '[') bd++
              else if (objBody[bi] === ']') bd--
              bi++
            }
            const lapsArray = objBody.slice(bracketOpen + 1, bi - 1)

            // Extract each top-level lap object { ... } individually.
            // This way we only read the lap's own 'time' and 'lapNum' values,
            // not times buried inside nested segments arrays.
            const lapEntries = []   // { time: string, lapNum: number|null }
            let pos = 0
            while (pos < lapsArray.length) {
              const start = lapsArray.indexOf('{', pos)
              if (start === -1) break
              let dd = 1, ji = start + 1
              while (ji < lapsArray.length && dd > 0) {
                if (lapsArray[ji] === '{') dd++
                else if (lapsArray[ji] === '}') dd--
                ji++
              }
              const lapObjBody = lapsArray.slice(start + 1, ji - 1)
              // Only scan top-level fields (before the first nested block)
              const firstBrace = lapObjBody.indexOf('{')
              const topLevel   = firstBrace >= 0 ? lapObjBody.slice(0, firstBrace) : lapObjBody
              const tMatch = topLevel.match(/'time'\s*:\s*'(\d{1,2}(?::\d{2})?\.\d{1,3})'/)
              const nMatch = topLevel.match(/'lapNum'\s*:\s*(\d+)/)
              if (tMatch) lapEntries.push({
                time:   tMatch[1],
                timeMs: parseTimeToMs(tMatch[1]),
                lapNum: nMatch ? parseInt(nMatch[1]) : null,
              })
              pos = ji
            }

            console.log(`[liverc] lapEntries built: ${lapEntries.length} entries; first 3:`, JSON.stringify(lapEntries.slice(0, 3)))

            // A/B/C-Main pages should never be time-split — a single main that happens
            // to exceed 8 min (e.g. slow truck class) would otherwise be broken apart.
            const isMainPage = /\b[abcd]-?\s*main\b/i.test(html)

            // Detect heat/session boundaries by lap-number reset, then label splits
            const boundaries = isMainPage ? [0] : detectHeatBoundaries(lapEntries)
            console.log(`[liverc] isMainPage=${isMainPage} boundaries:`, boundaries)
            const multiHeat  = boundaries.length > 1
            const pageDates  = multiHeat ? extractPageDates(html) : []

            // The page often has an event-start date at the top before the per-heat dates.
            // Use the LAST (numHeats) dates so we skip the event header date and land on
            // the actual race dates that appear near the results.
            const numHeats  = boundaries.length
            const heatDates = pageDates.slice(Math.max(0, pageDates.length - numHeats))

            // Build run label for each boundary index
            const heatLabel = (heatIdx) => {
              const dateStr = heatDates[heatIdx] ?? null
              return dateStr ? `${dateStr} · Q${heatIdx + 1}` : `Q${heatIdx + 1}`
            }

            // Assign each entry to its heat
            const lapsByHeat = boundaries.map(() => [])
            lapEntries.forEach((e, idx) => {
              let heatIdx = 0
              for (let h = boundaries.length - 1; h >= 0; h--) {
                if (idx >= boundaries[h]) { heatIdx = h; break }
              }
              lapsByHeat[heatIdx].push(e)
            })

            // Flatten to a single laps array; tag subRun when multiple heats
            const laps = lapsByHeat.flatMap((entries, heatIdx) =>
              entries
                .map((e, i) => ({
                  lap:    e.lapNum ?? i + 1,
                  timeMs: parseTimeToMs(e.time),
                  flag:   null,
                  note:   '',
                  ...(multiHeat ? { subRun: heatLabel(heatIdx) } : {}),
                }))
                .filter(l => l.timeMs >= 3000 && l.timeMs <= 300000)
            )
            console.log(`[liverc] laps after filter: ${laps.length} (driver: ${driverName})`)
            if (laps.length >= 2) { racerLapsDrivers.push({ driver: driverName, transponder: txId, laps }); continue }
          }
        }

        // Option B: numbered lap keys — 'lap1': '18.832', 'lap2': '19.5', ...
        const numberedLaps = [...objBody.matchAll(/'lap(\d+)'\s*:\s*'(\d{1,2}:\d{2}\.\d{1,3}|\d{1,2}\.\d{1,3})'/g)]
        if (numberedLaps.length >= 2) {
          const laps = numberedLaps
            .sort((a, b) => parseInt(a[1]) - parseInt(b[1]))
            .map((m, idx) => ({ lap: idx + 1, timeMs: parseTimeToMs(m[2]), flag: null, note: '' }))
            .filter(l => l.timeMs >= 3000 && l.timeMs <= 300000)
          if (laps.length >= 2) { racerLapsDrivers.push({ driver: driverName, transponder: txId, laps }); continue }
        }

        // Option C: only summary stats available — use fastLap as single-lap placeholder
        // (won't have multi-lap breakdown but at least returns something)
        const fastLapMatch = objBody.match(/'fastLap'\s*:\s*'(\d{1,2}:\d{2}\.\d{1,3}|\d{1,2}\.\d{1,3})'/)
        if (fastLapMatch) {
          // Record driver with no full lap list — will be filtered unless we find a better source
          racerLapsDrivers.push({ driver: driverName, transponder: txId, laps: [], _fastLap: fastLapMatch[1] })
        }
      }

      const withLaps = racerLapsDrivers.filter(d => d.laps.length >= 2)
      if (withLaps.length) {
        console.log('[liverc] racerLaps Strategy 1a: found', withLaps.length, 'drivers with laps')
        return withLaps
      }
      if (racerLapsDrivers.length) {
        console.log('[liverc] racerLaps found', racerLapsDrivers.length, 'drivers but no individual lap arrays — need to inspect block above')
      }
      break
    }
  }

  // Strategy 1b: look for embedded JSON arrays in script tags (generic)
  {
    const scriptRe = /<script[^>]*>([\s\S]*?)<\/script>/gi
    let sm
    while ((sm = scriptRe.exec(html)) !== null) {
      const src = sm[1]
      const jsonArrayRe = /(?:laps|laptimes|timing_data)\s*[=:]\s*(\[[\s\S]{10,2000}?\])/i
      const ja = jsonArrayRe.exec(src)
      if (ja) {
        try {
          const parsed = JSON.parse(ja[1])
          if (Array.isArray(parsed) && parsed.length) {
            const laps = parsed.map((t, i) => {
              const ms = typeof t === 'number' ? t : parseTimeToMs(String(t))
              return { lap: i + 1, timeMs: ms, flag: null, note: '' }
            }).filter(l => l.timeMs >= 3000 && l.timeMs <= 300000)
            if (laps.length) return [{ driver: 'Driver', laps }]
          }
        } catch { /* continue */ }
      }
    }
  }

  // Strategy 2: parse tables — group by driver/transponder columns
  const drivers = []
  const tableRe = /<table[\s\S]*?<\/table>/gi
  let tableMatch
  while ((tableMatch = tableRe.exec(html)) !== null) {
    const table = tableMatch[0]
    const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi
    let rowMatch
    const rows = []
    while ((rowMatch = rowRe.exec(table)) !== null) {
      const cells = []
      const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi
      let cellMatch
      while ((cellMatch = cellRe.exec(rowMatch[1])) !== null) {
        cells.push(stripTags(cellMatch[1]).trim())
      }
      if (cells.length) rows.push(cells)
    }

    if (rows.length < 2) continue

    let timeColIdx = -1
    let driverColIdx = -1
    let txColIdx = -1
    const headerRow = rows[0]

    for (let i = 0; i < headerRow.length; i++) {
      const h = headerRow[i].toLowerCase()
      if (/lap|time/.test(h)) timeColIdx = i
      if (/driver|name|pilot/.test(h)) driverColIdx = i
      if (/tx|transponder/.test(h)) txColIdx = i
    }

    if (timeColIdx === -1) {
      for (let col = 0; col < (rows[1]?.length ?? 0); col++) {
        const matches = rows.slice(1).filter(r => timeRe.test(r[col] ?? ''))
        if (matches.length >= 3) { timeColIdx = col; break }
      }
    }

    if (timeColIdx === -1) continue

    // Determine grouping key: prefer transponder column, fall back to driver name
    const groupColIdx = txColIdx >= 0 ? txColIdx : driverColIdx

    if (groupColIdx >= 0) {
      const driverMap = new Map()
      for (const row of rows.slice(1)) {
        const timeCell = row[timeColIdx] ?? ''
        if (!timeRe.test(timeCell)) continue
        const ms = parseTimeToMs(timeCell)
        if (ms < 3000 || ms > 300000) continue
        const key = row[groupColIdx]?.trim() || 'Driver'
        const name = driverColIdx >= 0 ? (row[driverColIdx]?.trim() || key) : key
        if (!driverMap.has(key)) driverMap.set(key, { name, laps: [] })
        driverMap.get(key).laps.push(ms)
      }

      for (const [key, { name, laps }] of driverMap) {
        if (laps.length >= 2) {
          drivers.push({
            driver: name,
            transponder: txColIdx >= 0 ? key : null,
            laps: laps.map((ms, i) => ({ lap: i + 1, timeMs: ms, flag: null, note: '' })),
          })
        }
      }
    } else {
      // No identifying column — treat contiguous time rows as one driver's laps
      let currentDriver = null
      let currentLaps = []
      for (const row of rows.slice(1)) {
        const timeCell = row[timeColIdx] ?? ''
        if (!timeRe.test(timeCell)) {
          if (currentLaps.length >= 2) {
            drivers.push({ driver: currentDriver ?? 'Driver', laps: currentLaps })
          }
          const possibleName = row.find(c => c.length > 2 && !/^\d/.test(c))
          currentDriver = possibleName ?? null
          currentLaps = []
          continue
        }
        const ms = parseTimeToMs(timeCell)
        if (ms >= 3000 && ms <= 300000) {
          currentLaps.push({ lap: currentLaps.length + 1, timeMs: ms, flag: null, note: '' })
        }
      }
      if (currentLaps.length >= 2) {
        drivers.push({ driver: currentDriver ?? 'Driver', laps: currentLaps })
      }
    }

    if (drivers.length) break
  }

  // If transponder provided and we found multiple drivers, filter to matching one
  if (transponder && drivers.length > 1) {
    const match = drivers.find(d =>
      d.transponder === transponder ||
      (d.driver || '').toLowerCase().includes(transponder.toLowerCase())
    )
    if (match) return [match]
  }

  return drivers
}

// ── LiveRC proxy ──────────────────────────────────────────────────────────────
app.post('/api/liverc', async (req, res) => {
  const { url, transponder } = req.body
  if (!url) return res.status(400).json({ error: 'url required' })

  try {
    const parsed = new URL(url)
    const isLiveRC = parsed.hostname === 'www.liverc.com' || parsed.hostname.endsWith('.liverc.com')
    if (!isLiveRC) return res.status(400).json({ error: 'Only liverc.com URLs are allowed' })
  } catch {
    return res.status(400).json({ error: 'Invalid URL' })
  }

  const defaultHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://rockymountainrc.liverc.com/',
  }

  try {
    const response = await fetch(url, { headers: defaultHeaders })
    if (!response.ok) throw new Error(`LiveRC returned ${response.status}`)
    const html = await response.text()

    const tx = transponder?.trim() || null

    let drivers = extractDriverResults(html, tx)
    let raceLinks = extractRaceLinks(html, url, tx)

    // If the regular fetch yielded nothing, try Puppeteer (handles JS-rendered pages
    // and sites that serve a thin shell to non-browser clients).
    if (!drivers.length && !raceLinks.length) {
      console.log('[liverc] fetch got no data — retrying with Puppeteer:', url)
      try {
        const puppeteerHtml = await fetchWithPuppeteer(url)
        console.log('[liverc] puppeteer html length:', puppeteerHtml.length)
        // Log a window around the first lap-time-looking content
        const lapHint = puppeteerHtml.search(/\d{1,2}:\d{2}\.\d{2,3}|\b\d{2}\.\d{3}\b/)
        console.log('[liverc] first lap-time pattern at index:', lapHint)
        if (lapHint >= 0) {
          console.log('[liverc] context around first lap time:', puppeteerHtml.slice(Math.max(0, lapHint - 100), lapHint + 600).replace(/\s+/g, ' '))
        } else {
          console.log('[liverc] puppeteer html[0-500]:', puppeteerHtml.slice(0, 500).replace(/\s+/g, ' '))
        }
        drivers = extractDriverResults(puppeteerHtml, tx)
        raceLinks = extractRaceLinks(puppeteerHtml, url, tx)
        console.log('[liverc] puppeteer → drivers:', drivers.length, '| raceLinks:', raceLinks.length)
      } catch (puppeteerErr) {
        console.error('[liverc] puppeteer failed:', puppeteerErr.message)
      }
    }

    console.log('[liverc] url:', url)
    console.log('[liverc] html length:', html.length, '| drivers:', drivers.length, '| raceLinks:', raceLinks.length)
    if (raceLinks.length) console.log('[liverc] links:', raceLinks.map(r => `${r.label} → ${r.url}`))

    res.json({ drivers, raceLinks, url })
  } catch (err) {
    console.error('[liverc]', err.message)
    res.status(502).json({ error: err.message })
  }
})

// ── Anthropic AI proxy ────────────────────────────────────────────────────────
app.post('/api/chat', async (req, res) => {
  const { system, messages, apiKey: clientKey } = req.body
  const apiKey = clientKey?.trim() || process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    return res.status(503).json({ error: 'No API key available. Add your Anthropic API key in Settings.' })
  }
  if (!messages?.length) return res.status(400).json({ error: 'messages required' })

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6',
        max_tokens: 2048,
        system,
        messages,
      }),
    })

    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error?.message ?? `Anthropic API error ${response.status}`)
    }

    const data = await response.json()
    const content = data.content?.[0]?.text ?? ''
    res.json({ content })
  } catch (err) {
    console.error('[chat]', err.message)
    res.status(502).json({ error: err.message })
  }
})

// ── Static files (production) ─────────────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')))
  app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')))
}

app.listen(PORT, () => {
  console.log(`Pitboard server running on http://localhost:${PORT}`)
})
