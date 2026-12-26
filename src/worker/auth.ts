import { createFreebuffAuth } from '@freebuff/auth'
import type { FreebuffAuth, FreebuffUser } from '@freebuff/auth'
import { projectUrl } from '../shared/env'

type EdgeRateLimiter = {
  limit(input: { key: string }): Promise<{ success: boolean }>
}

type LimiterNamespace = {
  idFromName(name: string): DurableObjectId
  get(id: DurableObjectId): {
    fetch(input: string, init?: RequestInit): Promise<Response>
  }
}

export type Env = {
  ASSETS: Fetcher
  /** Cloudflare Rate Limiting bindings; optional in local dev. */
  RATE_LIMITER_PUBLIC?: EdgeRateLimiter
  RATE_LIMITER_SEARCH?: EdgeRateLimiter
  RATE_LIMITER_WRITE?: EdgeRateLimiter
  /** Shared per-key counter, exact across isolates and locations. */
  IP_LIMITER?: LimiterNamespace
  DB?: D1Database
  FREEBUFF_CLIENT_ID?: string
  FREEBUFF_ISSUER?: string
  APP_ORIGIN?: string
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  USDA_API_KEY?: string
  GEMINI_API_KEY?: string
  TURNSTILE_SECRET_KEY?: string
  /** Shared secret the eSSL biometric device sends with IN/OUT punches. */
  ESSL_WEBHOOK_SECRET?: string
  MIN_ANDROID_BUILD?: string
  APK_DOWNLOAD_URL?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
  /** Firebase service-account JSON for native Android push. */
  FCM_SERVICE_ACCOUNT?: string
  /** Brevo (300/day free) or Resend REST API key and verified sender identity. */
  BREVO_API_KEY?: string
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

export function isLocalPreview(request: Request, env: Env): boolean {
  return (
    !env.FREEBUFF_CLIENT_ID &&
    !env.APP_ORIGIN &&
    LOOPBACK.has(new URL(request.url).hostname)
  )
}

let cached: { key: string; auth: FreebuffAuth } | undefined

export function getAuth(env: Env): FreebuffAuth | null {
  if (!env.FREEBUFF_CLIENT_ID || !env.APP_ORIGIN) return null
  // The canonical origin comes from Sites, never from a request Host header.
  const origin = new URL(env.APP_ORIGIN)
  const key = JSON.stringify([
    env.FREEBUFF_CLIENT_ID,
    env.FREEBUFF_ISSUER,
    env.APP_ORIGIN,
  ])
  if (cached?.key !== key) {
    cached = {
      key,
      auth: createFreebuffAuth({
        clientId: env.FREEBUFF_CLIENT_ID,
        issuer: env.FREEBUFF_ISSUER || undefined,
        baseUrl: env.APP_ORIGIN,
        allowInsecureLocalhost:
          origin.protocol === 'http:' && LOOPBACK.has(origin.hostname),
      }),
    }
  }
  return cached.auth
}

/** A request carrying a Supabase access token (the mobile and web sign-in). */
export function isSupabaseBearer(request: Request): boolean {
  const header = request.headers.get('Authorization')
  return Boolean(header && header.startsWith('Bearer '))
}

/**
 * Capacitor serves the packaged app from https://localhost, so its mutations
 * arrive with that Origin. Only bearer requests are allowed from there.
 */
export function isNativeAppOrigin(origin: string | null): boolean {
  if (!origin) return false
  try {
    const url = new URL(origin)
    return (
      (url.protocol === 'capacitor:' ||
        url.protocol === 'https:' ||
        url.protocol === 'http:') &&
      url.hostname === 'localhost'
    )
  } catch {
    return false
  }
}

const PRODUCTION_ORIGINS = new Set([
  'https://gym-tracker-zeta-blond-19.vercel.app',
  'https://web-app.pratikyeokar8b40.workers.dev',
])

export function isAllowedCorsOrigin(origin: string | null, env: Env): boolean {
  if (!origin) return false
  if (isNativeAppOrigin(origin)) return true
  if (PRODUCTION_ORIGINS.has(origin)) return true
  if (env.APP_ORIGIN) {
    try {
      return new URL(env.APP_ORIGIN).origin === origin
    } catch {
      return false
    }
  }
  return false
}

/** Which sign-in the client should offer, and how the server reads it. */
export function sessionMode(
  request: Request,
  env: Env,
): 'local' | 'supabase' | 'freebuff' | 'setup' {
  if (isLocalPreview(request, env)) return 'local'
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) return 'supabase'
  if (env.FREEBUFF_CLIENT_ID && env.APP_ORIGIN) return 'freebuff'
  return 'setup'
}

type SupabaseUserBody = {
  id?: string
  email?: string
  /** Set only after the address is proven; null/absent means unverified. */
  email_confirmed_at?: string | null
  confirmed_at?: string | null
  user_metadata?: { full_name?: string; name?: string }
}

/**
 * The signed-in account. `emailVerified` is the provider's own statement that
 * the address is confirmed, so it is the only thing that may unlock a member
 * row pre-created with that email.
 */
export type AppUser = FreebuffUser & { emailVerified?: boolean }

/**
 * Verified tokens are remembered for a few minutes. A signed-in page makes
 * several API calls in a row (session, me, page data) and each one would
 * otherwise pay a Cloudflare-to-Supabase round trip (~0.5s) just to prove the
 * same token again. Revocation is therefore seen within this window.
 */
const VERIFY_TTL_MS = 5 * 60 * 1000
const VERIFY_MAX = 500
const verified = new Map<string, { user: AppUser; until: number }>()

function tokenExpiryMs(token: string): number | null {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const pad = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(atob(pad)) as { exp?: unknown }
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null
  } catch {
    return null
  }
}

/**
 * Verifies a Supabase access token with Supabase's own user endpoint. This
 * works without a service-role key and rejects revoked or expired tokens.
 */
async function supabaseUser(
  request: Request,
  env: Env,
): Promise<AppUser | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null
  const header = request.headers.get('Authorization')
  if (!header || !header.startsWith('Bearer ')) return null
  const token = header.slice(7).trim()
  if (!token) return null
  const now = Date.now()
  const cached = verified.get(token)
  if (cached) {
    if (cached.until > now) return cached.user
    verified.delete(token)
  }
  try {
    const response = await fetch(
      `${projectUrl(env.SUPABASE_URL)}/auth/v1/user`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: env.SUPABASE_ANON_KEY,
        },
        signal: AbortSignal.timeout(5000),
      },
    )
    if (!response.ok) return null
    const body = (await response.json()) as SupabaseUserBody
    if (!body.id) return null
    const meta = body.user_metadata ?? {}
    const name = meta.full_name ?? meta.name
    const confirmed = Boolean(body.email_confirmed_at || body.confirmed_at)
    const user: AppUser = {
      sub: body.id,
      ...(body.email ? { email: body.email } : {}),
      ...(name ? { name } : {}),
      ...(confirmed ? { emailVerified: true } : {}),
    }
    const expMs = tokenExpiryMs(token)
    const until =
      expMs !== null ? Math.min(now + VERIFY_TTL_MS, expMs) : now + VERIFY_TTL_MS
    if (until > now) {
      if (verified.size >= VERIFY_MAX) {
        const oldest = verified.keys().next().value
        if (oldest) verified.delete(oldest)
      }
      verified.set(token, { user, until })
    }
    return user
  } catch {
    return null
  }
}

export async function currentUser(
  request: Request,
  env: Env,
): Promise<AppUser | null> {
  const auth = getAuth(env)
  if (auth) {
    try {
      const user = await auth.getUser(request)
      if (user) return user as AppUser
    } catch {
      // A gym Supabase token is not a Freebuff token; it is not an error, so
      // fall through to the Supabase check instead of failing the request.
    }
  }
  const supabase = await supabaseUser(request, env)
  if (supabase) return supabase
  // A single preview identity keeps first run usable without provisioning.
  // This fallback never applies on a hosted origin or to incomplete auth config.
  return isLocalPreview(request, env)
    ? { sub: 'local-preview', name: 'Local preview' }
    : null
}

/**
 * Why the Supabase check refused a token. Shown on the sign-in screen so a
 * misconfigured key or an expired token is visible instead of a silent 401.
 * It never returns the token, the key or the project URL.
 */
export async function explainAuth(
  request: Request,
  env: Env,
): Promise<string> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY)
    return 'The server has no SUPABASE_URL / SUPABASE_ANON_KEY configured.'
  const header = request.headers.get('Authorization')
  if (!header || !header.startsWith('Bearer '))
    return 'No bearer token reached the server.'
  const token = header.slice(7).trim()
  if (!token) return 'The bearer token was empty.'
  try {
    const response = await fetch(
      `${projectUrl(env.SUPABASE_URL)}/auth/v1/user`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: env.SUPABASE_ANON_KEY,
        },
        signal: AbortSignal.timeout(5000),
      },
    )
    if (response.ok)
      return 'Supabase accepted the token but returned no account id.'
    const body = await response.text().catch(() => '')
    return `Supabase answered ${response.status}${
      body ? `: ${body.replace(/\s+/g, ' ').slice(0, 140)}` : ''
    }`
  } catch (error) {
    return `The Supabase check failed: ${
      error instanceof Error ? error.message : 'network error'
    }`
  }
}

export function appOrigin(request: Request, env: Env): string | null {
  return (
    env.APP_ORIGIN ||
    (isLocalPreview(request, env) ? new URL(request.url).origin : null)
  )
}
