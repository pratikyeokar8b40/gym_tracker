/**
 * Live email sender via Resend REST API (pure fetch(), no SMTP sockets).
 * Secrets (`RESEND_API_KEY`, `EMAIL_FROM`) stay server-side only.
 */
import type { Env } from './auth'

const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email'
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/

/** Strip CR/LF control chars to prevent email header injection. */
const stripHeaderCtl = (value: string, max: number) =>
  value.replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ').trim().slice(0, max)

function parseSender(raw: string): { name: string; email: string } {
  const match = /^\s*([^<]+?)\s*<([^>]+)>\s*$/.exec(raw)
  if (match) {
    return {
      name: stripHeaderCtl(match[1]!.replace(/^["']|["']$/g, ''), 64) || 'IRONHOUSE',
      email: stripHeaderCtl(match[2]!, 160),
    }
  }
  return { name: 'IRONHOUSE', email: stripHeaderCtl(raw, 160) }
}

function unsubSecretFrom(env: Env): string {
  return (env.BREVO_API_KEY || env.RESEND_API_KEY || '').trim()
}

const toHex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

/** Constant-time string comparison to defeat HMAC timing side-channels. */
function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Generates an HMAC-SHA256 unsubscribe signature for a member ID. */
export async function signUnsubscribeToken(env: Env, memberId: string): Promise<string | null> {
  const secret = unsubSecretFrom(env)
  if (!secret || !memberId) return null
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`unsub:${memberId}`),
  )
  return toHex(sig)
}

/** Verifies an HMAC-SHA256 unsubscribe signature in constant time. */
export async function verifyUnsubscribeToken(
  env: Env,
  memberId: string,
  token: string,
): Promise<boolean> {
  if (!memberId || !/^[a-f0-9]{64}$/i.test(token)) return false
  const expected = await signUnsubscribeToken(env, memberId)
  if (!expected) return false
  return timingSafeEqualStr(expected.toLowerCase(), token.toLowerCase())
}

export type EmailMessage = {
  to: string
  subject: string
  html: string
  text: string
  optOut?: boolean | number
}

export type EmailSendResult =
  | { ok: true; skipped: false; id: string }
  | { ok: false; skipped: true; reason: 'missing_config' | 'invalid_email' | 'opted_out' }
  | { ok: false; skipped: false; error: string }

export const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

/**
 * Branded IRONHOUSE dark charcoal (#0B0B0C) + lime green (#9EF01A) HTML email wrapper.
 */
export function renderEmailTemplate(opts: {
  title: string
  bodyHtml: string
  ctaLabel?: string
  ctaUrl?: string
  unsubscribeUrl?: string
}): string {
  const safeTitle = escapeHtml(opts.title)
  const cta =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0 8px">
           <a href="${escapeHtml(opts.ctaUrl)}"
              style="display:inline-block;background:#9EF01A;color:#0B0B0C;font-weight:800;font-size:14px;text-decoration:none;padding:12px 20px;border-radius:999px">
             ${escapeHtml(opts.ctaLabel)}
           </a>
         </div>`
      : ''
  const unsub = opts.unsubscribeUrl
    ? `<p style="margin:12px 0 0;font-size:11px;color:#71717A">
         Don&apos;t want email updates? <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#A1A1AA;text-decoration:underline">Unsubscribe in 1 click</a>.
       </p>`
    : `<p style="margin:12px 0 0;font-size:11px;color:#71717A">
         Manage your email alerts anytime in IRONHOUSE Profile settings.
       </p>`

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#0B0B0C;color:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0B0B0C;padding:32px 16px">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#141416;border:1px solid #27272A;border-radius:16px;padding:28px">
            <tr>
              <td>
                <div style="font-size:12px;font-weight:800;letter-spacing:0.14em;color:#9EF01A;text-transform:uppercase;margin-bottom:10px">
                  IRONHOUSE
                </div>
                <h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;color:#FFFFFF">${safeTitle}</h1>
                <div style="font-size:15px;line-height:1.6;color:#D4D4D8">
                  ${opts.bodyHtml}
                </div>
                ${cta}
                <hr style="border:none;border-top:1px solid #27272A;margin:28px 0 14px" />
                <div style="font-size:11px;color:#71717A">
                  IRONHOUSE Gym · Automated member notification
                </div>
                ${unsub}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

/**
 * Sends a single email via Resend REST API.
 * Gracefully skips when secrets are missing, recipient opted out, or email is invalid.
 */
export async function sendEmail(env: Env, msg: EmailMessage): Promise<EmailSendResult> {
  if (msg.optOut === true || msg.optOut === 1) {
    return { ok: false, skipped: true, reason: 'opted_out' }
  }
  const to = (msg.to || '').trim().toLowerCase()
  if (!to || !EMAIL_RE.test(to)) {
    return { ok: false, skipped: true, reason: 'invalid_email' }
  }
  const brevoKey = env.BREVO_API_KEY?.trim()
  const resendKey = env.RESEND_API_KEY?.trim()
  const from = env.EMAIL_FROM?.trim()
  if ((!brevoKey && !resendKey) || !from) {
    console.warn('[email] BREVO_API_KEY/RESEND_API_KEY or EMAIL_FROM is not configured; skipping send.')
    return { ok: false, skipped: true, reason: 'missing_config' }
  }

  try {
    if (brevoKey) {
      const sender = parseSender(from)
      const res = await fetch(BREVO_ENDPOINT, {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: to }],
          subject: stripHeaderCtl(msg.subject, 140),
          htmlContent: msg.html,
          textContent: msg.text,
        }),
        signal: AbortSignal.timeout(12_000),
      })
      const payload = (await res.json().catch(() => null)) as {
        messageId?: string
        message?: string
      } | null
      if (!res.ok) {
        return {
          ok: false,
          skipped: false,
          error: payload?.message || `Brevo returned HTTP ${res.status}`,
        }
      }
      return { ok: true, skipped: false, id: payload?.messageId ?? 'sent' }
    }

    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey!}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: stripHeaderCtl(msg.subject, 140),
        html: msg.html,
        text: msg.text,
      }),
      signal: AbortSignal.timeout(12_000),
    })
    const payload = (await res.json().catch(() => null)) as {
      id?: string
      message?: string
      error?: string
    } | null
    if (!res.ok) {
      return {
        ok: false,
        skipped: false,
        error: payload?.message || payload?.error || `Resend returned HTTP ${res.status}`,
      }
    }
    return { ok: true, skipped: false, id: payload?.id ?? 'sent' }
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      error: err instanceof Error ? err.message : 'Email request failed.',
    }
  }
}

export type BatchEmailSummary = {
  sent: number
  skipped: number
  failed: number
}

/**
 * Sends emails in small sequential batches to respect Resend free-tier rate limits.
 */
export async function sendBatchEmails<T extends { email: string; email_opt_out?: number }>(
  env: Env,
  recipients: T[],
  build: (recipient: T) => Omit<EmailMessage, 'to' | 'optOut'>,
): Promise<BatchEmailSummary> {
  let sent = 0
  let skipped = 0
  let failed = 0

  for (const r of recipients) {
    const content = build(r)
    const outcome = await sendEmail(env, {
      to: r.email,
      optOut: r.email_opt_out,
      ...content,
    })
    if (outcome.ok) sent += 1
    else if (outcome.skipped) skipped += 1
    else failed += 1
  }

  return { sent, skipped, failed }
}

/**
 * Idempotent IRONHOUSE welcome email sent once per member.
 * Updates `members.welcome_sent_at` after successful delivery so nobody gets it twice.
 */
export async function sendWelcomeEmail(
  env: Env,
  db: D1Database,
  member: {
    id: string
    name: string
    email: string
    email_opt_out?: number
    welcome_sent_at?: number | null
  },
): Promise<EmailSendResult> {
  if (member.welcome_sent_at) {
    return { ok: false, skipped: true, reason: 'opted_out' }
  }
  const firstName = (member.name || 'Athlete').trim().split(/\s+/)[0] || 'Athlete'
  const appUrl = env.APP_ORIGIN?.trim() || 'https://web-app.pratikyeokar8b40.workers.dev'

  const result = await sendEmail(env, {
    to: member.email,
    optOut: member.email_opt_out,
    subject: 'Welcome to IRONHOUSE — Your Floor Is Ready ⚡',
    text: [
      `Welcome to IRONHOUSE, ${firstName}!`,
      '',
      "You're officially in. Here's what you can do right away:",
      '- Check live floor occupancy before heading to the gym',
      '- Browse 1,325+ exercises with form GIFs and log your sets',
      '- Log meals by text, voice, or photo across 7,500+ foods',
      '- Earn points for check-ins, sessions, and protein days',
      '',
      `Open IRONHOUSE: ${appUrl}`,
      '',
      'See you on the floor,',
      'Team IRONHOUSE',
    ].join('\n'),
    html: renderEmailTemplate({
      title: `Welcome to IRONHOUSE, ${firstName}.`,
      bodyHtml: [
        '<p style="margin:0 0 14px">You&apos;re officially in. Everything you need to train smarter and stay consistent is now live in one place:</p>',
        '<ul style="padding-left:18px;margin:0 0 16px;color:#E4E4E7">',
        '<li style="margin:8px 0"><strong>Check the Floor Before You Head Out:</strong> See live gym occupancy so you can time your session.</li>',
        '<li style="margin:8px 0"><strong>1,325+ Movements at Your Fingertips:</strong> Animated form GIFs, muscle targeting, and instant set logging.</li>',
        '<li style="margin:8px 0"><strong>Log Meals in Seconds:</strong> Type, speak, or snap a photo of your plate across 7,500+ foods.</li>',
        '<li style="margin:8px 0"><strong>Track Your Rank:</strong> Earn points for every check-in, logged workout, and protein-target day.</li>',
        '</ul>',
        '<p style="margin:0;color:#A1A1AA">See you on the floor,<br><strong style="color:#FFFFFF">Team IRONHOUSE</strong></p>',
      ].join(''),
      ctaLabel: 'Open IRONHOUSE',
      ctaUrl: appUrl,
    }),
  })

  if (result.ok) {
    await db
      .prepare('UPDATE members SET welcome_sent_at = ? WHERE id = ?')
      .bind(Date.now(), member.id)
      .run()
      .catch(() => undefined)
  }
  return result
}
