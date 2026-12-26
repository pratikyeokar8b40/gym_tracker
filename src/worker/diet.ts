import FOOD_ROWS from './data/foods.json'
import {
  CURATED_FOOD_PATCHES,
  CURATED_INDIAN_FOODS,
  FOODS_PATCH_VERSION,
} from './data/indianFoods'
import { nutritionSchema, upsertFoodsToD1 } from './nutrition'
import { GOALS, MEALS, POINTS, PROTEIN_TARGET_RATIO } from '../shared/config'
import { FOOD_SYNONYMS, normalizeText, queryTokens, rankSearch } from '../shared/search'
import type {
  AdminDietRow,
  AdminFoodItem,
  AdminFoodReviewResponse,
  CustomFood,
  DietDay,
  DietGoal,
  DietLog,
  DietPlan,
  DietTargets,
  DietTotals,
  Food,
  FoodPortion,
  Meal,
  MissingSearchRow,
  SavedMeal,
  SavedMealItem,
} from '../shared/types'

/** Indian staples, cooked dishes and general foods, shipped with the Worker. */
const FOOD_DATA = FOOD_ROWS as [
  string,
  string,
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  string,
][]

export const FOOD_COUNT = FOOD_DATA.length

export const DIET_GOALS: DietGoal[] = ['cut', 'bulk', 'maintain']
export const MEAL_IDS: Meal[] = MEALS.map((meal) => meal.id)

/**
 * All of these tables are private member data. The Worker scopes every query by
 * the authenticated member's id, which is the D1 equivalent of the Supabase RLS
 * policies ("members may only read/write their own rows") used by this project.
 */
export const dietSchema = [
  `CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS foods (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    local_name TEXT NOT NULL DEFAULT '',
    brand TEXT NOT NULL DEFAULT '',
    aliases TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    serving_unit TEXT NOT NULL DEFAULT 'g',
    serving_grams REAL NOT NULL DEFAULT 100,
    calories REAL NOT NULL DEFAULT 0,
    protein_g REAL NOT NULL DEFAULT 0,
    carbs_g REAL NOT NULL DEFAULT 0,
    fat_g REAL NOT NULL DEFAULT 0,
    fiber_g REAL NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS foods_name ON foods(name COLLATE NOCASE)`,
  `CREATE INDEX IF NOT EXISTS foods_category ON foods(category)`,
  `CREATE TABLE IF NOT EXISTS food_portions (
    id TEXT PRIMARY KEY,
    food_id TEXT NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    gram_weight REAL NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS food_portions_food ON food_portions(food_id, is_default DESC, gram_weight ASC)`,
  `CREATE TABLE IF NOT EXISTS food_search_logs (
    id TEXT PRIMARY KEY,
    query TEXT NOT NULL,
    display_query TEXT NOT NULL,
    member_id TEXT NOT NULL,
    d1_count INTEGER NOT NULL DEFAULT 0,
    external_added INTEGER NOT NULL DEFAULT 0,
    top_food_id TEXT NOT NULL DEFAULT '',
    top_food_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'matched',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS food_search_logs_status_time ON food_search_logs(status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS food_search_logs_query ON food_search_logs(query, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS diet_targets (
    member_id TEXT PRIMARY KEY,
    goal TEXT NOT NULL DEFAULT 'maintain',
    calories REAL NOT NULL,
    protein_g REAL NOT NULL,
    carbs_g REAL NOT NULL,
    fat_g REAL NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS diet_logs (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    day TEXT NOT NULL,
    meal TEXT NOT NULL,
    food_id TEXT,
    name TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit TEXT NOT NULL,
    grams REAL NOT NULL,
    calories REAL NOT NULL,
    protein_g REAL NOT NULL,
    carbs_g REAL NOT NULL,
    fat_g REAL NOT NULL,
    fiber_g REAL NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS diet_logs_member_day ON diet_logs(member_id, day)`,
  `CREATE TABLE IF NOT EXISTS custom_foods (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    name TEXT NOT NULL,
    serving_unit TEXT NOT NULL,
    serving_grams REAL NOT NULL,
    calories REAL NOT NULL,
    protein_g REAL NOT NULL,
    carbs_g REAL NOT NULL,
    fat_g REAL NOT NULL,
    fiber_g REAL NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS custom_foods_member ON custom_foods(member_id, name)`,
  // A reusable multi-item meal a member builds once and re-logs in one tap.
  `CREATE TABLE IF NOT EXISTS saved_meals (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS saved_meals_member ON saved_meals(member_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS saved_meal_items (
    id TEXT PRIMARY KEY,
    saved_meal_id TEXT NOT NULL,
    food_id TEXT,
    custom_food_id TEXT,
    name TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit TEXT NOT NULL,
    grams REAL NOT NULL,
    calories REAL NOT NULL,
    protein_g REAL NOT NULL,
    carbs_g REAL NOT NULL,
    fat_g REAL NOT NULL,
    fiber_g REAL NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS saved_meal_items_meal ON saved_meal_items(saved_meal_id, position)`,
  `CREATE TABLE IF NOT EXISTS diet_plans (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    assigned_by TEXT NOT NULL,
    goal TEXT NOT NULL,
    calories REAL NOT NULL,
    protein_g REAL NOT NULL,
    carbs_g REAL NOT NULL,
    fat_g REAL NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS diet_plans_member ON diet_plans(member_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS diet_bonus (
    member_id TEXT NOT NULL,
    day TEXT NOT NULL,
    points INTEGER NOT NULL,
    awarded_at INTEGER NOT NULL,
    PRIMARY KEY (member_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS water_logs (
    member_id TEXT NOT NULL,
    day TEXT NOT NULL,
    ml INTEGER NOT NULL DEFAULT 0,
    target_ml INTEGER NOT NULL DEFAULT 2500,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (member_id, day)
  )`,
  ...nutritionSchema,
]

const ready = new WeakMap<D1Database, Promise<void>>()

/** Seeds the merged food table once per database, in multi-row batches. */
export function ensureFoods(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    pending = seed(db).catch((error) => {
      // A seed problem must never block logging a meal. The marker is cleared,
      // so the next request tries again with whatever is still missing.
      ready.delete(db)
      console.error('food seed skipped', String(error).slice(0, 120))
    })
    ready.set(db, pending)
  }
  return pending
}

export { CURATED_FOOD_PATCHES }

async function applyFoodPatch(db: D1Database) {
  const patched = await db
    .prepare("SELECT value FROM app_meta WHERE key = 'foods_patch'")
    .first<{ value: string }>()
  if (patched?.value === FOODS_PATCH_VERSION) return
  const statements: D1PreparedStatement[] = []
  for (const food of CURATED_INDIAN_FOODS) {
    statements.push(
      db
        .prepare(
          `INSERT INTO foods (id, name, local_name, brand, aliases, category, serving_unit,
            serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             local_name = excluded.local_name,
             brand = excluded.brand,
             aliases = excluded.aliases,
             category = excluded.category,
             serving_unit = excluded.serving_unit,
             serving_grams = excluded.serving_grams,
             calories = excluded.calories,
             protein_g = excluded.protein_g,
             carbs_g = excluded.carbs_g,
             fat_g = excluded.fat_g,
             fiber_g = excluded.fiber_g,
             source = excluded.source`,
        )
        .bind(
          food.id,
          food.name,
          food.localName,
          food.brand,
          food.aliases,
          food.category,
          food.servingUnit,
          food.servingGrams,
          food.calories,
          food.protein,
          food.carbs,
          food.fat,
          food.fiber,
          food.source,
        ),
    )
    food.portions.forEach((portion, idx) => {
      statements.push(
        db
          .prepare(
            `INSERT INTO food_portions (id, food_id, label, gram_weight, is_default)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               label = excluded.label,
               gram_weight = excluded.gram_weight,
               is_default = excluded.is_default`,
          )
          .bind(
            `${food.id}:p${idx}`,
            food.id,
            portion.label,
            portion.gramWeight,
            portion.isDefault ? 1 : 0,
          ),
      )
    })
  }
  try {
    await runBatches(db, statements)
  } catch (error) {
    // A cold D1 can close the socket on a long seed. The rows already written
    // stay, the patch version is not marked, and the next request retries.
    console.error('food patch skipped', String(error).slice(0, 120))
    return
  }
  await db
    .prepare(
      `CREATE VIRTUAL TABLE IF NOT EXISTS foods_fts USING fts5(
        name,
        brand,
        aliases,
        content='foods',
        content_rowid='rowid'
      )`,
    )
    .run()
  await db.prepare("INSERT INTO foods_fts(foods_fts) VALUES('rebuild')").run()
  await db.batch([
    db.prepare(
      `CREATE TRIGGER IF NOT EXISTS foods_ai AFTER INSERT ON foods BEGIN
        INSERT INTO foods_fts(rowid, name, brand, aliases)
        VALUES (new.rowid, new.name, new.brand, new.aliases);
      END`,
    ),
    db.prepare(
      `CREATE TRIGGER IF NOT EXISTS foods_ad AFTER DELETE ON foods BEGIN
        INSERT INTO foods_fts(foods_fts, rowid, name, brand, aliases)
        VALUES ('delete', old.rowid, old.name, old.brand, old.aliases);
      END`,
    ),
    db.prepare(
      `CREATE TRIGGER IF NOT EXISTS foods_au AFTER UPDATE ON foods BEGIN
        INSERT INTO foods_fts(foods_fts, rowid, name, brand, aliases)
        VALUES ('delete', old.rowid, old.name, old.brand, old.aliases);
        INSERT INTO foods_fts(rowid, name, brand, aliases)
        VALUES (new.rowid, new.name, new.brand, new.aliases);
      END`,
    ),
  ])
  await db
    .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('foods_fts_ready', '1')")
    .run()
  await db
    .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('foods_patch', ?)")
    .bind(FOODS_PATCH_VERSION)
    .run()
}

/**
 * A fresh database gets the whole food table on its first request. Batches keep
 * that quick; the caller treats a failed seed as best effort so logging a meal
 * never fails because of it.
 */
async function runBatches(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
  for (let index = 0; index < statements.length; index += 64) {
    await db.batch(statements.slice(index, index + 64))
  }
}

async function seed(db: D1Database) {
  const done = await db
    .prepare("SELECT value FROM app_meta WHERE key = 'foods_seed'")
    .first<{ value: string }>()
  if (!done) {
    const columns = 12
    const perRow = Array(columns).fill('?').join(',')
    const rowsPerStatement = Math.floor(100 / columns) // D1 caps bound parameters at 100.
    const statements: D1PreparedStatement[] = []
    for (let start = 0; start < FOOD_DATA.length; start += rowsPerStatement) {
      const slice = FOOD_DATA.slice(start, start + rowsPerStatement)
      const placeholders = slice.map(() => `(${perRow})`).join(',')
      const values: (string | number)[] = []
      slice.forEach((row, offset) => {
        values.push(
          `food-${start + offset}`,
          row[0],
          row[1],
          row[2],
          row[3],
          row[4],
          row[5],
          row[6],
          row[7],
          row[8],
          row[9],
          row[10],
        )
      })
      statements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO foods (id, name, local_name, category, serving_unit,
              serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g, source)
             VALUES ${placeholders}`,
          )
          .bind(...values),
      )
    }
    await runBatches(db, statements)
    await db
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('foods_seed', ?)")
      .bind(String(FOOD_COUNT))
      .run()
  }
  await applyFoodPatch(db)
}

const round = (value: number, decimals = 1) => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/** The shipped table + curated overrides, indexed once, so search needs no D1 round trip. */
const PATCH_BY_ID = new Map(CURATED_FOOD_PATCHES.map((food) => [food.id, food]))
const FOOD_INDEX: Food[] = [
  ...FOOD_DATA.map((row, index) => {
    const id = `food-${index}`
    return (
      PATCH_BY_ID.get(id) ?? {
        id,
        name: row[0],
        localName: row[1],
        category: row[2],
        servingUnit: row[3],
        servingGrams: row[4],
        calories: row[5],
        protein: row[6],
        carbs: row[7],
        fat: row[8],
        fiber: row[9],
        source: row[10],
      }
    )
  }),
  ...CURATED_FOOD_PATCHES.filter((food) => !food.id.startsWith('food-')),
]

export type FoodSearch = {
  foods: Food[]
  exact: boolean
  fallback: boolean
  suggestions: string[]
}

/**
 * Searches the shipped foods with the shared engine: plurals, hyphens,
 * synonyms (roti/chapati, dal/daal, chicken/poultry…), typos and comparable
 * matches, ranked by relevance with a never-blank fallback.
 */
export function searchFoods(term: string, limit = 40): FoodSearch {
  if (term.trim().length < 2)
    return { foods: [], exact: true, fallback: false, suggestions: [] }
  const outcome = rankSearch(
    term,
    FOOD_INDEX,
    (food) => ({
      primary: food.name,
      secondary: `${food.localName} ${food.category} ${food.source}`,
    }),
    FOOD_SYNONYMS,
    limit,
    ['Dal', 'Roti', 'Chicken', 'Paneer', 'Rice', 'Oats'],
  )
  return {
    foods: outcome.items,
    exact: outcome.exact,
    fallback: outcome.fallback,
    suggestions: outcome.suggestions,
  }
}

/**
 * Attaches multi-unit `food_portions` rows (or synthesizes a default metric/household
 * portion) so every search result offers FatSecret-style dropdown units.
 */
export async function attachPortions(
  db: D1Database,
  foods: Food[],
): Promise<Food[]> {
  if (!foods.length) return foods
  const byFood = new Map<string, FoodPortion[]>()
  for (let start = 0; start < foods.length; start += 80) {
    const slice = foods.slice(start, start + 80)
    const placeholders = slice.map(() => '?').join(',')
    const rows = await db
      .prepare(
        `SELECT id, food_id, label, gram_weight, is_default
         FROM food_portions
         WHERE food_id IN (${placeholders})
         ORDER BY is_default DESC, gram_weight ASC`,
      )
      .bind(...slice.map((f) => f.id))
      .all<Record<string, unknown>>()
      .catch(() => ({ results: [] as Record<string, unknown>[] }))
    for (const row of rows.results) {
      const foodId = String(row.food_id)
      const list = byFood.get(foodId) ?? []
      list.push({
        id: String(row.id),
        foodId,
        label: String(row.label),
        gramWeight: Number(row.gram_weight ?? 100),
        isDefault: Number(row.is_default ?? 0) === 1,
      })
      byFood.set(foodId, list)
    }
  }
  return foods.map((food) => {
    const explicit = byFood.get(food.id)
    if (explicit && explicit.length > 0) {
      return { ...food, portions: explicit }
    }
    const grams = food.servingGrams || 100
    const label =
      food.servingUnit === 'ml'
        ? '100 ml'
        : food.servingUnit === 'g'
          ? '100 g'
          : `1 ${food.servingUnit} (${grams} g)`
    return {
      ...food,
      portions: [
        {
          id: `${food.id}:default`,
          foodId: food.id,
          label,
          gramWeight: food.servingUnit === 'g' || food.servingUnit === 'ml' ? 100 : grams,
          isDefault: true,
        },
      ],
    }
  })
}

function mapFoodRow(row: Record<string, unknown>): Food {
  return {
    id: String(row.id),
    name: String(row.name),
    localName: String(row.local_name ?? ''),
    brand: String(row.brand ?? ''),
    aliases: String(row.aliases ?? ''),
    category: String(row.category ?? ''),
    servingUnit: String(row.serving_unit ?? 'g'),
    servingGrams: Number(row.serving_grams ?? 100),
    calories: Number(row.calories ?? 0),
    protein: Number(row.protein_g ?? 0),
    carbs: Number(row.carbs_g ?? 0),
    fat: Number(row.fat_g ?? 0),
    fiber: Number(row.fiber_g ?? 0),
    source: String(row.source ?? ''),
    ...(row.user_freq !== undefined ? { recentCount: Number(row.user_freq) } : {}),
  }
}

/**
 * Returns the current member's most recent / frequently logged foods so the
 * food drawer shows instant 1-tap "Recent" picks before typing.
 */
export async function recentFoods(
  db: D1Database,
  memberId: string,
  limit = 12,
): Promise<Food[]> {
  const rows = await db
    .prepare(
      `SELECT f.id, f.name, f.local_name, f.brand, f.aliases, f.category,
              f.serving_unit, f.serving_grams, f.calories, f.protein_g,
              f.carbs_g, f.fat_g, f.fiber_g, f.source,
              COUNT(*) AS user_freq, MAX(l.created_at) AS last_used
       FROM diet_logs l
       JOIN foods f ON f.id = l.food_id
       WHERE l.member_id = ?
       GROUP BY f.id
       ORDER BY last_used DESC, user_freq DESC
       LIMIT ?`,
    )
    .bind(memberId, limit)
    .all<Record<string, unknown>>()
    .catch(() => ({ results: [] as Record<string, unknown>[] }))
  return attachPortions(db, rows.results.map(mapFoodRow))
}

function buildFtsPrefixQuery(term: string): string {
  const rawWords = normalizeText(term)
    .split(' ')
    .filter((w) => w.length >= 2)
    .slice(0, 5)
  const singWords = queryTokens(term)
    .filter((w) => w.length >= 2)
    .slice(0, 5)
  const terms = rawWords.length ? rawWords : singWords
  if (!terms.length) return ''
  return terms
    .map((word) => {
      const clean = word.replace(/[^a-z0-9]/g, '')
      return clean ? `${clean}*` : ''
    })
    .filter(Boolean)
    .join(' ')
}

/**
 * Queries D1 `foods_fts` (SQLite FTS5 prefix + alias search) ranked in
 * FatSecret priority order:
 *   1. Foods logged previously by the current member (`diet_logs` frequency)
 *   2. Exact / prefix matches on `name` or `aliases`
 *   3. Curated `seed` / Indian staples before cached external foods
 * Falls back to tokenized LIKE if FTS5 returns < 6 matches (e.g. compact brand spellings).
 */
/**
 * A local answer this size is good enough to skip the internet lookup. The
 * FTS index tops up with a token LIKE scan whenever it lands below this, so a
 * common word like "rice" still fills the list from D1.
 */
export const MIN_LOCAL_MATCHES = 8

export async function searchD1Foods(
  db: D1Database,
  term: string,
  limit = 40,
  memberId?: string,
): Promise<Food[]> {
  const ftsQuery = buildFtsPrefixQuery(term)
  const tokens = queryTokens(term).filter((t) => t.length >= 2).slice(0, 5)
  const rawPhrase = normalizeText(term)
  if (!ftsQuery && !tokens.length) return []

  const phraseStr = tokens.join(' ') || rawPhrase
  const exact = phraseStr
  const wordPrefix = `${phraseStr} %`
  const wordCommaPrefix = `${phraseStr},%`
  const wordParenPrefix = `${phraseStr} (%`
  const rawWordPrefix = `${rawPhrase} %`
  const rawWordCommaPrefix = `${rawPhrase},%`
  const rawWordParenPrefix = `${rawPhrase} (%`
  const aliasMatch = `%${rawPhrase}%`
  const prefix = `${rawPhrase}%`

  let results: Food[] = []
  if (ftsQuery) {
    try {
      const ftsRows = await db
        .prepare(
          `WITH user_freq AS (
             SELECT food_id, COUNT(*) AS freq, MAX(created_at) AS last_used
             FROM diet_logs
             WHERE member_id = ?1
             GROUP BY food_id
           )
           SELECT f.id, f.name, f.local_name, f.brand, f.aliases, f.category,
                  f.serving_unit, f.serving_grams, f.calories, f.protein_g,
                  f.carbs_g, f.fat_g, f.fiber_g, f.source,
                  COALESCE(u.freq, 0) AS user_freq
           FROM foods_fts fts
           JOIN foods f ON f.rowid = fts.rowid
           LEFT JOIN user_freq u ON u.food_id = f.id
           WHERE foods_fts MATCH ?2
           ORDER BY
             CASE WHEN COALESCE(u.freq, 0) > 0 THEN 0 ELSE 1 END,
             COALESCE(u.freq, 0) DESC,
             CASE WHEN f.calories > 0 THEN 0 ELSE 1 END,
             CASE
               WHEN LOWER(f.name) = ?3 OR LOWER(f.name) = ?4 THEN 0
               WHEN LOWER(f.name) LIKE ?5 OR LOWER(f.name) LIKE ?6 OR LOWER(f.name) LIKE ?7
                 OR LOWER(f.name) LIKE ?8 OR LOWER(f.name) LIKE ?9 OR LOWER(f.name) LIKE ?10 THEN 1
               WHEN LOWER(f.aliases) LIKE ?11 THEN 2
               WHEN LOWER(f.name) LIKE ?12 THEN 3
               ELSE 4
             END,
             CASE f.source
               WHEN 'seed' THEN 0
               WHEN 'curated' THEN 1
               WHEN 'ifct2017' THEN 2
               WHEN 'open-food-calories' THEN 3
               ELSE 4
             END,
             LENGTH(f.name) ASC
           LIMIT ?13`,
        )
        .bind(
          memberId ?? '',
          ftsQuery,
          exact,
          rawPhrase,
          wordPrefix,
          wordCommaPrefix,
          wordParenPrefix,
          rawWordPrefix,
          rawWordCommaPrefix,
          rawWordParenPrefix,
          aliasMatch,
          prefix,
          limit,
        )
        .all<Record<string, unknown>>()
      results = ftsRows.results.map(mapFoodRow)
    } catch {
      results = []
    }
  }

  if (results.length < MIN_LOCAL_MATCHES && tokens.length) {
    const clauses = tokens.map(
      (_, index) =>
        `(LOWER(name) LIKE ?${index + 1} OR LOWER(local_name) LIKE ?${index + 1}` +
        ` OR LOWER(brand) LIKE ?${index + 1} OR LOWER(aliases) LIKE ?${index + 1}` +
        ` OR REPLACE(REPLACE(LOWER(name), ' ', ''), '-', '') LIKE ?${index + 1}` +
        ` OR REPLACE(REPLACE(LOWER(aliases), ' ', ''), '-', '') LIKE ?${index + 1})`,
    )
    const bindings: (string | number)[] = tokens.map((token) => `%${token}%`)
    const compactPhrase = tokens.join('')
    const wordSuffix = `% ${phraseStr}`
    const wordInside = `% ${phraseStr} %`
    const phrase = `%${phraseStr}%`
    const compactLike = `%${compactPhrase}%`
    bindings.push(
      exact,
      wordPrefix,
      wordCommaPrefix,
      wordSuffix,
      wordInside,
      prefix,
      phrase,
      compactLike,
      limit,
      rawPhrase,
    )
    const exactIdx = tokens.length + 1
    const wordPrefixIdx = tokens.length + 2
    const wordCommaIdx = tokens.length + 3
    const wordSuffixIdx = tokens.length + 4
    const wordInsideIdx = tokens.length + 5
    const prefixIdx = tokens.length + 6
    const phraseIdx = tokens.length + 7
    const compactIdx = tokens.length + 8
    const limitIdx = tokens.length + 9
    const rawExactIdx = tokens.length + 10
    const likeRows = await db
      .prepare(
        `SELECT id, name, local_name, brand, aliases, category, serving_unit, serving_grams,
                calories, protein_g, carbs_g, fat_g, fiber_g, source
         FROM foods
         WHERE ${clauses.join(' AND ')}
         ORDER BY
           CASE WHEN calories > 0 THEN 0 ELSE 1 END,
           CASE WHEN LOWER(name) = ?${exactIdx} OR LOWER(name) = ?${rawExactIdx} THEN 0 ELSE 1 END,
           CASE
             WHEN LOWER(name) = ?${exactIdx} OR LOWER(name) = ?${rawExactIdx} THEN 0
             WHEN LOWER(name) LIKE ?${wordPrefixIdx} OR LOWER(name) LIKE ?${wordCommaIdx} THEN 1
             WHEN LOWER(name) LIKE ?${wordSuffixIdx} OR LOWER(name) LIKE ?${wordInsideIdx} THEN 2
             WHEN source IN ('seed', 'curated', 'usda', 'Open Food Facts') AND (LOWER(name) LIKE ?${phraseIdx} OR REPLACE(REPLACE(LOWER(name), ' ', ''), '-', '') LIKE ?${compactIdx} OR REPLACE(REPLACE(LOWER(aliases), ' ', ''), '-', '') LIKE ?${compactIdx}) THEN 3
             WHEN LOWER(name) LIKE ?${prefixIdx} THEN 4
             ELSE 5
           END,
           CASE source WHEN 'seed' THEN 0 WHEN 'curated' THEN 1 WHEN 'ifct2017' THEN 2 ELSE 3 END,
           LENGTH(name) ASC
         LIMIT ?${limitIdx}`,
      )
      .bind(...bindings)
      .all<Record<string, unknown>>()
    const seen = new Set(results.map((r) => r.id))
    for (const row of likeRows.results.map(mapFoodRow)) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      results.push(row)
      if (results.length >= limit) break
    }
  }

  return attachPortions(db, results.slice(0, limit))
}

/** The gym runs on IST; a member's own client sends its local date anyway. */
export function today(): string {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10)
}

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

export function defaultTargets(goal: DietGoal): DietTargets {
  const preset = GOALS[goal]
  return {
    goal,
    calories: preset.calories,
    protein: preset.protein,
    carbs: preset.carbs,
    fat: preset.fat,
  }
}

export function isGoal(value: unknown): value is DietGoal {
  return typeof value === 'string' && (DIET_GOALS as string[]).includes(value)
}

export function isMeal(value: unknown): value is Meal {
  return typeof value === 'string' && (MEAL_IDS as string[]).includes(value)
}

export async function getTargets(
  db: D1Database,
  memberId: string,
): Promise<DietTargets> {
  const row = await db
    .prepare('SELECT goal, calories, protein_g, carbs_g, fat_g FROM diet_targets WHERE member_id = ?')
    .bind(memberId)
    .first<Record<string, unknown>>()
  if (!row) return defaultTargets('maintain')
  return {
    goal: isGoal(row.goal) ? row.goal : 'maintain',
    calories: Number(row.calories),
    protein: Number(row.protein_g),
    carbs: Number(row.carbs_g),
    fat: Number(row.fat_g),
  }
}

export async function saveTargets(
  db: D1Database,
  memberId: string,
  targets: DietTargets,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO diet_targets (member_id, goal, calories, protein_g, carbs_g, fat_g, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(member_id) DO UPDATE SET goal = excluded.goal,
         calories = excluded.calories, protein_g = excluded.protein_g,
         carbs_g = excluded.carbs_g, fat_g = excluded.fat_g, updated_at = excluded.updated_at`,
    )
    .bind(
      memberId,
      targets.goal,
      targets.calories,
      targets.protein,
      targets.carbs,
      targets.fat,
      Date.now(),
    )
    .run()
}

export async function dietLogs(
  db: D1Database,
  memberId: string,
  day: string,
): Promise<DietLog[]> {
  const rows = await db
    .prepare('SELECT * FROM diet_logs WHERE member_id = ? AND day = ? ORDER BY created_at')
    .bind(memberId, day)
    .all<Record<string, unknown>>()
  return rows.results.map((row) => ({
    id: String(row.id),
    day: String(row.day),
    meal: row.meal as Meal,
    foodId: row.food_id === null ? null : String(row.food_id),
    name: String(row.name),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    grams: Number(row.grams),
    calories: Number(row.calories),
    protein: Number(row.protein_g),
    carbs: Number(row.carbs_g),
    fat: Number(row.fat_g),
    fiber: Number(row.fiber_g),
    createdAt: Number(row.created_at),
  }))
}

export function sumLogs(logs: DietLog[]): DietTotals {
  const totals = logs.reduce(
    (sum, log) => ({
      calories: sum.calories + log.calories,
      protein: sum.protein + log.protein,
      carbs: sum.carbs + log.carbs,
      fat: sum.fat + log.fat,
      fiber: sum.fiber + log.fiber,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
  )
  return {
    calories: Math.round(totals.calories),
    protein: round(totals.protein),
    carbs: round(totals.carbs),
    fat: round(totals.fat),
    fiber: round(totals.fiber),
  }
}

export async function customFoods(
  db: D1Database,
  memberId: string,
): Promise<CustomFood[]> {
  const rows = await db
    .prepare('SELECT * FROM custom_foods WHERE member_id = ? ORDER BY created_at DESC LIMIT 50')
    .bind(memberId)
    .all<Record<string, unknown>>()
  return rows.results.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    servingUnit: String(row.serving_unit),
    servingGrams: Number(row.serving_grams),
    calories: Number(row.calories),
    protein: Number(row.protein_g),
    carbs: Number(row.carbs_g),
    fat: Number(row.fat_g),
    fiber: Number(row.fiber_g),
  }))
}

/** What the client sends when saving a meal from scratch. */
export type SavedMealItemInput = {
  foodId?: string | null
  customFoodId?: string | null
  name: string
  quantity: number
  unit: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

function mapSavedMealItemRow(row: Record<string, unknown>): SavedMealItem {
  return {
    id: String(row.id),
    name: String(row.name),
    foodId: row.food_id === null || row.food_id === undefined ? null : String(row.food_id),
    customFoodId:
      row.custom_food_id === null || row.custom_food_id === undefined
        ? null
        : String(row.custom_food_id),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    grams: Number(row.grams),
    calories: Number(row.calories),
    protein: Number(row.protein_g),
    carbs: Number(row.carbs_g),
    fat: Number(row.fat_g),
    fiber: Number(row.fiber_g),
  }
}

/** Every saved meal the member owns, newest first, each with its items. */
export async function savedMeals(
  db: D1Database,
  memberId: string,
): Promise<SavedMeal[]> {
  const meals = await db
    .prepare(
      'SELECT id, name, created_at FROM saved_meals WHERE member_id = ? ORDER BY created_at DESC LIMIT 60',
    )
    .bind(memberId)
    .all<Record<string, unknown>>()
    .catch(() => ({ results: [] as Record<string, unknown>[] }))
  if (!meals.results.length) return []
  const ids = meals.results.map((row) => String(row.id))
  const placeholders = ids.map(() => '?').join(',')
  const items = await db
    .prepare(
      `SELECT * FROM saved_meal_items WHERE saved_meal_id IN (${placeholders})
       ORDER BY position, rowid`,
    )
    .bind(...ids)
    .all<Record<string, unknown>>()
    .catch(() => ({ results: [] as Record<string, unknown>[] }))
  const byMeal = new Map<string, SavedMealItem[]>()
  for (const row of items.results) {
    const mealId = String(row.saved_meal_id)
    const list = byMeal.get(mealId) ?? []
    list.push(mapSavedMealItemRow(row))
    byMeal.set(mealId, list)
  }
  return meals.results.map((row) => {
    const list = byMeal.get(String(row.id)) ?? []
    return {
      id: String(row.id),
      name: String(row.name),
      createdAt: Number(row.created_at),
      itemCount: list.length,
      calories: Math.round(list.reduce((sum, item) => sum + item.calories, 0)),
      protein: round(list.reduce((sum, item) => sum + item.protein, 0)),
      items: list,
    }
  })
}

/** The items of one saved meal, or null when the member does not own that id. */
export async function savedMealItems(
  db: D1Database,
  memberId: string,
  id: string,
): Promise<SavedMealItem[] | null> {
  const owned = await db
    .prepare('SELECT id FROM saved_meals WHERE id = ? AND member_id = ?')
    .bind(id, memberId)
    .first<{ id: string }>()
  if (!owned) return null
  const rows = await db
    .prepare('SELECT * FROM saved_meal_items WHERE saved_meal_id = ? ORDER BY position, rowid')
    .bind(id)
    .all<Record<string, unknown>>()
  return rows.results.map(mapSavedMealItemRow)
}

export async function createSavedMeal(
  db: D1Database,
  memberId: string,
  name: string,
  items: SavedMealItemInput[],
): Promise<SavedMeal> {
  const id = crypto.randomUUID()
  const createdAt = Date.now()
  const rows = items.map((item, index) => ({
    id: crypto.randomUUID(),
    item,
    position: index,
  }))
  await db.batch([
    db
      .prepare('INSERT INTO saved_meals (id, member_id, name, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, memberId, name, createdAt),
    ...rows.map((row) =>
      db
        .prepare(
          `INSERT INTO saved_meal_items (id, saved_meal_id, food_id, custom_food_id, name, quantity,
            unit, grams, calories, protein_g, carbs_g, fat_g, fiber_g, position)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          row.id,
          id,
          row.item.foodId ?? null,
          row.item.customFoodId ?? null,
          row.item.name,
          row.item.quantity,
          row.item.unit,
          row.item.grams,
          row.item.calories,
          row.item.protein,
          row.item.carbs,
          row.item.fat,
          row.item.fiber,
          row.position,
        ),
    ),
  ])
  return {
    id,
    name,
    createdAt,
    itemCount: rows.length,
    calories: Math.round(items.reduce((sum, item) => sum + item.calories, 0)),
    protein: round(items.reduce((sum, item) => sum + item.protein, 0)),
    items: rows.map((row) => ({
      id: row.id,
      name: row.item.name,
      foodId: row.item.foodId ?? null,
      customFoodId: row.item.customFoodId ?? null,
      quantity: row.item.quantity,
      unit: row.item.unit,
      grams: row.item.grams,
      calories: row.item.calories,
      protein: row.item.protein,
      carbs: row.item.carbs,
      fat: row.item.fat,
      fiber: row.item.fiber,
    })),
  }
}

/** Deletes a saved meal and its items. False when the id is not the member's. */
export async function deleteSavedMeal(
  db: D1Database,
  memberId: string,
  id: string,
): Promise<boolean> {
  const owned = await db
    .prepare('SELECT id FROM saved_meals WHERE id = ? AND member_id = ?')
    .bind(id, memberId)
    .first<{ id: string }>()
  if (!owned) return false
  await db.batch([
    db.prepare('DELETE FROM saved_meal_items WHERE saved_meal_id = ?').bind(id),
    db.prepare('DELETE FROM saved_meals WHERE id = ? AND member_id = ?').bind(id, memberId),
  ])
  return true
}

export async function latestPlan(
  db: D1Database,
  memberId: string,
): Promise<DietPlan | null> {
  const row = await db
    .prepare('SELECT * FROM diet_plans WHERE member_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(memberId)
    .first<Record<string, unknown>>()
  if (!row) return null
  return {
    goal: isGoal(row.goal) ? row.goal : 'maintain',
    calories: Number(row.calories),
    protein: Number(row.protein_g),
    carbs: Number(row.carbs_g),
    fat: Number(row.fat_g),
    notes: String(row.notes ?? ''),
    assignedAt: Number(row.created_at),
  }
}

async function hasBonus(db: D1Database, memberId: string, day: string) {
  const row = await db
    .prepare('SELECT points FROM diet_bonus WHERE member_id = ? AND day = ?')
    .bind(memberId, day)
    .first()
  return Boolean(row)
}

async function getWater(
  db: D1Database,
  memberId: string,
  day: string,
): Promise<{ ml: number; targetMl: number }> {
  const row = await db
    .prepare('SELECT ml, target_ml FROM water_logs WHERE member_id = ? AND day = ?')
    .bind(memberId, day)
    .first<{ ml: number; target_ml: number }>()
    .catch(() => null)
  return {
    ml: Number(row?.ml ?? 0),
    targetMl: Number(row?.target_ml ?? 2500),
  }
}

export async function setWater(
  db: D1Database,
  memberId: string,
  day: string,
  ml: number,
  targetMl?: number,
): Promise<{ ml: number; targetMl: number }> {
  const cleanMl = Math.max(0, Math.min(10000, Math.round(ml)))
  const cleanTarget =
    typeof targetMl === 'number' && Number.isFinite(targetMl)
      ? Math.max(500, Math.min(10000, Math.round(targetMl)))
      : null
  if (cleanTarget !== null) {
    await db
      .prepare(
        `INSERT INTO water_logs (member_id, day, ml, target_ml, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(member_id, day) DO UPDATE SET ml = excluded.ml, target_ml = excluded.target_ml, updated_at = excluded.updated_at`,
      )
      .bind(memberId, day, cleanMl, cleanTarget, Date.now())
      .run()
    return { ml: cleanMl, targetMl: cleanTarget }
  }
  await db
    .prepare(
      `INSERT INTO water_logs (member_id, day, ml, target_ml, updated_at)
       VALUES (?, ?, ?, 2500, ?)
       ON CONFLICT(member_id, day) DO UPDATE SET ml = excluded.ml, updated_at = excluded.updated_at`,
    )
    .bind(memberId, day, cleanMl, Date.now())
    .run()
  const row = await db
    .prepare('SELECT target_ml FROM water_logs WHERE member_id = ? AND day = ?')
    .bind(memberId, day)
    .first<{ target_ml: number }>()
  return { ml: cleanMl, targetMl: Number(row?.target_ml ?? 2500) }
}

function shiftIsoDay(day: string, delta: number): string {
  const base = new Date(`${day}T00:00:00Z`)
  base.setUTCDate(base.getUTCDate() + delta)
  return base.toISOString().slice(0, 10)
}

async function weekLoggedDays(
  db: D1Database,
  memberId: string,
  day: string,
): Promise<string[]> {
  const at = new Date(`${day}T00:00:00Z`)
  const offset = (at.getUTCDay() + 6) % 7
  const mon = shiftIsoDay(day, -offset)
  const sun = shiftIsoDay(mon, 6)
  const rows = await db
    .prepare('SELECT DISTINCT day FROM diet_logs WHERE member_id = ? AND day BETWEEN ? AND ?')
    .bind(memberId, mon, sun)
    .all<{ day: string }>()
  return rows.results.map((r) => String(r.day))
}

export async function dietDay(
  db: D1Database,
  memberId: string,
  day: string,
): Promise<DietDay> {
  const [targets, plan, logs, bonus, custom, meals, water, weekDaysLogged, recent] =
    await Promise.all([
      getTargets(db, memberId),
      latestPlan(db, memberId),
      dietLogs(db, memberId, day),
      hasBonus(db, memberId, day),
      customFoods(db, memberId),
      savedMeals(db, memberId),
      getWater(db, memberId, day),
      weekLoggedDays(db, memberId, day),
      recentFoods(db, memberId, 12),
    ])
  const totals = sumLogs(logs)
  return {
    date: day,
    targets,
    plan,
    logs,
    totals,
    proteinPct: targets.protein > 0
      ? Math.round((totals.protein / targets.protein) * 100)
      : 0,
    bonus,
    customFoods: custom,
    savedMeals: meals,
    waterMl: water.ml,
    waterTargetMl: water.targetMl,
    weekDaysLogged,
    recentFoods: recent,
  }
}

/**
 * Awards the daily protein bonus at most once per member per day. Returns true
 * when this call created it. Logs are already scoped to the member by the route.
 */
export async function evaluateProteinBonus(
  db: D1Database,
  memberId: string,
  day: string,
): Promise<boolean> {
  const targets = await getTargets(db, memberId)
  if (!targets.protein || targets.protein <= 0) return false
  const totals = sumLogs(await dietLogs(db, memberId, day))
  if (totals.protein + 0.001 < targets.protein * PROTEIN_TARGET_RATIO) return false
  const result = await db
    .prepare('INSERT OR IGNORE INTO diet_bonus (member_id, day, points, awarded_at) VALUES (?, ?, ?, ?)')
    .bind(memberId, day, POINTS.diet, Date.now())
    .run()
  return Number((result.meta as { changes?: number }).changes ?? 0) > 0
}

/**
 * Re-checks the daily protein bonus after deleting a meal log so the
 * leaderboard does not preserve points once protein drops below 90%.
 */
export async function syncProteinBonusAfterDelete(
  db: D1Database,
  memberId: string,
  day: string,
): Promise<void> {
  const targets = await getTargets(db, memberId)
  const totals = sumLogs(await dietLogs(db, memberId, day))
  if (
    !targets.protein ||
    targets.protein <= 0 ||
    totals.protein + 0.001 < targets.protein * PROTEIN_TARGET_RATIO
  ) {
    await db
      .prepare('DELETE FROM diet_bonus WHERE member_id = ? AND day = ?')
      .bind(memberId, day)
      .run()
  }
}

export const DIET_BONUS_POINTS = POINTS.diet

export async function adminDietRows(
  db: D1Database,
  day: string,
): Promise<AdminDietRow[]> {
  const rows = await db
    .prepare(
      `SELECT m.id, m.name, m.nickname, m.active,
        t.goal, t.calories AS target_calories, t.protein_g AS target_protein,
        COALESCE((SELECT SUM(l.calories) FROM diet_logs l WHERE l.member_id = m.id AND l.day = ?1), 0) AS calories,
        COALESCE((SELECT SUM(l.protein_g) FROM diet_logs l WHERE l.member_id = m.id AND l.day = ?1), 0) AS protein,
        (SELECT COUNT(*) FROM diet_logs l WHERE l.member_id = m.id AND l.day = ?1) AS items,
        ((SELECT COUNT(*) FROM diet_bonus b WHERE b.member_id = m.id AND b.day = ?1) > 0) AS bonus
       FROM members m LEFT JOIN diet_targets t ON t.member_id = m.id
       ORDER BY m.active DESC, m.name COLLATE NOCASE`,
    )
    .bind(day)
    .all<Record<string, unknown>>()
  return rows.results.map((row) => {
    const goal = isGoal(row.goal) ? row.goal : 'maintain'
    return {
      id: String(row.id),
      name: String(row.name),
      nickname: String(row.nickname),
      active: Number(row.active) === 1,
      goal,
      targetCalories: Number(row.target_calories ?? GOALS[goal].calories),
      targetProtein: Number(row.target_protein ?? GOALS[goal].protein),
      calories: Math.round(Number(row.calories)),
      protein: round(Number(row.protein)),
      items: Number(row.items),
      bonus: Boolean(row.bonus),
    }
  })
}

/**
 * Records low-hit, auto-added, or missing food searches so the admin can review
 * what members are looking for without polluting D1 on fast keystroke hits.
 * Merges consecutive prefix keystrokes from the same member within 20s.
 */
export async function logFoodSearch(
  db: D1Database,
  opts: {
    query: string
    memberId: string
    d1Count: number
    externalAdded: number
    topFood?: Food | null
    status: 'missing' | 'low_hits' | 'auto_added'
  },
): Promise<void> {
  const displayQuery = opts.query.trim().slice(0, 80)
  const norm = normalizeText(displayQuery)
  if (norm.length < 3) return
  const now = Date.now()
  const recent = await db
    .prepare(
      `SELECT id, query FROM food_search_logs
       WHERE member_id = ? AND created_at >= ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(opts.memberId, now - 20_000)
    .first<{ id: string; query: string }>()
    .catch(() => null)

  const topId = opts.topFood?.id ?? ''
  const topName = opts.topFood?.name ?? ''
  if (recent && (norm.startsWith(recent.query) || recent.query.startsWith(norm))) {
    await db
      .prepare(
        `UPDATE food_search_logs
         SET query = ?, display_query = ?, d1_count = ?, external_added = ?,
             top_food_id = ?, top_food_name = ?, status = ?, created_at = ?
         WHERE id = ?`,
      )
      .bind(
        norm,
        displayQuery,
        opts.d1Count,
        opts.externalAdded,
        topId,
        topName,
        opts.status,
        now,
        recent.id,
      )
      .run()
      .catch(() => undefined)
    return
  }

  await db
    .prepare(
      `INSERT INTO food_search_logs (
         id, query, display_query, member_id, d1_count, external_added,
         top_food_id, top_food_name, status, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      norm,
      displayQuery,
      opts.memberId,
      opts.d1Count,
      opts.externalAdded,
      topId,
      topName,
      opts.status,
      now,
    )
    .run()
    .catch(() => undefined)
}

export async function resolveMissingFoodQueries(
  db: D1Database,
  name: string,
  aliases = '',
  status: 'resolved' | 'auto_added' = 'resolved',
  addedCount = 1,
): Promise<void> {
  const haystack = `${normalizeText(name)} ${normalizeText(aliases)}`.trim()
  if (!haystack) return
  const rows = await db
    .prepare(
      `SELECT DISTINCT query FROM food_search_logs WHERE status IN ('missing', 'low_hits') LIMIT 100`,
    )
    .all<{ query: string }>()
    .catch(() => ({ results: [] as { query: string }[] }))
  for (const row of rows.results) {
    const q = row.query.trim()
    if (!q) continue
    if (haystack.includes(q)) {
      await db
        .prepare(
          `UPDATE food_search_logs
           SET status = ?, external_added = MAX(external_added, ?), top_food_name = CASE WHEN top_food_name = '' THEN ? ELSE top_food_name END
           WHERE query = ? AND status IN ('missing', 'low_hits')`,
        )
        .bind(status, addedCount, name, q)
        .run()
        .catch(() => undefined)
    }
  }
}

/**
 * Automatically shares valid member custom foods into the shared catalog
 * (`source = 'community'`) if no identical food already exists, so any dish
 * added by a member becomes searchable across the gym right away.
 */
export async function promoteCustomFoodToCatalog(
  db: D1Database,
  food: CustomFood,
): Promise<boolean> {
  // Manual dish creation is admin-only now; member custom foods stay private.
  return false
}

export async function adminAddFood(
  db: D1Database,
  input: {
    name: string
    localName?: string
    brand?: string
    aliases?: string
    category?: string
    servingUnit: string
    servingGrams: number
    portionLabel?: string
    calories: number
    protein: number
    carbs: number
    fat: number
    fiber: number
  },
): Promise<Food> {
  const id = `admin:${crypto.randomUUID()}`
  const aliases = [input.aliases ?? '', normalizeText(input.name), normalizeText(input.localName ?? '')]
    .filter(Boolean)
    .join(', ')
  const food: Food = {
    id,
    name: input.name.trim(),
    localName: (input.localName ?? '').trim(),
    brand: (input.brand ?? '').trim(),
    aliases,
    category: (input.category ?? 'Indian Staples').trim() || 'Indian Staples',
    servingUnit: input.servingUnit,
    servingGrams: input.servingGrams,
    calories: input.calories,
    protein: input.protein,
    carbs: input.carbs,
    fat: input.fat,
    fiber: input.fiber,
    source: 'admin',
  }
  await db
    .prepare(
      `INSERT INTO foods (id, name, local_name, brand, aliases, category, serving_unit,
        serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin')`,
    )
    .bind(
      food.id,
      food.name,
      food.localName,
      food.brand ?? '',
      food.aliases ?? '',
      food.category,
      food.servingUnit,
      food.servingGrams,
      food.calories,
      food.protein,
      food.carbs,
      food.fat,
      food.fiber,
    )
    .run()

  const defaultLabel =
    (input.portionLabel ?? '').trim() ||
    (food.servingUnit === 'ml'
      ? `1 serving (${food.servingGrams} ml)`
      : food.servingUnit === 'g' && food.servingGrams === 100
        ? '100 g'
        : `1 ${food.servingUnit} (${food.servingGrams} g)`)

  await db
    .prepare(
      `INSERT INTO food_portions (id, food_id, label, gram_weight, is_default)
       VALUES (?, ?, ?, ?, 1)`,
    )
    .bind(`${food.id}:p0`, food.id, defaultLabel, food.servingGrams)
    .run()

  if (food.servingGrams !== 100) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO food_portions (id, food_id, label, gram_weight, is_default)
         VALUES (?, ?, ?, 100, 0)`,
      )
      .bind(`${food.id}:p100`, food.id, food.servingUnit === 'ml' ? '100 ml' : '100 g')
      .run()
  }

  await resolveMissingFoodQueries(db, food.name, food.aliases ?? '', 'resolved', 1)
  const [withPortions] = await attachPortions(db, [food])
  return withPortions ?? food
}

export async function adminFoodReview(db: D1Database): Promise<AdminFoodReviewResponse> {
  const [countsRow, missingCountsRow, missingRows, recentRows] = await Promise.all([
    db
      .prepare(
        `SELECT
           COUNT(*) AS total_foods,
           SUM(CASE WHEN source = 'seed' THEN 1 ELSE 0 END) AS seed_foods,
           SUM(CASE WHEN source IN ('Open Food Facts', 'usda') THEN 1 ELSE 0 END) AS auto_cached,
           SUM(CASE WHEN source IN ('community', 'admin') THEN 1 ELSE 0 END) AS community_foods
         FROM foods`,
      )
      .first<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT COUNT(DISTINCT query) AS pending FROM food_search_logs WHERE status IN ('missing', 'low_hits')`,
      )
      .first<{ pending: number }>(),
    db
      .prepare(
        `SELECT
           l.query,
           MAX(l.display_query) AS display_query,
           COUNT(*) AS searches,
           MAX(l.created_at) AS last_searched_at,
           MAX(l.d1_count) AS d1_count,
           MAX(l.top_food_name) AS top_food_name,
           MIN(l.status) AS status,
           COALESCE(
             (SELECT m.name FROM food_search_logs l2
              LEFT JOIN members m ON m.id = l2.member_id
              WHERE l2.query = l.query
              ORDER BY l2.created_at DESC LIMIT 1),
             'Member'
           ) AS last_member_name
         FROM food_search_logs l
         WHERE l.status IN ('missing', 'low_hits')
         GROUP BY l.query
         ORDER BY MAX(l.created_at) DESC
         LIMIT 50`,
      )
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT id, name, local_name, brand, aliases, category, serving_unit, serving_grams,
                calories, protein_g, carbs_g, fat_g, fiber_g, source
         FROM foods
         WHERE source IN ('Open Food Facts', 'usda', 'community', 'admin')
         ORDER BY rowid DESC
         LIMIT 40`,
      )
      .all<Record<string, unknown>>(),
  ])

  const missing: MissingSearchRow[] = missingRows.results.map((r) => ({
    query: String(r.query),
    displayQuery: String(r.display_query),
    searches: Number(r.searches),
    lastSearchedAt: Number(r.last_searched_at),
    lastMemberName: String(r.last_member_name || 'Member'),
    d1Count: Number(r.d1_count ?? 0),
    topFoodName: String(r.top_food_name ?? ''),
    status: String(r.status),
  }))

  const mappedRecent = recentRows.results.map(mapFoodRow)
  const withPortions = await attachPortions(db, mappedRecent)
  const recentAdditions: AdminFoodItem[] = withPortions.map((f) => ({
    id: f.id,
    name: f.name,
    localName: f.localName,
    brand: f.brand ?? '',
    category: f.category,
    servingUnit: f.servingUnit,
    servingGrams: f.servingGrams,
    calories: f.calories,
    protein: f.protein,
    carbs: f.carbs,
    fat: f.fat,
    fiber: f.fiber,
    source: f.source,
    portions: f.portions ?? [],
  }))

  return {
    stats: {
      totalFoods: Number(countsRow?.total_foods ?? 0),
      seedFoods: Number(countsRow?.seed_foods ?? 0),
      autoCachedFoods: Number(countsRow?.auto_cached ?? 0),
      communityFoods: Number(countsRow?.community_foods ?? 0),
      pendingMissingQueries: Number(missingCountsRow?.pending ?? 0),
    },
    missing,
    recentAdditions,
  }
}
