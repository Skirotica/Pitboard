import { useState } from 'react'
import { useStore } from '../store'
import { SETUP_SCHEMA, PLATFORM_GEARBOX, calcXrayBushingGeometry, detectPlatform, calcFDR } from '../utils/setupSchema'
import { Pencil, ChevronDown, ChevronRight, Share, Plus, CheckCircle, Trash2, Copy, Info, ChevronLeft } from 'lucide-react'

function InlineField({ value, pending, onSave, calculated }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  const start = (initial = null) => { setDraft(initial ?? value ?? ''); setEditing(true) }
  const save = (val) => { onSave(val ?? draft); setEditing(false) }

  if (editing) {
    return (
      <input
        autoFocus
        className="w-full text-sm rounded-lg border-brand-300 py-1.5 px-2 -mx-0.5"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); save() }
          if (e.key === 'Escape') setEditing(false)
          if (e.key === 'Tab') save()
        }}
        onBlur={() => save()}
      />
    )
  }

  return (
    <button
      onClick={() => start()}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); return }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault()
          start(e.key)
        }
      }}
      className={`w-full text-left text-sm py-1 px-1 -mx-1 rounded flex items-center gap-1.5 group ${
        pending ? 'text-brand-700 font-medium' : value ? 'text-gray-800' : 'text-gray-400 italic'
      }`}
    >
      <span className="flex-1 truncate">{value || 'tap to set'}</span>
      {calculated && value && <span className="text-[10px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded font-medium flex-shrink-0">auto</span>}
      {pending && <span className="text-[10px] bg-brand-100 text-brand-600 px-1.5 py-0.5 rounded font-medium flex-shrink-0">AI</span>}
      <Pencil size={11} className="text-gray-300 opacity-0 group-hover:opacity-100 flex-shrink-0" />
    </button>
  )
}

function FieldLabel({ label, unit, tooltip }) {
  const [showTip, setShowTip] = useState(false)
  return (
    <div className="mb-0.5">
      <div className="flex items-center gap-1">
        <span className="text-[10px] font-medium text-gray-500">
          {label}{unit && <span className="text-gray-400"> ({unit})</span>}
        </span>
        {tooltip && (
          <button
            onClick={() => setShowTip(v => !v)}
            className={`flex-shrink-0 transition-colors ${showTip ? 'text-brand-500' : 'text-gray-300 hover:text-gray-500'}`}
          >
            <Info size={10} />
          </button>
        )}
      </div>
      {showTip && tooltip && (
        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug pr-1">{tooltip}</p>
      )}
    </div>
  )
}

// ── Bushing position picker ──────────────────────────────────────────────────
// Grid rows: [Fwd-In, Fwd, Fwd-Out], [Inboard, Center, Outboard], [Rwd-In, Rwd, Rwd-Out]
// All directions relative to the car — Inboard = toward center, Outboard = toward wheel
const BUSHING_GRID = [['FI', 'FW', 'FO'], ['IN', 'CT', 'OT'], ['RI', 'RW', 'RO']]
const POS_LABEL = {
  FI: 'Fwd+In', FW: 'Forward', FO: 'Fwd+Out',
  IN: 'Inboard', CT: 'Center', OT: 'Outboard',
  RI: 'Rwd+In', RW: 'Rearward', RO: 'Rwd+Out',
}

function parseBushingVal(val) {
  if (!val || val === 'CT') return { pos: 'CT', mag: '0.5' }
  const m = (val || '').match(/^(0\.5|1)\s+([A-Z]+)$/)
  if (m) return { mag: m[1], pos: m[2] }
  return { pos: 'CT', mag: '0.5' }
}

function BushingPicker({ value, onSave, pending }) {
  const { pos, mag } = parseBushingVal(value)

  const selectPos = (p) => {
    if (p === 'CT') onSave('CT')
    else onSave(`${mag} ${p}`)
  }
  const selectMag = (m) => {
    if (pos !== 'CT') onSave(`${m} ${pos}`)
  }

  return (
    <div className="space-y-1.5 pt-0.5">
      {/* Grid with car-relative direction labels */}
      <div className="space-y-0.5">
        <p className="text-center text-[8px] text-gray-400 font-semibold tracking-widest uppercase">Fwd</p>
        <div className="flex items-center gap-0.5">
          <span className="text-[8px] text-gray-400 font-semibold w-5 text-right flex-shrink-0 leading-tight">In<br/>↑</span>
          <div className="grid grid-cols-3 gap-1 bg-gray-50 rounded-xl p-1.5 border border-gray-200">
            {BUSHING_GRID.flat().map(p => {
              const sel = pos === p
              return (
                <button
                  key={p}
                  onClick={() => selectPos(p)}
                  title={POS_LABEL[p]}
                  className={`w-8 h-8 rounded-full border-2 flex items-center justify-center transition-all ${
                    sel ? 'bg-brand-50 border-brand-500' : 'bg-white border-gray-300 hover:border-brand-300'
                  }`}
                >
                  <div className={`rounded-full transition-all ${
                    sel ? 'w-3 h-3 bg-brand-600' : 'w-1.5 h-1.5 bg-gray-300'
                  }`} />
                </button>
              )
            })}
          </div>
          <span className="text-[8px] text-gray-400 font-semibold w-5 flex-shrink-0 leading-tight">↑<br/>Out</span>
        </div>
        <p className="text-center text-[8px] text-gray-400 font-semibold tracking-widest uppercase">Rwd</p>
      </div>

      {/* Magnitude toggle */}
      {pos !== 'CT' && (
        <div className="flex gap-1">
          {[['0.5', '0.5° Mid'], ['1', '1° Outer']].map(([m, lbl]) => (
            <button
              key={m}
              onClick={() => selectMag(m)}
              className={`flex-1 py-1 rounded-lg text-[10px] font-medium transition-colors ${
                mag === m ? 'bg-brand-500 text-gray-900' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      <p className={`text-[10px] font-medium leading-tight ${pos === 'CT' ? 'text-gray-400 italic' : 'text-brand-700'}`}>
        {pos === 'CT' ? 'Center — no offset' : `${mag === '0.5' ? 'Middle' : 'Outer'} · ${POS_LABEL[pos]}`}
      </p>
      {pending && <span className="text-[10px] bg-brand-100 text-brand-600 px-1.5 py-0.5 rounded font-medium">AI</span>}
    </div>
  )
}

// ── Date picker (calendar, multi-select) ─────────────────────────────────────
const DAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December']

function parseDates(value) {
  if (!value) return []
  return value.split(',').map(s => s.trim()).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s))
}

function formatDateDisplay(dates) {
  if (!dates.length) return null
  const parsed = dates.map(d => new Date(d + 'T12:00:00')).sort((a, b) => a - b)
  const fmt = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const year = parsed[0].getFullYear()
  if (parsed.length === 1) return `${fmt(parsed[0])}, ${year}`
  // Check if all consecutive
  let consecutive = true
  for (let i = 1; i < parsed.length; i++) {
    if ((parsed[i] - parsed[i-1]) !== 86400000) { consecutive = false; break }
  }
  if (consecutive) return `${fmt(parsed[0])}–${fmt(parsed[parsed.length-1])}, ${year}`
  return parsed.map(fmt).join(', ') + `, ${year}`
}

function DatePicker({ value, onSave }) {
  const selected = new Set(parseDates(value))
  const initDate = selected.size > 0
    ? new Date([...selected].sort()[0] + 'T12:00:00')
    : new Date()
  const [open, setOpen] = useState(selected.size === 0)
  const [view, setView] = useState({ y: initDate.getFullYear(), m: initDate.getMonth() })

  const toggle = (dateStr) => {
    const next = new Set(selected)
    if (next.has(dateStr)) next.delete(dateStr)
    else next.add(dateStr)
    const sorted = [...next].sort()
    onSave(sorted.join(','))
    if (sorted.length > 0) setOpen(false)
  }

  const prevMonth = () => setView(v => v.m === 0 ? { y: v.y - 1, m: 11 } : { y: v.y, m: v.m - 1 })
  const nextMonth = () => setView(v => v.m === 11 ? { y: v.y + 1, m: 0 } : { y: v.y, m: v.m + 1 })

  // Build grid: pad with nulls to align first day to correct weekday
  const firstDay = new Date(view.y, view.m, 1).getDay()
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate()
  const cells = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  const toStr = (day) => `${view.y}-${String(view.m + 1).padStart(2,'0')}-${String(day).padStart(2,'0')}`
  const todayStr = new Date().toISOString().slice(0, 10)
  const display = formatDateDisplay([...selected])

  return (
    <div className="pt-1 space-y-2">
      {/* Summary row — always visible, tapping reopens calendar */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setOpen(v => !v)}
          className={`text-sm font-medium text-left ${display ? 'text-brand-700' : 'text-gray-400 italic'}`}
        >
          {display ?? 'Tap to select dates'}
        </button>
        {display && (
          <button onClick={() => { onSave(''); setOpen(true) }} className="text-[10px] text-gray-400 hover:text-red-400">Clear</button>
        )}
      </div>

      {open && <>
        {/* Month navigation */}
        <div className="flex items-center justify-between">
          <button onClick={prevMonth} className="p-1 rounded-lg hover:bg-gray-100 text-gray-500"><ChevronLeft size={14} /></button>
          <span className="text-xs font-semibold text-gray-700">{MONTH_NAMES[view.m]} {view.y}</span>
          <button onClick={nextMonth} className="p-1 rounded-lg hover:bg-gray-100 text-gray-500"><ChevronRight size={14} /></button>
        </div>

        {/* Day headers + grid */}
        <div className="grid grid-cols-7 text-center">
          {DAY_NAMES.map(d => (
            <div key={d} className="text-[10px] font-semibold text-gray-400 pb-1">{d}</div>
          ))}
          {cells.map((day, i) => {
            if (!day) return <div key={`e${i}`} />
            const str = toStr(day)
            const isSel = selected.has(str)
            const isToday = str === todayStr
            return (
              <button
                key={str}
                onClick={() => toggle(str)}
                className={`aspect-square flex items-center justify-center text-xs rounded-full mx-auto w-7 h-7 font-medium transition-colors ${
                  isSel
                    ? 'bg-brand-500 text-gray-900'
                    : isToday
                    ? 'border border-brand-400 text-brand-700 hover:bg-brand-50'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                {day}
              </button>
            )
          })}
        </div>
      </>}
    </div>
  )
}

// ── Toggle picker (binary / multi-option) ────────────────────────────────────
function TogglePicker({ value, options, onSave, pending }) {
  return (
    <div className="flex flex-wrap gap-1 mt-0.5">
      {options.map(opt => (
        <button
          key={opt}
          onClick={() => onSave(value === opt ? '' : opt)}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            value === opt ? 'bg-brand-500 text-gray-900' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          {opt}
        </button>
      ))}
      {pending && <span className="text-[10px] bg-brand-100 text-brand-600 px-1.5 py-0.5 rounded font-medium self-center">AI</span>}
    </div>
  )
}

// Pull track fields (with tooltips) directly from schema
const TRACK_SCHEMA = SETUP_SCHEMA.find(s => s.section === 'track')
const TRACK_FIELDS = TRACK_SCHEMA?.fields ?? []

function TrackEventCard({ carId, trackData, profiles, activeProfileId, onUpdate, onCreateProfile, onLoadProfile, onDeleteProfile }) {
  const [showPicker, setShowPicker] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [naming, setNaming] = useState(false)
  const [nameInput, setNameInput] = useState('')

  const activeProfile = profiles.find(p => p.id === activeProfileId)
  const displayName = activeProfile?.name
    || [trackData.trackName, trackData.eventName].filter(Boolean).join(' — ')
    || 'Unsaved setup'

  const suggestedName = [trackData.trackName, trackData.eventName].filter(Boolean).join(' — ')
    || `Setup ${new Date().toLocaleDateString()}`

  const startSave = () => {
    setNameInput(suggestedName)
    setNaming(true)
  }

  const confirmSave = () => {
    onCreateProfile(nameInput.trim() || suggestedName)
    setNaming(false)
  }

  return (
    <>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {/* Profile selector bar */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-100">
          <button
            onClick={() => setShowPicker(true)}
            className="flex-1 flex items-center gap-1.5 text-left min-w-0"
          >
            <span className="text-sm font-semibold text-gray-900 truncate">{displayName}</span>
            <ChevronDown size={14} className="text-gray-400 flex-shrink-0" />
          </button>
          <button
            onClick={startSave}
            title="Save as new profile"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-500 text-gray-900 text-xs font-semibold"
          >
            <Plus size={12} /> Save
          </button>
        </div>

        {/* Track & Event fields */}
        <div className="px-4 pb-4 pt-3">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {TRACK_FIELDS.map((field) => {
              const { key, label, tooltip, type, options, wide } = field
              const isWide = wide || key === 'layoutNotes'
              const val = trackData[key] ?? ''
              const save = v => onUpdate('track', key, v)
              return (
                <div key={key} className={isWide ? 'col-span-2' : ''}>
                  <FieldLabel label={label} tooltip={tooltip} />
                  {type === 'datepicker'
                    ? <DatePicker value={val} onSave={save} />
                    : type === 'toggle'
                    ? <TogglePicker value={val} options={options} onSave={save} />
                    : <InlineField value={val} onSave={save} />
                  }
                </div>
              )
            })}
          </div>

          {/* Naming prompt */}
          {naming && (
            <div className="mt-3 space-y-2">
              <p className="text-xs font-medium text-gray-600">Name this setup</p>
              <input
                autoFocus
                className="w-full rounded-lg border-gray-200 text-sm py-2 px-3"
                value={nameInput}
                onChange={e => setNameInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') confirmSave()
                  if (e.key === 'Escape') setNaming(false)
                }}
                placeholder={suggestedName}
              />
              <div className="flex gap-2">
                <button onClick={() => setNaming(false)} className="flex-1 py-2 rounded-lg border border-gray-200 text-xs text-gray-600">Cancel</button>
                <button onClick={confirmSave} className="flex-1 py-2 rounded-lg bg-brand-500 text-gray-900 text-xs font-semibold">Save</button>
              </div>
            </div>
          )}

          {/* Copy to new event */}
          {!naming && profiles.length > 0 && (
            <button
              onClick={startSave}
              className="mt-3 w-full flex items-center justify-center gap-1.5 py-2 text-xs text-brand-600 font-medium border border-brand-200 rounded-lg hover:bg-brand-50 transition-colors"
            >
              <Copy size={12} /> Copy Setup to New Event
            </button>
          )}
        </div>
      </div>

      {/* Profile picker sheet */}
      {showPicker && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => { setShowPicker(false); setConfirmDeleteId(null) }} />
          <div className="relative bg-white w-full max-w-3xl rounded-t-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Setup Profiles</h3>
              <button
                onClick={() => { setShowPicker(false); startSave() }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-500 text-gray-900 text-xs font-semibold"
              >
                <Plus size={12} /> New
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {profiles.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-6">
                  No profiles yet. Fill in Track Name + Event Name above, then hit Save.
                </p>
              )}
              {profiles.map(p => (
                <div key={p.id}>
                  {confirmDeleteId === p.id ? (
                    <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-red-200 bg-red-50">
                      <span className="flex-1 text-xs text-red-700">Delete "{p.name}"?</span>
                      <button onClick={() => { onDeleteProfile(p.id); setConfirmDeleteId(null) }} className="text-xs font-semibold text-red-600 px-2 py-1 rounded hover:bg-red-100">Delete</button>
                      <button onClick={() => setConfirmDeleteId(null)} className="text-xs text-gray-500 px-2 py-1 rounded hover:bg-gray-100">Cancel</button>
                    </div>
                  ) : (
                    <div className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors ${
                      p.id === activeProfileId ? 'border-brand-400 bg-brand-50' : 'border-gray-200 hover:border-gray-300'
                    }`}>
                      <button
                        className="flex-1 text-left"
                        onClick={() => { onLoadProfile(p.id); setShowPicker(false) }}
                      >
                        <div className="text-sm font-medium text-gray-900">{p.name}</div>
                        <div className="text-xs text-gray-400">{new Date(p.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
                      </button>
                      {p.id === activeProfileId
                        ? <CheckCircle size={14} className="text-brand-500 flex-shrink-0" />
                        : <button onClick={() => setConfirmDeleteId(p.id)} className="text-gray-300 hover:text-red-400 flex-shrink-0 p-0.5"><Trash2 size={14} /></button>
                      }
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button onClick={() => { setShowPicker(false); setConfirmDeleteId(null) }} className="w-full py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600">
              Close
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function SectionCard({ schema, sheet, pendingFields, onUpdate, is4wd, platform, carClass }) {
  const [open, setOpen] = useState(true)
  const visibleFields = schema.fields.filter(f => {
    if (f.requires4wd && !is4wd) return false
    if (f.platforms && !f.platforms.includes(platform)) return false
    if (f.excludePlatforms && f.excludePlatforms.includes(platform)) return false
    if (f.excludeClasses && f.excludeClasses.includes(carClass)) return false
    if (f.showIf) {
      const dependVal = sheet?.[f.showIf.field] ?? ''
      if (dependVal !== f.showIf.value) return false
    }
    if (f.hideIf) {
      const dependVal = sheet?.[f.hideIf.field] ?? ''
      if (dependVal === f.hideIf.value) return false
    }
    return true
  })

  const renderInput = (field, value, pending) => {
    const save = val => onUpdate(schema.section, field.key, val)
    if (field.type === 'bushing') return <BushingPicker value={value} onSave={save} pending={pending} />
    if (field.type === 'toggle') return <TogglePicker value={value} options={field.options} onSave={save} pending={pending} />
    return <InlineField value={value} pending={pending} onSave={save} calculated={field.calculated} />
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left"
      >
        <span className="font-semibold text-sm text-gray-900">{schema.label}</span>
        {open ? <ChevronDown size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
      </button>

      {open && (
        <div className="px-4 pb-3 border-t border-gray-100">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-3">
            {visibleFields.map(field => {
              const value = sheet?.[field.key] ?? ''
              const pending = pendingFields.includes(`${schema.section}.${field.key}`)
              const isWide = !!field.wide
              const gearRatio = field.key === 'fdr'
                ? (PLATFORM_GEARBOX[platform] ?? PLATFORM_GEARBOX.generic).internalRatio
                : null
              const displayLabel = gearRatio != null
                ? `${field.label} (×${gearRatio})`
                : field.label
              return (
                <div key={field.key} className={isWide ? 'col-span-2' : ''}>
                  <FieldLabel label={displayLabel} unit={field.unit} tooltip={field.tooltip} />
                  {renderInput(field, value, pending)}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default function SetupSheetScreen() {
  const activeCarId = useStore(s => s.activeCarId)
  const fleet = useStore(s => s.fleet)
  const sheets = useStore(s => s.sheets)
  const pendingChanges = useStore(s => s.pendingChanges)
  const updateSetupField = useStore(s => s.updateSetupField)
  const setupProfiles = useStore(s => s.setupProfiles)
  const activeProfileId = useStore(s => s.activeProfileId)
  const createSetupProfile = useStore(s => s.createSetupProfile)
  const loadSetupProfile = useStore(s => s.loadSetupProfile)
  const deleteSetupProfile = useStore(s => s.deleteSetupProfile)
  const syncProfileToSheet = useStore(s => s.syncProfileToSheet)
  const setActiveTab = useStore(s => s.setActiveTab)

  const car = fleet.find(c => c.id === activeCarId)
  const sheet = sheets[activeCarId] ?? {}
  const platform = detectPlatform(car)
  const is4wd = /4wd/i.test(car?.class ?? '') || ['xb4', 'tlr22x4', 'mbx8', 'sworkz', 'b74'].includes(platform)
  const profiles = setupProfiles[activeCarId] ?? []
  const currentProfileId = activeProfileId[activeCarId] ?? null

  const pending = (pendingChanges[activeCarId] ?? [])
    .filter(c => c.status === 'pending')
    .map(c => c.field)

  const handleUpdate = (section, fieldKey, value) => {
    updateSetupField(activeCarId, section, fieldKey, value)

    // Auto-calculate FDR from spur + pinion (electric) or spur + clutchBell (nitro / MBX8)
    if (section === 'drivetrain' && (fieldKey === 'spur' || fieldKey === 'pinion' || fieldKey === 'clutchBell')) {
      const drivesheet = sheet.drivetrain ?? {}
      const newSpur = fieldKey === 'spur' ? value : (drivesheet.spur ?? '')
      // Nitro (MBX8) uses clutch bell; all other platforms use pinion
      const denomKey = platform === 'mbx8' ? 'clutchBell' : 'pinion'
      const newDenom = fieldKey === denomKey ? value : (drivesheet[denomKey] ?? '')
      const fdr = calcFDR(newSpur, newDenom, platform)
      if (fdr) updateSetupField(activeCarId, 'drivetrain', 'fdr', fdr)
    }

    // Auto-calculate geometry from XRAY eccentric bushing positions (XB2 / XT2)
    if ((platform === 'xb2' || platform === 'xt2') && section === 'suspension' && fieldKey.startsWith('rearBushing')) {
      const susp = sheet.suspension ?? {}
      const innerL = fieldKey === 'rearBushingInnerL' ? value : (susp.rearBushingInnerL ?? '')
      const outerL = fieldKey === 'rearBushingOuterL' ? value : (susp.rearBushingOuterL ?? '')
      const geo = calcXrayBushingGeometry(innerL, outerL)
      if (geo) {
        updateSetupField(activeCarId, 'suspension', 'antiSquat', String(geo.antiSquat))
        updateSetupField(activeCarId, 'geometry', 'rollCenterR', String(geo.rollCenter))
        updateSetupField(activeCarId, 'geometry', 'rearTrackAdj', String(geo.trackWidth))
        updateSetupField(activeCarId, 'geometry', 'toeR', String(geo.toeIn))
      }
    }

    setTimeout(() => syncProfileToSheet(activeCarId), 0)
  }

  const handleExport = () => {
    if (!car) return
    const lines = [`PITBOARD SETUP SHEET — ${car.label}`, `Exported: ${new Date().toLocaleString()}`, '']
    for (const schema of SETUP_SCHEMA) {
      const sec = sheet[schema.section]
      if (!sec) continue
      const carClass = car?.class ?? ''
      const exportFields = schema.fields.filter(f => {
        if (f.requires4wd && !is4wd) return false
        if (f.platforms && !f.platforms.includes(platform)) return false
        if (f.excludePlatforms && f.excludePlatforms.includes(platform)) return false
        if (f.excludeClasses && f.excludeClasses.includes(carClass)) return false
        if (f.showIf) {
          const dependVal = sec?.[f.showIf.field] ?? ''
          if (dependVal !== f.showIf.value) return false
        }
        if (f.hideIf) {
          const dependVal = sec?.[f.hideIf.field] ?? ''
          if (dependVal === f.hideIf.value) return false
        }
        return !!sec[f.key]
      })
      if (!exportFields.length) continue
      lines.push(`## ${schema.label}`)
      for (const f of exportFields) {
        lines.push(`  ${f.label}: ${sec[f.key]}${f.unit ? ' ' + f.unit : ''}`)
      }
      lines.push('')
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${car.label.replace(/\s+/g, '_')}_setup.txt`
    a.click()
  }

  if (!car) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="text-4xl">🔧</div>
        <p className="text-gray-500 text-sm">No car selected. Add a car in Fleet to get started.</p>
        <button onClick={() => setActiveTab('fleet')} className="text-brand-600 font-medium text-sm">Go to Fleet →</button>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto pb-safe">
      <div className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-900">{car.label}</h1>
            <p className="text-xs text-gray-500">
              {[car.class, car.driver].filter(Boolean).join(' · ')}
              {platform !== 'generic' && (
                <span className="ml-2 text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded font-medium uppercase tracking-wide">{platform}</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {pending.length > 0 && (
              <button onClick={() => setActiveTab('changes')} className="text-xs bg-brand-100 text-brand-700 font-medium px-2.5 py-1.5 rounded-lg">
                {pending.length} AI change{pending.length !== 1 ? 's' : ''} →
              </button>
            )}
            <button onClick={handleExport} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
              <Share size={16} />
            </button>
          </div>
        </div>

        {/* Track & Event — always at top */}
        <TrackEventCard
          carId={activeCarId}
          trackData={sheet.track ?? {}}
          profiles={profiles}
          activeProfileId={currentProfileId}
          onUpdate={handleUpdate}
          onCreateProfile={(name) => createSetupProfile(activeCarId, name)}
          onLoadProfile={(id) => loadSetupProfile(activeCarId, id)}
          onDeleteProfile={(id) => deleteSetupProfile(activeCarId, id)}
        />

        {/* Setup sections — everything except track */}
        {SETUP_SCHEMA.filter(s => s.section !== 'track').map(schema => (
          <SectionCard
            key={schema.section}
            schema={schema}
            sheet={sheet[schema.section]}
            pendingFields={pending}
            onUpdate={handleUpdate}
            is4wd={is4wd}
            platform={platform}
            carClass={car?.class ?? ''}
          />
        ))}
      </div>

    </div>
  )
}
