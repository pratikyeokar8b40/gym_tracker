import {
  createClient,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js'
import { APP_ID, authRedirect, isNative } from './native'

const env = import.meta.env

const url = String(
  env.VITE_SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL ?? '',
).trim()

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
      detectSessionInUrl: !isNative(),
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
export async function authHeaders(): Promise<Record<string, string>> {
  const auth = supabase()
  if (!auth) return {}
  const { data } = await auth.auth.getSession()
  const token = data.session?.access_token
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

/**
 * Returns the session for a callback URL. The web client already exchanges the
 * code while it initializes, so this waits for that session; the native shell
 * holds the code from the deep link and exchanges it here.
 */
export async function completeSignIn(href: string): Promise<Session> {
  const auth = supabase()
  if (!auth) throw new Error('Supabase is not configured for this build.')
  const { code, error } = readAuthParams(href)
  if (error) throw new Error(error.replace(/\+/g, ' '))
  if (code && isNative()) {
    const exchanged = await auth.auth.exchangeCodeForSession(code)
    if (exchanged.error) throw exchanged.error
    if (exchanged.data.session) return exchanged.data.session
  }
  const tries = isNative() ? 8 : 24
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const { data } = await auth.auth.getSession()
    if (data.session) return data.session
    await new Promise((resolve) => window.setTimeout(resolve, 250))
  }
  throw new Error('The sign-in link has expired. Please try again.')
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
 * Handles a cold start or resume through `com.pratikyeokar.gymtracker://`.
 * Returns a cleanup for the listener.
 */
export async function startNativeAuth(
  onSignedIn: () => void,
): Promise<() => void> {
  if (!isNative()) return () => undefined
  const { App } = await import('@capacitor/app')
  const handle = async (href: string) => {
    if (!href.startsWith(`${APP_ID}://`)) return
    try {
      const session = await completeSignIn(href)
      await syncProfile(session).catch(() => undefined)
      onSignedIn()
    } catch {
      // The login page lets the user retry; no session was created.
    }
  }
  const listener = await App.addListener('appUrlOpen', (event) => {
    void handle(event.url)
  })
  const launch = await App.getLaunchUrl()
  if (launch?.url) void handle(launch.url)
  return () => {
    void listener.remove()
  }
}
