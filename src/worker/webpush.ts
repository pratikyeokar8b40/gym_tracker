// Web Push helpers: VAPID (RFC 8292) signing and aes128gcm (RFC 8291/8188)
// payload encryption. Web Crypto only, no dependencies.

export type Subscription = {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export type Vapid = {
  publicKey: string
  privateKey: string
  subject: string
}

const enc = new TextEncoder()

export function toB64u(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromB64u(s: string): Uint8Array {
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  )
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    out.set(p, i)
    i += p.length
  }
  return out
}

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  bytes: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, [
    'deriveBits',
  ])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      key,
      bytes * 8,
    ),
  )
}

export async function signVapidJwt(
  claims: { aud: string; exp: number; sub: string },
  vapid: Vapid,
): Promise<string> {
  const pub = fromB64u(vapid.publicKey)
  if (pub.length !== 65 || pub[0] !== 4)
    throw new Error('VAPID public key must be a 65-byte uncompressed P-256 point')
  const key = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: toB64u(pub.slice(1, 33)),
      y: toB64u(pub.slice(33)),
      d: vapid.privateKey,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const unsigned = `${toB64u(
    enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  )}.${toB64u(enc.encode(JSON.stringify(claims)))}`
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    enc.encode(unsigned),
  )
  return `${unsigned}.${toB64u(new Uint8Array(sig))}`
}

export async function vapidAuthorization(
  endpoint: string,
  vapid: Vapid,
  now = Date.now(),
): Promise<string> {
  const exp = Math.floor(now / 1000) + 12 * 60 * 60
  const jwt = await signVapidJwt(
    { aud: new URL(endpoint).origin, exp, sub: vapid.subject },
    vapid,
  )
  return `vapid t=${jwt}, k=${vapid.publicKey}`
}

export async function encryptPayload(
  plaintext: Uint8Array,
  sub: Subscription,
): Promise<Uint8Array> {
  const uaPublic = fromB64u(sub.keys.p256dh)
  const authSecret = fromB64u(sub.keys.auth)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const as = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair
  const asPublic = new Uint8Array(
    (await crypto.subtle.exportKey('raw', as.publicKey)) as ArrayBuffer,
  )
  const uaKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', $public: uaKey },
      as.privateKey,
      256,
    ),
  )
  const ikm = await hkdf(
    authSecret,
    ecdhSecret,
    concat(enc.encode('WebPush: info\0'), uaPublic, asPublic),
    32,
  )
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, [
    'encrypt',
  ])
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    aes,
    concat(plaintext, new Uint8Array([2])),
  )
  const header = new Uint8Array(86)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = 65
  header.set(asPublic, 21)
  return concat(header, new Uint8Array(ciphertext))
}

const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /\.notify\.windows\.com$/,
  /\.push\.apple\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
]

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:') return false
    return PUSH_HOSTS.some((re) => re.test(url.hostname))
  } catch {
    return false
  }
}

export async function sendPush(
  sub: Subscription,
  payload: string | null,
  vapid: Vapid,
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: await vapidAuthorization(sub.endpoint, vapid),
    TTL: '86400',
  }
  let body: Uint8Array | null = null
  if (payload !== null) {
    body = await encryptPayload(enc.encode(payload), sub)
    headers['Content-Encoding'] = 'aes128gcm'
    headers['Content-Type'] = 'application/octet-stream'
  }
  return fetch(sub.endpoint, { method: 'POST', headers, body })
}