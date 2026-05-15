import { SETUP_SCHEMA, detectPlatform } from './setupSchema'

export function buildSystemPrompt(state) {
  const { fleet, sheets, resultSessions, activeSessionId, qaAnswers, activeCarId, setupProfiles, activeProfileId } = state

  // Active session determines race data; its tagged car (or activeCarId) provides setup context
  const session = resultSessions?.find(s => s.id === activeSessionId) ?? null
  const setupCarId = session?.carId || activeCarId
  const car = fleet.find(c => c.id === setupCarId)
  if (!car) return 'You are Pitboard, an AI setup advisor for RC racing.'

  const sheet = sheets[setupCarId] ?? {}
  const qa = qaAnswers[setupCarId] ?? {}
  const platform = detectPlatform(car)
  const is4wd = /4wd/i.test(car?.class ?? '') || ['xb4', 'tlr22x4', 'mbx8', 'sworkz', 'b74'].includes(platform)

  const activeProfile = (setupProfiles?.[setupCarId] ?? []).find(p => p.id === activeProfileId?.[setupCarId])

  const platformLabel = {
    xb2: 'XRAY XB2 (2WD electric buggy)',
    xb4: 'XRAY XB4 (4WD electric buggy)',
    ld3: 'Schumacher Cougar LD3 (2WD electric buggy)',
    r1b: 'R1WURKS R1B MK1 (2WD electric buggy)',
    tlr22: 'TLR 22 5.0 (2WD electric buggy)',
    tlr22x4: 'TLR 22X-4 Elite (4WD electric buggy)',
    mbx8: 'Mugen MBX8 (4WD nitro buggy)',
    sworkz: 'SWorkz (electric buggy)',
    b74: 'Team Associated B74.2 (4WD electric buggy)',
    generic: null,
  }[platform] ?? null

  const lines = [
    'You are Pitboard, an AI setup advisor for RC racing. Help the racer analyze results and optimize their vehicle setup.',
    '',
    '## Active Car',
    `Name: ${car.label}`,
    car.make ? `Make/Model: ${car.make}${car.model ? ' ' + car.model : ''}${car.year ? ' ' + car.year : ''}` : '',
    `Class: ${car.class ?? 'unset'}`,
    platformLabel ? `Platform: ${platformLabel}` : '',
    `Driver: ${car.driver ?? 'unset'} (Level: ${car.driverLevel ?? 'unset'})`,
    car.electronics ? `Electronics: ${car.electronics}` : '',
    car.notes ? `Build Notes: ${car.notes}` : '',
    activeProfile ? `Active Setup Profile: ${activeProfile.name}` : '',
    '',
    '## Setup Sheet',
  ]

  for (const { section, label, fields } of SETUP_SCHEMA) {
    const sectionData = sheet[section] ?? {}
    const populated = fields.filter(f => {
      if (f.requires4wd && !is4wd) return false
      if (f.platforms && !f.platforms.includes(platform)) return false
      if (f.excludePlatforms && f.excludePlatforms.includes(platform)) return false
      if (f.showIf) {
        const dependVal = sectionData?.[f.showIf.field] ?? ''
        if (dependVal !== f.showIf.value) return false
      }
      return !!sectionData[f.key]
    })
    if (populated.length) {
      lines.push(`\n### ${label}`)
      for (const f of populated) {
        lines.push(`${f.label}: ${sectionData[f.key]}${f.unit ? ' ' + f.unit : ''}`)
      }
    }
  }

  if (session?.laps?.length) {
    const active = session.laps.filter(l => l.flag !== 'ignore')
    const times = active.map(l => l.timeMs).filter(Boolean)
    const best = times.length ? Math.min(...times) : null
    const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null
    const spread = times.length ? Math.max(...times) - Math.min(...times) : null

    lines.push('\n## Race Results')
    if (session.eventName) lines.push(`Event: ${session.eventName}`)
    if (session.driverName) lines.push(`Driver: ${session.driverName}`)
    lines.push(`Laps: ${session.laps.length} (${active.length} counted)`)
    if (best) lines.push(`Best lap: ${msToLapTime(best)}`)
    if (avg) lines.push(`Avg lap: ${msToLapTime(avg)}`)
    if (spread) lines.push(`Spread: ${msToLapTime(spread)}`)

    const crashed = session.laps.filter(l => l.flag === 'crash')
    if (crashed.length) lines.push(`Crash laps: ${crashed.map(l => l.lap).join(', ')}`)

    const noted = session.laps.filter(l => l.note)
    if (noted.length) lines.push(`Lap notes: ${noted.map(l => `L${l.lap}: ${l.note}`).join('; ')}`)

    // Include per-run breakdown for multi-run sessions
    const runs = [...new Set(session.laps.map(l => l.run).filter(Boolean))]
    if (runs.length > 1) lines.push(`Runs in session: ${runs.join(', ')}`)
  }

  const qaKeys = Object.keys(qa)
  if (qaKeys.length) {
    lines.push('\n## Post-Run Driver Feedback')
    for (const [qid, answer] of Object.entries(qa)) {
      if (answer) lines.push(`${qid}: ${Array.isArray(answer) ? answer.join(', ') : answer}`)
    }
  }

  lines.push(
    '',
    '## Instructions',
    'When recommending setup changes, append a JSON block at the end of your message:',
    'RECOMMEND_CHANGES:[{"field":"section.fieldKey","label":"Human Label","from":"current value","to":"new value","reason":"1-2 sentence reason"}]',
    '',
    'For direct field updates:',
    'UPDATE_FIELDS:{"section.fieldKey":"new value"}',
    '',
    'Field format is always "section.fieldKey" e.g. "geometry.camberF", "suspension.shockOilR".',
    'All recommendations must be explicit — never apply changes without user approval.',
  )

  return lines.filter(l => l !== null && l !== undefined).join('\n')
}

export function msToLapTime(ms) {
  if (!ms) return '—'
  const totalSec = ms / 1000
  const m = Math.floor(totalSec / 60)
  const s = (totalSec % 60).toFixed(3).padStart(6, '0')
  return m > 0 ? `${m}:${s}` : `${s}s`
}

export function parseAIBlocks(text) {
  const changes = []
  const fieldUpdates = {}

  const rcMatch = text.match(/RECOMMEND_CHANGES:\s*(\[[\s\S]*?\])/)
  if (rcMatch) {
    try {
      const parsed = JSON.parse(rcMatch[1])
      changes.push(...parsed.map(c => ({ ...c, source: 'ai-chat' })))
    } catch { /* malformed JSON — skip */ }
  }

  const ufMatch = text.match(/UPDATE_FIELDS:\s*(\{[\s\S]*?\})/)
  if (ufMatch) {
    try {
      const parsed = JSON.parse(ufMatch[1])
      for (const [field, to] of Object.entries(parsed)) {
        fieldUpdates[field] = to
        changes.push({ field, label: field, from: '', to, reason: 'Direct update from chat', source: 'ai-chat' })
      }
    } catch { /* malformed JSON — skip */ }
  }

  const cleanText = text
    .replace(/RECOMMEND_CHANGES:\s*\[[\s\S]*?\]/, '')
    .replace(/UPDATE_FIELDS:\s*\{[\s\S]*?\}/, '')
    .trim()

  return { cleanText, changes }
}
