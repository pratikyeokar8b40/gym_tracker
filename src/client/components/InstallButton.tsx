import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'

/** Chrome/Edge fire this, but it is not part of the DOM lib types. */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isIos() {
  const ua = navigator.userAgent
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    // iPadOS 13+ reports a desktop Mac user agent.
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/**
 * Shows only when the browser has offered an install prompt, and never on iOS,
 * which has no such prompt (Safari uses Share → Add to Home Screen).
 */
export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null)

  useEffect(() => {
    if (isIos() || isStandalone()) return
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPromptEvent)
    }
    const onInstalled = () => setPrompt(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (!prompt) return null

  async function install() {
    if (!prompt) return
    await prompt.prompt()
    await prompt.userChoice.catch(() => undefined)
    setPrompt(null)
  }

  return (
    <button
      type="button"
      className="btn ghost small install-btn"
      onClick={() => void install()}
      title="Install IRONHOUSE on this device"
    >
      <Download size={14} strokeWidth={1.6} aria-hidden="true" />
      <span>Install</span>
    </button>
  )
}
