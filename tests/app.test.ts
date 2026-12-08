import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import { currentUser, type Env } from '../src/worker/auth'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'test-db',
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
        env: { DB: { type: 'd1', name: 'gym-test' } },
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

// Identity is injected only in the app factory; the shipped Worker uses the SDK.
const app = createApp(async (request) => {
  const sub = request.headers.get('test-user')
  return sub ? { sub } : null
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

test('private routes refuse signed-out access while the public floor stays public', async () => {
  for (const [path, method] of [
    ['/api/me', 'GET'],
    ['/api/me/checkin', 'POST'],
    ['/api/me/progress', 'POST'],
    ['/api/admin/members', 'GET'],
    ['/api/admin/live', 'GET'],
  ]) {
    const response = await call(path!, undefined, method)
    expect(response.status).toBe(401)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  }
  const summary = await call('/api/public/summary')
  expect(summary.status).toBe(200)
  const body = await json<{ occupancy: number; leaderboard: unknown[] }>(summary)
  expect(body.occupancy).toBe(0)
  expect(Array.isArray(body.leaderboard)).toBe(true)
  expect(await (await call('/')).text()).toBe('public page')
})

test('the first account becomes admin and later accounts wait for approval', async () => {
  const owner = await json<{ me: { role: string; active: boolean } }>(
    await call('/api/me', 'owner-sub'),
  )
  expect(owner.me).toMatchObject({ role: 'admin', active: true })
  const guest = await json<{ me: { role: string; active: boolean } }>(
    await call('/api/me', 'guest-sub'),
  )
  expect(guest.me).toMatchObject({ role: 'member', active: false })
  expect((await call('/api/me/checkin', 'guest-sub', 'POST')).status).toBe(403)
  expect((await call('/api/admin/members', 'guest-sub')).status).toBe(403)
})

test('check-in is idempotent, marks the member inside and checks out once', async () => {
  const first = await call('/api/me/checkin', 'owner-sub', 'POST')
  expect(first.status).toBe(200)
  const { since } = await json<{ since: number }>(first)
  const again = await json<{ since: number }>(
    await call('/api/me/checkin', 'owner-sub', 'POST'),
  )
  expect(again.since).toBe(since)
  const inside = await json<{ me: { inside: boolean } }>(
    await call('/api/me', 'owner-sub'),
  )
  expect(inside.me.inside).toBe(true)
  const summary = await json<{ occupancy: number }>(
    await call('/api/public/summary'),
  )
  expect(summary.occupancy).toBe(1)
  expect((await call('/api/me/checkout', 'owner-sub', 'POST')).status).toBe(200)
  const after = await json<{ me: { inside: boolean } }>(
    await call('/api/me', 'owner-sub'),
  )
  expect(after.me.inside).toBe(false)
})

test('progress entries validate input and score the board', async () => {
  for (const body of [
    {},
    { bodyweightKg: 500 },
    { bodyweightKg: 'seventy' },
    { workout: 'Legs', owner_sub: 'spoofed' },
  ]) {
    expect((await call('/api/me/progress', 'owner-sub', 'POST', body)).status).toBe(
      400,
    )
  }
  const saved = await call('/api/me/progress', 'owner-sub', 'POST', {
    bodyweightKg: 74.5,
    workout: 'Push day',
    note: '  felt strong  ',
  })
  expect(saved.status).toBe(201)
  const entry = await json<{
    entry: { bodyweightKg: number; workout: string; note: string }
  }>(saved)
  expect(entry.entry).toMatchObject({
    bodyweightKg: 74.5,
    workout: 'Push day',
    note: 'felt strong',
  })
  const summary = await json<{
    leaderboard: { nickname: string; points: number }[]
  }>(await call('/api/public/summary'))
  const owner = summary.leaderboard.find((row) => row.nickname === 'Owner')
  // 10 for the visit plus 5 for the logged session.
  expect(owner?.points).toBe(15)
})

test('only admins manage members and deleting a member clears their history', async () => {
  expect(
    (await call('/api/admin/members', 'owner-sub', 'POST', { name: 'A' })).status,
  ).toBe(400)
  const created = await call('/api/admin/members', 'owner-sub', 'POST', {
    name: 'Meera Nair',
    nickname: 'Meera',
    phone: '9999999999',
    email: 'meera@example.test',
    plan: 'quarterly',
  })
  expect(created.status).toBe(201)
  const { member } = await json<{ member: { id: string } }>(created)
  expect(
    (
      await call('/api/admin/members', 'owner-sub', 'POST', {
        name: 'Someone else',
        nickname: 'Meera',
      })
    ).status,
  ).toBe(409)
  const list = await json<{ members: { id: string; email: string }[] }>(
    await call('/api/admin/members', 'owner-sub'),
  )
  expect(list.members.some((row) => row.id === member.id)).toBe(true)
  expect(list.members[0]).not.toHaveProperty('user_sub')
  expect(
    (await call(`/api/admin/members/${member.id}`, 'guest-sub', 'PATCH', {})).status,
  ).toBe(403)
  expect(
    (await call(`/api/admin/members/${member.id}`, 'owner-sub', 'DELETE')).status,
  ).toBe(200)
  const remaining = await json<{ members: { id: string }[] }>(
    await call('/api/admin/members', 'owner-sub'),
  )
  expect(remaining.members.some((row) => row.id === member.id)).toBe(false)
})

test('foreign origins, missing databases and oversized bodies are rejected', async () => {
  expect(
    (
      await call(
        '/api/me/checkin',
        'owner-sub',
        'POST',
        undefined,
        'https://foreign.example',
      )
    ).status,
  ).toBe(403)
  const noDb = await app.request(
    'https://gym.example.test/api/me',
    { headers: { 'test-user': 'owner-sub' } },
    { ...env, DB: undefined },
  )
  expect(noDb.status).toBe(503)
  expect(
    (
      await call('/api/me/progress', 'owner-sub', 'POST', {
        note: 'x'.repeat(20_000),
      })
    ).status,
  ).toBe(413)
  expect(
    await currentUser(new Request('https://gym.example.test/'), {} as Env),
  ).toBeNull()
  expect(
    await currentUser(new Request('http://localhost:5000/'), {} as Env),
  ).toMatchObject({ sub: 'local-preview' })
})

type TestFood = {
  id: string
  name: string
  servingUnit: string
  servingGrams: number
  protein: number
  source: string
}
type TestDietDay = {
  date: string
  targets: { goal: string; protein: number }
  logs: { id: string; name: string; meal: string }[]
  totals: { calories: number; protein: number }
  bonus: boolean
  proteinPct: number
}

test('diet routes need an active membership', async () => {
  for (const [path, method] of [
    ['/api/diet', 'GET'],
    ['/api/foods?q=dal', 'GET'],
    ['/api/diet/targets', 'PUT'],
    ['/api/diet/logs', 'POST'],
    ['/api/diet/custom-foods', 'POST'],
  ] as const) {
    expect((await call(path, undefined, method)).status).toBe(401)
  }
  expect((await call('/api/diet', 'guest-sub')).status).toBe(403)
  expect((await call('/api/foods?q=dal', 'guest-sub')).status).toBe(403)
  expect((await call('/api/admin/diet', 'guest-sub')).status).toBe(403)
})

test('foods seed from the three merged datasets and stay searchable', async () => {
  const response = await call('/api/foods?q=dal', 'owner-sub')
  expect(response.status).toBe(200)
  const { foods } = await json<{ foods: TestFood[] }>(response)
  expect(foods.length).toBeGreaterThan(0)
  expect(foods.some((food) => food.source === 'sangat-food-db')).toBe(true)
  expect(foods.some((food) => food.source === 'ifct2017')).toBe(true)
  const rice = await json<{ foods: TestFood[] }>(
    await call('/api/foods?q=rice', 'owner-sub'),
  )
  expect(rice.foods.some((food) => food.source === 'open-food-calories')).toBe(true)
}, 120_000)

test('members set targets, log by katori and keep a private custom dish', async () => {
  const saved = await call('/api/diet/targets', 'owner-sub', 'PUT', {
    goal: 'cut',
    calories: 1900,
    protein: 50,
    carbs: 150,
    fat: 60,
  })
  expect(saved.status).toBe(200)

  const custom = await call('/api/diet/custom-foods', 'owner-sub', 'POST', {
    name: 'Test whey katori',
    servingUnit: 'katori',
    servingGrams: 100,
    calories: 400,
    protein: 80,
    carbs: 8,
    fat: 6,
    fiber: 0,
  })
  expect(custom.status).toBe(201)
  const { customFood } = await json<{ customFood: { id: string } }>(custom)

  const before = await json<{ leaderboard: { nickname: string; points: number }[] }>(
    await call('/api/public/summary'),
  )
  const beforePoints =
    before.leaderboard.find((row) => row.nickname === 'Owner')?.points ?? 0

  const logged = await call('/api/diet/logs', 'owner-sub', 'POST', {
    meal: 'pre_post',
    customFoodId: customFood.id,
    quantity: 1,
    unit: 'katori',
  })
  expect(logged.status).toBe(201)
  const body = await json<{ awarded: boolean; day: TestDietDay }>(logged)
  expect(body.awarded).toBe(true)
  expect(body.day.totals.protein).toBe(80)
  expect(body.day.totals.calories).toBe(400)
  expect(body.day.bonus).toBe(true)
  expect(body.day.proteinPct).toBeGreaterThanOrEqual(90)

  // The bonus is once per day: a second protein meal adds no points.
  const second = await json<{ awarded: boolean }>(
    await call('/api/diet/logs', 'owner-sub', 'POST', {
      meal: 'dinner',
      customFoodId: customFood.id,
      quantity: 50,
      unit: 'g',
    }),
  )
  expect(second.awarded).toBe(false)

  const after = await json<{ leaderboard: { nickname: string; points: number; proteinDays: number }[] }>(
    await call('/api/public/summary'),
  )
  const owner = after.leaderboard.find((row) => row.nickname === 'Owner')
  expect(owner?.points).toBe(beforePoints + 10)
  expect(owner?.proteinDays).toBe(1)

  const day = await json<TestDietDay>(await call('/api/diet', 'owner-sub'))
  expect(day.logs.length).toBe(2)
  expect(day.targets.goal).toBe('cut')

  expect(
    (
      await call('/api/diet/targets', 'owner-sub', 'PUT', {
        goal: 'cut',
        calories: 100,
        protein: 50,
        carbs: 150,
        fat: 60,
      })
    ).status,
  ).toBe(400)
})

test('members cannot read, delete or reuse another member\'s diet data', async () => {
  const members = await json<{ members: { id: string; nickname: string; active: boolean }[] }>(
    await call('/api/admin/members', 'owner-sub'),
  )
  const guest = members.members.find((row) => !row.active && row.nickname === 'New')
  expect(guest).toBeTruthy()
  expect(
    (await call(`/api/admin/members/${guest!.id}`, 'owner-sub', 'PATCH', { active: true }))
      .status,
  ).toBe(200)

  const guestCustom = await call('/api/diet/custom-foods', 'guest-sub', 'POST', {
    name: 'Guest dal',
    servingUnit: 'katori',
    servingGrams: 150,
    calories: 120,
    protein: 40,
    carbs: 10,
    fat: 2,
    fiber: 3,
  })
  expect(guestCustom.status).toBe(201)
  const guestFood = await json<{ customFood: { id: string } }>(guestCustom)

  const guestLog = await call('/api/diet/logs', 'guest-sub', 'POST', {
    meal: 'lunch',
    customFoodId: guestFood.customFood.id,
    quantity: 150,
    unit: 'g',
  })
  expect(guestLog.status).toBe(201)
  const guestEntry = await json<{ day: TestDietDay }>(guestLog)
  const guestLogId = guestEntry.day.logs[0]!.id

  // The owner cannot delete a guest's log, nor does it appear in the owner's day.
  expect((await call(`/api/diet/logs/${guestLogId}`, 'owner-sub', 'DELETE')).status).toBe(404)
  const ownerDay = await json<TestDietDay>(await call('/api/diet', 'owner-sub'))
  expect(ownerDay.logs.some((log) => log.id === guestLogId)).toBe(false)
  const guestDay = await json<TestDietDay>(await call('/api/diet', 'guest-sub'))
  expect(guestDay.logs.some((log) => log.id === guestLogId)).toBe(true)

  // Their custom foods are private too: the owner's dish is unknown to the guest.
  const ownerFoods = await json<{ customFoods: { id: string }[] }>(
    await call('/api/diet/custom-foods', 'owner-sub'),
  )
  expect(
    (
      await call('/api/diet/logs', 'guest-sub', 'POST', {
        meal: 'lunch',
        customFoodId: ownerFoods.customFoods[0]!.id,
        quantity: 100,
        unit: 'g',
      })
    ).status,
  ).toBe(404)

  // Staff can review the log and assign a plan, which becomes the member's target.
  const adminView = await call(`/api/admin/members/${guest!.id}/diet`, 'owner-sub')
  expect(adminView.status).toBe(200)
  expect(
    (await call(`/api/admin/members/${guest!.id}/diet-plan`, 'owner-sub', 'POST', {
      goal: 'bulk',
      calories: 2900,
      protein: 170,
      carbs: 340,
      fat: 80,
      notes: 'High protein bulk',
    })).status,
  ).toBe(201)
  const assigned = await json<TestDietDay>(await call('/api/diet', 'guest-sub'))
  expect(assigned.targets.goal).toBe('bulk')
  expect(assigned.targets.protein).toBe(170)

  expect(
    (await call(`/api/admin/members/${guest!.id}/diet-plan`, 'guest-sub', 'POST', {
      goal: 'bulk',
      calories: 2900,
      protein: 170,
      carbs: 340,
      fat: 80,
    })).status,
  ).toBe(403)
})

test('a new account saves its personal details onto the member record', async () => {
  expect((await call('/api/me/profile', undefined, 'POST', {})).status).toBe(401)
  for (const body of [
    { name: 'A' },
    { name: 'Owner Name', gender: 'male', age: 200, goal: 'cut' },
    { name: 'Owner Name', gender: 'male', age: 30, goal: 'cut' },
    { name: 'Owner Name', gender: 'male', age: 30, goal: 'shred' },
    { name: 'Owner Name', gender: 'male', age: 30, goal: 'cut', role: 'admin' },
  ]) {
    expect((await call('/api/me/profile', 'owner-sub', 'POST', body)).status).toBe(400)
  }
  const saved = await call('/api/me/profile', 'owner-sub', 'POST', {
    name: 'Pratik Yeokar',
    gender: 'male',
    age: 31,
    phone: '+91 90000 00001',
    goal: 'bulk',
  })
  expect(saved.status).toBe(200)
  const { me } = await json<{
    me: {
      name: string
      gender: string
      age: number
      goal: string
      phone: string
      profileComplete: boolean
    }
  }>(saved)
  expect(me).toMatchObject({
    name: 'Pratik Yeokar',
    gender: 'male',
    age: 31,
    phone: '+91 90000 00001',
    goal: 'bulk',
    profileComplete: true,
  })
  const mine = await json<{ me: { name: string } }>(
    await call('/api/me', 'owner-sub'),
  )
  expect(mine.me.name).toBe('Pratik Yeokar')
})

test('an account without a phone is asked once and can decline', async () => {
  type Mine = {
    me: { phone: string; profileComplete: boolean; profileSkipped: boolean }
  }
  const before = await json<Mine>(await call('/api/me', 'phone-sub'))
  expect(before.me.phone).toBe('')
  expect(before.me.profileComplete).toBe(false)
  expect(before.me.profileSkipped).toBe(false)

  expect((await call('/api/me/profile/skip', 'phone-sub', 'POST')).status).toBe(200)
  expect(
    (await json<Mine>(await call('/api/me', 'phone-sub'))).me.profileSkipped,
  ).toBe(true)

  // Filling the details clears the decline and completes the record.
  const saved = await call('/api/me/profile', 'phone-sub', 'POST', {
    name: 'Phone Person',
    gender: 'female',
    age: 29,
    phone: '9999999999',
    goal: 'cut',
  })
  expect(saved.status).toBe(200)
  expect((await json<Mine>(saved)).me).toMatchObject({
    phone: '9999999999',
    profileComplete: true,
    profileSkipped: false,
  })
  // Another member's record is untouched by the decline.
  const other = await json<Mine>(await call('/api/me', 'guest-sub'))
  expect(other.me.profileSkipped).toBe(false)
})
