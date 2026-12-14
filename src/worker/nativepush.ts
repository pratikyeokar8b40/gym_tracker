// Native Android push through Firebase Cloud Messaging (free tier). The
// Capacitor WebView has no Web Push, so the app registers an FCM token and the
// Worker sends through FCM HTTP v1 with a service-account key.
import type { Env } from './auth'
import type { PushPayload, PushResult } from './notify'

type ServiceAccount = {
  project_id: string
  client_email: string
  private_key: string
}

type NativeRow = { id: string; token: string }

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'

function serviceAccount(env: Env): ServiceAccount | null {
  const raw = env.FCM_SERVICE_ACCOUNT?.trim()
  if (!raw) return null
  try {
    const json = JSON.parse(raw) as Partial<ServiceAccount>
    if (!json.project_id || !json.client_email || !json.private_key)
      return null
    return {
      project_id: json.project_id,
      client_email: json.client_email,
      private_key: json.private_key,
    }
  } catch {
    return null
  }
}

function base64Url(input: Uint8Array | string): string {
  const bytes =
    typeof input === 'string' ? new TextEncoder().encode(input) : input
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function pemToBytes(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '')
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

let cachedAccess: { token: string; until: number; key: string } | null = null

/** Signs a JWT, swaps it for an OAuth access token, and caches it. */
async function accessToken(sa: ServiceAccount): Promise<string | null> {
  const now = Date.now()
  const cacheKey = `${sa.project_id}:${sa.client_email}`
  if (
    cachedAccess &&
    cachedAccess.key === cacheKey &&
    cachedAccess.until > now + 60_000
  )
    return cachedAccess.token
  try {
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const claims = base64Url(
      JSON.stringify({
        iss: sa.client_email,
        scope: SCOPE,
        aud: TOKEN_URL,
        iat: Math.floor(now / 1000),
        exp: Math.floor(now / 1000) + 3600,
      }),
    )
    const signingInput = `${header}.${claims}`
    const key = await crypto.subtle.importKey(
      'pkcs8',
      pemToBytes(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    )
    const signature = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(signingInput),
    )
    const assertion = `${signingInput}.${base64Url(new Uint8Array(signature))}`
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(assertion)}`,
    })
    if (!res.ok) {
      await res.body?.cancel()
      return null
    }
    const data = (await res.json()) as {
      access_token?: string
      expires_in?: number
    }
    if (!data.access_token) return null
    cachedAccess = {
      token: data.access_token,
      until: now + (data.expires_in ?? 3600) * 1000,
      key: cacheKey,
    }
    return data.access_token
  } catch {
    return null
  }
}

async function sendOne(
  sa: ServiceAccount,
  access: string,
  token: string,
  payload: PushPayload,
): Promise<'ok' | 'remove' | 'fail'> {
  try {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${access}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: payload.title, body: payload.body },
            data: { url: payload.url ?? '/me' },
            android: { priority: 'high' },
          },
        }),
      },
    )
    const text = await res.text().catch(() => '')
    if (res.ok) return 'ok'
    // A stale install or a cleared app data removes the token.
    if (res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(text))
      return 'remove'
    return 'fail'
  } catch {
    return 'fail'
  }
}

async function deliverNative(
  db: D1Database,
  sa: ServiceAccount,
  rows: NativeRow[],
  payload: PushPayload,
): Promise<PushResult> {
  const access = await accessToken(sa)
  if (!access) return { sent: 0, failed: rows.length, removed: 0, total: rows.length }
  let sent = 0
  let failed = 0
  let removed = 0
  for (const row of rows) {
    const outcome = await sendOne(sa, access, row.token, payload)
    if (outcome === 'ok') sent += 1
    else if (outcome === 'remove') {
      await db
        .prepare('DELETE FROM native_push_tokens WHERE id = ?')
        .bind(row.id)
        .run()
        .catch(() => undefined)
      removed += 1
    } else failed += 1
  }
  return { sent, failed, removed, total: rows.length }
}

async function rowsFor(
  db: D1Database,
  where: string,
  value: string,
): Promise<NativeRow[]> {
  try {
    const rows = await db
      .prepare(`SELECT id, token FROM native_push_tokens WHERE ${where}`)
      .bind(value)
      .all<NativeRow>()
    return rows.results
  } catch {
    return []
  }
}

export async function nativeToRole(
  db: D1Database,
  env: Env,
  role: 'member' | 'admin',
  payload: PushPayload,
): Promise<PushResult> {
  const sa = serviceAccount(env)
  const empty = { sent: 0, failed: 0, removed: 0, total: 0 }
  if (!sa) return empty
  return deliverNative(db, sa, await rowsFor(db, 'role = ?', role), payload)
}

export async function nativeToMember(
  db: D1Database,
  env: Env,
  memberId: string,
  payload: PushPayload,
): Promise<PushResult> {
  const sa = serviceAccount(env)
  const empty = { sent: 0, failed: 0, removed: 0, total: 0 }
  if (!sa) return empty
  return deliverNative(
    db,
    sa,
    await rowsFor(db, 'member_id = ?', memberId),
    payload,
  )
}

export async function nativeToAll(
  db: D1Database,
  env: Env,
  payload: PushPayload,
): Promise<PushResult> {
  const sa = serviceAccount(env)
  const empty = { sent: 0, failed: 0, removed: 0, total: 0 }
  if (!sa) return empty
  try {
    const rows = await db
      .prepare('SELECT id, token FROM native_push_tokens')
      .all<NativeRow>()
    return deliverNative(db, sa, rows.results, payload)
  } catch {
    return empty
  }
}

export async function saveNativeToken(
  db: D1Database,
  memberId: string,
  role: 'member' | 'admin',
  token: string,
  platform: string,
  deviceLabel: string,
): Promise<void> {
  const now = Date.now()
  await db
    .prepare(
      `INSERT INTO native_push_tokens
         (id, member_id, role, platform, token, device_label, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(token) DO UPDATE SET
         member_id = excluded.member_id,
         role = excluded.role,
         platform = excluded.platform,
         device_label = excluded.device_label,
         updated_at = excluded.updated_at`,
    )
    .bind(
      crypto.randomUUID(),
      memberId,
      role,
      platform,
      token,
      deviceLabel,
      now,
      now,
    )
    .run()
}

export async function deleteNativeToken(
  db: D1Database,
  memberId: string,
  token?: string,
): Promise<void> {
  if (token)
    await db
      .prepare('DELETE FROM native_push_tokens WHERE token = ? AND member_id = ?')
      .bind(token, memberId)
      .run()
  else
    await db
      .prepare('DELETE FROM native_push_tokens WHERE member_id = ?')
      .bind(memberId)
      .run()
}
