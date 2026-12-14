import { useEffect, useRef, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { api, send, useApp } from '../core'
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

type SlotChoice = 'morning' | 'afternoon' | 'evening' | 'none'

type Prefs = {
  enabled: boolean
  preferredSlot: SlotChoice
  missedSlotReminders: boolean
  streakReminders: boolean
}

const SLOTS: { id: SlotChoice; label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'morning', label: 'Morning · 6–11 AM' },
  { id: 'afternoon', label: 'Afternoon · 12–4 PM' },
  { id: 'evening', label: 'Evening · 5–10 PM' },
]

/**
 * Notifications and gym slot on the Me page. A member can turn device alerts on
 * or off, pick the slot that gets a reminder, and choose which reminders run.
 */
export function NotificationsToggle() {
  const { me } = useApp()
  const native = isNative()
  const supported = native || isPushSupported()
  const [subscribed, setSubscribed] = useState(() => hasNativePush())
  const [prefs, setPrefs] = useState<Prefs>({
    enabled: true,
    preferredSlot: 'none',
    missedSlotReminders: true,
    streakReminders: true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const busyRef = useRef(false)

  useEffect(() => {
    busyRef.current = busy
  }, [busy])

  // Sync this device and the saved prefs, so a change on another device or a
  // staff reply shows up without a page refresh.
  useEffect(() => {
    if (!supported) return
    let live = true
    const sync = () => {
      if (!live || busyRef.current || document.visibilityState !== 'visible') return
      void (native ? Promise.resolve(hasNativePush()) : hasPushSubscription()).then(
        (value) => {
          if (live) setSubscribed(value)
        },
      )
      api<{ prefs: Prefs }>('/api/me/notification-prefs')
        .then((data) => {
          if (live && !busyRef.current) setPrefs(data.prefs)
        })
        .catch(() => undefined)
    }
    sync()
    const timer = window.setInterval(sync, 30_000)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      live = false
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [supported, native])

  if (!me) return null

  if (!supported) {
    return (
      <section className="panel" aria-label="Notifications">
        <div className="me-rank-head">
          <Bell size={16} strokeWidth={1.6} aria-hidden="true" />
          <span className="eyebrow">Notifications</span>
        </div>
        <p className="muted small">
          {native
            ? 'This app cannot show notifications on this phone.'
            : 'This browser does not support push notifications.'}
        </p>
      </section>
    )
  }

  async function savePrefs(patch: Partial<Prefs>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    setError('')
    try {
      const data = await send<{ prefs: Prefs }>(
        '/api/me/notification-prefs',
        'PUT',
        next,
      )
      setPrefs(data.prefs)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the setting.')
    }
  }

  const toggle = async () => {
    setBusy(true)
    setError('')
    setFlash('')
    try {
      if (subscribed) {
        if (native) await disableNativePush()
        else await disablePush()
        setSubscribed(false)
        await savePrefs({ enabled: false })
        setFlash('Notifications are off on this device.')
      } else {
        if (native) await enableNativePush()
        else await enablePush()
        setSubscribed(true)
        await savePrefs({ enabled: true })
        setFlash('Notifications are on for this device.')
      }
    } catch (e) {
      setError(native ? nativePushError(e) : pushErrorMessage(e))
      // A failed subscribe can still leave a working one in place.
      if (native) setSubscribed(hasNativePush())
      else void hasPushSubscription().then(setSubscribed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel" aria-label="Notifications">
      <div className="me-rank-head">
        <Bell size={16} strokeWidth={1.6} aria-hidden="true" />
        <span className="eyebrow">Notifications and gym slot</span>
      </div>
      {!native && isIosNotInstalled() && (
        <p className="muted small">
          On iPhone, tap Share then "Add to Home Screen" first. Notifications
          work only from the installed app.
        </p>
      )}
      <div className="row" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn"
          onClick={() => void toggle()}
          disabled={busy}
        >
          {subscribed ? (
            <>
              <BellOff size={14} strokeWidth={1.6} aria-hidden="true" /> Turn off
              on this device
            </>
          ) : (
            <>
              <Bell size={14} strokeWidth={1.6} aria-hidden="true" /> Enable
              notifications
            </>
          )}
        </button>
        <span className="muted small">
          {subscribed ? 'Notifications are on.' : 'Tap to allow alerts.'}
        </span>
      </div>

      <label className="field" style={{ marginTop: 14 }}>
        <span>My gym time slot</span>
        <select
          className="input"
          value={prefs.preferredSlot}
          onChange={(event) =>
            void savePrefs({ preferredSlot: event.target.value as SlotChoice })
          }
        >
          {SLOTS.map((slot) => (
            <option key={slot.id} value={slot.id}>
              {slot.label}
            </option>
          ))}
        </select>
      </label>

      <label className="check-row">
        <input
          type="checkbox"
          checked={prefs.missedSlotReminders}
          onChange={(event) =>
            void savePrefs({ missedSlotReminders: event.target.checked })
          }
        />
        <span>Remind me if I have not visited in my slot</span>
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={prefs.streakReminders}
          onChange={(event) =>
            void savePrefs({ streakReminders: event.target.checked })
          }
        />
        <span>Send streak nudges</span>
      </label>

      {flash && <p className="notice small">{flash}</p>}
      {error && <p className="error small">{error}</p>}
    </section>
  )
}
