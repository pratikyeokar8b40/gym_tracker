import type { CustomFood, Food } from '../shared/types'

/**
 * Zero-cost read-through cache for packaged and USDA foods.
 *
 * The shipped food table (src/worker/data/foods.json) covers Indian staples and
 * cooked dishes. Anything packaged — a protein bar, a branded yoghurt — is
 * looked up in Open Food Facts once, stored in `nutrition_cache`, and served
 * from D1 from then on. Whole foods missing from the seed can also fall back
 * to USDA FoodData Central and cache directly into the D1 `foods` table.
 */

const CACHE_TTL = 7 * 24 * 60 * 60 * 1000
const EMPTY_CACHE_TTL = 5 * 60 * 1000
const ERROR_CACHE_TTL = 60 * 1000
const TIMEOUT_MS = 9000
const USER_AGENT = 'IRONHOUSE-GymTracker/1.0 (gym nutrition lookup)'

export type NutritionProduct = {
  code: string
  name: string
  brand: string
  servingGrams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

type UsdaNutrient = {
  nutrientId?: number
  nutrientNumber?: string
  unitName?: string
  value?: number
}

type UsdaFoodRaw = {
  fdcId?: number | string
  description?: string
  brandOwner?: string
  brandName?: string
  foodCategory?: string
  servingSize?: number
  servingSizeUnit?: string
  foodNutrients?: UsdaNutrient[]
}

export const nutritionSchema = [
  `CREATE TABLE IF NOT EXISTS nutrition_cache (
    key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS nutrition_cache_fetched ON nutrition_cache(fetched_at DESC)',
]

const number = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const round = (value: number, decimals = 1) =>
  Math.round(value * 10 ** decimals) / 10 ** decimals

/** Maps one Open Food Facts product onto per-100 g macros. */
function fromOpenFoodFacts(raw: unknown): NutritionProduct | null {
  if (!raw || typeof raw !== 'object') return null
  const product = raw as Record<string, unknown>
  const code = String(product.code ?? '').replace(/\D/g, '')
  const name = String(product.product_name ?? product.product_name_en ?? '').trim()
  if (!code || !name) return null
  const nutriments =
    product.nutriments && typeof product.nutriments === 'object'
      ? (product.nutriments as Record<string, unknown>)
      : {}
  const kilojoules = number(nutriments.energy_100g)
  const calories = nutriments['energy-kcal_100g'] !== undefined
    ? number(nutriments['energy-kcal_100g'])
    : kilojoules > 0
      ? kilojoules / 4.184
      : 0
  return {
    code,
    name: name.slice(0, 90),
    brand: String(product.brands ?? '').split(',')[0]!.trim().slice(0, 60),
    servingGrams: Math.max(1, Math.min(2000, Math.round(number(product.serving_quantity)) || 100)),
    calories: Math.max(0, Math.min(900, Math.round(calories))),
    protein: Math.max(0, Math.min(100, round(number(nutriments.proteins_100g)))),
    carbs: Math.max(0, Math.min(100, round(number(nutriments.carbohydrates_100g)))),
    fat: Math.max(0, Math.min(100, round(number(nutriments.fat_100g)))),
    fiber: Math.max(0, Math.min(100, round(number(nutriments.fiber_100g)))),
  }
}

export const toFood = (product: NutritionProduct): Food => ({
  id: `off:${product.code}`,
  name: product.name,
  localName: product.brand,
  brand: product.brand,
  aliases: product.code ? `barcode:${product.code}` : '',
  category: 'packaged',
  servingUnit: 'g',
  servingGrams: product.servingGrams || 100,
  calories: product.calories,
  protein: product.protein,
  carbs: product.carbs,
  fat: product.fat,
  fiber: product.fiber,
  source: 'Open Food Facts',
})

async function readCache(
  db: D1Database,
  key: string,
  ttl = CACHE_TTL,
): Promise<string | null> {
  const row = await db
    .prepare('SELECT kind, payload, fetched_at FROM nutrition_cache WHERE key = ?')
    .bind(key)
    .first<{ kind: string; payload: string; fetched_at: number }>()
  if (!row) return null
  const age = Date.now() - Number(row.fetched_at)
  const effectiveTtl =
    row.kind === 'error-empty'
      ? Math.min(ttl, ERROR_CACHE_TTL)
      : row.payload === '[]'
        ? Math.min(ttl, EMPTY_CACHE_TTL)
        : ttl
  if (age > effectiveTtl) return null
  return row.payload
}

async function writeCache(
  db: D1Database,
  key: string,
  kind: string,
  payload: string,
) {
  await db
    .prepare(
      `INSERT INTO nutrition_cache (key, kind, payload, fetched_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET kind = excluded.kind,
         payload = excluded.payload, fetched_at = excluded.fetched_at`,
    )
    .bind(key, kind, payload, Date.now())
    .run()
}

/** A network failure must never break food logging; the caller gets null. */
async function fetchJson(url: string): Promise<Record<string, unknown> | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const body: unknown = await response.json()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function usdaNutrient(nutrients: UsdaNutrient[], id: number, legacyNumber: string): number {
  const hit = nutrients.find(
    (entry) => entry.nutrientId === id || String(entry.nutrientNumber ?? '') === legacyNumber,
  )
  if (!hit || hit.value === undefined) return 0
  const val = number(hit.value)
  if (id === 1008 && String(hit.unitName ?? '').toUpperCase() === 'KJ') {
    return val / 4.184
  }
  return val
}

function normalizeUsdaFood(raw: unknown): Food | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as UsdaFoodRaw
  const fdcId = String(item.fdcId ?? '').replace(/[^a-zA-Z0-9_-]/g, '')
  const name = String(item.description ?? '').trim().slice(0, 120)
  if (!fdcId || !name) return null
  const nutrients = Array.isArray(item.foodNutrients) ? item.foodNutrients : []
  const calories = Math.max(0, Math.min(900, Math.round(usdaNutrient(nutrients, 1008, '208'))))
  const protein = Math.max(0, Math.min(100, round(usdaNutrient(nutrients, 1003, '203'))))
  const carbs = Math.max(0, Math.min(100, round(usdaNutrient(nutrients, 1005, '205'))))
  const fat = Math.max(0, Math.min(100, round(usdaNutrient(nutrients, 1004, '204'))))
  const fiber = Math.max(0, Math.min(100, round(usdaNutrient(nutrients, 1079, '291'))))
  const servingUnit =
    item.servingSize && String(item.servingSizeUnit ?? '').toLowerCase() === 'g'
      ? 'serving'
      : 'g'
  const servingGrams =
    servingUnit === 'serving'
      ? Math.max(1, Math.min(2000, Math.round(number(item.servingSize))))
      : 100
  const brand = String(item.brandOwner ?? item.brandName ?? '').trim().slice(0, 80)
  return {
    id: `usda:${fdcId}`,
    name,
    localName: brand,
    brand,
    aliases: '',
    category: String(item.foodCategory ?? 'usda').trim().slice(0, 60) || 'usda',
    servingUnit,
    servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'usda',
  }
}

const hasValidMacros = (food: Food): boolean =>
  food.calories > 0 || food.protein > 0 || food.carbs > 0 || food.fat > 0

export async function upsertFoodsToD1(db: D1Database, foods: Food[]): Promise<number> {
  const valid = foods.filter(hasValidMacros)
  if (!valid.length) return 0
  const ids = valid.map((f) => f.id)
  const existingRows = await db
    .prepare(`SELECT id FROM foods WHERE id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<{ id: string }>()
    .catch(() => ({ results: [] as { id: string }[] }))
  const existing = new Set(existingRows.results.map((r) => r.id))
  const insertedCount = valid.filter((f) => !existing.has(f.id)).length

  const columns = 14
  const perRow = Array(columns).fill('?').join(',')
  const rowsPerStatement = Math.floor(100 / columns)
  const statements: D1PreparedStatement[] = []
  for (let start = 0; start < valid.length; start += rowsPerStatement) {
    const slice = valid.slice(start, start + rowsPerStatement)
    const placeholders = slice.map(() => `(${perRow})`).join(',')
    const values: (string | number)[] = []
    for (const food of slice) {
      values.push(
        food.id,
        food.name,
        food.localName,
        food.brand ?? food.localName ?? '',
        food.aliases ?? '',
        food.category,
        food.servingUnit,
        food.servingGrams,
        food.calories,
        food.protein,
        food.carbs,
        food.fat,
        food.fiber,
        food.source || 'usda',
      )
    }
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO foods (id, name, local_name, brand, aliases, category, serving_unit,
            serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g, source)
           VALUES ${placeholders}`,
        )
        .bind(...values),
    )
  }
  const portionRows: D1PreparedStatement[] = []
  for (const food of valid) {
    const grams = food.servingGrams || 100
    const metricUnit = food.servingUnit === 'ml' ? 'ml' : 'g'
    if (grams !== 100) {
      const servingLabel =
        food.servingUnit === 'g' || food.servingUnit === 'ml'
          ? `1 serving (${grams} ${metricUnit})`
          : `1 ${food.servingUnit} (${grams} g)`
      portionRows.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO food_portions (id, food_id, label, gram_weight, is_default)
             VALUES (?, ?, ?, ?, 1)`,
          )
          .bind(`${food.id}:p0`, food.id, servingLabel, grams),
        db
          .prepare(
            `INSERT OR IGNORE INTO food_portions (id, food_id, label, gram_weight, is_default)
             VALUES (?, ?, ?, 100, 0)`,
          )
          .bind(`${food.id}:p100`, food.id, `100 ${metricUnit}`),
      )
    } else {
      const label =
        food.servingUnit === 'ml'
          ? '100 ml'
          : food.servingUnit === 'g'
            ? '100 g'
            : `1 ${food.servingUnit} (${grams} g)`
      portionRows.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO food_portions (id, food_id, label, gram_weight, is_default)
             VALUES (?, ?, ?, ?, 1)`,
          )
          .bind(`${food.id}:default`, food.id, label, food.servingUnit === 'g' || food.servingUnit === 'ml' ? 100 : grams),
      )
    }
  }
  await db.batch([...statements, ...portionRows])
  return insertedCount
}

export const upsertUsdaFoods = upsertFoodsToD1

/**
 * Searches USDA FoodData Central when `USDA_API_KEY` is configured and caches
 * normalized results into D1 `foods` (`source = 'usda'`) so repeat queries hit D1 directly.
 */
export async function searchUsda(
  db: D1Database,
  apiKey: string | undefined,
  term: string,
  options: { refreshEmpty?: boolean } = {},
): Promise<{ foods: Food[]; cached: boolean; added?: number }> {
  if (!apiKey || !apiKey.trim()) return { foods: [], cached: false }
  const clean = term.trim().toLowerCase().slice(0, 60)
  if (clean.length < 2) return { foods: [], cached: false }
  const key = `usda:${clean}`
  const hit = await readCache(db, key)
  if (hit) {
    try {
      const parsed = JSON.parse(hit) as Food[]
      if (!options.refreshEmpty || parsed.length > 0) {
        return { foods: parsed, cached: true }
      }
    } catch {
      // fall through and refetch
    }
  }
  const data = await fetchJson(
    `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey.trim())}&query=${encodeURIComponent(term.trim())}&pageSize=10`,
  )
  if (!data) {
    await writeCache(db, key, 'error-empty', '[]')
    return { foods: [], cached: false }
  }
  const rows = Array.isArray(data.foods) ? (data.foods as unknown[]) : []
  const foods = rows
    .map(normalizeUsdaFood)
    .filter((food): food is Food => food !== null && hasValidMacros(food))
    .slice(0, 10)
  let added = 0
  if (foods.length) {
    added = await upsertFoodsToD1(db, foods)
  }
  // Cache even empty valid responses so identical searches never re-spend API quota.
  await writeCache(db, key, 'usda-search', JSON.stringify(foods))
  return { foods, cached: false, added }
}

export async function findFoodByBarcodeInD1(
  db: D1Database,
  code: string,
): Promise<Food | null> {
  const clean = code.replace(/\D/g, '')
  if (clean.length < 6 || clean.length > 14) return null
  const row = await db
    .prepare(
      `SELECT id, name, local_name, brand, aliases, category, serving_unit, serving_grams,
              calories, protein_g, carbs_g, fat_g, fiber_g, source
       FROM foods
       WHERE id IN (?, ?) OR LOWER(aliases) LIKE ?
       ORDER BY CASE WHEN id = ? THEN 0 WHEN id = ? THEN 1 ELSE 2 END
       LIMIT 1`,
    )
    .bind(`off:${clean}`, `bc:${clean}`, `%barcode:${clean}%`, `off:${clean}`, `bc:${clean}`)
    .first<Record<string, unknown>>()
    .catch(() => null)
  if (!row) return null
  return {
    id: String(row.id),
    name: String(row.name),
    localName: String(row.local_name ?? ''),
    brand: String(row.brand ?? ''),
    aliases: String(row.aliases ?? ''),
    category: String(row.category ?? 'packaged'),
    servingUnit: String(row.serving_unit ?? 'g'),
    servingGrams: Number(row.serving_grams ?? 100),
    calories: Number(row.calories ?? 0),
    protein: Number(row.protein_g ?? 0),
    carbs: Number(row.carbs_g ?? 0),
    fat: Number(row.fat_g ?? 0),
    fiber: Number(row.fiber_g ?? 0),
    source: String(row.source ?? 'd1'),
  }
}

/**
 * One barcode, cached by number. Checks nutrition_cache and D1 foods first,
 * then falls back to world.openfoodfacts.org and in.openfoodfacts.org.
 */
export async function barcodeProduct(
  db: D1Database,
  code: string,
): Promise<{ product: NutritionProduct; cached: boolean; d1Food?: Food } | null> {
  const clean = code.replace(/\D/g, '')
  if (clean.length < 6 || clean.length > 14) return null
  const existingD1 = await findFoodByBarcodeInD1(db, clean)
  if (existingD1) {
    return {
      cached: true,
      d1Food: existingD1,
      product: {
        code: clean,
        name: existingD1.name,
        brand: existingD1.brand || existingD1.localName,
        servingGrams: existingD1.servingGrams || 100,
        calories: existingD1.calories,
        protein: existingD1.protein,
        carbs: existingD1.carbs,
        fat: existingD1.fat,
        fiber: existingD1.fiber,
      },
    }
  }
  const key = `barcode:${clean}`
  const hit = await readCache(db, key)
  if (hit) {
    try {
      const product = JSON.parse(hit) as NutritionProduct
      await upsertFoodsToD1(db, [toFood(product)])
      return { product, cached: true }
    } catch {
      // A corrupt cache row is simply refetched below.
    }
  }
  const fields = 'fields=code,product_name,product_name_en,brands,nutriments,serving_quantity'
  let data = await fetchJson(`https://world.openfoodfacts.org/api/v2/product/${clean}.json?${fields}`)
  if (!data || Number(data.status) !== 1) {
    const inData = await fetchJson(`https://in.openfoodfacts.org/api/v2/product/${clean}.json?${fields}`)
    if (inData && Number(inData.status) === 1) {
      data = inData
    }
  }
  const product = data && Number(data.status) === 1
    ? fromOpenFoodFacts(data.product)
    : null
  if (!product) return null
  await writeCache(db, key, 'product', JSON.stringify(product))
  await upsertFoodsToD1(db, [toFood(product)])
  return { product, cached: false }
}

/**
 * Saves a member-contributed product for a scanned barcode not yet in D1/OFF,
 * normalized per 100 g (or 100 ml) with portion presets for instant quantity scaling.
 */
export async function saveBarcodeProduct(
  db: D1Database,
  input: {
    code: string
    name: string
    brand?: string
    servingUnit: string
    servingGrams: number
    basis: 'per100' | 'perServing'
    calories: number
    protein: number
    carbs: number
    fat: number
    fiber: number
  },
): Promise<{ food: Food; created: boolean } | { error: string }> {
  const clean = input.code.replace(/\D/g, '')
  if (clean.length < 6 || clean.length > 14) {
    return { error: 'Enter a valid 6 to 14 digit barcode.' }
  }
  const existing = await findFoodByBarcodeInD1(db, clean)
  if (existing) {
    return { food: existing, created: false }
  }

  const name = input.name.trim().slice(0, 90)
  if (name.length < 2) {
    return { error: 'Enter a product name (at least 2 characters).' }
  }
  const brand = (input.brand ?? '').trim().slice(0, 60)
  const servingUnit = ['g', 'ml', 'serving', 'piece', 'pack', 'scoop'].includes(input.servingUnit)
    ? input.servingUnit
    : 'serving'
  const servingGrams = Math.max(1, Math.min(2000, Math.round(input.servingGrams * 10) / 10))
  const scale = input.basis === 'perServing' ? 100 / servingGrams : 1
  const calories = Math.round(input.calories * scale)
  const protein = round(input.protein * scale)
  const carbs = round(input.carbs * scale)
  const fat = round(input.fat * scale)
  const fiber = round(input.fiber * scale)

  if (calories < 0 || calories > 900) {
    return { error: 'Keep calories per 100 g/ml between 0 and 900.' }
  }
  if (protein < 0 || protein > 100 || carbs < 0 || carbs > 100 || fat < 0 || fat > 100 || fiber < 0 || fiber > 100) {
    return { error: 'Keep macros per 100 g/ml between 0 and 100.' }
  }
  if (calories === 0 && protein === 0 && carbs === 0 && fat === 0) {
    return { error: 'Enter calories or macros for this product.' }
  }

  const normalizedAliases = [
    `barcode:${clean}`,
    name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(),
    brand ? brand.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim() : '',
  ]
    .filter(Boolean)
    .join(', ')

  const food: Food = {
    id: `bc:${clean}`,
    name,
    localName: brand,
    brand,
    aliases: normalizedAliases,
    category: 'packaged',
    servingUnit,
    servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'community',
  }

  await upsertFoodsToD1(db, [food])
  return { food, created: true }
}

/**
 * A packaged-food search, only used when the bundled table has no close match.
 * Results are cached per query and persisted to D1 foods so repeat searches stay fast.
 */
export async function searchPackaged(
  db: D1Database,
  term: string,
  options: { refreshEmpty?: boolean } = {},
): Promise<{ foods: Food[]; cached: boolean; added?: number }> {
  const key = `search:${term.trim().toLowerCase().slice(0, 60)}`
  const hit = await readCache(db, key)
  if (hit) {
    try {
      const products = JSON.parse(hit) as NutritionProduct[]
      if (!options.refreshEmpty || products.length > 0) {
        return { foods: products.map(toFood), cached: true, added: 0 }
      }
    } catch {
      // fall through and refetch
    }
  }
  const params =
    `search_terms=${encodeURIComponent(term)}` +
    '&search_simple=1&action=process&json=1&page_size=10' +
    '&fields=code,product_name,product_name_en,brands,nutriments,serving_quantity'
  let data = await fetchJson(`https://world.openfoodfacts.org/cgi/search.pl?${params}`)
  let rows = Array.isArray(data?.products) ? (data.products as unknown[]) : []
  if (!rows.length) {
    const indiaData = await fetchJson(`https://in.openfoodfacts.org/cgi/search.pl?${params}`)
    if (indiaData) {
      data = indiaData
      rows = Array.isArray(indiaData.products) ? (indiaData.products as unknown[]) : []
    }
  }
  if (!data) {
    await writeCache(db, key, 'error-empty', '[]')
    return { foods: [], cached: false, added: 0 }
  }
  const products = rows
    .map(fromOpenFoodFacts)
    .filter((product): product is NutritionProduct => product !== null && hasValidMacros(toFood(product)))
    .slice(0, 8)
  const foods = products.map(toFood)
  let added = 0
  if (products.length) {
    added = await upsertFoodsToD1(db, foods)
    // Cache each product by barcode too, so importing needs no second fetch.
    for (const product of products) {
      await writeCache(
        db,
        `barcode:${product.code}`,
        'product',
        JSON.stringify(product),
      )
    }
  }
  await writeCache(db, key, 'search', JSON.stringify(products))
  return { foods, cached: false, added }
}

/** Shared helper for fetching and auto-saving Open Food Facts + USDA items. */
export async function fetchAndAutoSaveFoods(
  db: D1Database,
  usdaKey: string | undefined,
  term: string,
  options: { refreshEmpty?: boolean } = {},
): Promise<{ external: Food[]; usdaFoods: Food[]; cached: boolean; added: number }> {
  const trimmed = term.trim()
  if (/^\d{6,14}$/.test(trimmed)) {
    const found = await barcodeProduct(db, trimmed)
    if (!found) return { external: [], usdaFoods: [], cached: false, added: 0 }
    return {
      external: [toFood(found.product)],
      usdaFoods: [],
      cached: found.cached,
      added: found.cached ? 0 : 1,
    }
  }
  const [offResult, usdaResult] = await Promise.allSettled([
    searchPackaged(db, trimmed, options),
    searchUsda(db, usdaKey, trimmed, options),
  ])
  const external = offResult.status === 'fulfilled' ? offResult.value.foods : []
  const usdaFoods = usdaResult.status === 'fulfilled' ? usdaResult.value.foods : []
  const cached =
    (offResult.status === 'fulfilled' && offResult.value.cached) ||
    (usdaResult.status === 'fulfilled' && usdaResult.value.cached)
  const added =
    (offResult.status === 'fulfilled' ? (offResult.value.added ?? 0) : 0) +
    (usdaResult.status === 'fulfilled' ? (usdaResult.value.added ?? 0) : 0)
  return { external, usdaFoods, cached, added }
}

/** Imports a packaged food into the member's own dish list (once per name). */
export async function importProduct(
  db: D1Database,
  memberId: string,
  code: string,
): Promise<CustomFood | null> {
  const found = await barcodeProduct(db, code)
  if (!found) return null
  const product = found.product
  const existing = await db
    .prepare('SELECT * FROM custom_foods WHERE member_id = ? AND name = ?')
    .bind(memberId, product.name)
    .first<Record<string, unknown>>()
  if (existing) return toCustomFood(existing)

  const food = {
    id: crypto.randomUUID(),
    name: product.name,
    servingUnit: 'serving',
    servingGrams: product.servingGrams,
    calories: product.calories,
    protein: product.protein,
    carbs: product.carbs,
    fat: product.fat,
    fiber: product.fiber,
  }
  await db
    .prepare(
      `INSERT INTO custom_foods (id, member_id, name, serving_unit, serving_grams,
        calories, protein_g, carbs_g, fat_g, fiber_g, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      food.id,
      memberId,
      food.name,
      food.servingUnit,
      food.servingGrams,
      food.calories,
      food.protein,
      food.carbs,
      food.fat,
      food.fiber,
      Date.now(),
    )
    .run()
  return food
}

const toCustomFood = (row: Record<string, unknown>): CustomFood => ({
  id: String(row.id),
  name: String(row.name),
  servingUnit: String(row.serving_unit),
  servingGrams: Number(row.serving_grams),
  calories: Number(row.calories),
  protein: Number(row.protein_g),
  carbs: Number(row.carbs_g),
  fat: Number(row.fat_g),
  fiber: Number(row.fiber_g),
})
