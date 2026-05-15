import { useState } from 'react'
import { useStore } from '../store'
import Modal from '../components/Modal'
import { Plus, Pencil, Archive, Trash2, Copy, ChevronRight } from 'lucide-react'

const CLASSES = ['2WD Buggy', '4WD Buggy', 'Stadium Truck', 'Short Course', 'Truggy', 'Other']

function CarForm({ initial = {}, onSave, onCancel }) {
  const driverProfiles = useStore(s => s.settings.driverProfiles)
  const [form, setForm] = useState({
    label: '', make: '', model: '', year: '', class: '', driver: '',
    driverLevel: 'Novice', electronics: '', notes: '',
    livercName: '', transponder: '',
    ...initial,
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleDriverSelect = (name) => {
    const profile = driverProfiles.find(p => p.name === name)
    if (profile) {
      setForm(f => ({ ...f, driver: profile.name, driverLevel: profile.level || f.driverLevel }))
    } else {
      set('driver', name)
    }
  }

  return (
    <div className="space-y-3">
      {[
        { k: 'label', label: 'Car name / label *', placeholder: 'e.g. XB2D \'19' },
        { k: 'make', label: 'Make', placeholder: 'e.g. XRAY' },
        { k: 'model', label: 'Model', placeholder: 'e.g. XB2D' },
        { k: 'year', label: 'Year', placeholder: 'e.g. 2023' },
      ].map(({ k, label, placeholder }) => (
        <div key={k}>
          <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
          <input
            className="w-full rounded-lg border-gray-200 text-sm py-2.5"
            placeholder={placeholder}
            value={form[k]}
            onChange={e => set(k, e.target.value)}
          />
        </div>
      ))}

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Class</label>
        <select className="w-full rounded-lg border-gray-200 text-sm py-2.5" value={form.class} onChange={e => set('class', e.target.value)}>
          <option value="">— Select —</option>
          {CLASSES.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Driver</label>
        {driverProfiles.length > 0 ? (
          <select
            className="w-full rounded-lg border-gray-200 text-sm py-2.5"
            value={driverProfiles.some(p => p.name === form.driver) ? form.driver : '__custom__'}
            onChange={e => {
              if (e.target.value === '__custom__') set('driver', '')
              else handleDriverSelect(e.target.value)
            }}
          >
            <option value="">— Select driver —</option>
            {driverProfiles.map(p => (
              <option key={p.id} value={p.name}>{p.name} · {p.level}</option>
            ))}
            <option value="__custom__">Other (type below)</option>
          </select>
        ) : null}
        {(driverProfiles.length === 0 || !driverProfiles.some(p => p.name === form.driver)) && (
          <input
            className={`w-full rounded-lg border-gray-200 text-sm py-2.5 ${driverProfiles.length > 0 ? 'mt-2' : ''}`}
            placeholder="Driver name"
            value={form.driver}
            onChange={e => set('driver', e.target.value)}
          />
        )}
      </div>

      <div className="border-t border-gray-100 pt-3">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">LiveRC Identity</p>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Driver name on LiveRC</label>
            <input
              className="w-full rounded-lg border-gray-200 text-sm py-2.5"
              placeholder="Exactly as it appears on results"
              value={form.livercName}
              onChange={e => set('livercName', e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Transponder number</label>
            <input
              className="w-full rounded-lg border-gray-200 text-sm py-2.5"
              placeholder="e.g. 123456"
              value={form.transponder}
              onChange={e => set('transponder', e.target.value)}
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Electronics</label>
        <input className="w-full rounded-lg border-gray-200 text-sm py-2.5" placeholder="ESC, motor, servo, receiver..." value={form.electronics} onChange={e => set('electronics', e.target.value)} />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
        <textarea
          className="w-full rounded-lg border-gray-200 text-sm py-2.5 resize-none"
          rows={3}
          placeholder="Build notes, known issues, quirks..."
          value={form.notes}
          onChange={e => set('notes', e.target.value)}
        />
      </div>

      <div className="flex gap-3 pt-1">
        <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600">
          Cancel
        </button>
        <button
          onClick={() => form.label.trim() && onSave(form)}
          disabled={!form.label.trim()}
          className="flex-1 py-2.5 rounded-xl bg-brand-500 text-gray-900 text-sm font-semibold disabled:opacity-40"
        >
          Save
        </button>
      </div>
    </div>
  )
}

export default function FleetScreen() {
  const fleet = useStore(s => s.fleet)
  const activeCarId = useStore(s => s.activeCarId)
  const addCar = useStore(s => s.addCar)
  const editCar = useStore(s => s.editCar)
  const archiveCar = useStore(s => s.archiveCar)
  const deleteCar = useStore(s => s.deleteCar)
  const duplicateCar = useStore(s => s.duplicateCar)
  const setActiveCar = useStore(s => s.setActiveCar)
  const setActiveTab = useStore(s => s.setActiveTab)

  const [modal, setModal] = useState(null) // null | 'add' | { edit: car }
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [showArchived, setShowArchived] = useState(false)

  const active = fleet.filter(c => !c.archived)
  const archived = fleet.filter(c => c.archived)

  const handleSaveNew = (form) => {
    addCar(form)
    setModal(null)
  }

  const handleSaveEdit = (form) => {
    editCar(modal.edit.id, form)
    setModal(null)
  }

  const handleDelete = (id) => {
    deleteCar(id)
    setConfirmDelete(null)
  }

  const CarCard = ({ car }) => (
    <div className={`bg-white rounded-xl border ${car.id === activeCarId ? 'border-brand-400 ring-1 ring-brand-200' : 'border-gray-200'} p-4`}>
      <div className="flex items-start justify-between gap-2">
        <button
          className="flex-1 text-left"
          onClick={() => { setActiveCar(car.id); setActiveTab('setup') }}
        >
          <div className="flex items-center gap-2">
            <span className="font-semibold text-gray-900">{car.label}</span>
            {car.id === activeCarId && (
              <span className="text-[10px] bg-brand-100 text-brand-700 font-medium px-1.5 py-0.5 rounded-full">Active</span>
            )}
          </div>
          <div className="text-xs text-gray-500 mt-0.5 space-y-0.5">
            {(car.make || car.model || car.year) && (
              <div>{[car.make, car.model, car.year].filter(Boolean).join(' ')}</div>
            )}
            {car.class && <div>{car.class}</div>}
            {car.driver && <div>Driver: {car.driver}{car.driverLevel ? ` · ${car.driverLevel}` : ''}</div>}
          </div>
        </button>
        <ChevronRight size={16} className="text-gray-300 mt-1 flex-shrink-0" />
      </div>

      <div className="flex gap-2 mt-3 pt-3 border-t border-gray-100">
        <IconBtn icon={Pencil} label="Edit" onClick={() => setModal({ edit: car })} />
        <IconBtn icon={Copy} label="Dupe" onClick={() => duplicateCar(car.id)} />
        <IconBtn icon={Archive} label={car.archived ? 'Restore' : 'Archive'} onClick={() => archiveCar(car.id)} />
        <IconBtn icon={Trash2} label="Delete" danger onClick={() => setConfirmDelete(car)} />
      </div>
    </div>
  )

  return (
    <div className="flex-1 overflow-y-auto pb-safe">
      <div className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-gray-900">My Fleet</h1>
          <button
            onClick={() => setModal('add')}
            className="flex items-center gap-1.5 bg-brand-500 text-gray-900 text-sm font-semibold px-3 py-2 rounded-xl"
          >
            <Plus size={16} /> Add Car
          </button>
        </div>

        {active.length === 0 && (
          <div className="text-center py-12">
            <div className="text-4xl mb-3">🏎️</div>
            <p className="text-gray-500 text-sm">No cars yet. Add your first car to get started.</p>
          </div>
        )}

        {active.map(car => <CarCard key={car.id} car={car} />)}

        {archived.length > 0 && (
          <div className="pt-2">
            <button onClick={() => setShowArchived(v => !v)} className="text-xs text-gray-400 font-medium">
              {showArchived ? '▼' : '▶'} Archived ({archived.length})
            </button>
            {showArchived && (
              <div className="mt-2 space-y-2 opacity-60">
                {archived.map(car => <CarCard key={car.id} car={car} />)}
              </div>
            )}
          </div>
        )}
      </div>

      {modal === 'add' && (
        <Modal title="Add Car" onClose={() => setModal(null)}>
          <CarForm onSave={handleSaveNew} onCancel={() => setModal(null)} />
        </Modal>
      )}

      {modal?.edit && (
        <Modal title="Edit Car" onClose={() => setModal(null)}>
          <CarForm initial={modal.edit} onSave={handleSaveEdit} onCancel={() => setModal(null)} />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Delete Car" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm text-gray-600 mb-4">
            Delete <strong>{confirmDelete.label}</strong>? This cannot be undone and all setup data will be lost.
          </p>
          <div className="flex gap-3">
            <button onClick={() => setConfirmDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium">Cancel</button>
            <button onClick={() => handleDelete(confirmDelete.id)} className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold">Delete</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function IconBtn({ icon: Icon, label, onClick, danger }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
        danger ? 'text-red-500 hover:bg-red-50' : 'text-gray-500 hover:bg-gray-100'
      }`}
    >
      <Icon size={13} /> {label}
    </button>
  )
}
