import { useEffect, useState } from 'react'
import { Bell, BellOff, Send } from 'lucide-react'
import { send } from '../core'
import { isNative } from '../native'
import {
  disableNativePush,
  enableNativePush,
  hasNativePush,
  nativePushError,
} from '../nativePush'
import {
  disablePush,
  enablePush,
  hasPushSubscription,
  isIosNotInstalled,
  isPushSupported,
  pushErrorMessage,
} from '../push'

/**
 * Admin phone/PC alerts. Each device that turns this on is stored with
 * role = admin, so new sign-ins and suggestions reach every admin device.
 */
export function AdminAlerts() {
  const native = isNative()
  const supported = native || isPushSupported()
  const [subscribed, setSubscribed] = useState(() => hasNativePush())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  useEffect(() => {
    void (native ? Promise.resolve(hasNativePush()) : hasPushSubscription()).then(
      setSubscribed,
    )
  }, [native])

  const toggle = async () => {
    setBusy(true)
    setError('')
    setFlash('')
    try {
      if (subscribed) {
        if (native) await disableNativePush()
        else await disablePush()
        setSubscribed(false)
      } else {
        if (native) await enableNativePush()
        else await enablePush()
        setSubscribed(true)
        setFlash('This device now gets admin alerts.')
      }
    } catch (e) {
      setError(native ? nativePushError(e) : pushErrorMessage(e))
      if (native) setSubscribed(hasNativePush())
      else void hasPushSubscription().then(setSubscribed)
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{
        sent: number
        failed: number
        removed: number
        total: number
      }>('/api/admin/push/test', 'POST', {})
      setFlash(
        `Test alert sent to ${res.sent} of ${res.total} of your device(s).`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the test alert.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel" aria-label="Admin alerts">
      <div className="section-head tight">
        <div>
          <span className="eyebrow">Staff view</span>
          <h2>Admin phone/PC alerts</h2>
        </div>
      </div>
      {!supported ? (
        <p className="muted small">
          This browser does not support push notifications. Use Chrome on
          Android or the installed app on iPhone.
        </p>
      ) : (
        <>
          <p className="muted small">
            Turn this on for each device that should get new sign-in and
            suggestion alerts. Alerts arrive even when the tab is closed.
          </p>
          {!native && isIosNotInstalled() && (
            <p className="muted small">
              On iPhone, tap Share then "Add to Home Screen" first.
            </p>
          )}
          <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <button className="btn" type="button" onClick={toggle} disabled={busy}>
              {subscribed ? (
                <>
                  <BellOff size={14} strokeWidth={1.6} aria-hidden="true" /> Disable
                  admin alerts
                </>
              ) : (
                <>
                  <Bell size={14} strokeWidth={1.6} aria-hidden="true" /> Enable
                  admin alerts
                </>
              )}
            </button>
            <button
              className="btn ghost"
              type="button"
              onClick={test}
              disabled={busy}
            >
              <Send size={14} strokeWidth={1.6} aria-hidden="true" /> Send test
              alert to my devices
            </button>
          </div>
        </>
      )}
      {flash && <p className="notice small">{flash}</p>}
      {error && <p className="error small">{error}</p>}
    </section>
  )
}
