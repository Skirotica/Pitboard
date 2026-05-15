import { useEffect } from 'react'
import { useStore } from './store'
import { requestPersistentStorage } from './utils/idbStorage'
import CarSelector from './components/CarSelector'
import NavBar from './components/NavBar'
import InstallPrompt from './components/InstallPrompt'
import FleetScreen from './screens/FleetScreen'
import SetupSheetScreen from './screens/SetupSheetScreen'
import ResultsScreen from './screens/ResultsScreen'
import PostRunQAScreen from './screens/PostRunQAScreen'
import ChangesScreen from './screens/ChangesScreen'
import ChatScreen from './screens/ChatScreen'
import SettingsScreen from './screens/SettingsScreen'

const SCREENS = {
  fleet: FleetScreen,
  setup: SetupSheetScreen,
  results: ResultsScreen,
  qa: PostRunQAScreen,
  changes: ChangesScreen,
  chat: ChatScreen,
  settings: SettingsScreen,
}

export default function App() {
  const activeTab = useStore(s => s.activeTab)
  const theme = useStore(s => s.settings.theme)
  const Screen = SCREENS[activeTab] ?? FleetScreen
  // Ask the browser to pin this origin's storage so it is never evicted
  useEffect(() => { requestPersistentStorage() }, [])

  // Apply dark mode class to <html>
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else if (theme === 'light') {
      root.classList.remove('dark')
    } else {
      // system — follow OS preference
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      root.classList.toggle('dark', mq.matches)
      const listener = (e) => root.classList.toggle('dark', e.matches)
      mq.addEventListener('change', listener)
      return () => mq.removeEventListener('change', listener)
    }
  }, [theme])

  return (
    <div className="flex flex-col h-dvh w-full max-w-5xl mx-auto bg-gray-50 dark:bg-gray-950">
      {/* Car selector — top bar */}
      <CarSelector />

      {/* Main content */}
      <div className="flex flex-col flex-1 overflow-hidden" style={{ paddingBottom: 'var(--nav-h)' }}>
        <Screen />
      </div>

      {/* Bottom navigation */}
      <NavBar />

      {/* PWA install prompt */}
      <InstallPrompt />
    </div>
  )
}
