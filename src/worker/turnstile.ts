/**
 * Cloudflare Turnstile verification (free tier, server-side).
 *
 * Wire-up: set the `TURNSTILE_SECRET_KEY` Worker secret and send the widget
 * token from the client (header `x-turnstile-token`, or a `cf-turnstile-response`
 * form field). When the secret is unset — local dev, previews, and any
 * deployment that has not opted in — verification is skipped gracefully so
 * nothing breaks. When the secret IS set, verification fails closed:
 * a missing/invalid token or an unreachable siteverify endpoint is rejected.
 *
 * No route currently requires a token: every mutating endpoint already
 * requires a verified Supabase/Freebuff session, and there is no anonymous
 * mutating endpoint to protect. Call `verifyTurnstileRequest()` from a
 * public route (e.g. a future anonymous signup/feedback endpoint, or to
 * rate-limit a public search) when one is added.
 */

export type TurnstileResult = {
  ok: boolean
  /** True when no secret is configured and the check was intentionally skipped. */
  skipped: boolean
  reason: string
  errors?: string[]
  challengeTs?: string
  hostname?: string
  action?: string
  cdata?: string
}

export type TurnstileOptions = {
  /** Client IP forwarded to siteverify (optional). */
  remoteip?: string
  /** When set, the challenge action must match this value. */
  expectedAction?: string
  /** When set, the challenge hostname must match this value. */
  expectedHostname?: string
  timeoutMs?: number
  /** Injectable for tests; defaults to global fetch. */
  fetchImpl?: typeof fetch
}

type SiteverifyResponse = {
  success?: boolean
  'error-codes'?: string[]
  challenge_ts?: string
  hostname?: string
  action?: string
  cdata?: string
}

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const DEFAULT_TIMEOUT_MS = 5000

function skippedResult(reason: string): TurnstileResult {
  return { ok: true, skipped: true, reason }
}

/**
 * Verify one Turnstile token against Cloudflare.
 * Never throws: network/timeout failures return `{ ok: false }` when a
 * secret is configured (fail closed), and `{ ok: true, skipped: true }`
 * when it is not (local dev / not opted in).
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  secretKey: string | undefined,
  options: TurnstileOptions = {},
): Promise<TurnstileResult> {
  const secret = secretKey?.trim()
  if (!secret) return skippedResult('TURNSTILE_SECRET_KEY not configured — verification skipped (local dev)')
  const clean = token?.trim()
  if (!clean) {
    return { ok: false, skipped: false, reason: 'Missing Turnstile token.', errors: ['missing-token'] }
  }

  const doFetch = options.fetchImpl ?? fetch
  const form = new FormData()
  form.set('secret', secret)
  form.set('response', clean)
  if (options.remoteip) form.set('remoteip', options.remoteip)

  let body: SiteverifyResponse
  try {
    const response = await doFetch(SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    })
    if (!response.ok) {
      return {
        ok: false,
        skipped: false,
        reason: `Turnstile siteverify answered HTTP ${response.status}.`,
        errors: ['siteverify-http-error'],
      }
    }
    body = (await response.json()) as SiteverifyResponse
  } catch {
    return {
      ok: false,
      skipped: false,
      reason: 'Turnstile siteverify was unreachable — failing closed.',
      errors: ['siteverify-unreachable'],
    }
  }

  if (!body.success) {
    return {
      ok: false,
      skipped: false,
      reason: 'Turnstile rejected the token.',
      errors: Array.isArray(body['error-codes']) ? body['error-codes'] : ['invalid-token'],
    }
  }
  if (options.expectedAction && body.action !== options.expectedAction) {
    return {
      ok: false,
      skipped: false,
      reason: 'Turnstile action mismatch.',
      errors: ['action-mismatch'],
      action: body.action,
    }
  }
  if (options.expectedHostname && body.hostname !== options.expectedHostname) {
    return {
      ok: false,
      skipped: false,
      reason: 'Turnstile hostname mismatch.',
      errors: ['hostname-mismatch'],
      hostname: body.hostname,
    }
  }
  return {
    ok: true,
    skipped: false,
    reason: 'Turnstile token verified.',
    challengeTs: body.challenge_ts,
    hostname: body.hostname,
    action: body.action,
    cdata: body.cdata,
  }
}

/**
 * Verify the Turnstile token carried by a request: the
 * `x-turnstile-token` header first, then the widget's
 * `cf-turnstile-response` field (header or form value supplied by the caller).
 * Returns a 403-ready result for handlers that want to gate a public route.
 */
export async function verifyTurnstileRequest(
  request: Request,
  secretKey: string | undefined,
  options: TurnstileOptions = {},
): Promise<TurnstileResult> {
  const secret = secretKey?.trim()
  if (!secret) return skippedResult('TURNSTILE_SECRET_KEY not configured — verification skipped (local dev)')
  const token =
    request.headers.get('x-turnstile-token') ??
    request.headers.get('cf-turnstile-response')
  const remoteip =
    options.remoteip ??
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    undefined
  return verifyTurnstileToken(token, secret, { ...options, remoteip })
}
