import { useState, useRef } from 'react'
import { useStore } from '../store'
import { Plus, Trash2, Pencil, Eye, EyeOff, Download, Upload } from 'lucide-react'
import Modal from '../components/Modal'

const DRIVER_LEVELS = ['Novice', 'Developing', 'Competitive']
const SURFACES = ['Astroturf', 'Dirt', 'Clay', 'Carpet', 'Tarmac', 'Mixed']

function Section({ title, children }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
        <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">{title}</h2>
      </div>
      <div className="divide-y divide-gray-100">{children}</div>
    </div>
  )
}

function SettingRow({ label, hint, children }) {
  return (
    <div className="px-4 py-3 flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-gray-900">{label}</div>
        {hint && <div className="text-xs text-gray-400 mt-0.5">{hint}</div>}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  )
}

function TextInput({ value, onChange, placeholder, type = 'text' }) {
  return (
    <input
      type={type}
      className="w-40 rounded-lg border-gray-200 text-sm py-1.5 text-right"
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
    />
  )
}

export default function SettingsScreen() {
  const settings = useStore(s => s.settings)
  const updateSettings = useStore(s => s.updateSettings)
  const addDriverProfile = useStore(s => s.addDriverProfile)
  const updateDriverProfile = useStore(s => s.updateDriverProfile)
  const deleteDriverProfile = useStore(s => s.deleteDriverProfile)

  const [showKey, setShowKey] = useState(false)
  const [profileModal, setProfileModal] = useState(null)
  const [profileForm, setProfileForm] = useState({ name: '', level: 'Novice', aiTone: '' })
  const [restoreError, setRestoreError] = useState('')
  const fileInputRef = useRef(null)

  const handleBackup = async () => {
    const { idbStorage } = await import('../utils/idbStorage')
    const data = await idbStorage.getItem('pitboard')
    if (!data) return
    const blob = new Blob([data], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `pitboard-backup-${new Date().toISOString().slice(0,10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const handleRestore = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result)
        if (typeof parsed !== 'object' || !parsed.state) throw new Error('Invalid backup file')
        const { idbStorage } = await import('../utils/idbStorage')
        await idbStorage.setItem('pitboard', ev.target.result)
        window.location.reload()
      } catch {
        setRestoreError('Invalid backup file — make sure you picked a Pitboard backup JSON.')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const set = (key) => (val) => updateSettings({ [key]: val })

  const saveProfile = () => {
    if (!profileForm.name.trim()) return
    if (profileModal === 'add') {
      addDriverProfile(profileForm)
    } else {
      updateDriverProfile(profileModal.edit.id, profileForm)
    }
    setProfileModal(null)
  }

  return (
    <div className="flex-1 overflow-y-auto pb-safe">
      <div className="px-4 py-4 space-y-4">
        <h1 className="text-lg font-bold text-gray-900">Settings</h1>

        {/* Track defaults */}
        <Section title="Track Defaults">
          <SettingRow label="Default track" hint="Pre-fills track name on new setup sheets">
            <TextInput value={settings.defaultTrack} onChange={set('defaultTrack')} placeholder="Track name" />
          </SettingRow>
          <div className="px-4 py-3 flex items-center gap-3">
            <div className="flex-1">
              <div className="text-sm font-medium text-gray-900">Default surface</div>
            </div>
            <select
              className="rounded-lg border-gray-200 text-sm py-1.5"
              value={settings.defaultSurface}
              onChange={e => set('defaultSurface')(e.target.value)}
            >
              <option value="">— None —</option>
              {SURFACES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <SettingRow label="Default class" hint="Pre-fills class on new setup sheets">
            <TextInput value={settings.defaultClass} onChange={set('defaultClass')} placeholder="e.g. 2WD Buggy" />
          </SettingRow>
        </Section>

        {/* LiveRC */}
        <Section title="LiveRC">
          <SettingRow label="Base URL" hint="For rockymountainrc, use their subdomain">
            <TextInput value={settings.liveRCBaseURL} onChange={set('liveRCBaseURL')} placeholder="https://www.liverc.com" />
          </SettingRow>
        </Section>

        {/* AI */}
        <Section title="AI">
          <div className="px-4 py-3 space-y-2">
            <div className="text-sm font-medium text-gray-900">Anthropic API Key</div>
            <div className="text-xs text-gray-400 leading-relaxed">
              Used for direct browser-to-API calls when the proxy server is not running.
              Keep this private — stored locally only.
            </div>
            <div className="flex items-center gap-2">
              <input
                type={showKey ? 'text' : 'password'}
                className="flex-1 rounded-lg border-gray-200 text-sm py-2 font-mono"
                placeholder="sk-ant-..."
                value={settings.anthropicApiKey}
                onChange={e => set('anthropicApiKey')(e.target.value)}
              />
              <button
                onClick={() => setShowKey(v => !v)}
                className="p-2 rounded-lg hover:bg-gray-100 text-gray-400"
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        </Section>

        {/* Driver profiles */}
        <Section title="Driver Profiles">
          <div className="px-4 py-3 space-y-2">
            {settings.driverProfiles.length === 0 && (
              <p className="text-xs text-gray-400 py-1">No profiles yet.</p>
            )}
            {settings.driverProfiles.map(p => (
              <div key={p.id} className="flex items-center gap-3 bg-gray-50 rounded-lg px-3 py-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-900 truncate">{p.name}</div>
                  <div className="text-xs text-gray-400">{p.level}{p.aiTone ? ` · ${p.aiTone}` : ''}</div>
                </div>
                <button
                  onClick={() => { setProfileForm({ name: p.name, level: p.level, aiTone: p.aiTone ?? '' }); setProfileModal({ edit: p }) }}
                  className="p-1.5 rounded hover:bg-gray-200 text-gray-400"
                >
                  <Pencil size={13} />
                </button>
                <button onClick={() => deleteDriverProfile(p.id)} className="p-1.5 rounded hover:bg-red-50 text-gray-400 hover:text-red-500">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <button
              onClick={() => { setProfileForm({ name: '', level: 'Novice', aiTone: '' }); setProfileModal('add') }}
              className="flex items-center gap-1.5 text-xs text-brand-600 font-medium py-1"
            >
              <Plus size={14} /> Add driver profile
            </button>
          </div>
        </Section>

        {/* Appearance */}
        <Section title="Appearance">
          <div className="px-4 py-3 flex items-center gap-3">
            <div className="flex-1">
              <div className="text-sm font-medium text-gray-900">Theme</div>
            </div>
            <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
              {['light', 'system', 'dark'].map(t => (
                <button
                  key={t}
                  onClick={() => set('theme')(t)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                    settings.theme === t ? 'bg-white shadow text-gray-900' : 'text-gray-500'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </Section>

        {/* Backup & Restore */}
        <Section title="Backup & Restore">
          <div className="px-4 py-4 space-y-3">
            <p className="text-xs text-gray-500 leading-relaxed">
              All data is stored in your browser. Export a backup regularly — clearing browser data will erase everything.
            </p>
            <button
              onClick={handleBackup}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold"
            >
              <Download size={15} /> Export Backup
            </button>
            <button
              onClick={() => { setRestoreError(''); fileInputRef.current?.click() }}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium"
            >
              <Upload size={15} /> Restore from Backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleRestore}
            />
            {restoreError && <p className="text-xs text-red-500">{restoreError}</p>}
          </div>
        </Section>

        {/* About */}
        <Section title="About">
          <SettingRow label="Version">
            <span className="text-sm text-gray-400 font-mono">0.1.0</span>
          </SettingRow>
          <SettingRow label="Storage">
            <span className="text-sm text-gray-400">IndexedDB (persistent)</span>
          </SettingRow>
          <div className="px-4 py-3">
            <button
              onClick={async () => {
                if (confirm('Clear ALL Pitboard data? This cannot be undone.')) {
                  const { idbStorage } = await import('../utils/idbStorage')
                  await idbStorage.removeItem('pitboard')
                  window.location.reload()
                }
              }}
              className="text-xs text-red-500 font-medium"
            >
              Reset all data…
            </button>
          </div>
        </Section>
      </div>

      {/* Driver profile modal */}
      {profileModal && (
        <Modal
          title={profileModal === 'add' ? 'Add Driver Profile' : 'Edit Driver Profile'}
          onClose={() => setProfileModal(null)}
          footer={
            <div className="flex gap-3">
              <button onClick={() => setProfileModal(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium">Cancel</button>
              <button onClick={saveProfile} disabled={!profileForm.name.trim()} className="flex-1 py-2.5 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold disabled:opacity-40">Save</button>
            </div>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Name *</label>
              <input
                className="w-full rounded-lg border-gray-200 text-sm py-2.5"
                placeholder="Driver name"
                value={profileForm.name}
                onChange={e => setProfileForm(f => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Level</label>
              <div className="flex gap-2">
                {DRIVER_LEVELS.map(l => (
                  <button
                    key={l}
                    onClick={() => setProfileForm(f => ({ ...f, level: l }))}
                    className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-colors ${
                      profileForm.level === l ? 'bg-brand-500 border-brand-500 text-gray-900' : 'border-gray-200 text-gray-600'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">AI tone preference</label>
              <input
                className="w-full rounded-lg border-gray-200 text-sm py-2.5"
                placeholder="e.g. Be concise, technical detail please"
                value={profileForm.aiTone}
                onChange={e => setProfileForm(f => ({ ...f, aiTone: e.target.value }))}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
