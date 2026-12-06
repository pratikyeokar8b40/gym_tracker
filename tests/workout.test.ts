import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import type { Env } from '../src/worker/auth'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'workout-db',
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
        env: { DB: { type: 'd1', name: 'gym-workout-test' } },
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

type Day = {
  date: string
  daysWithWorkouts: string[]
  stats: { exercises: number; workingSets: number; volumeKg: number; prs: number }
  sessions: {
    id: string
    title: string
    exercises: {
      exerciseId: string
      previous: { date: string; sets: { weightKg: number; reps: number }[] } | null
      sets: {
        id: string
        setNumber: number
        setType: string
        weightKg: number
        reps: number
        estimated1rm: number
        isPr: boolean
      }[]
    }[]
  }[]
}

const dayOf = async (date: string) =>
  (await (await call(`/api/logs/by-date?date=${date}`, 'owner-workout')).json()) as Day

const DAY_ONE = '2026-01-15'
const DAY_TWO = '2026-01-17'
let sessionId = ''

test('workout routes require a signed-in, active member', async () => {
  for (const [path, method] of [
    ['/api/logs/by-date', 'GET'],
    ['/api/logs/sessions', 'POST'],
    ['/api/logs/sets', 'POST'],
    ['/api/routines', 'GET'],
    ['/api/routines', 'POST'],
  ] as const) {
    expect((await call(path, undefined, method)).status).toBe(401)
  }
  expect((await call('/api/routines', 'owner-workout')).status).toBe(200)
})

test('a day session takes exercises from the catalog and logs sets', async () => {
  const opened = await call('/api/logs/sessions', 'owner-workout', 'POST', {
    date: DAY_ONE,
    title: 'Push',
  })
  expect(opened.status).toBe(201)
  const body = (await opened.json()) as { sessionId: string; day: Day }
  sessionId = body.sessionId
  expect(body.day.stats).toEqual({ exercises: 0, workingSets: 0, volumeKg: 0, prs: 0 })

  // Re-opening the same date does not create a second session.
  const again = await call('/api/logs/sessions', 'owner-workout', 'POST', { date: DAY_ONE })
  expect(again.status).toBe(200)

  const added = await call(
    `/api/logs/sessions/${sessionId}/exercises`,
    'owner-workout',
    'POST',
    { exerciseIds: ['Bench_Press', 'Squat', 'Bench_Press'] },
  )
  expect(added.status).toBe(201)
  const afterAdd = (await added.json()) as { added: number; day: Day }
  expect(afterAdd.added).toBe(2)
  expect(afterAdd.day.sessions[0]!.exercises.map((e) => e.exerciseId)).toEqual([
    'Bench_Press',
    'Squat',
  ])

  for (const body of [
    { sessionId, exerciseId: 'Bench_Press', weightKg: -1, reps: 10 },
    { sessionId, exerciseId: 'Bench_Press', weightKg: 60, reps: 0 },
    { sessionId, exerciseId: 'Bench_Press', weightKg: 60, reps: 2.5 },
    { sessionId, exerciseId: 'Bench_Press', weightKg: 60, reps: 10, rpe: 20 },
  ]) {
    expect(
      (await call('/api/logs/sets', 'owner-workout', 'POST', body)).status,
    ).toBe(400)
  }
  expect(
    (
      await call('/api/logs/sets', 'owner-workout', 'POST', {
        sessionId: 'missing-session',
        exerciseId: 'Bench_Press',
        weightKg: 60,
        reps: 10,
      })
    ).status,
  ).toBe(404)

  const first = await call('/api/logs/sets', 'owner-workout', 'POST', {
    sessionId,
    exerciseId: 'Bench_Press',
    weightKg: 60,
    reps: 10,
  })
  expect(first.status).toBe(201)
  const one = (await first.json()) as {
    pr: boolean
    set: { estimated1rm: number; setNumber: number }
    stats: Day['stats']
  }
  // Epley: 60 * (1 + 10 / 30) = 80.
  expect(one.set.estimated1rm).toBe(80)
  expect(one.set.setNumber).toBe(1)
  expect(one.pr).toBe(false)
  expect(one.stats.workingSets).toBe(1)

  const second = await call('/api/logs/sets', 'owner-workout', 'POST', {
    sessionId,
    exerciseId: 'Bench_Press',
    weightKg: 70,
    reps: 10,
  })
  const two = (await second.json()) as {
    pr: boolean
    set: { estimated1rm: number; setNumber: number; isPr: boolean }
  }
  expect(two.set.estimated1rm).toBe(93.3)
  expect(two.set.setNumber).toBe(2)
  expect(two.pr).toBe(true)
  expect(two.set.isPr).toBe(true)

  // A warm-up never counts as a record and never adds volume.
  const warm = await call('/api/logs/sets', 'owner-workout', 'POST', {
    sessionId,
    exerciseId: 'Bench_Press',
    setType: 'warmup',
    weightKg: 100,
    reps: 1,
  })
  const warmBody = (await warm.json()) as { pr: boolean; day: Day }
  expect(warmBody.pr).toBe(false)
  expect(warmBody.day.stats.workingSets).toBe(2)
  expect(warmBody.day.stats.volumeKg).toBe(1300)
  expect(warmBody.day.stats.prs).toBe(1)
  expect(warmBody.day.stats.exercises).toBe(2)
})

test('the next workout sees the previous sets and history builds a series', async () => {
  const opened = (await (
    await call('/api/logs/sessions', 'owner-workout', 'POST', { date: DAY_TWO })
  ).json()) as { sessionId: string }
  await call(`/api/logs/sessions/${opened.sessionId}/exercises`, 'owner-workout', 'POST', {
    exerciseIds: ['Bench_Press'],
  })
  const logged = await call('/api/logs/sets', 'owner-workout', 'POST', {
    sessionId: opened.sessionId,
    exerciseId: 'Bench_Press',
    weightKg: 65,
    reps: 8,
  })
  expect(logged.status).toBe(201)

  const day = await dayOf(DAY_TWO)
  const bench = day.sessions[0]!.exercises[0]!
  expect(bench.previous?.date).toBe(DAY_ONE)
  expect(bench.previous?.sets.map((set) => set.weightKg)).toEqual([60, 70, 100])

  const january = await dayOf(DAY_ONE)
  expect(january.daysWithWorkouts).toEqual([DAY_ONE, DAY_TWO])

  const history = (await (
    await call('/api/logs/exercises/Bench_Press/history', 'owner-workout')
  ).json()) as {
    series: { date: string; maxWeightKg: number; estimated1rm: number }[]
    records: { maxWeightKg: number; maxEstimated1rm: number; sessions: number }
    lastSession: { date: string } | null
  }
  expect(history.series.map((point) => point.date)).toEqual([DAY_ONE, DAY_TWO])
  expect(history.records.maxWeightKg).toBe(70)
  expect(history.records.maxEstimated1rm).toBe(93.3)
  expect(history.records.sessions).toBe(2)
  expect(history.lastSession?.date).toBe(DAY_TWO)
})

test('sets and exercises can be removed, and other members cannot touch them', async () => {
  // Activate a second account so the isolation check is a real member.
  await call('/api/me', 'other-workout')
  const members = (await (
    await call('/api/admin/members', 'owner-workout')
  ).json()) as { members: { id: string; active: boolean }[] }
  const other = members.members.find((row) => !row.active)!
  expect(
    (
      await call(`/api/admin/members/${other.id}`, 'owner-workout', 'PATCH', {
        active: true,
      })
    ).status,
  ).toBe(200)

  const day = await dayOf(DAY_ONE)
  const bench = day.sessions[0]!.exercises[0]!
  const warmSet = bench.sets.find((set) => set.setType === 'warmup')!

  // A different account cannot delete this set.
  expect(
    (await call(`/api/logs/sets/${warmSet.id}`, 'other-workout', 'DELETE')).status,
  ).toBe(404)

  const removedSet = await call(`/api/logs/sets/${warmSet.id}`, 'owner-workout', 'DELETE')
  expect(removedSet.status).toBe(200)
  const afterSet = (await removedSet.json()) as { day: Day }
  expect(afterSet.day.stats.workingSets).toBe(2)

  const removedExercise = await call(
    `/api/logs/sessions/${sessionId}/exercises/Squat`,
    'owner-workout',
    'DELETE',
  )
  expect(removedExercise.status).toBe(200)
  const afterExercise = (await removedExercise.json()) as { day: Day }
  expect(afterExercise.day.sessions[0]!.exercises.map((e) => e.exerciseId)).toEqual([
    'Bench_Press',
  ])
})

test('a set logged in MY LOG is the best set on the movement page', async () => {
  const opened = (await (
    await call('/api/logs/sessions', 'owner-workout', 'POST', { date: '2026-02-02' })
  ).json()) as { sessionId: string }
  await call(`/api/logs/sessions/${opened.sessionId}/exercises`, 'owner-workout', 'POST', {
    exerciseIds: ['Overhead_Press'],
  })

  const logged = await call('/api/logs/sets', 'owner-workout', 'POST', {
    sessionId: opened.sessionId,
    exerciseId: 'Overhead_Press',
    weightKg: 80,
    reps: 5,
  })
  expect(logged.status).toBe(201)

  type Mine = { best: { weightKg: number; reps: number; e1rm: number } | null; count: number }
  const mine = (await (
    await call('/api/me/sets?exerciseId=Overhead_Press', 'owner-workout')
  ).json()) as Mine
  expect(mine.best).toMatchObject({ weightKg: 80, reps: 5, e1rm: 93.3 })
  expect(mine.count).toBe(1)

  // A heavier set from the movement page becomes the record for MY LOG too.
  const quick = await call('/api/me/progress', 'owner-workout', 'POST', {
    workout: 'Overhead Press',
    exerciseId: 'Overhead_Press',
    weightKg: 85,
    reps: 3,
  })
  const quickBody = (await quick.json()) as { pr: boolean; best: { weightKg: number } }
  expect(quickBody.pr).toBe(true)
  expect(quickBody.best.weightKg).toBe(85)

  const next = await call('/api/logs/sets', 'owner-workout', 'POST', {
    sessionId: opened.sessionId,
    exerciseId: 'Overhead_Press',
    weightKg: 90,
    reps: 2,
  })
  const nextBody = (await next.json()) as { pr: boolean }
  expect(nextBody.pr).toBe(true)

  // And the other direction: a lighter quick log is neither a PR nor the best.
  const lighter = await call('/api/me/progress', 'owner-workout', 'POST', {
    workout: 'Overhead Press',
    exerciseId: 'Overhead_Press',
    weightKg: 92,
    reps: 1,
  })
  const lighterBody = (await lighter.json()) as {
    pr: boolean
    best: { weightKg: number; reps: number }
  }
  expect(lighterBody.pr).toBe(false)
  expect(lighterBody.best).toMatchObject({ weightKg: 90, reps: 2 })
})

test('routines save a split and pre-populate a new day', async () => {
  const created = await call('/api/routines', 'owner-workout', 'POST', {
    name: 'Push — Chest & Triceps',
    dayOfWeek: 1,
    exercises: [
      { exerciseId: 'Bench_Press', targetSets: 4, targetReps: 6, defaultRestSec: 120 },
      { exerciseId: 'Triceps_Pushdown', targetSets: 3, targetReps: 12 },
    ],
  })
  expect(created.status).toBe(201)
  const { routine } = (await created.json()) as { routine: { id: string } }

  expect(
    (await call('/api/routines', 'owner-workout', 'POST', { name: 'A' })).status,
  ).toBe(400)
  expect(
    (
      await call('/api/routines', 'owner-workout', 'POST', {
        name: 'Bad day',
        dayOfWeek: 9,
        exercises: [{ exerciseId: 'Bench_Press' }],
      })
    ).status,
  ).toBe(400)

  const list = (await (
    await call('/api/routines', 'owner-workout')
  ).json()) as {
    routines: { id: string; name: string; exercises: { targetSets: number }[] }[]
  }
  expect(list.routines).toHaveLength(1)
  expect(list.routines[0]!.exercises).toHaveLength(2)
  expect(list.routines[0]!.exercises[0]!.targetSets).toBe(4)

  const opened = await call('/api/logs/sessions', 'owner-workout', 'POST', {
    date: '2026-01-19',
    routineId: routine.id,
  })
  const body = (await opened.json()) as { day: Day }
  expect(body.day.sessions[0]!.exercises.map((e) => e.exerciseId)).toEqual([
    'Bench_Press',
    'Triceps_Pushdown',
  ])

  // Another account's routine id is ignored rather than leaking its exercises.
  const foreign = await call('/api/logs/sessions', 'other-workout', 'POST', {
    date: '2026-01-20',
    routineId: routine.id,
  })
  const foreignBody = (await foreign.json()) as { day: Day }
  expect(foreignBody.day.sessions[0]!.exercises).toHaveLength(0)
})

test('the streak endpoint counts today and returns a 90-day heatmap', async () => {
  const istToday = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10)
  const opened = await call('/api/logs/sessions', 'owner-workout', 'POST', {
    date: istToday,
  })
  const { sessionId: todaySession } = (await opened.json()) as { sessionId: string }
  await call('/api/logs/sets', 'owner-workout', 'POST', {
    sessionId: todaySession,
    exerciseId: 'Bench_Press',
    weightKg: 100,
    reps: 5,
  })

  const response = await call('/api/workout/streak', 'owner-workout')
  expect(response.status).toBe(200)
  const streak = (await response.json()) as {
    current: number
    longest: number
    trainedToday: boolean
    weekSets: number
    totalDays: number
    days: { date: string; sets: number; logged: boolean }[]
    weekProgress: { days: boolean[]; completedCount: number; weeklyTarget: number }
    heatmap: { date: string; setsCount: number; volumeKg: number }[]
    restDaysAllowed: number
  }
  expect(streak.current).toBe(1)
  expect(streak.longest).toBeGreaterThanOrEqual(1)
  expect(streak.trainedToday).toBe(true)
  expect(streak.days).toHaveLength(90)
  expect(streak.days[streak.days.length - 1]).toMatchObject({
    date: istToday,
    logged: true,
  })
  expect(streak.days[streak.days.length - 1]!.sets).toBeGreaterThanOrEqual(1)
  expect(streak.weekSets).toBeGreaterThanOrEqual(1)

  // The 7-day tracker and the volume heatmap come back in the spec's shape.
  expect(streak.weekProgress.days).toHaveLength(7)
  expect(streak.weekProgress.days.filter(Boolean)).toHaveLength(
    streak.weekProgress.completedCount,
  )
  expect(streak.weekProgress.completedCount).toBeGreaterThanOrEqual(1)
  expect(streak.weekProgress.weeklyTarget).toBe(5)
  expect(streak.restDaysAllowed).toBe(2)
  expect(streak.heatmap).toHaveLength(90)
  const lastCell = streak.heatmap[streak.heatmap.length - 1]!
  expect(lastCell.date).toBe(istToday)
  expect(lastCell.setsCount).toBeGreaterThanOrEqual(1)
  expect(lastCell.volumeKg).toBeGreaterThanOrEqual(0)

  // The day payload carries the sparkline points for each movement card.
  const dayResponse = await call(
    `/api/workout/day?date=${istToday}`,
    'owner-workout',
  )
  expect(dayResponse.status).toBe(200)
  const dayBody = (await dayResponse.json()) as {
    sessions: {
      exercises: {
        exerciseId: string
        recent?: { date: string; best1rm: number }[]
      }[]
    }[]
  }
  const bench = dayBody.sessions[0]!.exercises.find(
    (item) => item.exerciseId === 'Bench_Press',
  )
  expect(bench?.recent?.length).toBeGreaterThanOrEqual(1)
  expect(bench?.recent?.[bench.recent.length - 1]?.date).toBe(istToday)

  // The same summary is served on the older path used by the log page.
  expect((await call('/api/logs/streak', 'owner-workout')).status).toBe(200)
  expect((await call('/api/workout/streak')).status).toBe(401)
})

test('a cached packaged food is served without the network and can be imported', async () => {
  const code = '8901234567890'
  const product = {
    code,
    name: 'Test Protein Bar',
    brand: 'IRONHOUSE Labs',
    servingGrams: 60,
    calories: 210,
    protein: 20,
    carbs: 18,
    fat: 7,
    fiber: 5,
  }
  await env.DB!.prepare(
    `INSERT OR REPLACE INTO nutrition_cache (key, kind, payload, fetched_at)
     VALUES (?, 'product', ?, ?)`,
  )
    .bind(`barcode:${code}`, JSON.stringify(product), Date.now())
    .run()

  const found = await call(`/api/nutrition/barcode/${code}`, 'owner-workout')
  expect(found.status).toBe(200)
  const foundBody = (await found.json()) as {
    food: { id: string; name: string; calories: number }
    cached: boolean
  }
  expect(foundBody.cached).toBe(true)
  expect(foundBody.food).toMatchObject({
    id: `off:${code}`,
    name: 'Test Protein Bar',
    calories: 210,
  })

  const imported = await call('/api/nutrition/import', 'owner-workout', 'POST', { code })
  expect(imported.status).toBe(201)
  const importedBody = (await imported.json()) as {
    customFood: { id: string; name: string; servingUnit: string; protein: number }
  }
  expect(importedBody.customFood).toMatchObject({
    name: 'Test Protein Bar',
    servingUnit: 'serving',
    protein: 20,
  })

  // Importing the same barcode again reuses the member's dish.
  const again = await call('/api/nutrition/import', 'owner-workout', 'POST', { code })
  const againBody = (await again.json()) as { customFood: { id: string } }
  expect(againBody.customFood.id).toBe(importedBody.customFood.id)

  expect(
    (await call('/api/nutrition/barcode/0000000000000', 'owner-workout')).status,
  ).toBe(404)
  expect((await call('/api/nutrition/import', 'owner-workout', 'POST', {})).status).toBe(400)
})
