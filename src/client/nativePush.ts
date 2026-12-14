// Native Android push. The Capacitor WebView has no Web Push, so the app asks
// the push plugin for a Firebase (FCM) token and stores it on the Worker.
import { navigate, send } from './core'
import { isNative } from './native'

type PushPlugin =
  typeof import('@capacitor/push-notifications')['PushNotifications']

const STORE_KEY = 'ironhouse:native-push'

let plugin: PushPlugin | null = null
let listenersReady = false

async function load(): Promise<PushPlugin> {
  if (!plugin)
    plugin = (await import('@capacitor/push-notifications')).PushNotifications
  return plugin
}

async function wireListeners(P: PushPlugin): Promise<void> {
  if (listenersReady) return
  listenersReady = true
  await P.addListener('pushNotificationActionPerformed', (action) => {
    const data = action.notification?.data as { url?: unknown } | undefined
    const url = typeof data?.url === 'string' ? data.url : '/me'
    // The Android WebView is a single page, so a route is a pushState.
    if (url.startsWith('/')) navigate(url)
  })
  await P.addListener('pushNotificationReceived', () => undefined)
}

/** True when this is the Android app and alerts were turned on here. */
export function hasNativePush(): boolean {
  if (!isNative()) return false
  try {
    return window.localStorage.getItem(STORE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Asks for the system permission, registers with FCM and saves the token.
 * `prompt = false` only proceeds when permission was already granted.
 */
export async function enableNativePush(prompt = true): Promise<boolean> {
  if (!isNative()) return false
  const P = await load()
  let status = await P.checkPermissions()
  if (status.receive !== 'granted' && prompt)
    status = await P.requestPermissions()
  if (status.receive !== 'granted')
    throw new Error('Notification permission was not granted.')

  const token = await new Promise<string>((resolve, reject) => {
    let done = false
    const finish = (error: string | null, value = '') => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      if (error) reject(new Error(error))
      else resolve(value)
    }
    const timer = window.setTimeout(
      () => finish('The phone did not return a push token. Check Google Play Services and your internet connection.'),
      20_000,
    )
    void (async () => {
      const handle = await P.addListener('registration', (event) => {
        finish(null, event.value)
        void handle.remove()
      })
      const failure = await P.addListener('registrationError', (event) => {
        finish(event.error || 'Push registration failed.')
        void failure.remove()
      })
      await P.register()
    })().catch((e: unknown) =>
      finish(e instanceof Error ? e.message : 'Push registration failed.'),
    )
  })

  await send('/api/push/native', 'POST', {
    token,
    platform: 'android',
    deviceLabel: 'Android app',
  })
  try {
    window.localStorage.setItem(STORE_KEY, '1')
  } catch {
    // Private storage still keeps the token on the server for this session.
  }
  await wireListeners(P)
  return true
}

/** Removes this member's token from the Worker. The FCM token stays on Google. */
export async function disableNativePush(): Promise<void> {
  if (!isNative()) return
  await send('/api/push/native', 'DELETE', {}).catch(() => undefined)
  try {
    window.localStorage.removeItem(STORE_KEY)
  } catch {
    // Nothing else to clear.
  }
}

/** Re-registers silently on app start when the member already allowed alerts. */
export async function refreshNativePush(): Promise<void> {
  if (!isNative() || !hasNativePush()) return
  try {
    await enableNativePush(false)
  } catch {
    // Permission may have been revoked in the phone settings.
  }
}

/** Plain sentence for the settings card. */
export function nativePushError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/permission/i.test(message))
    return 'Notifications are blocked for this app. Allow them in your phone settings, then try again.'
  if (/token|Play Services|registration/i.test(message))
    return 'This phone could not get a push token. Check that Google Play Services is installed and you are online, then try again.'
  return 'Could not turn on notifications on this phone. Please try again.'
}
