import type {
  AdminMember,
  DietGoal,
  Gender,
  LeaderRow,
  Me,
  MemberOverview,
  OverviewDay,
  OverviewStreak,
  ProgressEntry,
  Role,
  SetRecord,
} from '../shared/types'
import { POINTS } from '../shared/config'
import { dietSchema, getTargets } from './diet'
import { workoutSchema } from './logs'

export const WINDOW_MS = 30 * 24 * 60 * 60 * 1000
/** A visit left open longer than this is treated as stale for occupancy. */
export const OPEN_MS = 5 * 60 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000

const schema = [
  `CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY,
    user_sub TEXT UNIQUE,
    name TEXT NOT NULL,
    nickname TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL DEFAULT '',
    age INTEGER,
    goal TEXT NOT NULL DEFAULT 'maintain',
    profile_skipped INTEGER NOT NULL DEFAULT 0,
    plan TEXT NOT NULL DEFAULT 'monthly',
    role TEXT NOT NULL DEFAULT 'member',
    active INTEGER NOT NULL DEFAULT 1,
    joined_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS members_nickname ON members(nickname COLLATE NOCASE)`,
  `CREATE INDEX IF NOT EXISTS members_email ON members(email)`,
  `CREATE INDEX IF NOT EXISTS members_active ON members(active)`,
  `CREATE TABLE IF NOT EXISTS visits (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    checked_in_at INTEGER NOT NULL,
    checked_out_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS visits_member ON visits(member_id, checked_in_at DESC)`,
  `CREATE INDEX IF NOT EXISTS visits_open ON visits(member_id, checked_out_at)`,
  `CREATE INDEX IF NOT EXISTS visits_recent ON visits(checked_in_at DESC)`,
  `CREATE INDEX IF NOT EXISTS visits_open_recent ON visits(checked_out_at, checked_in_at DESC)`,
  `CREATE TABLE IF NOT EXISTS progress (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    logged_at INTEGER NOT NULL,
    bodyweight_kg REAL,
    workout TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    weight_kg REAL,
    reps INTEGER,
    exercise_id TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS progress_member ON progress(member_id, logged_at DESC)`,
  `CREATE TABLE IF NOT EXISTS suggestions (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'app',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    reply TEXT NOT NULL DEFAULT '',
    replied_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS suggestions_member ON suggestions(member_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS suggestions_status ON suggestions(status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS push_subscriptions_endpoint ON push_subscriptions(endpoint)`,
  // Mandatory IN/OUT biometric punches. `device_log_id` is the device's own
  // log id and is unique, so a retried webhook never double-counts.
  `CREATE TABLE IF NOT EXISTS essl_punches (
    id TEXT PRIMARY KEY,
    device_log_id TEXT NOT NULL,
    device_id TEXT NOT NULL DEFAULT '',
    biometric_user_id TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT '',
    punched_at INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'essl',
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS essl_punches_device_log ON essl_punches(device_log_id)`,
  `CREATE INDEX IF NOT EXISTS essl_punches_user_time ON essl_punches(biometric_user_id, punched_at DESC)`,
  // One row per badge: the live floor state derived from the punch stream.
  `CREATE TABLE IF NOT EXISTS gym_presence (
    biometric_user_id TEXT PRIMARY KEY,
    is_inside INTEGER NOT NULL DEFAULT 0,
    last_punch_at INTEGER NOT NULL,
    last_direction TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS gym_presence_inside ON gym_presence(is_inside)`,
  ...dietSchema,
  ...workoutSchema,
]

const ready = new WeakMap<D1Database, Promise<void>>()

/**
 * Local databases created before sets were tracked need these columns. Every
 * statement is a no-op on a fresh table (or an index that already exists), so
 * a failure here only means that part was already applied.
 */
const upgrades = [
  'ALTER TABLE progress ADD COLUMN weight_kg REAL',
  'ALTER TABLE progress ADD COLUMN reps INTEGER',
  'ALTER TABLE progress ADD COLUMN exercise_id TEXT',
  'CREATE INDEX IF NOT EXISTS progress_member_exercise ON progress(member_id, exercise_id)',
  "ALTER TABLE members ADD COLUMN gender TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE members ADD COLUMN age INTEGER',
  "ALTER TABLE members ADD COLUMN goal TEXT NOT NULL DEFAULT 'maintain'",
  'ALTER TABLE members ADD COLUMN profile_skipped INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE members ADD COLUMN weight_kg REAL',
  'ALTER TABLE members ADD COLUMN height_cm REAL',
  "ALTER TABLE foods ADD COLUMN brand TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE foods ADD COLUMN aliases TEXT NOT NULL DEFAULT ''",
  `CREATE TABLE IF NOT EXISTS food_portions (
    id TEXT PRIMARY KEY,
    food_id TEXT NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    gram_weight REAL NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS food_portions_food ON food_portions(food_id, is_default DESC, gram_weight ASC)',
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
  'CREATE INDEX IF NOT EXISTS food_search_logs_status_time ON food_search_logs(status, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS food_search_logs_query ON food_search_logs(query, created_at DESC)',
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id, created_at DESC)',
  // Native Android push tokens (FCM). The Capacitor WebView has no Web Push.
  `CREATE TABLE IF NOT EXISTS native_push_tokens (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    platform TEXT NOT NULL DEFAULT 'android',
    token TEXT NOT NULL UNIQUE,
    device_label TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS native_push_tokens_member ON native_push_tokens(member_id)',
  'CREATE INDEX IF NOT EXISTS native_push_tokens_role ON native_push_tokens(role)',
]

/**
 * Created on every cold start with IF NOT EXISTS, so a live database gets a new
 * table even after its schema marker was set by an older release.
 */
const lateSchema = [
  `CREATE TABLE IF NOT EXISTS member_notification_prefs (
    user_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    preferred_slot TEXT NOT NULL DEFAULT 'none',
    missed_slot_reminders INTEGER NOT NULL DEFAULT 1,
    streak_reminders INTEGER NOT NULL DEFAULT 1,
    last_reminded_date TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS ai_usage (
    member_id TEXT NOT NULL,
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (member_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS member_rankings (
    member_id TEXT PRIMARY KEY,
    nickname TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    visits_30 INTEGER NOT NULL DEFAULT 0,
    logs_30 INTEGER NOT NULL DEFAULT 0,
    protein_days_30 INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    rank INTEGER,
    updated_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS member_rankings_rank ON member_rankings(rank ASC)',
  `CREATE TABLE IF NOT EXISTS member_briefs (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    week_key TEXT NOT NULL,
    bullets_json TEXT NOT NULL,
    stats_json TEXT NOT NULL DEFAULT '{}',
    dismissed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    UNIQUE (member_id, week_key)
  )`,
  'CREATE INDEX IF NOT EXISTS member_briefs_member ON member_briefs(member_id, created_at DESC)',
  `CREATE TABLE IF NOT EXISTS sponsor_events (
    id TEXT PRIMARY KEY,
    sponsor_name TEXT NOT NULL,
    event_type TEXT NOT NULL,
    member_id TEXT,
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS sponsor_events_sponsor ON sponsor_events(sponsor_name, event_type, created_at DESC)',
  `CREATE TABLE IF NOT EXISTS food_requests (
    id TEXT PRIMARY KEY,
    query TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    requested_by TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS food_requests_created ON food_requests(created_at DESC)',
  `CREATE TABLE IF NOT EXISTS admin_audit_log (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_id TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS admin_audit_log_created ON admin_audit_log(created_at DESC)',
  'CREATE INDEX IF NOT EXISTS push_subscriptions_role ON push_subscriptions(role)',
]

/**
 * Columns the running app reads and writes. A database that already has the
 * version marker can still miss one after a new feature shipped, and a save
 * then fails with a plain 500. So the columns are checked by name on every cold
 * start (one light pragma query) and added when they are missing.
 */
const requiredColumns: [table: string, column: string, type: string][] = [
  ['members', 'gender', "TEXT NOT NULL DEFAULT ''"],
  ['members', 'age', 'INTEGER'],
  ['members', 'goal', "TEXT NOT NULL DEFAULT 'maintain'"],
  ['members', 'profile_skipped', 'INTEGER NOT NULL DEFAULT 0'],
  ['members', 'weight_kg', 'REAL'],
  ['members', 'height_cm', 'REAL'],
  ['members', 'plan_expires_at', 'INTEGER'],
  ['members', 'last_churn_nudge_at', 'INTEGER'],
  ['members', 'diet_pref', "TEXT NOT NULL DEFAULT 'any'"],
  ['members', 'email_opt_out', 'INTEGER NOT NULL DEFAULT 0'],
  ['members', 'last_email_nudge_at', 'INTEGER'],
  ['members', 'welcome_sent_at', 'INTEGER'],
  ['visits', 'auto_checked_out', 'INTEGER NOT NULL DEFAULT 0'],
  ['progress', 'weight_kg', 'REAL'],
  ['progress', 'reps', 'INTEGER'],
  ['progress', 'exercise_id', 'TEXT'],
  ['push_subscriptions', 'role', "TEXT NOT NULL DEFAULT 'member'"],
  ['push_subscriptions', 'device_label', "TEXT NOT NULL DEFAULT ''"],
  ['push_subscriptions', 'updated_at', 'INTEGER NOT NULL DEFAULT 0'],
]

async function ensureColumns(db: D1Database): Promise<void> {
  for (const table of [...new Set(requiredColumns.map((item) => item[0]))]) {
    const info = await db
      .prepare(`SELECT name FROM pragma_table_info('${table}')`)
      .all<{ name: string }>()
      .catch(() => null)
    // A failed read means the table is not there yet; the schema batch adds it.
    if (!info) continue
    const have = new Set(info.results.map((row) => row.name))
    for (const [name, column, type] of requiredColumns) {
      if (name !== table || have.has(column)) continue
      await db
        .prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
        .run()
        .catch(() => undefined)
    }
  }
}

/**
 * Bump this when a table or column is added. A returning isolate then pays one
 * indexed read, not the full create/upgrade batch on every request. The old
 * code ran every statement on each new request because the binding wrapper is
 * not stable, which made a cold summary take seconds.
 */
const SCHEMA_VERSION = 'schema_v23'

export function ensureSchema(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    pending = (async () => {
      const done = await db
        .prepare('SELECT value FROM app_meta WHERE key = ? LIMIT 1')
        .bind(SCHEMA_VERSION)
        .first<{ value: string }>()
        .catch(() => null)
      if (done?.value === '1') return
      await db.batch(schema.map((sql) => db.prepare(sql)))
      for (const sql of upgrades)
        await db.prepare(sql).run().catch(() => undefined)
      await ensureColumns(db)
      for (const sql of lateSchema)
        await db.prepare(sql).run().catch(() => undefined)
      await db
        .prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)')
        .bind(SCHEMA_VERSION, '1')
        .run()
        .catch(() => undefined)
    })().catch((error) => {
      ready.delete(db)
      throw error
    })
    ready.set(db, pending)
  }
  return pending
}

export type MemberRow = {
  id: string
  user_sub: string | null
  name: string
  nickname: string
  phone: string
  email: string
  gender: string
  age: number | null
  goal: string
  profile_skipped: number
  weight_kg: number | null
  height_cm: number | null
  plan_expires_at?: number | null
  last_churn_nudge_at?: number | null
  last_email_nudge_at?: number | null
  welcome_sent_at?: number | null
  email_opt_out?: number
  diet_pref?: string
  plan: string
  role: Role
  active: number
  joined_at: number
  /** True only on the call that inserted this row (first sign-in). */
  created?: boolean
}

export async function loadMember(
  db: D1Database,
  sub: string,
): Promise<MemberRow | null> {
  return db
    .prepare('SELECT * FROM members WHERE user_sub = ?')
    .bind(sub)
    .first<MemberRow>()
}

/** Records a sensitive admin action in `admin_audit_log` (best-effort, never leaks PII). */
export async function writeAdminAudit(
  db: D1Database,
  adminId: string,
  action: string,
  targetId = '',
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO admin_audit_log (id, admin_id, action, target_id, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(crypto.randomUUID(), adminId, action.slice(0, 64), targetId.slice(0, 120), Date.now())
    .run()
    .catch(() => undefined)
}

/**
 * Resolves the signed-in account to a member row. The first account on a fresh
 * database becomes the admin; an admin-created row with a matching email is
 * claimed on first sign-in; anyone else joins pending approval.
 *
 * Claiming by email is an account takeover primitive if the address is not
 * proven: an unverified signup using a pre-created email would inherit that
 * row. So a row is claimed only when the identity provider says the address is
 * confirmed, and never when that row is already an admin — an admin is promoted
 * by another admin after they sign in.
 */
export async function bootstrapMember(
  db: D1Database,
  user: { sub: string; name?: string; email?: string },
  options: { emailVerified?: boolean } = {},
): Promise<MemberRow> {
  const existing = await loadMember(db, user.sub)
  if (existing) return { ...existing, created: false }
  const now = Date.now()
  const email = options.emailVerified === true ? (user.email || '').trim().toLowerCase() : ''
  if (email) {
    const pending = await db
      .prepare(
        "SELECT * FROM members WHERE user_sub IS NULL AND email = ? AND email != ? AND role != 'admin' LIMIT 1",
      )
      .bind(email, '')
      .first<MemberRow>()
    if (pending) {
      await db
        .prepare('UPDATE members SET user_sub = ? WHERE id = ?')
        .bind(user.sub, pending.id)
        .run()
      return { ...pending, user_sub: user.sub, created: false }
    }
  }
  const admins = await db
    .prepare("SELECT COUNT(*) AS n FROM members WHERE role = 'admin'")
    .first<{ n: number }>()
  const isFirst = (admins?.n ?? 0) === 0
  const label = (user.name || user.email || 'New member').trim()
  const row: MemberRow = {
    id: crypto.randomUUID(),
    user_sub: user.sub,
    name: label,
    nickname: isFirst ? 'Owner' : label.split(/\s+/)[0]!.slice(0, 24),
    phone: '',
    email,
    gender: '',
    age: null,
    goal: 'maintain',
    profile_skipped: 0,
    weight_kg: null,
    height_cm: null,
    plan: 'monthly',
    role: isFirst ? 'admin' : 'member',
    active: isFirst ? 1 : 0,
    joined_at: now,
    created: true,
  }
  try {
    await db
      .prepare(
        'INSERT INTO members (id, user_sub, name, nickname, phone, email, plan, role, active, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        row.id,
        row.user_sub,
        row.name,
        row.nickname,
        row.phone,
        row.email,
        row.plan,
        row.role,
        row.active,
        row.joined_at,
      )
      .run()
    return row
  } catch {
    // A duplicate nickname is the only realistic conflict; retry once with a suffix.
    row.nickname = `${row.nickname}-${row.id.slice(0, 4)}`
    await db
      .prepare(
        'INSERT INTO members (id, user_sub, name, nickname, phone, email, plan, role, active, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        row.id,
        row.user_sub,
        row.name,
        row.nickname,
        row.phone,
        row.email,
        row.plan,
        row.role,
        row.active,
        row.joined_at,
      )
      .run()
    return row
  }
}

type Stats = {
  visits: number
  logs: number
  diet_days: number
  open_since: number | null
}

/** Day strings use the gym's IST calendar, matching `today()` in diet.ts. */
export const istDay = (at: number) =>
  new Date(at + 330 * 60 * 1000).toISOString().slice(0, 10)

export async function memberStats(db: D1Database, id: string): Promise<Stats> {
  const since = Date.now() - WINDOW_MS
  const row = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM visits WHERE member_id = ?1 AND checked_in_at >= ?2) AS visits,
        ((SELECT COUNT(*) FROM progress WHERE member_id = ?1 AND logged_at >= ?2) +
         (SELECT COUNT(DISTINCT w.id) FROM workout_sessions w
           JOIN workout_sets s ON s.session_id = w.id
           JOIN members m ON m.user_sub = w.user_id
           WHERE m.id = ?1 AND w.started_at >= ?2)) AS logs,
        (SELECT COUNT(*) FROM diet_bonus WHERE member_id = ?1 AND day >= ?4) AS diet_days,
        (SELECT checked_in_at FROM visits
          WHERE member_id = ?1 AND checked_out_at IS NULL AND checked_in_at >= ?3
          ORDER BY checked_in_at DESC LIMIT 1) AS open_since`,
    )
    .bind(id, since, Date.now() - OPEN_MS, istDay(since))
    .first<Stats>()
  return row ?? { visits: 0, logs: 0, diet_days: 0, open_since: null }
}

async function streakDays(db: D1Database, id: string): Promise<number> {
  const rows = await db
    .prepare(
      `SELECT DISTINCT date((checked_in_at / 1000) + 19800, 'unixepoch') AS d
       FROM visits WHERE member_id = ? AND checked_in_at >= ?
       ORDER BY d DESC`,
    )
    .bind(id, Date.now() - 90 * DAY_MS)
    .all<{ d: string }>()
  const seen = new Set(rows.results.map((r) => r.d))
  const key = (offset: number) => istDay(Date.now() - offset * DAY_MS)
  const start = seen.has(key(0)) ? 0 : seen.has(key(1)) ? 1 : -1
  if (start < 0) return 0
  let streak = 0
  while (seen.has(key(start + streak))) streak += 1
  return streak
}

const GENDERS: Gender[] = ['male', 'female', 'other', 'unspecified']
const GOALS: DietGoal[] = ['cut', 'bulk', 'maintain']

/**
 * Rank without building the whole board: one aggregate query counts how many
 * active members are above this score and how many are ranked at all. It uses
 * the same window and points as `leaderboard()`, so the two numbers agree.
 */
export async function gymStanding(
  db: D1Database,
  points: number,
): Promise<{ rank: number | null; total: number }> {
  const since = Date.now() - WINDOW_MS
  const row = await db
    .prepare(
      `WITH scored AS (
         SELECT
           (SELECT COUNT(*) FROM visits v
             WHERE v.member_id = m.id AND v.checked_in_at >= ?1) * ${POINTS.visit} +
           ((SELECT COUNT(*) FROM progress p
              WHERE p.member_id = m.id AND p.logged_at >= ?1) +
            (SELECT COUNT(DISTINCT w.id) FROM workout_sessions w
              JOIN workout_sets s ON s.session_id = w.id
              WHERE m.user_sub IS NOT NULL AND w.user_id = m.user_sub
                AND w.started_at >= ?1)) * ${POINTS.log} +
           (SELECT COUNT(*) FROM diet_bonus b
             WHERE b.member_id = m.id AND b.day >= ?2) * ${POINTS.diet}
           AS points
         FROM members m WHERE m.active = 1
       )
       SELECT
         (SELECT COUNT(*) FROM scored WHERE points > ?3) AS above,
         (SELECT COUNT(*) FROM scored WHERE points > 0) AS total`,
    )
    .bind(since, istDay(since), points)
    .first<{ above: number; total: number }>()
  return {
    rank: points > 0 ? (row?.above ?? 0) + 1 : null,
    total: row?.total ?? 0,
  }
}

const round1 = (value: number) => Math.round(value * 10) / 10

export async function toMe(db: D1Database, row: MemberRow): Promise<Me> {
  const stats = await memberStats(db, row.id)
  const gender = (row.gender || '') as Gender
  const points =
    stats.visits * POINTS.visit +
    stats.logs * POINTS.log +
    stats.diet_days * POINTS.diet
  const standing = await gymStanding(db, points)
  return {
    id: row.id,
    name: row.name,
    nickname: row.nickname,
    phone: row.phone,
    email: row.email ?? '',
    gender: GENDERS.includes(gender) ? gender : 'unspecified',
    age: typeof row.age === 'number' ? row.age : null,
    weightKg: typeof row.weight_kg === 'number' ? round1(row.weight_kg) : null,
    heightCm: typeof row.height_cm === 'number' ? round1(row.height_cm) : null,
    goal: GOALS.includes(row.goal as DietGoal)
      ? (row.goal as DietGoal)
      : 'maintain',
    profileComplete: Boolean(row.name && row.gender && row.age && row.phone),
    profileSkipped: row.profile_skipped === 1,
    role: row.role,
    plan: row.plan,
    active: row.active === 1,
    points,
    visits30: stats.visits,
    logs30: stats.logs,
    dietDays30: stats.diet_days,
    streak: await streakDays(db, row.id),
    gymRank: standing.rank,
    totalRankedMembers: standing.total,
    inside: stats.open_since !== null,
    since: stats.open_since,
  }
}

type LeaderRaw = {
  nickname: string
  visits: number
  logs: number
  protein_days: number
  inside: number
}

/** Prepared board query, so the public summary can batch it with its counts. */
export function leaderboardStatement(db: {
  prepare(query: string): D1PreparedStatement
}): D1PreparedStatement {
  const since = Date.now() - WINDOW_MS
  const open = Date.now() - OPEN_MS
  return db
    .prepare(
      `SELECT m.nickname,
        (SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id AND v.checked_in_at >= ?1) AS visits,
        ((SELECT COUNT(*) FROM progress p WHERE p.member_id = m.id AND p.logged_at >= ?1) +
         (SELECT COUNT(DISTINCT w.id) FROM workout_sessions w
           JOIN workout_sets s ON s.session_id = w.id
           WHERE m.user_sub IS NOT NULL AND w.user_id = m.user_sub AND w.started_at >= ?1)) AS logs,
        (SELECT COUNT(*) FROM diet_bonus b WHERE b.member_id = m.id AND b.day >= ?3) AS protein_days,
        ((SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id AND v.checked_out_at IS NULL
          AND v.checked_in_at >= ?2) > 0) AS inside
       FROM members m WHERE m.active = 1`,
    )
    .bind(since, open, istDay(since))
}

export function rankLeaderboard(rows: LeaderRaw[], limit = 50): LeaderRow[] {
  return rows
    .map((row) => ({
      nickname: row.nickname,
      points:
        row.visits * POINTS.visit +
        row.logs * POINTS.log +
        row.protein_days * POINTS.diet,
      visits: row.visits,
      logs: row.logs,
      proteinDays: row.protein_days,
      inside: Boolean(row.inside),
    }))
    .filter((row) => row.points > 0)
    .sort((a, b) => b.points - a.points || b.visits - a.visits)
    .slice(0, limit)
    .map((row, index) => ({ rank: index + 1, ...row }))
}

export async function leaderboard(
  db: D1Database,
  limit = 50,
): Promise<LeaderRow[]> {
  const rows = await leaderboardStatement(db).all<LeaderRaw>()
  return rankLeaderboard(rows.results, limit)
}

export async function occupancy(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      'SELECT COUNT(DISTINCT member_id) AS n FROM visits WHERE checked_out_at IS NULL AND checked_in_at >= ?',
    )
    .bind(Date.now() - OPEN_MS)
    .first<{ n: number }>()
  return row?.n ?? 0
}

export async function sessionsThisWeek(db: D1Database): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM visits WHERE checked_in_at >= ?')
    .bind(Date.now() - 7 * DAY_MS)
    .first<{ n: number }>()
  return row?.n ?? 0
}

type AdminRaw = {
  id: string
  name: string
  nickname: string
  plan: string
  phone: string
  email: string
  role: Role
  active: number
  joined_at: number
  user_sub: string | null
  visits: number
  logs: number
  protein_days: number
  inside: number
}

export async function listMembers(db: D1Database): Promise<AdminMember[]> {
  const since = Date.now() - WINDOW_MS
  const open = Date.now() - OPEN_MS
  const rows = await db
    .prepare(
      `SELECT m.id, m.name, m.nickname, m.plan, m.phone, m.email, m.role,
              m.active, m.joined_at, m.user_sub,
        (SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id AND v.checked_in_at >= ?1) AS visits,
        ((SELECT COUNT(*) FROM progress p WHERE p.member_id = m.id AND p.logged_at >= ?1) +
         (SELECT COUNT(DISTINCT w.id) FROM workout_sessions w
           JOIN workout_sets s ON s.session_id = w.id
           WHERE m.user_sub IS NOT NULL AND w.user_id = m.user_sub AND w.started_at >= ?1)) AS logs,
        (SELECT COUNT(*) FROM diet_bonus b WHERE b.member_id = m.id AND b.day >= ?3) AS protein_days,
        ((SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id AND v.checked_out_at IS NULL
          AND v.checked_in_at >= ?2) > 0) AS inside
       FROM members m ORDER BY m.active DESC, m.name COLLATE NOCASE`,
    )
    .bind(since, open, istDay(since))
    .all<AdminRaw>()
  return rows.results.map((row) => ({
    id: row.id,
    name: row.name,
    nickname: row.nickname,
    plan: row.plan,
    phone: row.phone,
    email: row.email,
    role: row.role,
    active: row.active === 1,
    joinedAt: row.joined_at,
    claimed: row.user_sub !== null,
    points:
      row.visits * POINTS.visit +
      row.logs * POINTS.log +
      row.protein_days * POINTS.diet,
    visits30: row.visits,
    logs30: row.logs,
    inside: Boolean(row.inside),
  }))
}

type ProgressRaw = {
  id: string
  logged_at: number
  bodyweight_kg: number | null
  workout: string
  note: string
  weight_kg: number | null
  reps: number | null
  exercise_id: string | null
}

export async function memberProgress(
  db: D1Database,
  id: string,
  limit = 40,
): Promise<ProgressEntry[]> {
  const rows = await db
    .prepare(
      `SELECT id, logged_at, bodyweight_kg, workout, note, weight_kg, reps, exercise_id
       FROM progress WHERE member_id = ? ORDER BY logged_at DESC LIMIT ?`,
    )
    .bind(id, limit)
    .all<ProgressRaw>()
  return rows.results.map((row) => ({
    id: row.id,
    loggedAt: row.logged_at,
    bodyweightKg: row.bodyweight_kg,
    workout: row.workout,
    note: row.note,
    weightKg: row.weight_kg,
    reps: row.reps,
    exerciseId: row.exercise_id,
  }))
}

/** Epley estimate: the number the overload logger compares sets by. */
export const estimatedMax = (weightKg: number, reps: number) =>
  Math.round(weightKg * (1 + reps / 30) * 10) / 10

/**
 * Sets live in two tables: the quick "log a set" form on a movement page
 * writes to `progress`, while the day-wise MY LOG writes to `workout_sets`.
 * A movement's record is the best of both, so a set logged in either place is
 * the best set on the other.
 */
export async function bestSet(
  db: D1Database,
  memberId: string,
  exerciseId: string,
): Promise<{ best: SetRecord | null; count: number }> {
  const rows = await db
    .prepare(
      `SELECT weight_kg, reps, at FROM (
         SELECT weight_kg, reps, logged_at AS at FROM progress
         WHERE member_id = ?1 AND exercise_id = ?2
           AND weight_kg IS NOT NULL AND reps IS NOT NULL
         UNION ALL
         SELECT s.weight_kg, s.reps, s.completed_at AS at
         FROM workout_sets s
         JOIN workout_sessions w ON w.id = s.session_id
         JOIN members m ON m.user_sub = w.user_id
         WHERE m.id = ?1 AND s.exercise_id = ?2 AND s.set_type != 'warmup'
       )
       ORDER BY at DESC LIMIT 500`,
    )
    .bind(memberId, exerciseId)
    .all<{ weight_kg: number; reps: number; at: number }>()
  let best: SetRecord | null = null
  for (const row of rows.results) {
    const e1rm = estimatedMax(row.weight_kg, row.reps)
    if (
      !best ||
      e1rm > best.e1rm ||
      (e1rm === best.e1rm && row.weight_kg > best.weightKg)
    )
      best = {
        weightKg: row.weight_kg,
        reps: row.reps,
        e1rm,
        at: row.at,
      }
  }
  return { best, count: rows.results.length }
}

/** Demo rows only ever exist on a loopback preview, never on a hosted origin. */
export async function ensureLocalDemo(db: D1Database, sub: string) {
  const count = await db
    .prepare('SELECT COUNT(*) AS n FROM members')
    .first<{ n: number }>()
  if ((count?.n ?? 0) > 0) return
  const now = Date.now()
  const statements: D1PreparedStatement[] = []
  const addMember = (
    id: string,
    name: string,
    nickname: string,
    phone: string,
    email: string,
    plan: string,
    role: Role,
    active: number,
    joined: number,
  ) =>
    statements.push(
      db
        .prepare(
          'INSERT INTO members (id, user_sub, name, nickname, phone, email, plan, role, active, joined_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(id, name, nickname, phone, email, plan, role, active, joined),
    )
  const ownerId = 'demo-owner'
  statements.push(
    db
      .prepare(
        'INSERT INTO members (id, user_sub, name, nickname, phone, email, plan, role, active, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        ownerId,
        sub,
        'Gym owner',
        'Owner',
        '',
        '',
        'staff',
        'admin',
        1,
        now - 400 * DAY_MS,
      ),
  )
  const names = [
    'Aarav Mehta',
    'Meera Nair',
    'Rohan Kulkarni',
    'Ishita Bose',
    'Kabir Sethi',
    'Ananya Rao',
    'Dev Patel',
    'Sara Fernandes',
    'Nikhil Joshi',
    'Priya Desai',
    'Arjun Verma',
    'Tara Iyer',
    'Vikram Singh',
    'Neha Kapoor',
    'Aditya Menon',
    'Riya Shah',
    'Manav Gupta',
    'Zoya Khan',
  ]
  const plans = ['monthly', 'quarterly', 'annual', 'day pass']
  const random = (seed: number) => {
    const x = Math.sin(seed * 12.9898) * 43758.5453
    return x - Math.floor(x)
  }
  names.forEach((name, index) => {
    const id = `demo-${index}`
    addMember(
      id,
      name,
      name.split(' ')[0]!,
      `+91 90000 ${10000 + index}`,
      '',
      plans[index % plans.length]!,
      'member',
      1,
      now - Math.round(random(index + 1) * 300) * DAY_MS,
    )
    const visits = 2 + Math.round(random(index + 2) * 20)
    for (let v = 0; v < visits; v += 1) {
      const day = Math.round(random(index * 31 + v + 3) * 29)
      const hour = 6 + Math.round(random(index * 17 + v + 4) * 14)
      const at = now - day * DAY_MS - (24 - hour) * 60 * 60 * 1000
      statements.push(
        db
          .prepare(
            'INSERT INTO visits (id, member_id, checked_in_at, checked_out_at) VALUES (?, ?, ?, ?)',
          )
          .bind(
            crypto.randomUUID(),
            id,
            at,
            at + (45 + Math.round(random(v + index) * 60)) * 60 * 1000,
          ),
      )
    }
    const logs = 1 + Math.round(random(index + 9) * 5)
    for (let l = 0; l < logs; l += 1) {
      statements.push(
        db
          .prepare(
            'INSERT INTO progress (id, member_id, logged_at, bodyweight_kg, workout, note) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .bind(
            crypto.randomUUID(),
            id,
            now - Math.round(random(index * 7 + l + 5) * 28) * DAY_MS,
            Math.round((58 + random(index * 13 + l + 6) * 34) * 10) / 10,
            ['Push day', 'Pull day', 'Legs', 'Conditioning', 'Full body'][
              (index + l) % 5
            ],
            'Felt strong.',
          ),
      )
    }
  })
  // Three people are on the floor right now.
  for (let i = 0; i < 3; i += 1) {
    statements.push(
      db
        .prepare(
          'INSERT INTO visits (id, member_id, checked_in_at, checked_out_at) VALUES (?, ?, ?, NULL)',
        )
        .bind(crypto.randomUUID(), `demo-${i}`, now - (12 + i * 23) * 60 * 1000),
    )
  }
  for (let i = 0; i < statements.length; i += 40) {
    await db.batch(statements.slice(i, i + 40))
  }
}

/** Current and longest run of days in a set, counting back from today. */
function streakOf(days: Set<string>, _todayDay: string): OverviewStreak {
  let current = 0
  for (let back = 0; back < 400; back += 1) {
    const day = istDay(Date.now() - back * DAY_MS)
    if (days.has(day)) current += 1
    else if (back === 0) continue // today may simply not be logged yet
    else break
  }
  const dayMs = 24 * 60 * 60 * 1000
  const toUtc = (day: string) => Date.parse(`${day}T00:00:00Z`)
  let longest = 0
  let run = 0
  let previous = ''
  for (const day of [...days].sort()) {
    run = previous && toUtc(day) - toUtc(previous) === dayMs ? run + 1 : 1
    if (run > longest) longest = run
    previous = day
  }
  return { current, longest: Math.max(longest, current), total30: days.size }
}

/**
 * The Me page: identity, targets, gym rank and a 30-day picture of check-ins,
 * diet days and workouts, with a streak for each.
 */
export async function memberOverview(
  db: D1Database,
  member: MemberRow,
): Promise<MemberOverview> {
  const since = Date.now() - WINDOW_MS
  const [me, targets, visits, diet, bonus, workouts] = await Promise.all([
    toMe(db, member),
    getTargets(db, member.id),
    db
      .prepare('SELECT checked_in_at FROM visits WHERE member_id = ? AND checked_in_at >= ?')
      .bind(member.id, since)
      .all<{ checked_in_at: number }>(),
    db
      .prepare(
        'SELECT day, SUM(calories) AS calories, SUM(protein_g) AS protein FROM diet_logs WHERE member_id = ? AND day >= ? GROUP BY day',
      )
      .bind(member.id, istDay(since))
      .all<{ day: string; calories: number; protein: number }>(),
    db
      .prepare('SELECT day FROM diet_bonus WHERE member_id = ? AND day >= ?')
      .bind(member.id, istDay(since))
      .all<{ day: string }>(),
    db
      .prepare(
        `SELECT w.id, w.started_at FROM workout_sessions w
         JOIN workout_sets s ON s.session_id = w.id
         JOIN members m ON m.user_sub = w.user_id
         WHERE m.id = ? AND w.started_at >= ? GROUP BY w.id`,
      )
      .bind(member.id, since)
      .all<{ id: string; started_at: number }>(),
  ])

  const visitDays = new Set(visits.results.map((row) => istDay(row.checked_in_at)))
  const workoutDays = new Set(workouts.results.map((row) => istDay(row.started_at)))
  const dietTotals = new Map(
    diet.results.map((row) => [
      row.day,
      { calories: Number(row.calories ?? 0), protein: Number(row.protein ?? 0) },
    ]),
  )
  const bonusDays = new Set(bonus.results.map((row) => row.day))

  const todayDay = istDay(Date.now())
  const days: OverviewDay[] = []
  for (let back = 29; back >= 0; back -= 1) {
    const day = istDay(Date.now() - back * DAY_MS)
    const totals = dietTotals.get(day)
    const proteinLogged = Math.round(totals?.protein ?? 0)
    days.push({
      date: day,
      checkedIn: visitDays.has(day),
      visitsCount: visitDays.has(day) ? 1 : 0,
      dietCompleted:
        bonusDays.has(day) ||
        (targets.protein > 0 && proteinLogged >= targets.protein),
      caloriesLogged: Math.round(totals?.calories ?? 0),
      proteinLogged,
    })
  }

  return {
    me,
    targets,
    days,
    streaks: {
      checkIn: streakOf(visitDays, todayDay),
      diet: streakOf(
        new Set(days.filter((day) => day.dietCompleted).map((day) => day.date)),
        todayDay,
      ),
      workout: streakOf(workoutDays, todayDay),
    },
  }
}
