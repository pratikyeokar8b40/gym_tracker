import { useEffect, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { api, send } from '../core'
import { isNative } from '../native'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}

export function NotificationsToggle() {
  const supported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default',
  )
  const [publicKey, setPublicKey] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tip, setTip] = useState('')

  useEffect(() => {
    if (!supported) return
    api<{ publicKey: string }>('/api/push/vapid-public-key')
      .then((data) => setPublicKey(data.publicKey))
      .catch(() => setPublicKey(''))
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => undefined)
  }, [supported])

  useEffect(() => {
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true
    if (ios && !standalone) {
      setTip(
        'On iPhone, tap Share then "Add to Home Screen" first. Notifications work only from the installed app.',
      )
    } else {
      setTip('')
    }
  }, [])

  if (!supported) {
    return (
      <section className="panel" aria-label="Notifications">
        <div className="panel-head">
          <span className="eyebrow">Notifications</span>
          <h2>Push alerts</h2>
        </div>
        <p className="muted small">
          This browser does not support push notifications.
        </p>
      </section>
    )
  }

  const enable = async () => {
    setBusy(true)
    setError('')
    try {
      const perm = await Notification.requestPermission()
      setPermission(perm)
      if (perm !== 'granted') {
        setError('Notification permission was not granted.')
        return
      }
      if (!publicKey) {
        setError('Push is not set up on the server yet.')
        return
      }
      const reg = await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        })
      }
      await send('/api/push/subscribe', 'POST', sub.toJSON())
      setSubscribed(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not enable notifications.')
    } finally {
      setBusy(false)
    }
  }

  const disable = async () => {
    setBusy(true)
    setError('')
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) await sub.unsubscribe()
      setSubscribed(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not disable notifications.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel" aria-label="Notifications">
      <div className="panel-head">
        <span className="eyebrow">Notifications</span>
        <h2>Push alerts</h2>
      </div>
      {tip && <p className="muted small">{tip}</p>}
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        <button
          type="button"
          className="btn"
          onClick={subscribed ? disable : enable}
          disabled={busy || (permission === 'denied' && !subscribed)}
        >
          {subscribed ? (
            <>
              <BellOff size={14} strokeWidth={1.6} aria-hidden="true" /> Disable
              notifications
            </>
          ) : (
            <>
              <Bell size={14} strokeWidth={1.6} aria-hidden="true" /> Enable
              notifications
            </>
          )}
        </button>
        <span className="muted small">
          {permission === 'denied'
            ? 'Blocked in browser settings.'
            : subscribed
              ? 'Notifications are on.'
              : 'Tap to allow alerts.'}
        </span>
      </div>
      {error && <p className="error small">{error}</p>}
      {isNative() && (
        <p className="muted small">
          On the phone, notifications also need permission in system settings.
        </p>
      )}
    </section>
  )
}