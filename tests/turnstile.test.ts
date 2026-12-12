import { describe, expect, test } from 'bun:test'
import { verifyTurnstileToken, verifyTurnstileRequest } from '../src/worker/turnstile'

const SECRET = 'test-secret-key-value-000000000000'

function fakeFetch(payload: unknown, ok = true, status = 200) {
  return (async () =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
      ...(ok ? {} : {}),
    })) as unknown as typeof fetch
}

describe('Turnstile helper (free bot protection, opt-in)', () => {
  test('skips gracefully when no secret is configured (local dev)', async () => {
    const result = await verifyTurnstileToken('any-token', undefined)
    expect(result.ok).toBe(true)
    expect(result.skipped).toBe(true)
  })

  test('rejects a missing token when a secret is configured', async () => {
    const result = await verifyTurnstileToken(null, SECRET, { fetchImpl: fakeFetch({ success: true }) })
    expect(result.ok).toBe(false)
    expect(result.skipped).toBe(false)
  })

  test('accepts a verified token and surfaces challenge metadata', async () => {
    const result = await verifyTurnstileToken('tok', SECRET, {
      fetchImpl: fakeFetch({ success: true, challenge_ts: '2026-12-12T00:00:00Z', hostname: 'gym.example.test', action: 'signup' }),
      expectedAction: 'signup',
      expectedHostname: 'gym.example.test',
    })
    expect(result.ok).toBe(true)
    expect(result.hostname).toBe('gym.example.test')
    expect(result.action).toBe('signup')
  })

  test('rejects invalid tokens and action mismatches', async () => {
    const invalid = await verifyTurnstileToken('tok', SECRET, {
      fetchImpl: fakeFetch({ success: false, 'error-codes': ['invalid-input-response'] }),
    })
    expect(invalid.ok).toBe(false)
    expect(invalid.errors).toContain('invalid-input-response')

    const mismatch = await verifyTurnstileToken('tok', SECRET, {
      fetchImpl: fakeFetch({ success: true, action: 'other' }),
      expectedAction: 'signup',
    })
    expect(mismatch.ok).toBe(false)
    expect(mismatch.errors).toContain('action-mismatch')
  })

  test('fails closed when siteverify is unreachable', async () => {
    const boom = (async () => { throw new Error('network down') }) as unknown as typeof fetch
    const result = await verifyTurnstileToken('tok', SECRET, { fetchImpl: boom })
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('siteverify-unreachable')
  })

  test('verifyTurnstileRequest reads the x-turnstile-token header', async () => {
    const request = new Request('https://gym.example.test/api/public/feedback', {
      method: 'POST',
      headers: { 'x-turnstile-token': 'tok-123' },
    })
    const skipped = await verifyTurnstileRequest(request, undefined)
    expect(skipped.skipped).toBe(true)

    const verified = await verifyTurnstileRequest(request, SECRET, {
      fetchImpl: fakeFetch({ success: true, hostname: 'gym.example.test' }),
    })
    expect(verified.ok).toBe(true)
  })
})
