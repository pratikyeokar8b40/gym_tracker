import { useState } from 'react'
import { Bell, X } from 'lucide-react'
import { useApp } from '../core'
import { isNative } from '../native'
import {
  dismissPushPrompt,
  enablePush,
  isIosNotInstalled,
  isPushSupported,
  pushErrorMessage,
  pushPermission,
  pushPromptDismissed,
} from '../push'

/**
 * A gentle card shown once after sign-in. It never opens the browser
 * permission popup on its own: only "Turn on" asks for permission.
 */
export function NotificationPrompt() {
  const { me } = useApp()
  const [hidden, setHidden] = useState(
    () =>
      // The Android app uses native push and is set up from the Me tab.
      isNative() ||
      !isPushSupported() ||
      pushPermission() !== 'default' ||
      pushPromptDismissed(),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (hidden || !me?.active) return null

  const turnOn = async () => {
    setBusy(true)
    setError('')
    try {
      await enablePush()
      setHidden(true)
    } catch (e) {
      setError(pushErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const notNow = () => {
    dismissPushPrompt()
    setHidden(true)
  }

  return (
    <aside className="panel notification-prompt" aria-label="Notifications">
      <div className="notification-prompt-head">
        <Bell size={18} strokeWidth={1.6} aria-hidden="true" />
        <strong>Never miss your workout slot or streak</strong>
        <button
          type="button"
          className="icon-btn"
          onClick={notNow}
          aria-label="Close"
          title="Close"
        >
          <X size={14} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
      <p className="muted small">
        Get gentle reminders on this device when your gym slot starts. You can
        turn this on or off at any time in Me.
      </p>
      {isIosNotInstalled() && (
        <p className="muted small">
          On iPhone, tap Share then "Add to Home Screen" first. Notifications
          work only from the installed app.
        </p>
      )}
      {error && <p className="error small">{error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <button className="btn" type="button" onClick={turnOn} disabled={busy}>
          {busy ? 'Turning on…' : 'Turn on notifications'}
        </button>
        <button
          className="btn ghost"
          type="button"
          onClick={notNow}
          disabled={busy}
        >
          Not now
        </button>
      </div>
    </aside>
  )
}
