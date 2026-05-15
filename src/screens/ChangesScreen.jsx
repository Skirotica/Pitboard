import { useStore } from '../store'
import { Check, X, CheckSquare, XSquare, Trash2, ArrowRight } from 'lucide-react'
import { FIELD_LOOKUP } from '../utils/setupSchema'

const STATUS_STYLES = {
  pending: 'bg-brand-50 border-brand-200',
  applied: 'bg-green-50 border-green-200',
  rejected: 'bg-gray-50 border-gray-200 opacity-60',
}

const STATUS_BADGE = {
  pending: 'bg-brand-100 text-brand-700',
  applied: 'bg-green-100 text-green-700',
  rejected: 'bg-gray-200 text-gray-500',
}

function ChangeCard({ change, onApply, onReject }) {
  const fieldMeta = FIELD_LOOKUP[change.field] ?? {}

  return (
    <div className={`rounded-xl border p-4 space-y-3 ${STATUS_STYLES[change.status]}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-gray-900">{change.label || fieldMeta.label || change.field}</span>
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${STATUS_BADGE[change.status]}`}>
              {change.status}
            </span>
          </div>
          {fieldMeta.section && (
            <span className="text-[10px] text-gray-400 capitalize">{fieldMeta.section}</span>
          )}
        </div>
        <span className="text-[10px] text-gray-400 flex-shrink-0">
          {new Date(change.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>

      <div className="flex items-center gap-2 text-sm">
        <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded font-mono text-xs flex-1 truncate">
          {change.from || '(unset)'}
        </span>
        <ArrowRight size={14} className="text-gray-400 flex-shrink-0" />
        <span className="bg-white border border-gray-200 text-gray-900 px-2 py-1 rounded font-mono text-xs flex-1 truncate font-medium">
          {change.to}
        </span>
      </div>

      {change.reason && (
        <p className="text-xs text-gray-600 leading-relaxed">{change.reason}</p>
      )}

      {change.status === 'pending' && (
        <div className="flex gap-2 pt-1">
          <button
            onClick={onApply}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-green-500 text-white text-xs font-semibold"
          >
            <Check size={13} /> Apply
          </button>
          <button
            onClick={onReject}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border border-gray-200 text-gray-600 text-xs font-medium"
          >
            <X size={13} /> Reject
          </button>
        </div>
      )}
    </div>
  )
}

export default function ChangesScreen() {
  const activeCarId = useStore(s => s.activeCarId)
  const fleet = useStore(s => s.fleet)
  const pendingChanges = useStore(s => s.pendingChanges)
  const applyChange = useStore(s => s.applyChange)
  const rejectChange = useStore(s => s.rejectChange)
  const applyAllChanges = useStore(s => s.applyAllChanges)
  const rejectAllChanges = useStore(s => s.rejectAllChanges)
  const clearChanges = useStore(s => s.clearChanges)
  const addMessage = useStore(s => s.addMessage)
  const setActiveTab = useStore(s => s.setActiveTab)

  const car = fleet.find(c => c.id === activeCarId)
  const changes = pendingChanges[activeCarId] ?? []
  const pending = changes.filter(c => c.status === 'pending')
  const applied = changes.filter(c => c.status === 'applied')
  const rejected = changes.filter(c => c.status === 'rejected')

  const handleWhatChanged = () => {
    if (!applied.length) return
    const lines = ['**What changed since last run:**']
    for (const c of applied) {
      lines.push(`- **${c.label || c.field}**: ${c.from || '(unset)'} → ${c.to}${c.reason ? ` — ${c.reason}` : ''}`)
    }
    addMessage(activeCarId, { role: 'user', content: lines.join('\n') })
    setActiveTab('chat')
  }

  if (!car) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="text-4xl">📝</div>
        <p className="text-gray-500 text-sm">No car selected.</p>
        <button onClick={() => setActiveTab('fleet')} className="text-brand-600 font-medium text-sm">Go to Fleet →</button>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto pb-safe">
      <div className="px-4 py-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-900">Changes</h1>
            <p className="text-xs text-gray-500">{car.label}</p>
          </div>
          {changes.length > 0 && (
            <button onClick={() => clearChanges(activeCarId)} className="text-xs text-gray-400 flex items-center gap-1">
              <Trash2 size={13} /> Clear all
            </button>
          )}
        </div>

        {changes.length === 0 && (
          <div className="text-center py-12">
            <div className="text-4xl mb-3">✨</div>
            <p className="text-gray-500 text-sm">No changes yet.</p>
            <p className="text-gray-400 text-xs mt-1">AI setup recommendations will appear here.</p>
            <button onClick={() => setActiveTab('chat')} className="mt-3 text-brand-600 font-medium text-sm">Open Chat →</button>
          </div>
        )}

        {/* Pending */}
        {pending.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700">{pending.length} Pending</h2>
              <div className="flex gap-2">
                <button
                  onClick={() => applyAllChanges(activeCarId)}
                  className="flex items-center gap-1 text-xs text-green-600 font-medium"
                >
                  <CheckSquare size={13} /> Apply all
                </button>
                <button
                  onClick={() => rejectAllChanges(activeCarId)}
                  className="flex items-center gap-1 text-xs text-gray-500 font-medium"
                >
                  <XSquare size={13} /> Reject all
                </button>
              </div>
            </div>
            {pending.map(c => (
              <ChangeCard
                key={c.id}
                change={c}
                onApply={() => applyChange(activeCarId, c.id)}
                onReject={() => rejectChange(activeCarId, c.id)}
              />
            ))}
          </section>
        )}

        {/* Applied */}
        {applied.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700">{applied.length} Applied</h2>
              <button onClick={handleWhatChanged} className="text-xs text-brand-600 font-medium">
                "What changed?" →
              </button>
            </div>
            {applied.map(c => <ChangeCard key={c.id} change={c} onApply={() => {}} onReject={() => {}} />)}
          </section>
        )}

        {/* Rejected */}
        {rejected.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-gray-700">{rejected.length} Rejected</h2>
            {rejected.map(c => <ChangeCard key={c.id} change={c} onApply={() => {}} onReject={() => {}} />)}
          </section>
        )}
      </div>
    </div>
  )
}
