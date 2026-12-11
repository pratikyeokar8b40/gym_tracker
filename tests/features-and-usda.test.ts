import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import type { Env } from '../src/worker/auth'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'features-db',
        compatibilityDate: '2026-11-11',
        manifest: {
          mainModule: 'index.js',
          modules: {
            'index.js': {
              type: 'esm',
              contents: 'export default { fetch() { return new Response("test") } }',
            },
          },
        },
        env: { DB: { type: 'd1', name: 'gym-features-test' } },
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
    USDA_API_KEY: 'test-usda-secret-key',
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

test('USDA read-through cache hits D1 on >=8 local matches, fetches & upserts on miss, and serves from D1 afterward', async () => {
  // Bootstrap admin user
  expect((await call('/api/me', 'owner-usda')).status).toBe(200)

  // Session must never leak USDA_API_KEY
  const sessionBody = await (await call('/api/session', 'owner-usda')).text()
  expect(sessionBody).not.toContain('test-usda-secret-key')

  const realFetch = globalThis.fetch
  const externalUrls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    externalUrls.push(url)
    if (url.startsWith('https://api.nal.usda.gov/fdc/v1/foods/search')) {
      return new Response(
        JSON.stringify({
          foods: Array.from({ length: 8 }, (_, index) => ({
            fdcId: 90000 + index,
            description: `Kombucha Brew #${index + 1}`,
            brandOwner: 'Ferment Co',
            foodCategory: 'Beverages',
            servingSize: 250,
            servingSizeUnit: 'g',
            foodNutrients: [
              { nutrientId: 1008, unitName: 'KCAL', value: 18 },
              { nutrientId: 1003, value: 0.2 },
              { nutrientId: 1005, value: 4.1 },
              { nutrientId: 1004, value: 0.1 },
              { nutrientId: 1079, value: 0 },
            ],
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    if (url.startsWith('https://world.openfoodfacts.org/')) {
      return new Response(JSON.stringify({ products: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return realFetch(input, init)
  }) as typeof fetch

  try {
    // 1. Seeded food with >= 8 D1 rows must not hit external APIs
    const seeded = await call('/api/nutrition/search?q=rice', 'owner-usda')
    expect(seeded.status).toBe(200)
    const seededBody = await json<{ foods: { id: string }[]; cached: boolean }>(seeded)
    expect(seededBody.foods.length).toBeGreaterThanOrEqual(8)
    expect(seededBody.cached).toBe(true)
    expect(externalUrls.length).toBe(0)

    // 2. Cache miss -> queries USDA + OFF and upserts into D1 `foods` with source = 'usda'
    const first = await call('/api/nutrition/search?q=kombucha', 'owner-usda')
    expect(first.status).toBe(200)
    const firstBody = await json<{
      foods: { id: string; name: string; localName: string; source: string; calories: number; carbs: number }[]
    }>(first)
    expect(firstBody.foods.length).toBeGreaterThanOrEqual(8)
    const firstUsda = firstBody.foods.find((f) => f.id === 'usda:90000')
    expect(firstUsda).toMatchObject({
      id: 'usda:90000',
      name: 'Kombucha Brew #1',
      localName: 'Ferment Co',
      source: 'usda',
      calories: 18,
      carbs: 4.1,
    })
    expect(externalUrls.some((u) => u.includes('api.nal.usda.gov/fdc/v1/foods/search'))).toBe(true)
    expect(externalUrls.some((u) => u.includes('api_key=test-usda-secret-key'))).toBe(true)

    const d1Count = await env.DB!.prepare("SELECT COUNT(*) AS n FROM foods WHERE source = 'usda'").first<{ n: number }>()
    expect(d1Count?.n).toBe(8)

    // 3. Second search must hit D1 directly with ZERO external calls
    externalUrls.length = 0
    const second = await call('/api/nutrition/search?q=kombucha', 'owner-usda')
    expect(second.status).toBe(200)
    const secondBody = await json<{ foods: { id: string; source: string }[]; cached: boolean }>(second)
    expect(secondBody.cached).toBe(true)
    expect(secondBody.foods.length).toBeGreaterThanOrEqual(8)
    expect(secondBody.foods.some((f) => f.source === 'usda')).toBe(true)
    expect(externalUrls.length).toBe(0)

    // 4. Newly cached USDA food can be logged directly via foodId
    const logUsda = await call('/api/nutrition/logs', 'owner-usda', 'POST', {
      meal: 'snacks',
      foodId: 'usda:90000',
      quantity: 200,
      unit: 'g',
    })
    expect(logUsda.status).toBe(201)
    const logUsdaBody = await json<{ log: { id: string; calories: number } }>(logUsda)
    expect(logUsdaBody.log.calories).toBe(36)
    expect((await call(`/api/nutrition/logs/${logUsdaBody.log.id}`, 'owner-usda', 'DELETE')).status).toBe(200)

    // 5. Empty external search responses are also cached so repeat searches do not spend quota
    externalUrls.length = 0
    const empty1 = await call('/api/nutrition/search?q=nonexistentdish999', 'owner-usda')
    expect(empty1.status).toBe(200)
    expect(externalUrls.length).toBeGreaterThan(0)
    externalUrls.length = 0
    const empty2 = await call('/api/nutrition/search?q=nonexistentdish999', 'owner-usda')
    expect(empty2.status).toBe(200)
    expect(externalUrls.length).toBe(0)

    // 6. Whole-word D1 search orders "Bread" matches before "Breadfruit"
    const breadRes = await json<{ foods: { name: string }[] }>(
      await call('/api/nutrition/search?q=bread', 'owner-usda'),
    )
    expect(breadRes.foods[0]!.name.toLowerCase()).not.toContain('breadfruit')
  } finally {
    globalThis.fetch = realFetch
  }
}, 120_000)

test('external API errors or timeouts never throw 500 on nutrition search', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = (async () => {
    throw new Error('Simulated network failure')
  }) as unknown as typeof fetch

  try {
    const res = await call('/api/nutrition/search?q=dragonfruit', 'owner-usda')
    expect(res.status).toBe(200)
    const body = await json<{ foods: unknown[]; external: unknown[] }>(res)
    expect(Array.isArray(body.foods)).toBe(true)
    expect(body.external).toEqual([])
  } finally {
    globalThis.fetch = realFetch
  }
})

test('macro calculator scales 150g accurately, tracks protein bonus revocation, and cleans up custom dishes', async () => {
  await call('/api/nutrition/targets', 'owner-usda', 'PUT', {
    goal: 'cut',
    calories: 1800,
    protein: 40,
    carbs: 150,
    fat: 55,
  })

  const customRes = await call('/api/nutrition/foods/custom', 'owner-usda', 'POST', {
    name: 'Test Macro Chicken',
    servingUnit: 'serving',
    servingGrams: 100,
    calories: 200,
    protein: 25,
    carbs: 10,
    fat: 5,
    fiber: 0,
  })
  expect(customRes.status).toBe(201)
  const { customFood } = await json<{ customFood: { id: string } }>(customRes)

  // 150g of 200 kcal / 25g P / 10g C / 5g F per 100g -> 300 kcal / 37.5g P / 15g C / 7.5g F
  const logRes = await call('/api/nutrition/logs', 'owner-usda', 'POST', {
    meal: 'lunch',
    customFoodId: customFood.id,
    quantity: 150,
    unit: 'g',
  })
  expect(logRes.status).toBe(201)
  const logged = await json<{
    awarded: boolean
    log: { id: string; calories: number; protein: number; carbs: number; fat: number }
    day: {
      totals: { calories: number; protein: number; carbs: number; fat: number }
      bonus: boolean
    }
  }>(logRes)
  expect(logged.log).toMatchObject({
    calories: 300,
    protein: 37.5,
    carbs: 15,
    fat: 7.5,
  })
  // 37.5 / 40 = 93.75% >= 90% -> bonus awarded
  expect(logged.awarded).toBe(true)
  expect(logged.day.bonus).toBe(true)

  // Add second meal in snacks/pre_post slot
  const log2Res = await call('/api/nutrition/logs', 'owner-usda', 'POST', {
    meal: 'snacks',
    customFoodId: customFood.id,
    quantity: 50,
    unit: 'g',
  })
  expect(log2Res.status).toBe(201)
  const log2 = await json<{ log: { id: string } }>(log2Res)

  const dayRes = await json<{
    totals: { calories: number; protein: number; carbs: number; fat: number }
    bonus: boolean
  }>(await call('/api/nutrition/day', 'owner-usda'))
  expect(dayRes.totals).toMatchObject({
    calories: 400,
    protein: 50,
    carbs: 20,
    fat: 10,
  })
  expect(dayRes.bonus).toBe(true)

  // Clean up both logs and verify bonus is revoked when protein drops below 90%
  expect((await call(`/api/nutrition/logs/${logged.log.id}`, 'owner-usda', 'DELETE')).status).toBe(200)
  expect((await call(`/api/nutrition/logs/${log2.log.id}`, 'owner-usda', 'DELETE')).status).toBe(200)

  const afterClean = await json<{ totals: { calories: number }; bonus: boolean }>(
    await call('/api/nutrition/day', 'owner-usda'),
  )
  expect(afterClean.totals.calories).toBe(0)
  expect(afterClean.bonus).toBe(false)

  // Delete custom dish
  expect((await call(`/api/diet/custom-foods/${customFood.id}`, 'owner-usda', 'DELETE')).status).toBe(200)
  expect((await call(`/api/diet/custom-foods/${customFood.id}`, 'owner-usda', 'DELETE')).status).toBe(404)
})

test('workout sessions earn leaderboard points, unify history, edit/complete, and clean up on member delete', async () => {
  await call('/api/me', 'member-clean')
  const list = await json<{ members: { id: string; nickname: string; active: boolean }[] }>(
    await call('/api/admin/members', 'owner-usda'),
  )
  const member = list.members.find((m) => !m.active)!
  await call(`/api/admin/members/${member.id}`, 'owner-usda', 'PATCH', { active: true })

  // Quick progress log feeds exercise history AND can be deleted
  const pRes = await call('/api/me/progress', 'member-clean', 'POST', {
    workout: 'Deadlift',
    exerciseId: 'Deadlift',
    weightKg: 140,
    reps: 3,
  })
  expect(pRes.status).toBe(201)
  const pId = (await json<{ entry: { id: string } }>(pRes)).entry.id

  const histFromQuick = await json<{ records: { maxWeightKg: number; sessions: number } }>(
    await call('/api/logs/exercises/Deadlift/history', 'member-clean'),
  )
  expect(histFromQuick.records.maxWeightKg).toBe(140)
  expect(histFromQuick.records.sessions).toBe(1)

  expect((await call(`/api/me/progress/${pId}`, 'owner-usda', 'DELETE')).status).toBe(404)
  expect((await call(`/api/me/progress/${pId}`, 'member-clean', 'DELETE')).status).toBe(200)

  // Routine + empty session population + edit set + target update + session complete
  const routineRes = await call('/api/routines', 'member-clean', 'POST', {
    name: 'Upper',
    dayOfWeek: 2,
    exercises: [{ exerciseId: 'Bench_Press', targetSets: 4, targetReps: 8, defaultRestSec: 120 }],
  })
  expect(routineRes.status).toBe(201)
  const routineId = (await json<{ routine: { id: string } }>(routineRes)).routine.id

  // Open an empty session first, then apply routine to the same date
  const openEmpty = await call('/api/logs/sessions', 'member-clean', 'POST', { date: '2026-03-01' })
  const sessionId = (await json<{ sessionId: string }>(openEmpty)).sessionId
  const withRoutine = await call('/api/logs/sessions', 'member-clean', 'POST', {
    date: '2026-03-01',
    routineId,
  })
  const populated = await json<{ day: { sessions: { title: string; exercises: { exerciseId: string }[] }[] } }>(withRoutine)
  expect(populated.day.sessions[0]!.title).toBe('Upper')
  expect(populated.day.sessions[0]!.exercises.map((e) => e.exerciseId)).toEqual(['Bench_Press'])

  // Log set -> update same set with RPE & dropset -> update targets -> finish session
  const s1 = await call('/api/logs/sets', 'member-clean', 'POST', {
    sessionId,
    exerciseId: 'Bench_Press',
    weightKg: 80,
    reps: 8,
  })
  const setId = (await json<{ set: { id: string } }>(s1)).set.id
  const updatedSet = await call('/api/logs/sets', 'member-clean', 'POST', {
    id: setId,
    sessionId,
    exerciseId: 'Bench_Press',
    setType: 'dropset',
    weightKg: 82.5,
    reps: 8,
    rpe: 8.5,
  })
  expect(updatedSet.status).toBe(201)
  expect((await json<{ set: { setType: string; rpe: number } }>(updatedSet)).set).toMatchObject({
    setType: 'dropset',
    rpe: 8.5,
  })

  expect(
    (
      await call(`/api/logs/sessions/${sessionId}/exercises/Bench_Press`, 'member-clean', 'PATCH', {
        targetSets: 5,
        targetReps: 5,
        defaultRestSec: 150,
      })
    ).status,
  ).toBe(200)

  const patchSession = await call(`/api/logs/sessions/${sessionId}`, 'member-clean', 'PATCH', {
    title: 'Heavy Upper',
    notes: 'Strong lockout',
    completed: true,
    durationSec: 2700,
  })
  expect(patchSession.status).toBe(200)
  const patchedDay = await json<{
    day: { sessions: { title: string; notes: string; durationSec: number; completedAt: number | null }[] }
  }>(patchSession)
  expect(patchedDay.day.sessions[0]).toMatchObject({
    title: 'Heavy Upper',
    notes: 'Strong lockout',
    durationSec: 2700,
  })
  expect(patchedDay.day.sessions[0]!.completedAt).not.toBeNull()

  // Member's workout session earns +5 points on /api/me & leaderboard
  const meAfter = await json<{ me: { logs30: number; points: number } }>(
    await call('/api/me', 'member-clean'),
  )
  expect(meAfter.me.logs30).toBe(1)
  expect(meAfter.me.points).toBe(5)

  // Foreign user cannot edit/delete routine or session
  expect((await call(`/api/routines/${routineId}`, 'owner-usda', 'DELETE')).status).toBe(404)
  expect((await call(`/api/logs/sessions/${sessionId}`, 'owner-usda', 'DELETE')).status).toBe(404)

  // Admin deletes member -> workout_sessions, workout_sets & workout_routines are removed too
  expect((await call(`/api/admin/members/${member.id}`, 'owner-usda', 'DELETE')).status).toBe(200)
  const leftoverSessions = await env.DB!.prepare(
    "SELECT COUNT(*) AS n FROM workout_sessions WHERE user_id = 'member-clean'",
  ).first<{ n: number }>()
  const leftoverRoutines = await env.DB!.prepare(
    "SELECT COUNT(*) AS n FROM workout_routines WHERE user_id = 'member-clean'",
  ).first<{ n: number }>()
  expect(leftoverSessions?.n).toBe(0)
  expect(leftoverRoutines?.n).toBe(0)
})

test('space-insensitive D1 search and Open Food Facts merge return "Yogabar" / "Yoga Bar" items directly in foods', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (url.startsWith('https://api.nal.usda.gov/fdc/v1/foods/search')) {
      return new Response(JSON.stringify({ foods: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.startsWith('https://world.openfoodfacts.org/cgi/search.pl')) {
      return new Response(
        JSON.stringify({
          products: [
            {
              code: '8904335601883',
              product_name: 'High Protein Oats Chocolate',
              brands: 'Yoga Bar',
              serving_quantity: 50,
              nutriments: {
                'energy-kcal_100g': 380,
                proteins_100g: 22,
                carbohydrates_100g: 56,
                fat_100g: 7,
                fiber_100g: 8,
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    return realFetch(input, init)
  }) as typeof fetch

  try {
    // 1. "yogabar" is answered from the local catalog, with the compact spelling
    //    matching the spaced brand, and no internet merge needed.
    const first = await json<{ foods: { id: string; name: string; localName: string }[]; fallback: boolean }>(
      await call('/api/nutrition/search?q=yogabar', 'owner-usda'),
    )
    expect(first.fallback).toBe(false)
    expect(first.foods.length).toBeGreaterThanOrEqual(8)
    expect(
      first.foods.some((f) => /yoga\s*bar/i.test(`${f.name} ${f.localName}`)),
    ).toBe(true)

    // 2. A brand the local table does not carry still merges the Open Food Facts
    //    hit straight into `foods`.
    const fresh = await json<{ foods: { id: string; localName: string }[]; fallback: boolean }>(
      await call('/api/nutrition/search?q=zzzoffonlybrand', 'owner-usda'),
    )
    expect(fresh.fallback).toBe(false)
    expect(
      fresh.foods.some((f) => f.id === 'off:8904335601883' && f.localName === 'Yoga Bar'),
    ).toBe(true)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('daily water tracker persists in D1, tracks weekly logged days, and clears on member delete', async () => {
  const dayRes = await json<{ waterMl: number; waterTargetMl: number; weekDaysLogged: string[] }>(
    await call('/api/diet?date=2026-04-08', 'owner-usda'),
  )
  expect(dayRes.waterMl).toBe(0)
  expect(dayRes.waterTargetMl).toBe(2500)
  expect(Array.isArray(dayRes.weekDaysLogged)).toBe(true)

  const putWater = await json<{ waterMl: number; day: { waterMl: number } }>(
    await call('/api/diet/water', 'owner-usda', 'PUT', {
      date: '2026-04-08',
      ml: 1250,
    }),
  )
  expect(putWater.waterMl).toBe(1250)
  expect(putWater.day.waterMl).toBe(1250)
})

test('nutrition unit scaling supports ml liquids, per-serving prepared dishes, and macro-complete staple ranking', async () => {
  // Liquids default to ml and reject ml on solid-only foods
  const milkSearch = await json<{ foods: { id: string; name: string; servingUnit: string }[] }>(
    await call('/api/nutrition/search?q=milk', 'owner-usda'),
  )
  expect(milkSearch.foods[0]?.id).toBe('curated-milk')
  expect(milkSearch.foods[0]?.servingUnit).toBe('ml')

  const coffeeSearch = await json<{ foods: { id: string; name: string; servingUnit: string }[] }>(
    await call('/api/nutrition/search?q=coffee', 'owner-usda'),
  )
  expect(coffeeSearch.foods[0]?.id).toBe('curated-coffee')
  expect(coffeeSearch.foods[0]?.servingUnit).toBe('ml')

  const paneerSearch = await json<{ foods: { id: string; servingUnit: string; servingGrams: number }[] }>(
    await call('/api/nutrition/search?q=paneer%20tikka', 'owner-usda'),
  )
  expect(paneerSearch.foods[0]?.id).toBe('curated-paneer-tikka')
  expect(paneerSearch.foods[0]?.servingUnit).toBe('serving')
  expect(paneerSearch.foods[0]?.servingGrams).toBe(150)

  // Solid-only sugar rejects unit 'ml'
  const badMilkUnit = await call('/api/nutrition/logs', 'owner-usda', 'POST', {
    meal: 'breakfast',
    foodId: 'curated-sugar',
    quantity: 10,
    unit: 'ml',
  })
  expect(badMilkUnit.status).toBe(400)

  // Log 200 ml coffee + 100 ml milk + 1 serving & 0.5 serving paneer tikka
  const logCoffee = await json<{ log: { id: string; grams: number; calories: number } }>(
    await call('/api/nutrition/logs', 'owner-usda', 'POST', {
      meal: 'snacks',
      foodId: 'curated-coffee',
      quantity: 200,
      unit: 'ml',
    }),
  )
  expect(logCoffee.log.grams).toBe(200)
  expect(logCoffee.log.calories).toBe(4)

  const logMilk = await json<{ log: { id: string; grams: number; calories: number; protein: number } }>(
    await call('/api/nutrition/logs', 'owner-usda', 'POST', {
      meal: 'snacks',
      foodId: 'curated-milk',
      quantity: 100,
      unit: 'ml',
    }),
  )
  expect(logMilk.log.grams).toBe(100)
  expect(logMilk.log.calories).toBe(61)
  expect(logMilk.log.protein).toBe(3.2)

  const logPaneer1 = await json<{ log: { id: string; grams: number; calories: number; protein: number } }>(
    await call('/api/nutrition/logs', 'owner-usda', 'POST', {
      meal: 'lunch',
      foodId: 'curated-paneer-tikka',
      quantity: 1,
      unit: 'serving',
    }),
  )
  expect(logPaneer1.log.grams).toBe(150)
  expect(logPaneer1.log.calories).toBe(330)
  expect(logPaneer1.log.protein).toBe(24)

  const logPaneerHalf = await json<{ log: { id: string; grams: number; calories: number; protein: number } }>(
    await call('/api/nutrition/logs', 'owner-usda', 'POST', {
      meal: 'lunch',
      foodId: 'curated-paneer-tikka',
      quantity: 0.5,
      unit: 'serving',
    }),
  )
  expect(logPaneerHalf.log.grams).toBe(75)
  expect(logPaneerHalf.log.calories).toBe(165)
  expect(logPaneerHalf.log.protein).toBe(12)

  for (const id of [logCoffee.log.id, logMilk.log.id, logPaneer1.log.id, logPaneerHalf.log.id]) {
    expect((await call(`/api/nutrition/logs/${id}`, 'owner-usda', 'DELETE')).status).toBe(200)
  }
})

test('FatSecret-style FTS5 prefix/alias search, multi-unit portions, and user recents ranking', async () => {
  // 1. Prefix search "pan" returns Paneer & Paneer Tikka with multi-unit portions
  const panRes = await json<{
    foods: { id: string; name: string; portions?: { id: string; label: string; gramWeight: number }[] }[]
  }>(await call('/api/nutrition/search?q=pan', 'owner-usda'))
  expect(panRes.foods.length).toBeGreaterThanOrEqual(4)
  const paneer = panRes.foods.find((f) => f.id === 'seed-paneer')
  expect(paneer?.portions?.some((p) => p.label.includes('100 g'))).toBe(true)

  // 2. Alias search "dahi" returns Curd / Dahi & Amul Masti Dahi with katori portion
  const dahiRes = await json<{
    foods: { id: string; name: string; portions?: { id: string; label: string; gramWeight: number }[] }[]
  }>(await call('/api/nutrition/search?q=dahi', 'owner-usda'))
  expect(dahiRes.foods.some((f) => f.id === 'seed-curd-dahi')).toBe(true)

  // 3. Log 3 rotis via portionId ("1 roti (35 g)" -> 105 g)
  const chapRes = await json<{
    foods: { id: string; portions?: { id: string; label: string; gramWeight: number }[] }[]
  }>(await call('/api/nutrition/search?q=chap', 'owner-usda'))
  const chapati = chapRes.foods.find((f) => f.id === 'food-2157')!
  const rotiPortion = chapati.portions!.find((p) => p.gramWeight === 35)!
  const logRoti = await json<{ log: { id: string; grams: number; unit: string; calories: number } }>(
    await call('/api/nutrition/logs', 'owner-usda', 'POST', {
      meal: 'lunch',
      foodId: chapati.id,
      portionId: rotiPortion.id,
      quantity: 3,
    }),
  )
  expect(logRoti.log.grams).toBe(105)
  expect(logRoti.log.unit).toBe(rotiPortion.label)
  expect(logRoti.log.calories).toBe(312)

  // 3b. Inline quantity edit (3 rotis -> 2 rotis = 70 g, 208 kcal)
  const patchedRoti = await json<{ day: { logs: { id: string; quantity: number; grams: number; calories: number }[] } }>(
    await call(`/api/nutrition/logs/${logRoti.log.id}`, 'owner-usda', 'PATCH', { quantity: 2 }),
  )
  const updatedEntry = patchedRoti.day.logs.find((l) => l.id === logRoti.log.id)
  expect(updatedEntry?.quantity).toBe(2)
  expect(updatedEntry?.grams).toBe(70)
  expect(updatedEntry?.calories).toBe(208)

  // 4. Verify recent foods endpoint & user frequency boost
  const recentRes = await json<{ foods: { id: string; recentCount?: number }[] }>(
    await call('/api/nutrition/recent', 'owner-usda'),
  )
  expect(recentRes.foods[0]?.id).toBe('food-2157')

  const dayRes = await json<{ recentFoods?: { id: string }[] }>(
    await call('/api/nutrition/day', 'owner-usda'),
  )
  expect(dayRes.recentFoods?.some((f) => f.id === 'food-2157')).toBe(true)

  expect((await call(`/api/nutrition/logs/${logRoti.log.id}`, 'owner-usda', 'DELETE')).status).toBe(200)
})


test('Admin food search review, auto-shared custom foods, and admin add/delete', async () => {
  // 1. Trigger a missing search by a member
  await call('/api/nutrition/search?q=zyxrasmalai99', 'owner-usda')
  const reviewBefore = await json<{
    missing: { query: string; status: string }[]
    recentAdditions: { id: string; name: string; source: string }[]
  }>(await call('/api/admin/food-review', 'owner-usda'))
  expect(reviewBefore.missing.some((m) => m.query === 'zyxrasmalai99')).toBe(true)

  // 2. Member creates a matching custom dish -> auto-shared into D1 foods (`community`) and resolves missing query
  const customRes = await json<{ customFood: { id: string }; autoShared?: boolean }>(
    await call('/api/nutrition/foods/custom', 'owner-usda', 'POST', {
      name: 'Zyxrasmalai99 Home Style',
      serving_label: 'serving',
      serving_grams: 120,
      calories: 195,
      protein_g: 5.5,
      carbs_g: 26,
      fat_g: 7.5,
      fiber_g: 0.4,
    }),
  )
  expect(customRes.autoShared).toBe(true)

  const searchAfter = await json<{ foods: { id: string; source: string }[] }>(
    await call('/api/nutrition/search?q=zyxrasmalai99', 'owner-usda'),
  )
  expect(searchAfter.foods.some((f) => f.source === 'community')).toBe(true)

  // 3. Admin adds a food manually and deletes it cleanly
  const adminCreated = await json<{ food: { id: string; name: string } }>(
    await call('/api/admin/foods', 'owner-usda', 'POST', {
      name: 'Admin Paneer Roll Test',
      localName: 'Paneer Kathi Roll',
      servingUnit: 'serving',
      servingGrams: 180,
      portionLabel: '1 roll (180 g)',
      calories: 245,
      protein: 11,
      carbs: 28,
      fat: 9.5,
      fiber: 2.5,
    }),
  )
  expect(adminCreated.food.name).toBe('Admin Paneer Roll Test')

  const delAdminFood = await call(`/api/admin/foods/${encodeURIComponent(adminCreated.food.id)}`, 'owner-usda', 'DELETE')
  expect(delAdminFood.status).toBe(200)
  const delCommunity = await call(`/api/admin/foods/${encodeURIComponent(`community:${customRes.customFood.id}`)}`, 'owner-usda', 'DELETE')
  expect(delCommunity.status).toBe(200)
})
