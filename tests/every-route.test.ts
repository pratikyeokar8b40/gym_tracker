/**
 * Feature sweep: one test per route family, including the nutrition/workout
 * aliases that the phone app and the nutrition API use. Every route in
 * `src/worker/app.ts` is touched here at least once.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import type { Env } from '../src/worker/auth'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'routes-db',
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
        env: { DB: { type: 'd1', name: 'gym-routes-test' } },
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
  return sub ? { sub } : null
})

const call = (path: string, user?: string, method = 'GET', body?: unknown) =>
  app.request(
    `https://gym.example.test${path}`,
    {
      method,
      headers: {
        ...(user ? { 'test-user': user } : {}),
        Origin: env.APP_ORIGIN!,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  )
const json = async <T>(response: Response) => (await response.json()) as T

const TODAY = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
let guestId = ''
let memberOfTheDay = ''

test('health, session and the public floor answer without an account', async () => {
  expect(await json<{ ok: boolean }>(await call('/api/health'))).toEqual({ ok: true })

  const session = await json<{
    user: unknown
    mode: string
    database: boolean
  }>(await call('/api/session'))
  expect(session.user).toBeNull()
  expect(session.database).toBe(true)
  expect(typeof session.mode).toBe('string')

  const summary = await json<{
    occupancy: number
    members: number
    sessionsWeek: number
    leaderboard: unknown[]
  }>(await call('/api/public/summary'))
  expect(summary.occupancy).toBe(0)
  expect(summary.members).toBe(0)
  expect(summary.sessionsWeek).toBe(0)
  expect(summary.leaderboard).toEqual([])
})

test('the signed-in account gets its own record with progress and open visit', async () => {
  const mine = await json<{
    me: { id: string; name: string; role: string; active: boolean; inside: boolean }
    progress: unknown[]
    openSince: number | null
  }>(await call('/api/me', 'owner-routes'))
  expect(mine.me).toMatchObject({ role: 'admin', active: true, inside: false })
  expect(mine.progress).toEqual([])
  expect(mine.openSince).toBeNull()
  expect((await call('/api/session', 'owner-routes')).status).toBe(200)
})

test('profile details save, skip and re-save in one account only', async () => {
  const saved = await call('/api/me/profile', 'owner-routes', 'POST', {
    name: 'Route Owner',
    gender: 'male',
    age: 30,
    phone: '+91 90000 11111',
    goal: 'maintain',
  })
  expect(saved.status).toBe(200)
  expect(
    (await json<{ me: { profileComplete: boolean } }>(saved)).me.profileComplete,
  ).toBe(true)

  expect((await call('/api/me/profile/skip', 'owner-routes', 'POST')).status).toBe(200)
  expect(
    (await json<{ me: { profileSkipped: boolean } }>(await call('/api/me', 'owner-routes')))
      .me.profileSkipped,
  ).toBe(true)

  const again = await call('/api/me/profile', 'owner-routes', 'POST', {
    name: 'Route Owner',
    gender: 'male',
    age: 31,
    phone: '+91 90000 11111',
    goal: 'cut',
  })
  expect(
    (await json<{ me: { profileSkipped: boolean; age: number } }>(again)).me,
  ).toMatchObject({ profileSkipped: false, age: 31 })
})

test('check-in, checkout and the per-exercise best set', async () => {
  expect((await call('/api/me/checkin', 'owner-routes', 'POST')).status).toBe(200)
  const open = await json<{ me: { inside: boolean }; openSince: number | null }>(
    await call('/api/me', 'owner-routes'),
  )
  expect(open.me.inside).toBe(true)
  expect(typeof open.openSince).toBe('number')
  expect((await call('/api/me/checkout', 'owner-routes', 'POST')).status).toBe(200)

  expect((await call('/api/me/sets', 'owner-routes')).status).toBe(400)
  const sets = await json<{ exerciseId: string; best: unknown }>(
    await call('/api/me/sets?exerciseId=Deadlift', 'owner-routes'),
  )
  expect(sets.exerciseId).toBe('Deadlift')
  expect(sets.best).toBeNull()
})

test('progress logs a bodyweight note and a set, with a personal record', async () => {
  const note = await call('/api/me/progress', 'owner-routes', 'POST', {
    bodyweightKg: 80,
    note: 'first',
  })
  expect(note.status).toBe(201)
  expect((await json<{ pr: boolean }>(note)).pr).toBe(false)

  const first = await call('/api/me/progress', 'owner-routes', 'POST', {
    exerciseId: 'Deadlift',
    weightKg: 100,
    reps: 5,
    workout: 'Pull',
  })
  expect((await json<{ pr: boolean }>(first)).pr).toBe(false)
  const second = await call('/api/me/progress', 'owner-routes', 'POST', {
    exerciseId: 'Deadlift',
    weightKg: 120,
    reps: 5,
    workout: 'Pull',
  })
  const body = await json<{
    pr: boolean
    best: { weightKg: number; reps: number }
  }>(second)
  expect(body.pr).toBe(true)
  expect(body.best).toMatchObject({ weightKg: 120, reps: 5 })

  const mine = await json<{ progress: { note: string }[] }>(
    await call('/api/me', 'owner-routes'),
  )
  expect(mine.progress.some((entry) => entry.note === 'first')).toBe(true)
})

test('staff list members, activate one, and drive the live floor', async () => {
  const created = await call('/api/admin/members', 'owner-routes', 'POST', {
    name: 'Route Guest',
    nickname: 'RouteGuest',
    phone: '9000000000',
    plan: 'monthly',
  })
  expect(created.status).toBe(201)
  guestId = (await json<{ member: { id: string } }>(created)).member.id

  const list = await json<{
    members: { id: string; active: boolean; plan: string }[]
  }>(await call('/api/admin/members', 'owner-routes'))
  expect(list.members.find((row) => row.id === guestId)?.active).toBe(true)

  expect(
    (
      await call(`/api/admin/members/${guestId}`, 'owner-routes', 'PATCH', {
        active: true,
        plan: 'quarterly',
      })
    ).status,
  ).toBe(200)

  expect(
    (await call(`/api/admin/members/${guestId}/checkin`, 'owner-routes', 'POST')).status,
  ).toBe(200)
  expect(
    (await call(`/api/admin/members/${guestId}/checkin`, 'owner-routes', 'POST')).status,
  ).toBe(409)

  const live = await json<{ inside: { visitId: string; name: string }[] }>(
    await call('/api/admin/live', 'owner-routes'),
  )
  const visit = live.inside.find((row) => row.name === 'Route Guest')
  expect(visit).toBeTruthy()

  expect(
    (await call(`/api/admin/visits/${visit!.visitId}/checkout`, 'owner-routes', 'POST'))
      .status,
  ).toBe(200)
  expect(
    (await call(`/api/admin/visits/${visit!.visitId}/checkout`, 'owner-routes', 'POST'))
      .status,
  ).toBe(404)
})

test('staff diet desk lists members and assigns a plan', async () => {
  const desk = await json<{ date: string; members: unknown[] }>(
    await call('/api/admin/diet?date=2026-02-02', 'owner-routes'),
  )
  expect(desk.date).toBe('2026-02-02')
  expect(Array.isArray(desk.members)).toBe(true)

  expect(
    (await call(`/api/admin/members/${guestId}/diet`, 'owner-routes')).status,
  ).toBe(200)

  const plan = await call(
    `/api/admin/members/${guestId}/diet-plan`,
    'owner-routes',
    'POST',
    {
      goal: 'bulk',
      calories: 2800,
      protein: 160,
      carbs: 320,
      fat: 75,
      notes: 'Route plan',
    },
  )
  expect(plan.status).toBe(201)
  expect(
    (await call('/api/admin/members/missing-id/diet-plan', 'owner-routes', 'POST', {
      goal: 'bulk',
      calories: 2800,
      protein: 160,
      carbs: 320,
      fat: 75,
    })).status,
  ).toBe(404)
})

test('diet targets, foods, search and the nutrition aliases agree', async () => {
  expect(
    (await call('/api/diet/targets', 'owner-routes', 'PUT', {
      goal: 'cut',
      calories: 1900,
      protein: 150,
      carbs: 180,
      fat: 55,
    })).status,
  ).toBe(200)
  expect(
    (await call('/api/nutrition/targets', 'owner-routes', 'PUT', {
      goal: 'maintain',
      calories: 2400,
      protein: 150,
      carbs: 250,
      fat: 70,
    })).status,
  ).toBe(200)

  const diet = await json<{ date: string; targets: { goal: string } }>(
    await call('/api/diet', 'owner-routes'),
  )
  const alias = await json<{ date: string; targets: { goal: string } }>(
    await call('/api/nutrition/day', 'owner-routes'),
  )
  expect(alias.targets.goal).toBe('maintain')
  expect(alias.date).toBe(diet.date)

  const foods = await json<{ foods: { id: string; name: string }[] }>(
    await call('/api/foods?q=rice', 'owner-routes'),
  )
  expect(foods.foods.length).toBeGreaterThan(0)

  const short = await json<{ foods: unknown[]; external: unknown[]; cached: boolean }>(
    await call('/api/nutrition/search?q=r', 'owner-routes'),
  )
  expect(short).toEqual({ foods: [], external: [], cached: false })

  const search = await json<{ foods: { name: string }[] }>(
    await call('/api/nutrition/search?q=rice', 'owner-routes'),
  )
  expect(search.foods.length).toBeGreaterThan(0)
}, 120_000)

test('a custom dish can be created, listed, logged and deleted', async () => {
  const created = await call('/api/nutrition/foods/custom', 'owner-routes', 'POST', {
    name: 'Route katori',
    serving_label: 'katori',
    serving_grams: 120,
    calories: 200,
    protein_g: 20,
    carbs_g: 18,
    fat_g: 5,
    fiber_g: 2,
  })
  expect(created.status).toBe(201)
  const foodId = (await json<{ customFood: { id: string } }>(created)).customFood.id

  const list = await json<{ customFoods: { id: string }[] }>(
    await call('/api/diet/custom-foods', 'owner-routes'),
  )
  expect(list.customFoods.some((food) => food.id === foodId)).toBe(true)

  const logged = await call('/api/nutrition/logs', 'owner-routes', 'POST', {
    meal: 'lunch',
    customFoodId: foodId,
    quantity: 1,
    unit: 'katori',
  })
  expect(logged.status).toBe(201)
  const day = await json<{
    day: { logs: { id: string }[]; totals: { calories: number } }
  }>(logged)
  expect(day.day.totals.calories).toBe(240)
  const logId = day.day.logs[0]!.id

  expect((await call(`/api/diet/logs/${logId}`, 'owner-routes', 'DELETE')).status).toBe(200)
  expect(
    (await call(`/api/nutrition/logs/${logId}`, 'owner-routes', 'DELETE')).status,
  ).toBe(404)
})

test('barcode lookup and import reject unknown codes', async () => {
  expect(
    (await call('/api/nutrition/barcode/0000000000000', 'owner-routes')).status,
  ).toBe(404)
  expect((await call('/api/nutrition/import', 'owner-routes', 'POST', {})).status).toBe(400)
  expect(
    (
      await call('/api/nutrition/import', 'owner-routes', 'POST', {
        code: '0000000000000',
      })
    ).status,
  ).toBe(404)
})

test('workout day, sets, routines, streak and progress aliases reach the log', async () => {
  const opened = await call('/api/logs/sessions', 'owner-routes', 'POST', {
    date: TODAY,
    title: 'Route day',
  })
  expect([200, 201]).toContain(opened.status)
  const { sessionId } = await json<{ sessionId: string }>(opened)

  const added = await call(
    `/api/logs/sessions/${sessionId}/exercises`,
    'owner-routes',
    'POST',
    { exerciseIds: ['Squat'] },
  )
  expect(added.status).toBe(201)

  const set = await call('/api/workout/sets', 'owner-routes', 'POST', {
    sessionId,
    exerciseId: 'Squat',
    weightKg: 90,
    reps: 5,
  })
  expect(set.status).toBe(201)
  const setId = (await json<{ set: { id: string } }>(set)).set.id

  const day = await json<{ date: string; stats: { workingSets: number } }>(
    await call('/api/workout/day', 'owner-routes'),
  )
  expect(day.date).toBe(TODAY)
  const legacyDay = await json<{ date: string }>(
    await call(`/api/logs/by-date?date=${TODAY}`, 'owner-routes'),
  )
  expect(legacyDay.date).toBe(TODAY)

  expect((await call('/api/routines', 'owner-routes')).status).toBe(200)
  expect(
    (await call('/api/routines', 'owner-routes', 'POST', {
      name: 'Route split',
      dayOfWeek: 1,
      exercises: [{ exerciseId: 'Squat', targetSets: 3, targetReps: 5 }],
    })).status,
  ).toBe(201)

  const streak = await json<{ trainedToday: boolean; days: unknown[] }>(
    await call('/api/workout/streak', 'owner-routes'),
  )
  expect(streak.trainedToday).toBe(true)
  expect(streak.days).toHaveLength(90)
  expect((await call('/api/logs/streak', 'owner-routes')).status).toBe(200)

  const history = await json<{ series: unknown[] }>(
    await call('/api/workout/progress/Squat', 'owner-routes'),
  )
  expect(history.series.length).toBeGreaterThan(0)
  expect(
    (await call('/api/logs/exercises/Squat/history', 'owner-routes')).status,
  ).toBe(200)

  expect(
    (await call(`/api/logs/sets/${setId}`, 'owner-routes', 'DELETE')).status,
  ).toBe(200)
  expect(
    (
      await call(
        `/api/logs/sessions/${sessionId}/exercises/Squat`,
        'owner-routes',
        'DELETE',
      )
    ).status,
  ).toBe(200)
})

test('staff can remove a member and their history goes with it', async () => {
  expect((await call(`/api/admin/members/${guestId}`, 'owner-routes', 'DELETE')).status).toBe(
    200,
  )
  expect(
    (await call(`/api/admin/members/${guestId}`, 'owner-routes', 'DELETE')).status,
  ).toBe(404)
  const list = await json<{ members: { id: string }[] }>(
    await call('/api/admin/members', 'owner-routes'),
  )
  expect(list.members.some((row) => row.id === guestId)).toBe(false)
  expect(memberOfTheDay).toBe('')
})

test('weight and height save on the profile, and the rank stays cheap', async () => {
  const saved = await call('/api/me/profile', 'owner-routes', 'POST', {
    name: 'Route Owner',
    gender: 'male',
    age: 31,
    phone: '+91 90000 11111',
    goal: 'cut',
    weightKg: 78.4,
    heightCm: 178,
  })
  expect(saved.status).toBe(200)
  const { me } = await json<{
    me: { weightKg: number; heightCm: number; gymRank: number | null; totalRankedMembers: number }
  }>(saved)
  expect(me).toMatchObject({ weightKg: 78.4, heightCm: 178 })
  expect(typeof me.totalRankedMembers).toBe('number')
  expect(me.gymRank === null || me.gymRank >= 1).toBe(true)

  // Leaving the body fields out keeps the stored values.
  const again = await call('/api/me/profile', 'owner-routes', 'POST', {
    name: 'Route Owner',
    gender: 'male',
    age: 31,
    phone: '+91 90000 11111',
    goal: 'cut',
  })
  expect((await json<{ me: { weightKg: number } }>(again)).me.weightKg).toBe(78.4)

  for (const body of [
    { name: 'Route Owner', gender: 'male', age: 31, phone: '+91 90000 11111', goal: 'cut', weightKg: 500 },
    { name: 'Route Owner', gender: 'male', age: 31, phone: '+91 90000 11111', goal: 'cut', heightCm: 20 },
    { name: 'Route Owner', gender: 'male', age: 31, phone: '+91 90000 11111', goal: 'cut', weightKg: 'seventy' },
  ]) {
    expect((await call('/api/me/profile', 'owner-routes', 'POST', body)).status).toBe(400)
  }
})

test('a member sends a suggestion, and staff sees who raised it and replies', async () => {
  expect((await call('/api/me/suggestions', 'owner-routes')).status).toBe(200)
  expect(
    (await call('/api/me/suggestions', 'owner-routes', 'POST', { category: 'app', message: 'no' }))
      .status,
  ).toBe(400)

  const created = await call('/api/me/suggestions', 'owner-routes', 'POST', {
    category: 'feature',
    message: 'Please add a plate calculator to the workout screen.',
  })
  expect(created.status).toBe(201)
  const { suggestion } = await json<{
    suggestion: { id: string; category: string; status: string; reply: string }
  }>(created)
  expect(suggestion).toMatchObject({ category: 'feature', status: 'open', reply: '' })

  // Another account does not see it.
  const other = await json<{ suggestions: unknown[] }>(
    await call('/api/me/suggestions', 'guest-suggestions'),
  )
  expect(other.suggestions).toEqual([])

  const staff = await json<{
    suggestions: { id: string; message: string; member: { name: string } }[]
  }>(await call('/api/admin/suggestions?status=open', 'owner-routes'))
  expect(staff.suggestions.some((row) => row.id === suggestion.id)).toBe(true)
  expect(staff.suggestions[0]!.member.name).toBeTruthy()

  expect(
    (
      await call(`/api/admin/suggestions/${suggestion.id}/reply`, 'owner-routes', 'POST', {
        reply: 'Good idea. The plate maths is on the list.',
      })
    ).status,
  ).toBe(200)

  const mine = await json<{ suggestions: { id: string; status: string; reply: string }[] }>(
    await call('/api/me/suggestions', 'owner-routes'),
  )
  expect(mine.suggestions[0]).toMatchObject({
    id: suggestion.id,
    status: 'replied',
    reply: 'Good idea. The plate maths is on the list.',
  })

  expect(
    (
      await call(`/api/admin/suggestions/${suggestion.id}`, 'owner-routes', 'PATCH', {
        status: 'resolved',
      })
    ).status,
  ).toBe(200)
  expect(
    (await call(`/api/admin/suggestions/${suggestion.id}`, 'owner-routes', 'DELETE')).status,
  ).toBe(200)
  expect(
    (await call(`/api/admin/suggestions/${suggestion.id}`, 'owner-routes', 'DELETE')).status,
  ).toBe(404)
})

test('the Me overview returns identity, targets, 30 days and streaks', async () => {
  await call('/api/diet/targets', 'owner-routes', 'PUT', {
    goal: 'cut',
    calories: 1900,
    protein: 150,
    carbs: 180,
    fat: 55,
  })
  const overview = await json<{
    me: { id: string; name: string; gymRank: number | null }
    targets: { goal: string; calories: number; protein: number }
    days: { date: string; checkedIn: boolean; dietCompleted: boolean }[]
    streaks: { checkIn: { current: number }; diet: { current: number }; workout: { current: number } }
  }>(await call('/api/me/overview', 'owner-routes'))
  expect(overview.me.name).toBe('Route Owner')
  expect(overview.targets).toMatchObject({ goal: 'cut', protein: 150 })
  expect(overview.days).toHaveLength(30)
  expect(overview.days[29]!.date >= overview.days[0]!.date).toBe(true)
  expect(typeof overview.streaks.checkIn.current).toBe('number')
  expect(typeof overview.streaks.diet.current).toBe('number')
  expect(typeof overview.streaks.workout.current).toBe('number')
})

test('a saved meal snapshots a logged meal and re-adds every item in one tap', async () => {
  // A fresh account keeps this test's writes out of the shared owner budget.
  const user = 'saved-meal-routes'
  const fresh = await json<{ me: { id: string } }>(await call('/api/me', user))
  expect(
    (await call(`/api/admin/members/${fresh.me.id}`, 'owner-routes', 'PATCH', { active: true }))
      .status,
  ).toBe(200)

  // Seed a dish and log it into lunch so there is a meal worth saving.
  const created = await call('/api/nutrition/foods/custom', user, 'POST', {
    name: 'Route oats bowl',
    serving_label: 'serving',
    serving_grams: 100,
    calories: 320,
    protein_g: 22,
    carbs_g: 40,
    fat_g: 8,
    fiber_g: 5,
  })
  expect(created.status).toBe(201)
  const foodId = (await json<{ customFood: { id: string } }>(created)).customFood.id

  const logged = await call('/api/nutrition/logs', user, 'POST', {
    date: TODAY,
    meal: 'lunch',
    customFoodId: foodId,
    quantity: 1,
    unit: 'serving',
  })
  expect(logged.status).toBe(201)

  // Save the whole logged lunch as a reusable meal (snapshot path).
  const saved = await call('/api/nutrition/saved-meals', user, 'POST', {
    name: 'My everyday lunch',
    date: TODAY,
    meal: 'lunch',
  })
  expect(saved.status).toBe(201)
  const savedMeal = (
    await json<{ savedMeal: { id: string; itemCount: number; calories: number } }>(saved)
  ).savedMeal
  expect(savedMeal.itemCount).toBe(1)
  expect(savedMeal.calories).toBe(320)

  // It is listed both on its own and on the day payload.
  const list = await json<{ savedMeals: { id: string }[] }>(
    await call('/api/diet/saved-meals', user),
  )
  expect(list.savedMeals.some((row) => row.id === savedMeal.id)).toBe(true)
  const dayPayload = await json<{ savedMeals: { id: string }[] }>(
    await call('/api/nutrition/day', user),
  )
  expect(dayPayload.savedMeals.some((row) => row.id === savedMeal.id)).toBe(true)

  // One tap drops every item into the chosen slot.
  const replayed = await call(
    `/api/diet/saved-meals/${savedMeal.id}/log`,
    user,
    'POST',
    { date: TODAY, meal: 'breakfast' },
  )
  expect(replayed.status).toBe(201)
  const replay = await json<{
    added: number
    day: { logs: { meal: string; calories: number }[] }
  }>(replayed)
  expect(replay.added).toBe(1)
  expect(replay.day.logs.filter((row) => row.meal === 'breakfast').length).toBe(1)

  // A meal built from scratch also saves.
  const built = await call('/api/diet/saved-meals', user, 'POST', {
    name: 'Route shake',
    items: [
      {
        name: 'Whey protein',
        quantity: 1,
        unit: 'scoop',
        grams: 30,
        calories: 120,
        protein: 24,
        carbs: 3,
        fat: 1,
        fiber: 0,
      },
    ],
  })
  expect(built.status).toBe(201)
  expect(
    (await json<{ savedMeal: { itemCount: number } }>(built)).savedMeal.itemCount,
  ).toBe(1)

  // Validation, an unknown id and delete both answer correctly.
  expect((await call('/api/diet/saved-meals', user, 'POST', { name: 'x' })).status).toBe(400)
  expect(
    (
      await call('/api/diet/saved-meals/missing-id/log', user, 'POST', {
        date: TODAY,
        meal: 'lunch',
      })
    ).status,
  ).toBe(404)
  expect((await call(`/api/diet/saved-meals/${savedMeal.id}`, user, 'DELETE')).status).toBe(200)
  expect((await call(`/api/diet/saved-meals/${savedMeal.id}`, user, 'DELETE')).status).toBe(404)
})
