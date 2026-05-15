import { useState, useEffect } from 'react'
import { Download, X } from 'lucide-react'

export default function InstallPrompt() {
  const [prompt, setPrompt] = useState(null)
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('pwa-install-dismissed') === '1')

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault()
      setPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  if (!prompt || dismissed) return null

  const install = async () => {
    prompt.prompt()
    const { outcome } = await prompt.userChoice
    if (outcome === 'accepted') setPrompt(null)
  }

  const dismiss = () => {
    localStorage.setItem('pwa-install-dismissed', '1')
    setDismissed(true)
  }

  return (
    <div className="fixed bottom-20 left-3 right-3 z-50 bg-gray-900 text-white rounded-2xl px-4 py-3 flex items-center gap-3 shadow-2xl max-w-lg mx-auto">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">Install Pitboard</p>
        <p className="text-xs text-gray-400">Add to your home screen for offline access</p>
      </div>
      <button
        onClick={install}
        className="flex items-center gap-1.5 bg-brand-500 text-gray-900 text-xs font-bold px-3 py-2 rounded-xl flex-shrink-0"
      >
        <Download size={13} /> Install
      </button>
      <button onClick={dismiss} className="p-1.5 text-gray-500 hover:text-gray-300 flex-shrink-0">
        <X size={16} />
      </button>
    </div>
  )
}
