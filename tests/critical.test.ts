/**
 * Critical boundaries: unauthenticated access, cross-origin rules (including
 * the packaged app's https://localhost origin), per-member isolation and input
 * validation. These are the checks that would let one member read or change
 * another member's data, or let a website drive the API with a stolen origin.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import { autoCheckoutGhostSessions, recomputeMemberRankings } from '../src/worker/autopilot'
import { sendEmail, signUnsubscribeToken } from '../src/worker/email'
import type { Env } from '../src/worker/auth'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'critical-db',
        compatibilityDate: '2026-11-11',
        manifest: {
          mainModule: 'index.js',
          modules: {
            'index.js': {
              type: 'esm',
              contents:
                'export default { fetch() { return new Response("test") } }',
            },
          },
        },
        env: { DB: { type: 'd1', name: 'gym-critical-test' } },
      },
    },
  ],
  port: 0,
})
let env: Env
beforeAll(async () => {
  const db = await runtime.getD1Database('DB')
  env = {
    DB: db as unknown as D1Database,
    APP_ORIGIN: 'https://gym.example.test',
    ASSETS: {
      fetch: async () => new Response('public page'),
    } as unknown as Fetcher,
  }
}, 20_000)
afterAll(() => runtime.dispose())

const app = createApp(async (request) => {
  const sub = request.headers.get('test-user')
  if (!sub) return null
  const email = request.headers.get('test-email')
  const verified = request.headers.get('test-verified') === '1'
  return { sub, ...(email ? { email } : {}), ...(verified ? { emailVerified: true } : {}) }
})

const call = (
  path: string,
  user?: string,
  method = 'GET',
  body?: unknown,
  origin = env.APP_ORIGIN!,
) =>
  app.request(
    `https://gym.example.test${path}`,
    {
      method,
      headers: {
        ...(user ? { 'test-user': user } : {}),
        Origin: origin,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  )
const json = async <T>(response: Response) => (await response.json()) as T

/** Same app, but the identity can carry an email and a verified flag. */
const identityCall = (
  path: string,
  who: { sub: string; email?: string; verified?: boolean },
) =>
  app.request(
    `https://gym.example.test${path}`,
    {
      headers: {
        Origin: env.APP_ORIGIN!,
        'Content-Type': 'application/json',
        'test-user': who.sub,
        ...(who.email ? { 'test-email': who.email } : {}),
        ...(who.verified ? { 'test-verified': '1' } : {}),
      },
    },
    env,
  )

/** The Miniflare database is always bound in this file. */
const db = () => env.DB as D1Database

const MEMBER_INSERT =
  'INSERT INTO members (id, user_sub, name, nickname, phone, email, plan, role, active, joined_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)'

const PRIVATE: [string, string][] = [
  ['/api/me', 'GET'],
  ['/api/me/overview', 'GET'],
  ['/api/me/sets?exerciseId=Squat', 'GET'],
  ['/api/me/profile', 'POST'],
  ['/api/me/profile/skip', 'POST'],
  ['/api/me/checkin', 'POST'],
  ['/api/me/checkout', 'POST'],
  ['/api/me/progress', 'POST'],
  ['/api/me/progress/some-id', 'DELETE'],
  ['/api/foods?q=dal', 'GET'],
  ['/api/diet', 'GET'],
  ['/api/nutrition/day', 'GET'],
  ['/api/diet/targets', 'PUT'],
  ['/api/nutrition/targets', 'PUT'],
  ['/api/diet/logs', 'POST'],
  ['/api/nutrition/logs', 'POST'],
  ['/api/diet/logs/some-id', 'PATCH'],
  ['/api/nutrition/logs/some-id', 'PATCH'],
  ['/api/diet/logs/some-id', 'DELETE'],
  ['/api/nutrition/logs/some-id', 'DELETE'],
  ['/api/nutrition/recent', 'GET'],
  ['/api/nutrition/auto-fetch', 'POST'],
  ['/api/nutrition/barcode', 'POST'],
  ['/api/diet/custom-foods', 'GET'],
  ['/api/diet/custom-foods', 'POST'],
  ['/api/nutrition/foods/custom', 'POST'],
  ['/api/diet/custom-foods/some-id', 'DELETE'],
  ['/api/nutrition/foods/custom/some-id', 'DELETE'],
  ['/api/logs/by-date', 'GET'],
  ['/api/workout/day', 'GET'],
  ['/api/logs/sessions', 'POST'],
  ['/api/logs/sessions/some-id', 'PATCH'],
  ['/api/logs/sessions/some-id', 'DELETE'],
  ['/api/logs/sessions/some-id/exercises', 'POST'],
  ['/api/logs/sessions/some-id/exercises/Squat', 'PATCH'],
  ['/api/logs/sets', 'POST'],
  ['/api/workout/sets', 'POST'],
  ['/api/logs/sets/some-id', 'DELETE'],
  ['/api/logs/sessions/some-id/exercises/Squat', 'DELETE'],
  ['/api/logs/exercises/Squat/history', 'GET'],
  ['/api/workout/progress/Squat', 'GET'],
  ['/api/routines', 'GET'],
  ['/api/routines', 'POST'],
  ['/api/routines/some-id', 'DELETE'],
  ['/api/workout/streak', 'GET'],
  ['/api/logs/streak', 'GET'],
  ['/api/nutrition/search?q=rice', 'GET'],
  ['/api/nutrition/barcode/1234567890123', 'GET'],
  ['/api/nutrition/import', 'POST'],
  ['/api/admin/members', 'GET'],
  ['/api/admin/members', 'POST'],
  ['/api/admin/members/some-id', 'PATCH'],
  ['/api/admin/members/some-id', 'DELETE'],
  ['/api/admin/members/some-id/checkin', 'POST'],
  ['/api/admin/visits/some-id/checkout', 'POST'],
  ['/api/admin/live', 'GET'],
  ['/api/admin/diet', 'GET'],
  ['/api/admin/members/some-id/diet', 'GET'],
  ['/api/admin/members/some-id/diet-plan', 'POST'],
  ['/api/admin/food-review', 'GET'],
  ['/api/admin/foods/fetch', 'POST'],
  ['/api/admin/foods', 'POST'],
  ['/api/admin/foods/some-id', 'DELETE'],
  ['/api/admin/foods/some-id', 'PUT'],
  ['/api/admin/food-review/some-query', 'DELETE'],
  ['/api/admin/at-risk', 'GET'],
  ['/api/admin/test-email', 'POST'],
  ['/api/admin/food-requests', 'GET'],
  ['/api/foods/discover', 'POST'],
  ['/api/me/brief', 'GET'],
  ['/api/agent', 'POST'],
]

test('every private route answers 401 signed out, and never leaks a body', async () => {
  for (const [path, method] of PRIVATE) {
    const response = await call(path, undefined, method)
    expect({ path, method, status: response.status }).toEqual({
      path,
      method,
      status: 401,
    })
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await json<{ error: string }>(response)).toEqual({
      error: 'Sign in required.',
    })
  }
})

test('the packaged app origin gets CORS, a foreign origin never does', async () => {
  const preflight = await call('/api/me/checkin', undefined, 'OPTIONS', undefined, 'https://localhost')
  expect(preflight.status).toBe(204)
  expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('https://localhost')
  expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Authorization')
  expect(preflight.headers.get('Vary')).toBe('Origin')

  const capacitor = await call('/api/me', undefined, 'GET', undefined, 'capacitor://localhost')
  expect(capacitor.headers.get('Access-Control-Allow-Origin')).toBe('capacitor://localhost')

  // Data still needs a token: the origin alone grants nothing.
  expect(
    (await call('/api/me', undefined, 'GET', undefined, 'https://localhost')).status,
  ).toBe(401)

  // A lookalike hostname is not the app.
  const lookalike = await call(
    '/api/me',
    undefined,
    'GET',
    undefined,
    'https://localhost.evil.example',
  )
  expect(lookalike.headers.get('Access-Control-Allow-Origin')).toBeNull()

  const foreign = await call('/api/session', undefined, 'GET', undefined, 'https://evil.example')
  expect(foreign.headers.get('Access-Control-Allow-Origin')).toBeNull()

  // Cross-origin writes from anywhere but the app and the site are refused.
  expect(
    (
      await call('/api/me/checkin', 'owner-critical', 'POST', undefined, 'https://evil.example')
    ).status,
  ).toBe(403)
  expect(
    (await call('/api/me/checkin', 'owner-critical', 'POST')).status,
  ).toBe(200)
})

test('admin routes refuse a member even when signed in', async () => {
  await call('/api/me', 'owner-critical')
  await call('/api/me', 'member-critical')
  const list = await json<{ members: { id: string; nickname: string }[] }>(
    await call('/api/admin/members', 'owner-critical'),
  )
  const member = list.members.find((row) => row.nickname === 'New')
  expect(member).toBeTruthy()
  await call(`/api/admin/members/${member!.id}`, 'owner-critical', 'PATCH', { active: true })

  for (const [path, method] of PRIVATE.filter(([path]) => path.startsWith('/api/admin/'))) {
    const response = await call(path, 'member-critical', method)
    // 403 for the gate, 400/404 from a route that validates before it checks.
    expect({ path, status: response.status }).toEqual({
      path,
      status: [403, 400, 404].includes(response.status) ? response.status : -1,
    })
  }
  expect((await call('/api/admin/members', 'member-critical')).status).toBe(403)
  // A member cannot promote themselves through the member write route.
  expect(
    (
      await call('/api/admin/members/' + member!.id, 'member-critical', 'PATCH', {
        role: 'admin',
      })
    ).status,
  ).toBe(403)
  expect(
    (await json<{ members: { id: string; role: string }[] }>(
      await call('/api/admin/members', 'owner-critical'),
    )).members.find((row) => row.id === member!.id)?.role,
  ).toBe('member')
})

test('an admin cannot demote or delete their own account', async () => {
  const me = await json<{ me: { id: string } }>(await call('/api/me', 'owner-critical'))
  expect(
    (
      await call(`/api/admin/members/${me.me.id}`, 'owner-critical', 'PATCH', {
        role: 'member',
      })
    ).status,
  ).toBe(400)
  expect(
    (await call(`/api/admin/members/${me.me.id}`, 'owner-critical', 'DELETE')).status,
  ).toBe(400)
  // Unknown ids are 404s, not silent successes.
  expect(
    (await call('/api/admin/members/missing', 'owner-critical', 'PATCH', {})).status,
  ).toBe(404)
})

test('one member cannot touch another member log or dish', async () => {
  const ownerFood = await call('/api/diet/custom-foods', 'owner-critical', 'POST', {
    name: 'Owner only dish',
    servingUnit: 'katori',
    servingGrams: 100,
    calories: 300,
    protein: 30,
    carbs: 20,
    fat: 8,
    fiber: 2,
  })
  expect(ownerFood.status).toBe(201)
  const ownerFoodId = (await json<{ customFood: { id: string } }>(ownerFood)).customFood.id

  const ownerLog = await call('/api/diet/logs', 'owner-critical', 'POST', {
    meal: 'lunch',
    customFoodId: ownerFoodId,
    quantity: 100,
    unit: 'g',
  })
  expect(ownerLog.status).toBe(201)
  const logId = (await json<{ day: { logs: { id: string }[] } }>(ownerLog)).day.logs[0]!.id

  expect(
    (await call(`/api/diet/logs/${logId}`, 'member-critical', 'PATCH', { quantity: 200 })).status,
  ).toBe(404)
  expect(
    (await call(`/api/diet/logs/${logId}`, 'member-critical', 'DELETE')).status,
  ).toBe(404)
  expect(
    (
      await call('/api/diet/logs', 'member-critical', 'POST', {
        meal: 'lunch',
        customFoodId: ownerFoodId,
        quantity: 100,
        unit: 'g',
      })
    ).status,
  ).toBe(404)

  const memberDay = await json<{ logs: { id: string }[] }>(
    await call('/api/diet', 'member-critical'),
  )
  expect(memberDay.logs.some((log) => log.id === logId)).toBe(false)

  // Workout sets are scoped the same way.
  const opened = await json<{ sessionId: string }>(
    await call('/api/logs/sessions', 'owner-critical', 'POST', {}),
  )
  const set = await json<{ set: { id: string } }>(
    await call('/api/logs/sets', 'owner-critical', 'POST', {
      sessionId: opened.sessionId,
      exerciseId: 'Squat',
      weightKg: 100,
      reps: 5,
    }),
  )
  expect(
    (await call(`/api/logs/sets/${set.set.id}`, 'member-critical', 'DELETE')).status,
  ).toBe(404)
  expect(
    (await call(`/api/workout/sets/${set.set.id}`, 'member-critical', 'DELETE')).status,
  ).toBe(404)
})

test('validation rejects bad shapes instead of writing them', async () => {
  const cases: [string, string, unknown][] = [
    ['/api/me/profile', 'POST', { name: 'A', gender: 'male', age: 30, phone: '12345678', goal: 'cut' }],
    ['/api/me/profile', 'POST', { name: 'Valid Name', gender: 'male', age: 5, phone: '12345678', goal: 'cut' }],
    ['/api/me/profile', 'POST', { name: 'Valid Name', gender: 'male', age: 30, phone: '', goal: 'cut' }],
    ['/api/me/progress', 'POST', { bodyweightKg: 5000 }],
    ['/api/me/progress', 'POST', { weightKg: 60 }],
    ['/api/me/progress', 'POST', { exerciseId: 'Squat', weightKg: 60, reps: 0 }],
    ['/api/diet/targets', 'PUT', { goal: 'shred', calories: 2000, protein: 100, carbs: 100, fat: 50 }],
    ['/api/diet/logs', 'POST', { meal: 'brunch', foodId: 'x', quantity: 100 }],
    ['/api/diet/logs', 'POST', { meal: 'lunch', foodId: 'x', quantity: 0 }],
    ['/api/diet/logs', 'POST', { meal: 'lunch', foodId: 'x', quantity: 100, date: '2999-01-01' }],
    ['/api/diet/custom-foods', 'POST', { name: 'X', servingUnit: 'bowl', servingGrams: 100, calories: 10, protein: 1, carbs: 1, fat: 1, fiber: 0 }],
    ['/api/logs/sessions', 'POST', { date: '15-01-2026' }],
  ]
  for (const [path, method, body] of cases) {
    const response = await call(path, 'owner-critical', method, body)
    expect({ path, status: response.status }).toEqual({ path, status: 400 })
  }
  expect(
    (await call(`/api/nutrition/search?q=${'a'.repeat(85)}`, 'owner-critical')).status,
  ).toBe(400)
})

test('security headers, unknown API routes, rate limits and oversized bodies are handled', async () => {
  const missing = await call('/api/nope', 'owner-critical')
  expect(missing.status).toBe(404)
  expect(await json<{ error: string }>(missing)).toEqual({ error: 'Endpoint not found.' })

  const pub = await call('/some/page')
  expect(await pub.text()).toBe('public page')
  expect(pub.headers.get('X-Content-Type-Options')).toBe('nosniff')
  expect(pub.headers.get('X-Frame-Options')).toBe('DENY')
  expect(pub.headers.get('Content-Security-Policy')).toContain("script-src 'self'")

  const huge = await call('/api/me/progress', 'owner-critical', 'POST', {
    note: 'x'.repeat(20_000),
  })
  expect(huge.status).toBe(413)
})

test('barcode product creation normalizes servings, attaches portions, and refuses overwrites', async () => {
  const code = '8909876543210'

  const bad = await call('/api/nutrition/barcode', 'owner-critical', 'POST', {
    code: '12',
    name: 'Invalid Code',
    servingUnit: 'serving',
    servingGrams: 50,
    basis: 'perServing',
    calories: 100,
    protein: 10,
    carbs: 10,
    fat: 2,
  })
  expect(bad.status).toBe(400)

  const created = await call('/api/nutrition/barcode', 'owner-critical', 'POST', {
    code,
    name: 'Amul Kool Protein Shake',
    brand: 'Amul',
    servingUnit: 'ml',
    servingGrams: 200,
    basis: 'perServing',
    calories: 160,
    protein: 20,
    carbs: 12,
    fat: 3,
    fiber: 1,
  })
  expect(created.status).toBe(201)
  const body = await json<{ food: { id: string; calories: number; protein: number; portions: { id: string; label: string; gramWeight: number }[] }; created: boolean }>(created)
  expect(body.created).toBe(true)
  expect(body.food.id).toBe(`bc:${code}`)
  expect(body.food.calories).toBe(80)
  expect(body.food.protein).toBe(10)
  expect(body.food.portions.length).toBeGreaterThanOrEqual(2)

  // Rescanning resolves directly from D1 without overwriting.
  const lookup = await call(`/api/nutrition/barcode/${code}`, 'owner-critical')
  expect(lookup.status).toBe(200)
  const lookupBody = await json<{ food: { id: string; portions: { id: string }[] }; cached: boolean }>(lookup)
  expect(lookupBody.cached).toBe(true)
  expect(lookupBody.food.id).toBe(`bc:${code}`)

  // Re-submitting different nutrition for an existing barcode does not overwrite the catalog entry.
  const dup = await call('/api/nutrition/barcode', 'owner-critical', 'POST', {
    code,
    name: 'Tampered Name',
    servingUnit: 'ml',
    servingGrams: 100,
    basis: 'per100',
    calories: 500,
    protein: 1,
    carbs: 50,
    fat: 30,
  })
  expect(dup.status).toBe(200)
  const dupBody = await json<{ food: { name: string }; created: boolean }>(dup)
  expect(dupBody.created).toBe(false)
  expect(dupBody.food.name).toBe('Amul Kool Protein Shake')

  // Log 1.5 servings cleanly via default portionId.
  const portionId = lookupBody.food.portions[0]!.id
  const istToday = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10)
  const logged = await call('/api/diet/logs', 'owner-critical', 'POST', {
    date: istToday,
    meal: 'snacks',
    foodId: lookupBody.food.id,
    portionId,
    quantity: 1.5,
    unit: '1 serving (200 ml)',
  })
  expect(logged.status).toBe(201)
  const loggedBody = await json<{ log: { id: string; grams: number; calories: number; protein: number } }>(logged)
  expect(loggedBody.log.grams).toBe(300)
  expect(loggedBody.log.calories).toBe(240)
  expect(loggedBody.log.protein).toBe(30)

  await call(`/api/diet/logs/${loggedBody.log.id}`, 'owner-critical', 'DELETE')}, 60_000)

test('an unverified email never claims a pre-created member or admin row', async () => {
  const now = Date.now()
  await db().prepare(MEMBER_INSERT)
    .bind('pre-admin', 'Gym Owner', 'PreOwner', '', 'boss@gym.example.test', 'monthly', 'admin', 1, now)
    .run()
  await db().prepare(MEMBER_INSERT)
    .bind('pre-member', 'New Member', 'PreNewbie', '', 'newbie@gym.example.test', 'monthly', 'member', 1, now + 1)
    .run()

  // An unproven address that matches a pre-created admin row gets a plain
  // member row of its own, and the admin row keeps its NULL link.
  expect(
    (await identityCall('/api/me', { sub: 'attacker-critical', email: 'boss@gym.example.test' })).status,
  ).toBe(200)
  const created = await db().prepare(
    'SELECT id, role, email FROM members WHERE user_sub = ?',
  )
    .bind('attacker-critical')
    .first<{ id: string; role: string; email: string }>()
  expect(created?.role).toBe('member')
  expect(created?.id).not.toBe('pre-admin')
  expect(
    await db().prepare('SELECT user_sub, role FROM members WHERE id = ?').bind('pre-admin').first(),
  ).toEqual({ user_sub: null, role: 'admin' })

  // The same applies to a pre-created member row while the address is unproven.
  expect(
    (await identityCall('/api/me', { sub: 'unverified-critical', email: 'newbie@gym.example.test' })).status,
  ).toBe(200)
  expect(
    await db().prepare('SELECT user_sub FROM members WHERE id = ?').bind('pre-member').first(),
  ).toEqual({ user_sub: null })
  expect(
    await db().prepare('SELECT role FROM members WHERE user_sub = ?').bind('unverified-critical').first(),
  ).toEqual({ role: 'member' })

  // A confirmed address still claims the pre-created member row.
  expect(
    (
      await identityCall('/api/me', {
        sub: 'verified-critical',
        email: 'newbie@gym.example.test',
        verified: true,
      })
    ).status,
  ).toBe(200)
  expect(
    await db().prepare('SELECT user_sub FROM members WHERE id = ?').bind('pre-member').first(),
  ).toEqual({ user_sub: 'verified-critical' })
  expect(
    await db().prepare('SELECT role FROM members WHERE user_sub = ?').bind('verified-critical').first(),
  ).toEqual({ role: 'member' })
})

test('a malformed exerciseId is refused with 400 instead of reaching D1', async () => {
  const opened = await json<{ sessionId: string }>(
    await call('/api/logs/sessions', 'owner-critical', 'POST', {}),
  )
  for (const exerciseId of ["x' OR 1=1--", '<img onerror=alert(1)>', 'a'.repeat(121), 42]) {
    const response = await call('/api/logs/sets', 'owner-critical', 'POST', {
      sessionId: opened.sessionId,
      exerciseId,
      weightKg: 100,
      reps: 5,
    })
    expect({ exerciseId, status: response.status }).toEqual({ exerciseId, status: 400 })
    expect(await json<{ error: string }>(response)).toEqual({ error: 'Invalid exerciseId format.' })
  }
  expect(
    (
      await call('/api/logs/sets', 'owner-critical', 'POST', {
        sessionId: opened.sessionId,
        exerciseId: 'Squat',
        weightKg: 100,
        reps: 5,
      })
    ).status,
  ).toBe(201)
  expect(
    (await call('/api/me/sets?exerciseId=' + encodeURIComponent("x' OR 1=1--"), 'owner-critical')).status,
  ).toBe(400)
  // Real catalog ids, including the long generated ones, still pass.
  expect(
    (
      await call('/api/logs/sets', 'owner-critical', 'POST', {
        sessionId: opened.sessionId,
        exerciseId: 'dumbbell_seated_one_arm_bicep_curl_on_exercise_ball_with_leg_rai_1679',
        weightKg: 10,
        reps: 12,
      })
    ).status,
  ).toBe(201)
})

test('suggestions store plain text, never raw HTML', async () => {
  const created = await call('/api/suggestions', 'owner-critical', 'POST', {
    category: 'app',
    message: '<img src=x onerror=alert(1)> the timer is slow',
  })
  expect(created.status).toBe(201)
  const stored = await db().prepare('SELECT message FROM suggestions WHERE id = ?')
    .bind((await json<{ suggestion: { id: string } }>(created)).suggestion.id)
    .first<{ message: string }>()
  expect(stored?.message).not.toContain('<')
  expect(stored?.message).not.toContain('>')
  expect(stored?.message).toContain('the timer is slow')
})

test('autoCheckoutGhostSessions closes visits older than 150 min and keeps recent ones open', async () => {
  const now = Date.now()
  const oldId = `visit-old-${now}`
  const newId = `visit-new-${now}`
  await db()
    .prepare(
      'INSERT INTO visits (id, member_id, checked_in_at, checked_out_at, auto_checked_out) VALUES (?, ?, ?, NULL, 0)',
    )
    .bind(oldId, 'pre-member', now - 160 * 60 * 1000)
    .run()
  await db()
    .prepare(
      'INSERT INTO visits (id, member_id, checked_in_at, checked_out_at, auto_checked_out) VALUES (?, ?, ?, NULL, 0)',
    )
    .bind(newId, 'pre-member', now - 60 * 60 * 1000)
    .run()

  const res = await autoCheckoutGhostSessions(db(), now)
  expect(res.checkedOut).toBeGreaterThanOrEqual(1)

  const oldRow = await db()
    .prepare('SELECT checked_out_at, auto_checked_out FROM visits WHERE id = ?')
    .bind(oldId)
    .first<{ checked_out_at: number | null; auto_checked_out: number }>()
  expect(oldRow?.checked_out_at).toBe(now)
  expect(oldRow?.auto_checked_out).toBe(1)

  const newRow = await db()
    .prepare('SELECT checked_out_at, auto_checked_out FROM visits WHERE id = ?')
    .bind(newId)
    .first<{ checked_out_at: number | null; auto_checked_out: number }>()
  expect(newRow?.checked_out_at).toBeNull()
  expect(newRow?.auto_checked_out).toBe(0)

  // Verify nightly ranking recompute runs cleanly on real D1.
  const ranked = await recomputeMemberRankings(db(), now)
  expect(ranked.updated).toBeGreaterThanOrEqual(1)
})

test('non-admin member is blocked with 403 from admin agent tools', async () => {
  for (const tool of ['query_expiring_members', 'draft_broadcast', 'sponsor_report']) {
    const response = await call('/api/agent', 'member-critical', 'POST', {
      tool,
      text: 'run admin tool',
    })
    expect({ tool, status: response.status }).toEqual({ tool, status: 403 })
  }
})

test('POST /api/agent rejects non-food inputs with 400', async () => {
  const originalFetch = globalThis.fetch
  const prevKey = env.GEMINI_API_KEY
  env.GEMINI_API_KEY = 'test-fake-gemini-key'
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    is_food: false,
                    reason: 'That is not a food item.',
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch

  try {
    const response = await call('/api/agent', 'owner-critical', 'POST', {
      tool: 'log_food_items',
      text: 'iPhone 16 charger cable',
    })
    expect(response.status).toBe(400)
    const body = await json<{ error: string }>(response)
    expect(body.error).toContain('not a food')
  } finally {
    globalThis.fetch = originalFetch
    env.GEMINI_API_KEY = prevKey
  }
})

test('sendEmail skips opted-out users and handles missing Resend keys gracefully', async () => {
  const optedOut = await sendEmail(
    { ...env, RESEND_API_KEY: 're_fake_test_key', EMAIL_FROM: 'IRONHOUSE <alerts@example.com>' },
    {
      to: 'member@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
      text: 'Hi',
      optOut: 1,
    },
  )
  expect(optedOut).toEqual({ ok: false, skipped: true, reason: 'opted_out' })

  const missingKey = await sendEmail(
    { ...env, RESEND_API_KEY: undefined, EMAIL_FROM: undefined },
    {
      to: 'member@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
      text: 'Hi',
    },
  )
  expect(missingKey).toEqual({ ok: false, skipped: true, reason: 'missing_config' })

  const invalid = await sendEmail(
    { ...env, RESEND_API_KEY: 're_fake_test_key', EMAIL_FROM: 'IRONHOUSE <alerts@example.com>' },
    {
      to: 'not-an-email',
      subject: 'Hello',
      html: '<p>Hi</p>',
      text: 'Hi',
    },
  )
  expect(invalid).toEqual({ ok: false, skipped: true, reason: 'invalid_email' })

  // Non-admin cannot trigger /api/admin/test-email.
  expect((await call('/api/admin/test-email', 'member-critical', 'POST')).status).toBe(403)
})

test('smart missing-food discovery handles existing, non-food, web-found, queued, and admin delete', async () => {
  const originalFetch = globalThis.fetch
  const prevKey = env.GEMINI_API_KEY
  env.GEMINI_API_KEY = 'test-fake-gemini-key'

  const mockGemini = (payload: Record<string, unknown>) => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch
  }

  try {
    // 1. Existing DB food returns without calling Gemini.
    let fetchCalls = 0
    globalThis.fetch = (async () => {
      fetchCalls += 1
      return new Response('{}', { status: 500 })
    }) as unknown as typeof fetch
    const existing = await call('/api/foods/discover', 'owner-critical', 'POST', {
      query: 'Amul Kool Protein Shake',
    })
    expect(existing.status).toBe(200)
    expect((await json<{ status: string }>(existing)).status).toBe('found')
    expect(fetchCalls).toBe(0)

    // 2. Non-food input is rejected with 400 and NOT queued in food_requests.
    mockGemini({ is_food: false, reason: "This doesn't look like a food item." })
    const badRes = await call('/api/foods/discover', 'owner-critical', 'POST', {
      query: 'zzqqxxyy plastic chair',
    })
    expect(badRes.status).toBe(400)
    const badReq = await db()
      .prepare('SELECT id FROM food_requests WHERE normalized_name = ?')
      .bind('zzqqxxyy plastic chair')
      .first()
    expect(badReq).toBeNull()

    // 3. Valid web-found food is auto-inserted into foods and returned immediately.
    mockGemini({
      is_food: true,
      found_nutrition: true,
      name: 'Kothimbir Vadi Test Dish',
      category: 'Indian Dishes',
      servingUnit: 'piece',
      servingGrams: 50,
      calories: 210,
      protein: 7,
      carbs: 24,
      fat: 9,
      fiber: 3,
    })
    const addedRes = await call('/api/foods/discover', 'owner-critical', 'POST', {
      query: 'Kothimbir Vadi Test Dish',
    })
    expect(addedRes.status).toBe(200)
    const addedBody = await json<{ status: string; food: { name: string } }>(addedRes)
    expect(addedBody.status).toBe('added')
    expect(addedBody.food.name).toBe('Kothimbir Vadi Test Dish')

    // 4. Real food with missing web nutrition is queued in food_requests.
    mockGemini({ is_food: true, found_nutrition: false })
    const queuedRes = await call('/api/foods/discover', 'owner-critical', 'POST', {
      query: 'Rare Grandma Chutney XYZ',
    })
    expect(queuedRes.status).toBe(200)
    const queuedBody = await json<{ status: string; message: string }>(queuedRes)
    expect(queuedBody.status).toBe('queued')
    expect(queuedBody.message).toContain('will add it soon')

    // Admin sees the pending request, resolves it -> hard-deleted from food_requests.
    const listRes = await call('/api/admin/food-requests', 'owner-critical')
    expect(listRes.status).toBe(200)
    const listBody = await json<{ requests: Array<{ id: string; query: string }> }>(listRes)
    const row = listBody.requests.find((r) => r.query === 'Rare Grandma Chutney XYZ')
    expect(row).toBeTruthy()

    const resolveRes = await call(`/api/admin/food-requests/${row!.id}/resolve`, 'owner-critical', 'POST', {
      name: 'Rare Grandma Chutney XYZ',
      calories: 120,
      protein: 3,
      carbs: 18,
      fat: 4,
    })
    expect(resolveRes.status).toBe(201)
    const gone = await db()
      .prepare('SELECT id FROM food_requests WHERE id = ?')
      .bind(row!.id)
      .first()
    expect(gone).toBeNull()
  } finally {
    globalThis.fetch = originalFetch
    env.GEMINI_API_KEY = prevKey
  }
})

test('red-team: oversized /api/agent payloads are rejected', async () => {
  const longText = await call('/api/agent', 'owner-critical', 'POST', {
    text: 'a'.repeat(1050),
  })
  expect(longText.status).toBe(400)

  const hugeImg = await call('/api/agent', 'owner-critical', 'POST', {
    imageBase64: 'A'.repeat(280_000),
    mimeType: 'image/jpeg',
  })
  expect(hugeImg.status).toBe(413)
})

test('red-team: unsubscribe requires valid HMAC-SHA256 signature', async () => {
  const prevKey = env.BREVO_API_KEY
  env.BREVO_API_KEY = 'xkeysib_fake_hmac_test_secret_123456'
  try {
    const memberRow = await db()
      .prepare('SELECT id FROM members LIMIT 1')
      .first<{ id: string }>()
    const mid = memberRow!.id

    // Missing token -> 400
    expect((await call(`/api/email/unsubscribe?mid=${encodeURIComponent(mid)}`)).status).toBe(400)

    // Tampered token -> 403
    const badSig = '0'.repeat(64)
    expect(
      (await call(`/api/email/unsubscribe?mid=${encodeURIComponent(mid)}&sig=${badSig}`)).status,
    ).toBe(403)

    // Valid HMAC token -> 200 and sets email_opt_out = 1
    const goodSig = await signUnsubscribeToken(env, mid)
    expect(goodSig).toBeTruthy()
    const okRes = await call(`/api/email/unsubscribe?mid=${encodeURIComponent(mid)}&sig=${goodSig}`)
    expect(okRes.status).toBe(200)
    const updated = await db()
      .prepare('SELECT email_opt_out FROM members WHERE id = ?')
      .bind(mid)
      .first<{ email_opt_out: number }>()
    expect(updated?.email_opt_out).toBe(1)
  } finally {
    env.BREVO_API_KEY = prevKey
  }
})
