import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

/**
 * Shown whenever a new web/PWA build is downloaded and waiting to activate.
 * User taps "Update" to apply the new version and reload cleanly.
 */
export function WebUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null)
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

    let active = true
    let refreshing = false

    const onControllerChange = () => {
      if (refreshing) return
      refreshing = true
      window.location.reload()
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    const watchRegistration = (reg: ServiceWorkerRegistration) => {
      if (!active) return
      if (reg.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(reg.waiting)
      }
      reg.addEventListener('updatefound', () => {
        const next = reg.installing
        if (!next) return
        next.addEventListener('statechange', () => {
          if (
            active &&
            next.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            setWaitingWorker(next)
          }
        })
      })
    }

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg) watchRegistration(reg)
      })
      .catch(() => undefined)

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.update())
        .catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      active = false
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  if (!waitingWorker) return null

  function applyUpdate() {
    if (!waitingWorker || updating) return
    setUpdating(true)
    waitingWorker.postMessage('SKIP_WAITING')
    // Safety fallback if controllerchange does not fire quickly.
    window.setTimeout(() => window.location.reload(), 1500)
  }

  return (
    <div
      className="web-update-banner"
      role="alertdialog"
      aria-live="assertive"
      aria-label="App update available"
    >
      <div className="web-update-copy">
        <strong>There is an update in the app</strong>
        <span className="muted small">Tap Update to get the latest version.</span>
      </div>
      <button
        type="button"
        className="btn small"
        onClick={applyUpdate}
        disabled={updating}
      >
        <RefreshCw
          size={14}
          strokeWidth={1.8}
          className={updating ? 'spin' : undefined}
          aria-hidden="true"
        />
        {updating ? 'Updating…' : 'Update'}
      </button>
    </div>
  )
}
