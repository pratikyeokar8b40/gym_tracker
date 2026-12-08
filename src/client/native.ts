/** The Android package id, shared with Capacitor and the OAuth deep link. */
export const APP_ID = 'com.pratikyeokar.gymtracker'

type CapacitorWindow = {
  Capacitor?: { isNativePlatform?: () => boolean }
}

export function isNative(): boolean {
  return Boolean(
    (window as CapacitorWindow).Capacitor?.isNativePlatform?.(),
  )
}

/**
 * Supabase sends the user back here after Google. The browser returns to the
 * callback page; the native shell returns through its own URL scheme.
 */
export function authRedirect(): string {
  return isNative()
    ? `${APP_ID}://auth/callback`
    : `${window.location.origin}/auth/callback`
}

/**
 * The deployed Worker, used only when a native build was made without
 * `VITE_API_ORIGIN`. Falling back here keeps a local APK on the real backend
 * instead of sending it to https://localhost, which answers nothing.
 */
const DEFAULT_API_ORIGIN = 'https://web-app.pratikyeokar8b40.workers.dev'

const configuredApiOrigin = String(import.meta.env.VITE_API_ORIGIN ?? '').trim()

/**
 * The packaged app has no same-origin API, so the Android build bakes in the
 * deployed Worker origin. The web build keeps relative URLs.
 */
export const API_ORIGIN = (
  configuredApiOrigin || (isNative() ? DEFAULT_API_ORIGIN : '')
).replace(/\/+$/, '')

if (isNative() && !configuredApiOrigin)
  console.warn(
    `[ironhouse] VITE_API_ORIGIN is unset; the app calls ${API_ORIGIN}.`,
  )

export function apiUrl(path: string): string {
  return API_ORIGIN && path.startsWith('/') ? `${API_ORIGIN}${path}` : path
}

/**
 * Google refuses its consent screen inside embedded webviews, so on the phone
 * the page is handed to the system browser. Capacitor opens every non-app URL
 * externally, which keeps the WebView on the app while Chrome finishes OAuth.
 * The user comes back through the `appUrlOpen` deep link.
 */
export function openExternal(url: string) {
  if (!isNative()) {
    window.location.assign(url)
    return
  }
  const link = document.createElement('a')
  link.href = url
  link.rel = 'noopener noreferrer'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
}
