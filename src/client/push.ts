// Browser Web Push helpers shared by the opt-in card, the Me toggle and the
// admin alerts panel.
import { api, send } from './core'

export const PUSH_DISMISSED_KEY = 'ih:push-prompt-dismissed-v1'

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}

export function pushPermission(): NotificationPermission {
  if (typeof Notification === 'undefined') return 'denied'
  return Notification.permission
}

export function pushPromptDismissed(): boolean {
  try {
    return window.localStorage.getItem(PUSH_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissPushPrompt(): void {
  try {
    window.localStorage.setItem(PUSH_DISMISSED_KEY, '1')
  } catch {
    // Storage can be blocked; the card stays hidden for this session only.
  }
}

/** A VAPID key from an env var can carry spaces or a trailing newline. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const clean = base64String.replace(/\s+/g, '')
  if (!clean) throw new Error('The server sent an empty push key.')
  const padding = '='.repeat((4 - (clean.length % 4)) % 4)
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}

/** Turns a raw browser failure into a sentence a member can act on. */
export function pushErrorMessage(error: unknown): string {
  const message =
    error instanceof Error ? error.message : String(error ?? '')
  if (/push service not available|registration failed|AbortError/i.test(message))
    return 'This browser cannot reach a push service. Use Chrome or Edge, add the iPhone app to the Home Screen, or install the Android app with Google Play Services.'
  if (/NotAllowedError|permission|denied|blocked/i.test(message))
    return 'Notifications are blocked for this app. Allow them in your browser or phone settings, then try again.'
  if (/NotSupportedError|not supported|no PushManager/i.test(message))
    return 'This browser does not support push notifications. Use Chrome or Edge, an iPhone Home Screen app, or the Android app.'
  if (/not configured|not set up|publicKey|vapid/i.test(message))
    return 'Push is not set up on the server right now. Please try again later.'
  return message || 'Could not turn on notifications. Please try again.'
}

export function deviceLabel(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Windows/.test(ua)) return 'Windows PC'
  if (/Macintosh/.test(ua)) return 'Mac'
  return 'Browser'
}

export function isIosNotInstalled(): boolean {
  if (typeof navigator === 'undefined') return false
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  return ios && !standalone
}

/** Asks permission, subscribes this device and saves it on the server. */
export async function enablePush(): Promise<void> {
  if (!isPushSupported())
    throw new Error('This browser does not support push notifications.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted')
    throw new Error('Notification permission was not granted.')
  // `api` resolves the live Worker base URL inside the Capacitor app, so this
  // never asks the https://localhost WebView origin for the key.
  const { publicKey } = await api<{ publicKey: string }>(
    '/api/push/vapid-public-key',
    { cache: 'no-store' },
  )
  if (!publicKey || !publicKey.trim())
    throw new Error('Push is not set up on the server yet.')
  await navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  const registration = await navigator.serviceWorker.ready
  if (!registration.pushManager)
    throw new Error('This browser does not support push notifications.')
  let sub = await registration.pushManager.getSubscription()
  if (!sub) {
    try {
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          publicKey,
        ) as BufferSource,
      })
    } catch (error) {
      // AbortError: no Google push service (Brave, headless, some WebViews).
      throw new Error(pushErrorMessage(error))
    }
  }
  const json = sub.toJSON() as {
    endpoint?: string
    keys?: { p256dh?: string; auth?: string }
  }
  await send('/api/push/subscribe', 'POST', {
    endpoint: json.endpoint,
    keys: json.keys,
    deviceLabel: deviceLabel(),
  })
}

/** Removes this device's subscription on the server, then in the browser. */
export async function disablePush(): Promise<void> {
  let endpoint = ''
  try {
    const registration = await navigator.serviceWorker.ready
    const sub = await registration.pushManager.getSubscription()
    if (sub) {
      endpoint = sub.endpoint
      await sub.unsubscribe()
    }
  } catch {
    // The browser may already have removed it.
  }
  if (endpoint) {
    await send('/api/push/subscribe', 'DELETE', { endpoint }).catch(
      () => undefined,
    )
  }
}

export async function hasPushSubscription(): Promise<boolean> {
  if (!isPushSupported()) return false
  try {
    const registration = await navigator.serviceWorker.ready
    return Boolean(await registration.pushManager.getSubscription())
  } catch {
    return false
  }
}
