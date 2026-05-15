import { useStore } from '../store'
import { Plus } from 'lucide-react'

export default function CarSelector({ onAddCar }) {
  const fleet = useStore(s => s.fleet)
  const activeCarId = useStore(s => s.activeCarId)
  const setActiveCar = useStore(s => s.setActiveCar)
  const setActiveTab = useStore(s => s.setActiveTab)

  const active = fleet.filter(c => !c.archived)

  return (
    <div className="bg-gray-900 border-b border-gray-800">
      <div className="flex items-center gap-2 px-3 py-2 overflow-x-auto scrollbar-hide">
        {active.length === 0 && (
          <span className="text-gray-500 text-xs whitespace-nowrap px-2">No cars — add one below</span>
        )}
        {active.map(car => (
          <button
            key={car.id}
            onClick={() => setActiveCar(car.id)}
            className={`flex-shrink-0 flex flex-col items-start px-3 py-1.5 rounded-lg text-left transition-colors min-w-[80px] ${
              car.id === activeCarId
                ? 'bg-brand-500 text-gray-900'
                : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
            }`}
          >
            <span className="text-xs font-semibold leading-tight truncate max-w-[120px]">{car.label}</span>
            {car.driver && (
              <span className="text-[10px] leading-tight opacity-75 truncate max-w-[120px]">{car.driver}</span>
            )}
          </button>
        ))}
        <button
          onClick={() => { setActiveTab('fleet') }}
          className="flex-shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200 transition-colors"
        >
          <Plus size={14} />
          <span className="text-xs font-medium">Add</span>
        </button>
      </div>
    </div>
  )
}
