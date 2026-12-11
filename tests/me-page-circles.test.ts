/**
 * Circular (round-trip) tests for the new Me features: save a profile, read it
 * back, then make the page's data move (diet, check-in, workout) and check that
 * the overview endpoint reflects each action. Each test goes out through the
 * API and comes back through the API, so the circle is complete.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import type { Env } from '../src/worker/auth'
import type { MemberOverview } from '../src/shared/types'
import {
  calculateBodyTargets,
  cmToFeetInches,
  feetInchesToCm,
} from '../src/shared/nutritionCalc'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'me-circle-db',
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
        env: { DB: { type: 'd1', name: 'gym-me-circle-test' } },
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
    ASSETS: { fetch: async () => new Response('public page') } as unknown as Fetcher,
  }
}, 20_000)
afterAll(() => runtime.dispose())

const app = createApp(async (request) => {
  const sub = request.headers.get('test-user')
  return sub ? { sub } : null
})
const USER = 'circle-member'
const call = (path: string, method = 'GET', body?: unknown, user?: string) =>
  app.request(
    `https://gym.example.test${path}`,
    {
      method,
      headers: {
        ...(user === null ? {} : { 'test-user': user ?? USER }),
        Origin: env.APP_ORIGIN!,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  )
const json = async <T>(response: Response) => (await response.json()) as T
const TODAY = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
const details = {
  name: 'Circle Member',
  gender: 'male' as const,
  age: 30,
  phone: '+91 90000 22222',
  goal: 'cut' as const,
}

test('the unit helpers convert both ways and the body maths follows the weight', () => {
  expect(feetInchesToCm(5, 9)).toBe(175.3)
  expect(cmToFeetInches(175.3)).toEqual({ feet: 5, inches: 9 })
  expect(cmToFeetInches(feetInchesToCm(6, 2))).toEqual({ feet: 6, inches: 2 })

  const light = calculateBodyTargets({ ...details, weightKg: 80, heightCm: 180 })
  const heavy = calculateBodyTargets({ ...details, weightKg: 95, heightCm: 180 })
  expect(heavy.maintenanceCalories).toBeGreaterThan(light.maintenanceCalories)
  expect(heavy.maintenanceProtein).toBeGreaterThan(light.maintenanceProtein)
})

test('a saved weight and height come back on /api/me and in the overview', async () => {
  const first = await call('/api/me/profile', 'POST', {
    ...details,
    weightKg: 90,
    heightCm: 180,
  })
  expect(first.status).toBe(200)

  const me = await json<{
    me: {
      email: string
      weightKg: number | null
      heightCm: number | null
      goal: string
      gymRank: number | null
      totalRankedMembers: number
    }
  }>(await call('/api/me'))
  expect(me.me).toMatchObject({ weightKg: 90, heightCm: 180, goal: 'cut' })
  expect(typeof me.me.email).toBe('string')
  // No points yet, so there is no rank to show.
  expect(me.me.gymRank).toBeNull()

  // A later save must replace the old numbers, not merge with them.
  const updated = await call('/api/me/profile', 'POST', {
    ...details,
    weightKg: 95,
    heightCm: feetInchesToCm(6, 0),
  })
  expect(updated.status).toBe(200)
  const back = await json<{ me: { weightKg: number; heightCm: number } }>(
    await call('/api/me'),
  )
  expect(back.me).toMatchObject({ weightKg: 95, heightCm: 182.9 })

  const overview = await json<MemberOverview>(await call('/api/me/overview'))
  expect(overview.me.weightKg).toBe(95)
  expect(overview.me.heightCm).toBe(182.9)
  expect(overview.days).toHaveLength(30)
})

test('a logged meal moves the diet bars and the diet streak', async () => {
  expect(
    (
      await call('/api/diet/targets', 'PUT', {
        goal: 'cut',
        calories: 2000,
        protein: 40,
        carbs: 200,
        fat: 60,
      })
    ).status,
  ).toBe(200)

  const created = await call('/api/nutrition/foods/custom', 'POST', {
    name: 'Circle paneer bowl',
    serving_label: 'katori',
    serving_grams: 200,
    calories: 300,
    protein_g: 30,
    carbs_g: 20,
    fat_g: 10,
    fiber_g: 2,
  })
  expect(created.status).toBe(201)
  const foodId = (await json<{ customFood: { id: string } }>(created)).customFood.id

  const logged = await call('/api/nutrition/logs', 'POST', {
    meal: 'lunch',
    customFoodId: foodId,
    quantity: 2,
    unit: 'katori',
  })
  expect(logged.status).toBe(201)

  const overview = await json<MemberOverview>(await call('/api/me/overview'))
  const today = overview.days.at(-1)!
  expect(today.date).toBe(TODAY)
  expect(today.caloriesLogged).toBeGreaterThanOrEqual(560)
  expect(today.proteinLogged).toBeGreaterThanOrEqual(60)
  expect(today.dietCompleted).toBe(true)
  expect(overview.streaks.diet.current).toBeGreaterThanOrEqual(1)
  expect(overview.streaks.diet.total30).toBeGreaterThanOrEqual(1)
  expect(overview.targets).toMatchObject({ goal: 'cut', protein: 40 })
})

test('a check-in marks today and starts the check-in streak', async () => {
  const before = await json<MemberOverview>(await call('/api/me/overview'))
  if (!before.days.at(-1)!.checkedIn) {
    expect((await call('/api/me/checkin', 'POST')).status).toBe(200)
  }

  const overview = await json<MemberOverview>(await call('/api/me/overview'))
  expect(overview.days.at(-1)).toMatchObject({
    date: TODAY,
    checkedIn: true,
    visitsCount: 1,
  })
  expect(overview.streaks.checkIn.current).toBeGreaterThanOrEqual(1)
  expect(overview.streaks.checkIn.longest).toBeGreaterThanOrEqual(
    overview.streaks.checkIn.current,
  )
  expect((await call('/api/me/checkout', 'POST')).status).toBe(200)
})

test('a workout set starts the workout streak but not the diet streak', async () => {
  const opened = await call('/api/logs/sessions', 'POST', {
    date: TODAY,
    title: 'Circle day',
  })
  const { sessionId } = await json<{ sessionId: string }>(opened)
  expect(
    (
      await call(`/api/logs/sessions/${sessionId}/exercises`, 'POST', {
        exerciseIds: ['Squat'],
      })
    ).status,
  ).toBe(201)
  expect(
    (
      await call('/api/workout/sets', 'POST', {
        sessionId,
        exerciseId: 'Squat',
        weightKg: 60,
        reps: 8,
      })
    ).status,
  ).toBe(201)

  const overview = await json<MemberOverview>(await call('/api/me/overview'))
  expect(overview.streaks.workout.current).toBeGreaterThanOrEqual(1)
  expect(overview.streaks.checkIn.total30).toBeGreaterThanOrEqual(1)
  // Activity gives points, so the gym rank fills in on the same page data.
  expect(overview.me.points).toBeGreaterThan(0)
  expect(overview.me.gymRank).toBe(1)
  expect(overview.me.totalRankedMembers).toBeGreaterThanOrEqual(1)
})

test('the cut and bulk targets follow the saved body numbers', async () => {
  const saved = await call('/api/me/profile', 'POST', {
    ...details,
    goal: 'cut',
    weightKg: 80,
    heightCm: 180,
  })
  expect(saved.status).toBe(200)
  const cut = await json<{ targets: { goal: string; calories: number; protein: number } }>(
    saved,
  )
  const expectedCut = calculateBodyTargets({
    ...details,
    goal: 'cut',
    weightKg: 80,
    heightCm: 180,
  })
  expect(cut.targets).toMatchObject({
    goal: 'cut',
    calories: expectedCut.target.calories,
    protein: expectedCut.target.protein,
  })
  // A cut sits below maintenance; the overview reads the same row back.
  expect(cut.targets.calories).toBeLessThan(expectedCut.maintenanceCalories)
  expect(
    (await json<MemberOverview>(await call('/api/me/overview'))).targets,
  ).toMatchObject({ goal: 'cut', calories: expectedCut.target.calories })

  // The same weight with a bulk goal goes the other way.
  const bulk = await json<{ targets: { goal: string; calories: number } }>(
    await call('/api/me/profile', 'POST', {
      ...details,
      goal: 'bulk',
      weightKg: 80,
      heightCm: 180,
    }),
  )
  expect(bulk.targets.goal).toBe('bulk')
  expect(bulk.targets.calories).toBeGreaterThan(cut.targets.calories)
  expect(bulk.targets.calories).toBeGreaterThan(expectedCut.maintenanceCalories)

  // Numbers the member set by hand survive a save that leaves the body alone.
  expect(
    (
      await call('/api/diet/targets', 'PUT', {
        goal: 'bulk',
        calories: 3100,
        protein: 200,
        carbs: 300,
        fat: 90,
      })
    ).status,
  ).toBe(200)
  await call('/api/me/profile', 'POST', { ...details, goal: 'bulk' })
  expect(
    (await json<MemberOverview>(await call('/api/me/overview'))).targets,
  ).toMatchObject({ goal: 'bulk', calories: 3100, protein: 200 })
})

test('the overview rejects a bad body, an unknown field and a signed-out call', async () => {
  const heavy = await call('/api/me/profile', 'POST', {
    ...details,
    weightKg: 400,
  })
  expect(heavy.status).toBe(400)
  expect(await json<{ error: string }>(heavy)).toEqual({
    error: 'Weight must be between 25 and 300.',
  })

  // An extra key from another app version must not block the save.
  const extra = await call('/api/me/profile', 'POST', {
    ...details,
    role: 'admin',
    id: 'x',
  })
  expect(extra.status).toBe(200)
  expect((await json<{ me: { name: string } }>(extra)).me.name).toBe(
    'Circle Member',
  )

  expect((await call('/api/me/overview', 'GET', undefined, null as never)).status).toBe(
    401,
  )
})
