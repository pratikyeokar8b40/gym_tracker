import { expect, test } from 'bun:test'
import { currentUser, type Env } from '../src/worker/auth'

const env = {
  SUPABASE_URL: 'https://supabase.example.test',
  SUPABASE_ANON_KEY: 'anon-key',
} as Env

const request = (token: string) =>
  new Request('https://gym.example.test/api/session', {
    headers: { Authorization: `Bearer ${token}` },
  })

test('a Supabase token is verified once and reused for later calls', async () => {
  const original = globalThis.fetch
  let verifications = 0
  globalThis.fetch = (async () => {
    verifications += 1
    return new Response(JSON.stringify({ id: 'user-1', email: 'one@example.test' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }) as unknown as typeof fetch
  try {
    const first = await currentUser(request('token-reused'), env)
    const second = await currentUser(request('token-reused'), env)
    expect(first?.sub).toBe('user-1')
    expect(second?.sub).toBe('user-1')
    // Two API calls, one Cloudflare-to-Supabase round trip.
    expect(verifications).toBe(1)
  } finally {
    globalThis.fetch = original
  }
})

test('a rejected token is not cached', async () => {
  const original = globalThis.fetch
  let verifications = 0
  globalThis.fetch = (async () => {
    verifications += 1
    return new Response('{}', { status: 401 })
  }) as unknown as typeof fetch
  try {
    expect(await currentUser(request('token-rejected'), env)).toBeNull()
    expect(await currentUser(request('token-rejected'), env)).toBeNull()
    expect(verifications).toBe(2)
  } finally {
    globalThis.fetch = original
  }
})
