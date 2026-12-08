import FOOD_ROWS from './data/foods.json'
import { nutritionSchema } from './nutrition'
import { GOALS, MEALS, POINTS, PROTEIN_TARGET_RATIO } from '../shared/config'
import { FOOD_SYNONYMS, queryTokens, rankSearch } from '../shared/search'
import type {
  AdminDietRow,
  CustomFood,
  DietDay,
  DietGoal,
  DietLog,
  DietPlan,
  DietTargets,
  DietTotals,
  Food,
  Meal,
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
      ready.delete(db)
      throw error
    })
    ready.set(db, pending)
  }
  return pending
}

async function seed(db: D1Database) {
  const done = await db
    .prepare("SELECT value FROM app_meta WHERE key = 'foods_seed'")
    .first<{ value: string }>()
  if (done) return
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
  for (let index = 0; index < statements.length; index += 64) {
    await db.batch(statements.slice(index, index + 64))
  }
  await db
    .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('foods_seed', ?)")
    .bind(String(FOOD_COUNT))
    .run()
}

const round = (value: number, decimals = 1) => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/** The shipped table, indexed once, so search needs no D1 round trip. */
const FOOD_INDEX: Food[] = FOOD_DATA.map((row, index) => ({
  id: `food-${index}`,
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
}))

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
 * Queries the D1 `foods` table directly (seeded staples + cached USDA items)
 * using tokenized LIKE matching.
 */
export async function searchD1Foods(
  db: D1Database,
  term: string,
  limit = 40,
): Promise<Food[]> {
  const tokens = queryTokens(term).filter((t) => t.length >= 2).slice(0, 5)
  if (!tokens.length) return []
  const clauses = tokens.map(
    (_, index) =>
      `(LOWER(name) LIKE ?${index + 1} OR LOWER(local_name) LIKE ?${index + 1}` +
      ` OR REPLACE(REPLACE(LOWER(name), ' ', ''), '-', '') LIKE ?${index + 1}` +
      ` OR REPLACE(REPLACE(LOWER(local_name), ' ', ''), '-', '') LIKE ?${index + 1})`,
  )
  const bindings: (string | number)[] = tokens.map((token) => `%${token}%`)
  const phraseStr = tokens.join(' ')
  const compactPhrase = tokens.join('')
  const exact = phraseStr
  const wordPrefix = `${phraseStr} %`
  const wordCommaPrefix = `${phraseStr},%`
  const wordSuffix = `% ${phraseStr}`
  const wordInside = `% ${phraseStr} %`
  const prefix = `${phraseStr}%`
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
  const rows = await db
    .prepare(
      `SELECT id, name, local_name, category, serving_unit, serving_grams,
              calories, protein_g, carbs_g, fat_g, fiber_g, source
       FROM foods
       WHERE ${clauses.join(' AND ')}
       ORDER BY
         CASE
           WHEN LOWER(name) = ?${exactIdx} THEN 0
           WHEN LOWER(name) LIKE ?${wordPrefixIdx} OR LOWER(name) LIKE ?${wordCommaIdx} THEN 1
           WHEN LOWER(name) LIKE ?${wordSuffixIdx} OR LOWER(name) LIKE ?${wordInsideIdx} THEN 2
           WHEN source IN ('usda', 'Open Food Facts') AND (LOWER(name) LIKE ?${phraseIdx} OR REPLACE(REPLACE(LOWER(name), ' ', ''), '-', '') LIKE ?${compactIdx} OR REPLACE(REPLACE(LOWER(local_name), ' ', ''), '-', '') LIKE ?${compactIdx}) THEN 3
           WHEN LOWER(name) LIKE ?${prefixIdx} THEN 4
           ELSE 5
         END,
         LENGTH(name) ASC
       LIMIT ?${limitIdx}`,
    )
    .bind(...bindings)
    .all<Record<string, unknown>>()
  return rows.results.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    localName: String(row.local_name ?? ''),
    category: String(row.category ?? ''),
    servingUnit: String(row.serving_unit ?? 'g'),
    servingGrams: Number(row.serving_grams ?? 100),
    calories: Number(row.calories ?? 0),
    protein: Number(row.protein_g ?? 0),
    carbs: Number(row.carbs_g ?? 0),
    fat: Number(row.fat_g ?? 0),
    fiber: Number(row.fiber_g ?? 0),
    source: String(row.source ?? ''),
  }))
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
): Promise<{ ml: number; targetMl: number }> {
  const cleanMl = Math.max(0, Math.min(10000, Math.round(ml)))
  await db
    .prepare(
      `INSERT INTO water_logs (member_id, day, ml, target_ml, updated_at)
       VALUES (?, ?, ?, 2500, ?)
       ON CONFLICT(member_id, day) DO UPDATE SET ml = excluded.ml, updated_at = excluded.updated_at`,
    )
    .bind(memberId, day, cleanMl, Date.now())
    .run()
  return { ml: cleanMl, targetMl: 2500 }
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
  const [targets, plan, logs, bonus, custom, water, weekDaysLogged] = await Promise.all([
    getTargets(db, memberId),
    latestPlan(db, memberId),
    dietLogs(db, memberId, day),
    hasBonus(db, memberId, day),
    customFoods(db, memberId),
    getWater(db, memberId, day),
    weekLoggedDays(db, memberId, day),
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
    waterMl: water.ml,
    waterTargetMl: water.targetMl,
    weekDaysLogged,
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
