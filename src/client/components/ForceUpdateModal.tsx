import { useEffect, useState } from 'react'
import { ArrowUpRight, Download, RefreshCw, ShieldAlert } from 'lucide-react'
import { APP_RELEASE, type AppVersionInfo } from '../../shared/appVersion'
import { GYM } from '../../shared/config'
import {
  checkForAppUpdate,
  getInstalledAppBuild,
  type InstalledBuildInfo,
} from '../appUpdate'
import { isNative, openExternal } from '../native'

/**
 * Non-dismissible full-screen gate rendered whenever the running Android APK
 * is older than the minimum build required by the server. Users cannot navigate,
 * press back, or use any app screen until they install the latest release.
 */
export function ForceUpdateModal({ update }: { update: AppVersionInfo }) {
  const [installed, setInstalled] = useState<InstalledBuildInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    void getInstalledAppBuild().then(setInstalled)
  }, [])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const blockEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('keydown', blockEscape, true)

    let removeBackButton: (() => void) | undefined
    let live = true
    if (isNative()) {
      void import('@capacitor/app')
        .then(({ App }) =>
          App.addListener('backButton', () => {
            // Blocking update gate: hardware back must not dismiss or exit into the app.
          }),
        )
        .then((handle) => {
          if (live) removeBackButton = () => void handle.remove()
          else void handle.remove()
        })
        .catch(() => undefined)
    }

    return () => {
      live = false
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', blockEscape, true)
      removeBackButton?.()
    }
  }, [])

  async function recheck() {
    if (checking) return
    setChecking(true)
    setStatus('')
    const latest = await checkForAppUpdate()
    setChecking(false)
    if (!latest) {
      setStatus('Could not reach the server. Check your connection and update.')
    } else if (latest.updateRequired) {
      setStatus(`Update still required: v${latest.latestVersion} (build ${latest.minBuild}) is active.`)
    }
  }

  return (
    <div
      className="update-gate"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="force-update-title"
    >
      <div className="update-gate-card">
        <div className="update-gate-head">
          <span className="update-gate-badge">
            <ShieldAlert size={14} strokeWidth={1.75} aria-hidden="true" />
            Required update
          </span>
          <span className="muted mono small">{GYM.name}</span>
        </div>

        <h1 id="force-update-title">There is an update in the app</h1>
        <p className="muted">
          Please tap <strong>Update</strong> to install v{update.latestVersion || APP_RELEASE.versionName} before continuing to use {GYM.name}.
        </p>

        <div className="update-gate-versions mono">
          <div>
            <span className="muted small">Installed</span>
            <strong>
              v{installed?.version ?? 'old'} (build {installed?.build ?? '—'})
            </strong>
          </div>
          <div>
            <span className="muted small">Latest required</span>
            <strong className="accent">
              v{update.latestVersion || APP_RELEASE.versionName} (build{' '}
              {update.latestBuild})
            </strong>
          </div>
        </div>

        {status && <p className="login-error">{status}</p>}

        <div className="update-gate-actions">
          <button
            type="button"
            className="btn"
            onClick={() => openExternal(update.downloadUrl)}
          >
            <Download size={16} strokeWidth={1.75} aria-hidden="true" />
            Update (v{update.latestVersion})
            <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => void recheck()}
            disabled={checking}
          >
            <RefreshCw
              size={15}
              strokeWidth={1.5}
              className={checking ? 'spin' : undefined}
              aria-hidden="true"
            />
            {checking ? 'Checking…' : 'Check again'}
          </button>
        </div>
      </div>
    </div>
  )
}
