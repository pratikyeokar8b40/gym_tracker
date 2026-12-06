import type { CustomFood, Food } from '../shared/types'

/**
 * Zero-cost read-through cache for packaged foods.
 *
 * The shipped food table (src/worker/data/foods.json) covers Indian staples and
 * cooked dishes. Anything packaged — a protein bar, a branded yoghurt — is
 * looked up in Open Food Facts once, stored in `nutrition_cache`, and served
 * from D1 from then on. The app never needs an API key, and a barcode scanned
 * twice costs nothing the second time.
 */

const CACHE_TTL = 7 * 24 * 60 * 60 * 1000
const TIMEOUT_MS = 6000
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
  category: 'packaged',
  servingUnit: 'g',
  servingGrams: 100,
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
    .prepare('SELECT payload, fetched_at FROM nutrition_cache WHERE key = ?')
    .bind(key)
    .first<{ payload: string; fetched_at: number }>()
  if (!row || Date.now() - Number(row.fetched_at) > ttl) return null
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

/**
 * One barcode, cached by number. A successful lookup is remembered for a week,
 * then refreshed lazily on the next scan.
 */
export async function barcodeProduct(
  db: D1Database,
  code: string,
): Promise<{ product: NutritionProduct; cached: boolean } | null> {
  const clean = code.replace(/\D/g, '')
  if (clean.length < 6 || clean.length > 14) return null
  const key = `barcode:${clean}`
  const hit = await readCache(db, key)
  if (hit) {
    try {
      return { product: JSON.parse(hit) as NutritionProduct, cached: true }
    } catch {
      // A corrupt cache row is simply refetched below.
    }
  }
  const data = await fetchJson(
    `https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=code,product_name,product_name_en,brands,nutriments,serving_quantity`,
  )
  const product = data && Number(data.status) === 1
    ? fromOpenFoodFacts(data.product)
    : null
  if (!product) return null
  await writeCache(db, key, 'product', JSON.stringify(product))
  return { product, cached: false }
}

/**
 * A packaged-food search, only used when the bundled table has no close match.
 * Results are cached per query so repeat searches read D1, not the network.
 */
export async function searchPackaged(
  db: D1Database,
  term: string,
): Promise<{ foods: Food[]; cached: boolean }> {
  const key = `search:${term.trim().toLowerCase().slice(0, 60)}`
  const hit = await readCache(db, key)
  if (hit) {
    try {
      const products = JSON.parse(hit) as NutritionProduct[]
      return { foods: products.map(toFood), cached: true }
    } catch {
      // fall through and refetch
    }
  }
  const data = await fetchJson(
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(term)}` +
      '&search_simple=1&action=process&json=1&page_size=10' +
      '&fields=code,product_name,product_name_en,brands,nutriments,serving_quantity',
  )
  const rows = Array.isArray(data?.products) ? (data.products as unknown[]) : []
  const products = rows
    .map(fromOpenFoodFacts)
    .filter((product): product is NutritionProduct => product !== null)
    .slice(0, 8)
  if (products.length) {
    await writeCache(db, key, 'search', JSON.stringify(products))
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
  return { foods: products.map(toFood), cached: false }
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
