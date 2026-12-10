import {
  createClient,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js'
import { APP_ID, authRedirect, isNative } from './native'
import { projectUrl } from '../shared/env'

const env = import.meta.env

const url = projectUrl(
  String(env.VITE_SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL ?? ''),
)

const key = String(
  env.VITE_SUPABASE_ANON_KEY ??
    env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    '',
).trim()

/** Whether this build has the public Supabase project settings. */
export const supabaseConfigured = Boolean(url && key)

let client: SupabaseClient | null = null

/**
 * One shared client: it keeps the session in local storage, refreshes the
 * access token and (on the web) finishes the OAuth redirect automatically.
 */
export function supabase(): SupabaseClient | null {
  if (!supabaseConfigured) return null
  client ??= createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // The callback page exchanges the code itself, so the real Supabase
      // error can be shown instead of a silent background attempt.
      detectSessionInUrl: false,
      flowType: 'pkce',
      storageKey: 'ironhouse-auth',
    },
  })
  return client
}

/**
 * The app's D1 API accepts a Supabase access token, so every request carries
 * the current one. Reading the session is local until the token needs a refresh.
 */
let pendingRefresh: Promise<string | null> | null = null

/**
 * Forces a single serialized Supabase session refresh so reopening an expired
 * browser or mobile session does not stampede concurrent refresh token calls.
 */
export async function forceRefreshSession(): Promise<string | null> {
  const auth = supabase()
  if (!auth) return null
  if (pendingRefresh) return pendingRefresh
  pendingRefresh = auth.auth
    .refreshSession()
    .then(({ data }) => data.session?.access_token ?? null)
    .catch(() => null)
    .finally(() => {
      pendingRefresh = null
    })
  return pendingRefresh
}

/**
 * The app's D1 API accepts a Supabase access token, so every request carries
 * the current one. Expired or near-expiry cached tokens are refreshed first.
 */
export async function authHeaders(): Promise<Record<string, string>> {
  const auth = supabase()
  if (!auth) return {}
  const { data } = await auth.auth.getSession()
  const session = data.session
  if (!session) return {}
  const expiresAtMs = (session.expires_at ?? 0) * 1000
  if (expiresAtMs > 0 && expiresAtMs <= Date.now() + 60_000) {
    const refreshed = await forceRefreshSession()
    const token = refreshed ?? session.access_token
    return token ? { Authorization: `Bearer ${token}` } : {}
  }
  const token = session.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function signInWithGoogle(): Promise<string> {
  const auth = supabase()
  if (!auth) throw new Error('Supabase is not configured for this build.')
  const { data, error } = await auth.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: authRedirect(),
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error) throw error
  if (!data.url) throw new Error('Google sign-in did not return a link.')
  return data.url
}

type Params = { code?: string; error?: string }

/** Reads the PKCE code or the provider error from either callback form. */
export function readAuthParams(href: string): Params {
  try {
    const parsed = new URL(href)
    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''))
    const code = parsed.searchParams.get('code') ?? hash.get('code') ?? undefined
    const error =
      parsed.searchParams.get('error_description') ??
      hash.get('error_description') ??
      parsed.searchParams.get('error') ??
      hash.get('error') ??
      undefined
    return { ...(code ? { code } : {}), ...(error ? { error } : {}) }
  } catch {
    return {}
  }
}

/**
 * Mirrors the signed-in account into the public `profiles` table on first
 * login (and refreshes the name/avatar on later logins). The role is never
 * written by the browser: the database default and RLS decide it.
 */
export async function syncProfile(session: Session): Promise<void> {
  const auth = supabase()
  if (!auth) return
  const user = session.user
  const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>
  const { error } = await auth.from('profiles').upsert(
    {
      id: user.id,
      email: user.email ?? null,
      full_name: meta.full_name ?? meta.name ?? null,
      avatar_url: meta.avatar_url ?? meta.picture ?? null,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  )
  if (error) throw new Error(error.message)
}

/** One checkpoint of the callback, shown on the screen while it runs. */
export type AuthStep = {
  id: string
  label: string
  status: 'ok' | 'working' | 'failed'
  detail?: string
}

/** A failed sign-in, carrying every step that ran so the screen can show them. */
export class SignInError extends Error {
  steps: AuthStep[]
  constructor(message: string, steps: AuthStep[]) {
    super(message)
    this.name = 'SignInError'
    this.steps = steps
  }
}

/** Enough of a value to recognise it without printing the whole secret. */
function mask(value: string): string {
  return value.length <= 12
    ? `${value.slice(0, 4)}…`
    : `${value.slice(0, 6)}…${value.slice(-4)}`
}

/** The message, code and HTTP status Supabase gave for a failed call. */
function describe(error: {
  message?: string
  code?: string
  status?: number
}): string {
  const parts = [error.message || 'Supabase reported an error.']
  if (error.code) parts.push(`code ${error.code}`)
  if (error.status) parts.push(`HTTP ${error.status}`)
  return parts.join(' · ')
}

/**
 * Finishes a callback URL and reports each step as it runs. The page shows
 * those steps, so a failure names the stage and the underlying error instead
 * of ending on a spinner with no explanation.
 */
export async function completeSignIn(
  href: string,
  steps: AuthStep[] = [],
  report?: (steps: AuthStep[]) => void,
): Promise<Session> {
  const push = (step: AuthStep) => {
    steps.push(step)
    report?.(steps.map((item) => ({ ...item })))
  }

  const auth = supabase()
  if (!auth) {
    push({
      id: 'settings',
      label: 'Supabase settings',
      status: 'failed',
      detail:
        'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are missing from this build.',
    })
    throw new SignInError('Supabase is not configured for this build.', steps)
  }
  push({ id: 'settings', label: 'Supabase settings', status: 'ok', detail: url })

  let parsed: URL | null = null
  try {
    parsed = new URL(href)
  } catch {
    parsed = null
  }
  const hash = new URLSearchParams(parsed?.hash.replace(/^#/, '') ?? '')
  const hashToken = hash.get('access_token')
  const { code, error } = readAuthParams(href)
  const where = [
    parsed ? `${parsed.origin}${parsed.pathname}` : 'unreadable URL',
    code ? `code ${mask(code)}` : 'no code',
    hashToken ? 'token in fragment' : '',
    error ? `provider error: ${error}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  push({
    id: 'callback',
    label: 'Callback URL',
    status: error ? 'failed' : 'ok',
    detail: where,
  })
  if (error) throw new SignInError(error.replace(/\+/g, ' '), steps)

  let session: Session | null = null
  let failure = ''

  if (code) {
    const { data, error: exchangeError } =
      await auth.auth.exchangeCodeForSession(code)
    if (!exchangeError && data.session) {
      session = data.session
      push({
        id: 'exchange',
        label: 'Token exchange',
        status: 'ok',
        detail: data.session.user.email ?? data.session.user.id,
      })
    } else {
      failure = exchangeError
        ? describe(exchangeError)
        : 'Supabase returned no session for this code.'
      push({
        id: 'exchange',
        label: 'Token exchange',
        status: 'failed',
        detail: failure,
      })
    }
  } else if (hashToken) {
    const { data, error: setError } = await auth.auth.setSession({
      access_token: hashToken,
      refresh_token: hash.get('refresh_token') ?? '',
    })
    if (!setError && data.session) {
      session = data.session
      push({
        id: 'exchange',
        label: 'Session from link',
        status: 'ok',
        detail: data.session.user.email ?? data.session.user.id,
      })
    } else {
      failure = setError
        ? describe(setError)
        : 'The link carried a token but no session was created.'
      push({
        id: 'exchange',
        label: 'Session from link',
        status: 'failed',
        detail: failure,
      })
    }
  } else {
    const { data } = await auth.auth.getSession()
    if (data.session) {
      session = data.session
      push({
        id: 'exchange',
        label: 'Stored session',
        status: 'ok',
        detail: data.session.user.email ?? data.session.user.id,
      })
    } else {
      failure = 'The URL has no auth code, so there was nothing to exchange.'
      push({
        id: 'exchange',
        label: 'Token exchange',
        status: 'failed',
        detail: failure,
      })
    }
  }

  // A second visit to the callback URL has no usable code, but the session
  // from the first visit may still be on this device.
  if (!session) {
    const { data } = await auth.auth.getSession()
    if (data.session) {
      session = data.session
      push({
        id: 'stored',
        label: 'Stored session',
        status: 'ok',
        detail: data.session.user.email ?? data.session.user.id,
      })
    }
  }
  if (!session)
    throw new SignInError(
      failure || 'No Supabase session was created for this link.',
      steps,
    )

  push({
    id: 'session',
    label: 'Session',
    status: 'ok',
    detail: session.expires_at
      ? `expires ${new Date(session.expires_at * 1000).toISOString()}`
      : 'access token stored',
  })
  return session
}

export async function signOutNow(): Promise<void> {
  await supabase()?.auth.signOut()
}

/** Re-runs the app session load whenever Supabase signs in, refreshes or out. */
export function watchAuth(onChange: () => void): () => void {
  const auth = supabase()
  if (!auth) return () => undefined
  const { data } = auth.auth.onAuthStateChange(() => {
    // Deferred: a Supabase callback must not await another Supabase call.
    window.setTimeout(onChange, 0)
  })
  return () => data.subscription.unsubscribe()
}

/**
 * Handles a cold start or resume through `com.pratikyeokar.gymtracker://`, and
 * refreshes active sessions whenever the mobile app returns to the foreground.
 * Returns a cleanup for all listeners.
 */
function isAllowedNativeCallback(href: string): boolean {
  try {
    const url = new URL(href)
    if (url.protocol !== `${APP_ID}:`) return false
    if (url.hostname !== 'auth') return false
    return url.pathname === '/callback' || url.pathname === '' || url.pathname === '/'
  } catch {
    return false
  }
}

export async function startNativeAuth(
  onSignedIn: (source: 'oauth' | 'resume') => void,
): Promise<() => void> {
  if (!isNative()) return () => undefined
  const { App } = await import('@capacitor/app')
  const handle = async (href: string) => {
    if (!isAllowedNativeCallback(href)) return
    try {
      const session = await completeSignIn(href)
      await syncProfile(session).catch(() => undefined)
      onSignedIn('oauth')
    } catch {
      // The login page lets the user retry; no session was created.
    }
  }
  const urlListener = await App.addListener('appUrlOpen', (event) => {
    void handle(event.url)
  })
  const stateListener = await App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) return
    void forceRefreshSession().finally(() => onSignedIn('resume'))
  })
  const launch = await App.getLaunchUrl()
  if (launch?.url) void handle(launch.url)
  return () => {
    void urlListener.remove()
    void stateListener.remove()
  }
}
