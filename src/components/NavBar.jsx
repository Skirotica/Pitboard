import { Car, Wrench, Timer, ClipboardList, GitPullRequest, MessageCircle, Settings } from 'lucide-react'
import { useStore } from '../store'

const TABS = [
  { id: 'fleet',   label: 'Fleet',   Icon: Car },
  { id: 'setup',   label: 'Setup',   Icon: Wrench },
  { id: 'results', label: 'Results', Icon: Timer },
  { id: 'qa',      label: 'QA',      Icon: ClipboardList },
  { id: 'changes', label: 'Changes', Icon: GitPullRequest },
  { id: 'chat',    label: 'Chat',    Icon: MessageCircle },
  { id: 'settings',label: 'Settings',Icon: Settings },
]

export default function NavBar() {
  const activeTab = useStore(s => s.activeTab)
  const setActiveTab = useStore(s => s.setActiveTab)
  const activeCarId = useStore(s => s.activeCarId)
  const pendingChanges = useStore(s => s.pendingChanges)

  const pendingCount = activeCarId
    ? (pendingChanges[activeCarId] ?? []).filter(c => c.status === 'pending').length
    : 0

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-200 safe-bottom">
      <div className="flex items-stretch h-16">
        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id
          const badge = id === 'changes' && pendingCount > 0

          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 relative transition-colors ${
                isActive ? 'text-brand-600' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              <div className="relative">
                <Icon size={20} strokeWidth={isActive ? 2.5 : 1.75} />
                {badge && (
                  <span className="absolute -top-1.5 -right-2 bg-red-500 text-white text-[9px] font-bold rounded-full min-w-[14px] h-[14px] flex items-center justify-center px-0.5">
                    {pendingCount > 9 ? '9+' : pendingCount}
                  </span>
                )}
              </div>
              <span className={`text-[9px] leading-none font-medium ${isActive ? 'text-brand-600' : 'text-gray-400'}`}>
                {label}
              </span>
              {isActive && (
                <span className="absolute top-0 left-1/4 right-1/4 h-0.5 bg-brand-500 rounded-b-full" />
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
