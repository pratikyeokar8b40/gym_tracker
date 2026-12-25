import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { apiUrl } from '../native'

type BuildStamp = { buildId?: string }

async function fetchBuildId(): Promise<string | null> {
  try {
    const res = await fetch(`${apiUrl('/version.json')}?t=${Date.now()}`, {
      cache: 'no-store',
    })
    if (!res.ok) return null
    const data = (await res.json()) as BuildStamp
    return typeof data?.buildId === 'string' && data.buildId ? data.buildId : null
  } catch {
    return null
  }
}

/**
 * Shown automatically on BOTH Web/PWA and Capacitor Android whenever a new
 * build is pushed live (via `/version.json` diff or a waiting service worker).
 */
export function WebUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null)
  const [liveUpdateReady, setLiveUpdateReady] = useState(false)
  const [updating, setUpdating] = useState(false)
  const initialBuildRef = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    let refreshing = false

    const checkLiveVersion = async () => {
      const remoteId = await fetchBuildId()
      if (!active || !remoteId) return
      if (!initialBuildRef.current) {
        initialBuildRef.current = remoteId
        return
      }
      if (remoteId !== initialBuildRef.current) {
        setLiveUpdateReady(true)
      }
    }

    if (import.meta.env.PROD) {
      void checkLiveVersion()
    }

    const onControllerChange = () => {
      if (refreshing) return
      refreshing = true
      window.location.reload()
    }

    const hasSw = import.meta.env.PROD && 'serviceWorker' in navigator
    if (hasSw) {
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
    }

    const onResume = () => {
      if (document.visibilityState !== 'visible') return
      if (import.meta.env.PROD) void checkLiveVersion()
      if (hasSw) {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => undefined)
      }
    }

    document.addEventListener('visibilitychange', onResume)
    const interval = import.meta.env.PROD
      ? window.setInterval(() => void checkLiveVersion(), 5 * 60_000)
      : null

    return () => {
      active = false
      if (hasSw) {
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      }
      document.removeEventListener('visibilitychange', onResume)
      if (interval !== null) window.clearInterval(interval)
    }
  }, [])

  if (!waitingWorker && !liveUpdateReady) return null

  async function applyUpdate() {
    if (updating) return
    setUpdating(true)
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys()
        await Promise.all(
          keys
            .filter((k) => k.startsWith('ironhouse-shell-'))
            .map((k) => caches.delete(k)),
        )
      }
    } catch {
      // Ignore cache cleanup errors and reload anyway.
    }
    if (waitingWorker) {
      waitingWorker.postMessage('SKIP_WAITING')
      window.setTimeout(() => window.location.reload(), 1200)
    } else {
      window.location.reload()
    }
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
        onClick={() => void applyUpdate()}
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
