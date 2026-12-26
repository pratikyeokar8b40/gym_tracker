import { isSameOriginRequest } from '@freebuff/auth'
import { readProfile } from '../shared/profile'
import { calculateBodyTargets } from '../shared/nutritionCalc'
import type { AppUser } from './auth'
import { AgentHttpError, executeAgentCommand } from './agent'
import { listAtRiskMembers } from './autopilot'
import { escapeHtml, renderEmailTemplate, sendBatchEmails, sendEmail, sendWelcomeEmail, verifyUnsubscribeToken } from './email'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import {
  appOrigin,
  currentUser,
  explainAuth,
  isAllowedCorsOrigin,
  isLocalPreview,
  isSupabaseBearer,
  sessionMode,
  type Env,
} from './auth'
import {
  bestSet,
  bootstrapMember,
  ensureLocalDemo,
  ensureSchema,
  leaderboard,
  leaderboardStatement,
  rankLeaderboard,
  listMembers,
  loadMember,
  memberProgress,
  memberOverview,
  memberStats,
  occupancy,
  OPEN_MS,
  sessionsThisWeek,
  toMe,
  writeAdminAudit,
  type MemberRow,
} from './db'
import {
  adminAddFood,
  adminDietRows,
  adminFoodReview,
  attachPortions,
  createSavedMeal,
  customFoods,
  deleteSavedMeal,
  dietDay,
  ensureFoods,
  evaluateProteinBonus,
  getTargets,
  isDay,
  isGoal,
  isMeal,
  logFoodSearch,
  promoteCustomFoodToCatalog,
  recentFoods,
  resolveMissingFoodQueries,
  saveTargets,
  savedMealItems,
  savedMeals,
  MIN_LOCAL_MATCHES,
  searchD1Foods,
  searchFoods,
  setWater,
  syncProteinBonusAfterDelete,
  today,
  type SavedMealItemInput,
} from './diet'
import {
  addExercises,
  createRoutine,
  dayLog,
  deleteExercise,
  deleteRoutine,
  deleteSession,
  deleteSet,
  exerciseHistory,
  isSetType,
  listRoutines,
  openSession,
  saveSet,
  sessionDate,
  updateSession,
  updateSessionExercise,
} from './logs'
import {
  barcodeProduct,
  fetchAndAutoSaveFoods,
  importProduct,
  saveBarcodeProduct,
  toFood,
} from './nutrition'
import { workoutStreak } from './streak'
import {
  isAllowedPushEndpoint,
  sendPush,
  type Subscription,
  type Vapid,
} from './webpush'
import {
  isSlotChoice,
  pushToMember,
  pushToRole,
  vapidFrom,
  type SlotChoice,
} from './notify'
import {
  deleteNativeToken,
  nativeToAll,
  saveNativeToken,
} from './nativepush'
import { verifyTurnstileRequest } from './turnstile'
import {
  AiConfigError,
  AiUsageLimitError,
  aiAnalyzeFoodPhoto,
  aiDiscoverFood,
  aiIdentifyMachine,
  aiLookupFood,
  aiParseFoodVoice,
  aiParseWorkoutVoice,
  checkAndIncrementAiUsage,
} from './ai'
import { GYM } from '../shared/config'
import { APP_RELEASE, type AppVersionInfo } from '../shared/appVersion'
import type {
  DietGoal,
  Food,
  LeaderRow,
  SetType,
  Suggestion,
  SuggestionCategory,
  SuggestionStatus,
} from '../shared/types'

type AppVariables = { verifiedUser?: AppUser }
type AppContext = { Bindings: Env; Variables: AppVariables }
type Authenticate = (request: Request, env: Env) => Promise<AppUser | null>
type Ctx = Context<AppContext>

type Resolved = { error: Response } | { user: AppUser; db: D1Database; member: MemberRow }

function bad(c: Ctx, message: string) {
  return c.json({ error: message }, 400)
}

type SuggestionRow = {
  id: string
  category: string
  message: string
  status: string
  reply: string
  replied_at: number | null
  created_at: number
  updated_at: number
}

const SUGGESTION_CATEGORIES: SuggestionCategory[] = ['app', 'feature', 'gym', 'other']
const SUGGESTION_STATUSES: SuggestionStatus[] = ['open', 'replied', 'resolved']

const isSuggestionCategory = (value: unknown): value is SuggestionCategory =>
  typeof value === 'string' && (SUGGESTION_CATEGORIES as string[]).includes(value)

const isSuggestionStatus = (value: unknown): value is SuggestionStatus =>
  typeof value === 'string' && (SUGGESTION_STATUSES as string[]).includes(value)

function toSuggestion(row: SuggestionRow): Suggestion {
  return {
    id: row.id,
    category: isSuggestionCategory(row.category) ? row.category : 'other',
    message: row.message,
    status: isSuggestionStatus(row.status) ? row.status : 'open',
    reply: row.reply,
    repliedAt: row.replied_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function resolve(c: Ctx, authenticate: Authenticate): Promise<Resolved> {
  const user = c.get('verifiedUser') ?? (await authenticate(c.req.raw, c.env))
  if (!user) return { error: c.json({ error: 'Sign in required.' }, 401) }
  if (!['GET', 'HEAD'].includes(c.req.method)) {
    // Same Origin only; packaged mobile or explicitly allowlisted web origins
    // carrying a verified bearer token are allowed too.
    const expected =
      appOrigin(c.req.raw, c.env) ?? new URL(c.req.url).origin
    const sameOrigin = isSameOriginRequest(c.req.raw, expected)
    const allowedCors =
      isSupabaseBearer(c.req.raw) &&
      isAllowedCorsOrigin(c.req.header('Origin') ?? null, c.env)
    if (!sameOrigin && !allowedCors)
      return { error: c.json({ error: 'Cross-origin request refused.' }, 403) }
  }
  const db = c.env.DB
  if (!db)
    return {
      error: c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      ),
    }
  await ensureSchema(db)
  if (isLocalPreview(c.req.raw, c.env)) await ensureLocalDemo(db, user.sub)
  const member = await bootstrapMember(db, user, {
    emailVerified: user.emailVerified === true,
  })
  notifyAdminsOfNewMember(c, member)
  if (member.created && member.email && db) {
    waitPush(c, sendWelcomeEmail(c.env, db, member))
  }
  return { user, db, member }
}

/** Runs a push after the response, so it never slows down the request. */
function waitPush(c: Ctx, task: Promise<unknown>): void {
  const done = task.catch(() => undefined)
  try {
    c.executionCtx.waitUntil(done)
  } catch {
    void done
  }
}

type ExternalFoodResult = Awaited<ReturnType<typeof fetchAndAutoSaveFoods>>
const externalFlights = new WeakMap<
  D1Database,
  Map<string, Promise<ExternalFoodResult>>
>()

/**
 * 50 concurrent searches for the same food share one USDA/Open Food Facts
 * lookup; every caller awaits the same promise.
 */
function coalescedExternalFoods(
  ...args: Parameters<typeof fetchAndAutoSaveFoods>
): Promise<ExternalFoodResult> {
  const db = args[0]
  let flights = externalFlights.get(db)
  if (!flights) {
    flights = new Map()
    externalFlights.set(db, flights)
  }
  const options = args[3]
  const key = `${String(args[2] ?? '').trim().toLowerCase()}|${
    options ? JSON.stringify(options) : ''
  }`
  const existing = flights.get(key)
  if (existing) return existing
  const task = fetchAndAutoSaveFoods(...args)
  flights.set(key, task)
  const clear = () => {
    if (flights && flights.get(key) === task) flights.delete(key)
  }
  task.then(clear, clear)
  return task
}

/** First sign-in only: every subscribed admin device gets one alert. */
function notifyAdminsOfNewMember(c: Ctx, member: MemberRow): void {
  if (!member.created || member.role === 'admin' || !c.env.DB) return
  waitPush(
    c,
    pushToRole(c.env.DB, c.env, 'admin', {
      title: 'New member signed in',
      body: `${member.name || member.nickname} just signed in to IRONHOUSE for the first time.`,
      url: '/admin',
    }),
  )
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

/**
 * Movement ids are catalog slugs: letters, digits, "_" and "-" only. The cap is
 * 120 to match the column limit, because a few generated catalog ids run past
 * 64 characters. Anything else is rejected before it can reach workout_sets.
 */
const EXERCISE_ID_MAX = 120
const EXERCISE_ID_RE = new RegExp(`^[A-Za-z0-9_-]{1,${EXERCISE_ID_MAX}}$`)
const isExerciseId = (value: unknown): value is string =>
  typeof value === 'string' && EXERCISE_ID_RE.test(value)

/** A path segment that is not valid percent-encoding decodes to "". */
const decodeSegment = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

/**
 * Free text stored in D1 (suggestions and replies) is plain text only. Control
 * characters and HTML tags are removed so a payload such as
 * `<img onerror=...>` can never be saved, even if a future email, export or
 * admin screen renders the value without escaping.
 */
const plainText = (value: unknown, max: number) =>
  text(value, max * 2)
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

function androidReleaseConfig(env: Env, clientBuild?: number | null): AppVersionInfo {
  const configuredMin = Number.parseInt(String(env.MIN_ANDROID_BUILD ?? '').trim(), 10)
  const minBuild =
    Number.isFinite(configuredMin) && configuredMin > 0
      ? configuredMin
      : APP_RELEASE.versionCode
  const latestBuild = Math.max(minBuild, APP_RELEASE.versionCode)
  const downloadUrl = env.APK_DOWNLOAD_URL?.trim() || APP_RELEASE.downloadUrl
  const updateRequired =
    typeof clientBuild === 'number' &&
    Number.isFinite(clientBuild) &&
    clientBuild > 0 &&
    clientBuild < minBuild
  return {
    platform: 'android',
    minBuild,
    latestBuild,
    latestVersion: APP_RELEASE.versionName,
    downloadUrl,
    forceUpdate: true,
    updateRequired,
  }
}

const RATE_WINDOW_MS = 60_000
const RATE_SEARCH_MAX = 30
const RATE_EXTERNAL_MAX = 15
const RATE_WRITE_MAX = 45
const RATE_PUBLIC_MAX = 90
const RATE_READ_MAX = 300
const RATE_AUTH_MAX = 20
const HEAVY_MAX_CONCURRENT = 25
type RateResult = { ok: boolean; remaining: number; retryAfter: number }

type EdgeRateLimiter = {
  limit(input: { key: string }): Promise<{ success: boolean }>
}

type EdgeRateName =
  | 'RATE_LIMITER_PUBLIC'
  | 'RATE_LIMITER_SEARCH'
  | 'RATE_LIMITER_WRITE'

/**
 * Every limit is checked in isolate memory first, so a flood is refused before
 * a D1 write or an external fetch. The optional Cloudflare rate-limiting
 * binding adds the same key at the edge, across isolates.
 */
const memoryRateBuckets = new Map<string, { count: number; resetAt: number }>()

function memoryRate(
  key: string,
  max: number,
  windowMs = RATE_WINDOW_MS,
): RateResult {
  const now = Date.now()
  if (memoryRateBuckets.size > 5000) {
    for (const [k, v] of memoryRateBuckets)
      if (v.resetAt <= now) memoryRateBuckets.delete(k)
  }
  const current = memoryRateBuckets.get(key)
  if (!current || current.resetAt <= now) {
    memoryRateBuckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, remaining: Math.max(0, max - 1), retryAfter: 60 }
  }
  current.count += 1
  return {
    ok: current.count <= max,
    remaining: Math.max(0, max - current.count),
    retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
  }
}

async function edgeRate(
  env: Env,
  name: EdgeRateName,
  key: string,
): Promise<boolean | null> {
  const binding = (env as unknown as Record<string, unknown>)[name] as
    | EdgeRateLimiter
    | undefined
  if (!binding || typeof binding.limit !== 'function') return null
  try {
    const out = await binding.limit({ key })
    return out.success === true
  } catch {
    return null
  }
}

async function takeRate(
  env: Env,
  name: EdgeRateName,
  key: string,
  max: number,
): Promise<RateResult> {
  const local = memoryRate(key, max)
  if (!local.ok) return local
  const edge = await edgeRate(env, name, key)
  return edge === false ? { ...local, ok: false, remaining: 0 } : local
}

/** Shared counter through the Durable Object, exact across locations. */
async function sharedPublicRate(
  env: Env,
  key: string,
  max: number,
): Promise<RateResult | null> {
  const ns = env.IP_LIMITER
  if (!ns) return null
  try {
    const res = await ns
      .get(ns.idFromName(key))
      .fetch(`https://limiter/?max=${max}&window=${RATE_WINDOW_MS}`)
    if (!res.ok) return null
    const body = (await res.json()) as RateResult
    return typeof body?.ok === 'boolean' ? body : null
  } catch {
    return null
  }
}

function runAfter(c: Ctx, task: Promise<unknown>): void {
  const done = task.catch(() => undefined)
  try {
    c.executionCtx.waitUntil(done)
  } catch {
    void done
  }
}

function clientIp(c: Ctx): string {
  return (
    c.req.header('CF-Connecting-IP') ??
    c.req.header('X-Forwarded-For') ??
    'unknown'
  )
}

function rateLimited(
  c: Ctx,
  result: RateResult,
  message = 'Too many requests, please slow down',
) {
  c.header('Retry-After', String(Math.max(1, result.retryAfter)))
  return c.json({ error: message }, 429)
}

/** Active heavy D1/external requests in this isolate. */
let activeHeavy = 0

/**
 * Sheds excess heavy work with a fast 503 instead of queueing until the D1
 * timeout (524/1102). Cached reads never reach this guard.
 */
async function withHeavySlot(
  c: Ctx,
  task: () => Promise<Response>,
): Promise<Response> {
  if (activeHeavy >= HEAVY_MAX_CONCURRENT) {
    c.header('Retry-After', '2')
    return c.json(
      { error: 'The floor is busy right now. Please try again in a moment.' },
      503,
    )
  }
  activeHeavy += 1
  try {
    return await task()
  } finally {
    activeHeavy -= 1
  }
}

const CSP_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://web-app.pratikyeokar8b40.workers.dev; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"

type SummaryBody = {
  occupancy: number
  members: number
  sessionsWeek: number
  leaderboard: LeaderRow[]
}

/**
 * Every open tab and the phone app read the public floor summary, so the same
 * four D1 queries used to run once per concurrent request. This short
 * isolate-level memo (10s) collapses that fan-out into a single round trip.
 * Any non-GET `/api/*` request drops the entry, so a check-in or a punch shows
 * up on the very next read. The WeakMap keys the memo to the D1 binding, which
 * is the same object for every request in an isolate (the same pattern
 * `ensureSchema` uses) and keeps unrelated databases — tests, previews — from
 * ever sharing an entry.
 */
// One production database per isolate, so a plain module memo is the right
// shape: a WeakMap keyed by the binding object missed whenever the runtime
// handed the handler a new binding wrapper.
let summaryMemo: { at: number; body: SummaryBody } | null = null
const SUMMARY_TTL_MS = 10_000

const SUMMARY_STALE_MS = 5 * 60_000

function summaryCached(): SummaryBody | null {
  if (!summaryMemo) return null
  if (Date.now() - summaryMemo.at >= SUMMARY_TTL_MS) return null
  return summaryMemo.body
}

function summaryStale(): SummaryBody | null {
  if (!summaryMemo) return null
  if (Date.now() - summaryMemo.at >= SUMMARY_STALE_MS) return null
  return summaryMemo.body
}

function rememberSummary(body: SummaryBody): void {
  try {
    summaryMemo = { at: Date.now(), body }
  } catch {
    // A memo is best-effort; it must never fail the response.
  }
}

/**
 * Single-flight: 100 tabs that all miss the cache at the same moment await
 * one D1 refresh instead of starting 100 of them.
 */
let summaryFlightTask: Promise<SummaryBody> | null = null

function summaryFlight(db: D1Database): Promise<SummaryBody> {
  if (summaryFlightTask) return summaryFlightTask
  // One D1 batch is one round trip: the cold summary no longer waits for four
  // separate responses from the database.
  // `first-unconstrained` sends the read to the closest D1 replica once read
  // replication is on; today it simply reads the primary.
  const reader = db.withSession ? db.withSession('first-unconstrained') : db
  const query = () =>
    reader.batch([
      reader
        .prepare(
          'SELECT COUNT(DISTINCT member_id) AS n FROM visits WHERE checked_out_at IS NULL AND checked_in_at >= ?',
        )
        .bind(Date.now() - OPEN_MS),
      reader
        .prepare('SELECT COUNT(*) AS n FROM visits WHERE checked_in_at >= ?')
        .bind(Date.now() - 7 * 24 * 60 * 60 * 1000),
      reader.prepare('SELECT COUNT(*) AS n FROM members WHERE active = 1'),
      leaderboardStatement(reader),
    ])
  const task = (async (): Promise<SummaryBody> => {
    // A live database already has its tables. Only a first-ever request pays
    // for the schema check, and then it retries once after creating them.
    let rows: Awaited<ReturnType<typeof query>>
    try {
      rows = await query()
    } catch {
      await ensureSchema(db)
      rows = await query()
    }
    const first = <T,>(index: number) =>
      rows[index]?.results?.[0] as T | undefined
    const body: SummaryBody = {
      occupancy: first<{ n: number }>(0)?.n ?? 0,
      members: first<{ n: number }>(2)?.n ?? 0,
      sessionsWeek: first<{ n: number }>(1)?.n ?? 0,
      leaderboard: rankLeaderboard(
        (rows[3]?.results ?? []) as Parameters<typeof rankLeaderboard>[0],
        50,
      ),
    }
    rememberSummary(body)
    return body
  })()
  summaryFlightTask = task
  const clear = () => {
    if (summaryFlightTask === task) summaryFlightTask = null
  }
  task.then(clear, clear)
  return task
}

type FloorBody = {
  live_count: number
  capacity: number
  status: string
  last_updated: number
}

let floorMemo: { at: number; body: FloorBody } | null = null
const FLOOR_TTL_MS = 5_000
let floorFlightTask: Promise<FloorBody> | null = null

const FLOOR_STALE_MS = 60_000

function floorCached(): FloorBody | null {
  if (!floorMemo) return null
  if (Date.now() - floorMemo.at >= FLOOR_TTL_MS) return null
  return floorMemo.body
}

function floorStale(): FloorBody | null {
  if (!floorMemo) return null
  if (Date.now() - floorMemo.at >= FLOOR_STALE_MS) return null
  return floorMemo.body
}

function floorFlight(db: D1Database): Promise<FloorBody> {
  if (floorFlightTask) return floorFlightTask
  const reader = db.withSession ? db.withSession('first-unconstrained') : db
  const query = () =>
    reader
      .prepare(
        'SELECT COUNT(*) AS n, MAX(updated_at) AS last FROM gym_presence WHERE is_inside = 1',
      )
      .first<{ n: number; last: number | null }>()
  const task = (async (): Promise<FloorBody> => {
    let row: Awaited<ReturnType<typeof query>>
    try {
      row = await query()
    } catch {
      await ensureSchema(db)
      row = await query()
    }
    const live = row?.n ?? 0
    const capacity = GYM.capacity
    const fill = capacity > 0 ? live / capacity : 0
    const body: FloorBody = {
      live_count: live,
      capacity,
      status: fill >= 0.85 ? 'peak' : fill >= 0.45 ? 'moderate' : 'calm',
      last_updated: row?.last ?? Date.now(),
    }
    floorMemo = { at: Date.now(), body }
    return body
  })()
  floorFlightTask = task
  const clear = () => {
    if (floorFlightTask === task) floorFlightTask = null
  }
  task.then(clear, clear)
  return task
}

/** Constant-time compare, so the shared device secret leaks no timing signal. */
function secretMatches(provided: string, expected: string): boolean {
  if (!provided || provided.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i += 1)
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

/**
 * Turnstile gate for the anonymous entry points. With `TURNSTILE_SECRET_KEY`
 * unset — local dev, previews — the helper skips gracefully and this returns
 * null; with the secret set a missing or invalid token is refused with 403.
 * Returns the error Response, or null to continue with the request.
 */
async function turnstileGate(c: Ctx): Promise<Response | null> {
  const result = await verifyTurnstileRequest(
    c.req.raw,
    c.env.TURNSTILE_SECRET_KEY,
  )
  if (result.ok) return null
  return c.json(
    { error: 'Human verification failed. Please refresh and try again.' },
    403,
  )
}

export function createApp(authenticate: Authenticate = currentUser) {
  const app = new Hono<AppContext>()
  app.use('*', async (c, next) => {
    await next()
    const headers = new Headers(c.res.headers)
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('X-Frame-Options', 'DENY')
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    headers.set('Permissions-Policy', 'camera=(self), geolocation=(), microphone=(self)')
    // Vite's dev server injects an inline React refresh preamble.
    headers.set(
      'Content-Security-Policy',
      isLocalPreview(c.req.raw, c.env)
        ? CSP_POLICY.replace(
            "script-src 'self'",
            "script-src 'self' 'unsafe-inline'",
          )
        : CSP_POLICY,
    )
    if (c.req.url.startsWith('https://')) {
      headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
    }
    c.res = new Response(c.res.body, {
      status: c.res.status,
      statusText: c.res.statusText,
      headers,
    })
  })
  /**
   * Public read budget per IP. A dashboard that polls every few seconds stays
   * far under it; a single-IP flood gets a fast 429 before any D1 work.
   */
  const PUBLIC_READ_PATHS = new Set([
    '/api/public/summary',
    '/api/floor/live-count',
    '/api/health',
  ])
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next()
    const isPublic = PUBLIC_READ_PATHS.has(c.req.path)
    const key = `read:ip:${clientIp(c)}`
    let limit: RateResult
    if (isPublic) {
      // Memory is the fast local gate. The Durable Object is one shared
      // counter per IP, so a burst that spreads over several locations still
      // hits the same limit. The edge binding is the fallback when the object
      // is not reachable yet.
      const local = memoryRate(key, RATE_PUBLIC_MAX)
      if (!local.ok) limit = local
      else {
        const shared = await sharedPublicRate(c.env, key, RATE_PUBLIC_MAX)
        if (shared) limit = shared
        else {
          const edge = await edgeRate(c.env, 'RATE_LIMITER_PUBLIC', key)
          limit = edge === false ? { ...local, ok: false, remaining: 0 } : local
        }
      }
    } else limit = memoryRate(key, RATE_READ_MAX)
    c.header(
      'X-RateLimit-Limit',
      String(PUBLIC_READ_PATHS.has(c.req.path) ? RATE_PUBLIC_MAX : RATE_READ_MAX),
    )
    c.header('X-RateLimit-Remaining', String(limit.remaining))
    if (!limit.ok) return rateLimited(c, limit)
    return next()
  })
  /** Sign-in checks have their own tight budget. */
  app.use('/api/session', async (c, next) => {
    const limit = await takeRate(
      c.env,
      'RATE_LIMITER_PUBLIC',
      `auth:ip:${clientIp(c)}`,
      RATE_AUTH_MAX,
    )
    c.header('X-RateLimit-Limit', String(RATE_AUTH_MAX))
    c.header('X-RateLimit-Remaining', String(limit.remaining))
    if (!limit.ok) return rateLimited(c, limit)
    return next()
  })
  app.get('/api/health', (c) => c.json({ ok: true }))

  /** HMAC-SHA256 signed 1-click email unsubscribe (constant-time verification). */
  app.get('/api/email/unsubscribe', async (c) => {
    const mid = (c.req.query('mid') ?? '').trim()
    const sig = (c.req.query('sig') ?? '').trim()
    if (!mid || !sig) return c.json({ error: 'Missing unsubscribe token.' }, 400)
    const valid = await verifyUnsubscribeToken(c.env, mid, sig)
    if (!valid) return c.json({ error: 'Invalid or tampered unsubscribe token.' }, 403)
    const db = c.env.DB
    if (!db) return c.json({ error: 'Service unavailable.' }, 503)
    await ensureSchema(db)
    await db
      .prepare('UPDATE members SET email_opt_out = 1 WHERE id = ?')
      .bind(mid)
      .run()
    return c.json({ ok: true, unsubscribed: true })
  })
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    await next()
  })
  /** Any write must be visible on the very next public floor read. */
  app.use('/api/*', async (c, next) => {
    await next()
    const db = c.env.DB
    if (db && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      summaryMemo = null
      floorMemo = null
    }
  })
  /**
   * Only exact production and Capacitor origins may receive CORS headers, and
   * never wildcard `*`. `resolve` still enforces Bearer + Origin checks.
   */
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('Origin') ?? null
    if (!isAllowedCorsOrigin(origin, c.env)) return next()
    c.header('Access-Control-Allow-Origin', origin as string)
    c.header('Vary', 'Origin')
    c.header(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-App-Platform, X-App-Build',
    )
    c.header('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS')
    c.header('Access-Control-Max-Age', '600')
    if (c.req.method === 'OPTIONS') return c.body(null, 204)
    await next()
  })
  for (const protectedPath of [
    '/api/me',
    '/api/me/*',
    '/api/diet',
    '/api/diet/*',
    '/api/nutrition/*',
    '/api/foods',
    '/api/foods/*',
    '/api/workout/*',
    '/api/logs/*',
    '/api/routines',
    '/api/routines/*',
    '/api/admin/*',
    '/api/suggestions',
    '/api/ai/*',
    '/api/agent',
    '/api/sponsors/event',
  ]) {
    app.use(protectedPath, async (c, next) => {
      if (c.req.method === 'OPTIONS') return next()
      const user = await authenticate(c.req.raw, c.env)
      if (!user) return c.json({ error: 'Sign in required.' }, 401)
      c.set('verifiedUser', user)
      return next()
    })
  }
  app.use('/api/*', async (c, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) return next()
    // The eSSL device is secret-authenticated and can punch well past the
    // per-IP write budget at peak; its ingestion is not IP rate limited.
    if (c.req.path === '/api/essl/punch') return next()
    const user = c.get('verifiedUser')
    const bucketKey = user
      ? `write:u:${user.sub}`
      : `write:ip:${clientIp(c)}`
    const writeLimit = await takeRate(
      c.env,
      'RATE_LIMITER_WRITE',
      bucketKey,
      RATE_WRITE_MAX,
    )
    c.header('X-RateLimit-Limit', String(RATE_WRITE_MAX))
    c.header('X-RateLimit-Remaining', String(writeLimit.remaining))
    if (!writeLimit.ok) return rateLimited(c, writeLimit)
    return next()
  })
  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/health' || c.req.path === '/api/app-version') {
      return next()
    }
    const platform = c.req.header('X-App-Platform')?.trim().toLowerCase()
    if (platform === 'android') {
      const rawBuild = c.req.header('X-App-Build')
      const build = rawBuild ? Number.parseInt(rawBuild, 10) : NaN
      if (Number.isFinite(build) && build > 0) {
        const cfg = androidReleaseConfig(c.env, build)
        if (cfg.updateRequired) {
          return c.json(
            {
              error: `Update required. Please install v${cfg.latestVersion} to continue.`,
              code: 'UPDATE_REQUIRED',
              ...cfg,
            },
            426,
          )
        }
      }
    }
    await next()
  })
  app.get('/api/app-version', (c) => {
    const rawBuild = c.req.query('build') ?? c.req.header('X-App-Build') ?? ''
    const parsed = Number.parseInt(rawBuild, 10)
    const clientBuild = Number.isFinite(parsed) && parsed > 0 ? parsed : null
    return c.json(androidReleaseConfig(c.env, clientBuild))
  })
  app.use('/api/*', async (c, next) => {
    if (c.req.path.startsWith('/api/ai/') || c.req.path === '/api/agent') {
      return bodyLimit({
        maxSize: 2.5 * 1024 * 1024,
        onError: (ctx) => ctx.json({ error: 'Request is too large.' }, 413),
      })(c, next)
    }
    return bodyLimit({
      maxSize: 16 * 1024,
      onError: (ctx) => ctx.json({ error: 'Request is too large.' }, 413),
    })(c, next)
  })

  app.get('/api/session', async (c) => {
    const gate = await turnstileGate(c)
    if (gate) return gate
    const user = await authenticate(c.req.raw, c.env)
    const mode = sessionMode(c.req.raw, c.env)
    const database = Boolean(c.env.DB)
    let meData: Record<string, unknown> = {}
    if (c.req.query('include') === 'me' && user && c.env.DB) {
      await ensureSchema(c.env.DB)
      if (isLocalPreview(c.req.raw, c.env)) await ensureLocalDemo(c.env.DB, user.sub)
      const member = await bootstrapMember(c.env.DB, user, {
        emailVerified: user.emailVerified === true,
      })
      notifyAdminsOfNewMember(c, member)
      if (member.created && member.email) {
        waitPush(c, sendWelcomeEmail(c.env, c.env.DB, member))
      }
      const [me, progress] = await Promise.all([
        toMe(c.env.DB, member),
        memberProgress(c.env.DB, member.id),
      ])
      meData = { me, progress }
    }
    return c.json({
      user,
      mode,
      database,
      ...meData,
      // Explains a refused token on the sign-in screen (never the token).
      ...(user ? {} : { authCheck: await explainAuth(c.req.raw, c.env) }),
    })
  })

  /**
   * Public floor status. Deliberately NOT Turnstile-gated: it is a public,
   * cacheable read that the landing page renders before any sign-in, so a
   * browser or a curl check must reach it without a token. Turnstile guards the
   * anonymous entry point (`/api/session`) instead.
   */
  app.get('/api/public/summary', async (c) => {
    const db = c.env.DB
    if (!db)
      return c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      )
    c.header('Cache-Control', 'public, max-age=10, stale-while-revalidate=60')
    // A write anywhere in the last 10s already dropped the memo, so this read
    // is either fresh or at most one write behind.
    const memo = summaryCached()
    if (memo) {
      c.header('Server-Timing', 'cache;dur=0')
      return c.json(memo)
    }
    // A slightly old body answers at once while one refresh runs in the
    // background, so a cold isolate never holds the caller for the D1 trip.
    const stale = summaryStale()
    if (stale) {
      c.header('Server-Timing', 'stale;dur=0')
      runAfter(c, summaryFlight(db).then(() => undefined))
      return c.json(stale)
    }
    const started = performance.now()
    return withHeavySlot(c, async () => {
      const body = await summaryFlight(db)
      c.header(
        'Server-Timing',
        `db;dur=${Math.round(performance.now() - started)}`,
      )
      return c.json(body)
    })
  })

  /**
   * Live floor count derived from the biometric punch stream. Aggregate only:
   * no member id, name, badge number or any other PII leaves this route.
   */
  app.get('/api/public/popular-times', async (c) => {
    const db = c.env.DB
    if (!db) return c.json({ hours: [], quietest: null, peak: null })
    await ensureSchema(db)
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000
    const rows = await db
      .prepare(
        `SELECT CAST(strftime('%H', (checked_in_at / 1000) + 19800, 'unixepoch') AS INTEGER) AS hr,
                COUNT(*) AS cnt
         FROM visits
         WHERE checked_in_at >= ?
         GROUP BY hr`,
      )
      .bind(since)
      .all<{ hr: number; cnt: number }>()
      .catch(() => ({ results: [] as Array<{ hr: number; cnt: number }> }))

    const byHour = new Map<number, number>()
    for (const r of rows.results) byHour.set(Number(r.hr), Number(r.cnt))
    const fmt = (h: number) => `${((h + 11) % 12) + 1} ${h >= 12 ? 'PM' : 'AM'}`
    const hours = []
    for (let h = 5; h <= 22; h += 1) {
      const total = byHour.get(h) ?? 0
      hours.push({ hour: h, label: fmt(h), count: total, avg: Math.round((total / 30) * 10) / 10 })
    }
    const active = hours.filter((h) => h.count > 0)
    const peak = active.length ? active.reduce((a, b) => (b.count > a.count ? b : a)) : null
    const quietest = active.length ? active.reduce((a, b) => (b.count < a.count ? b : a)) : null
    c.header('Cache-Control', 'public, max-age=300')
    return c.json({
      hours,
      quietest: quietest ? { hour: quietest.hour, label: quietest.label } : null,
      peak: peak ? { hour: peak.hour, label: peak.label } : null,
    })
  })

  app.get('/api/floor/live-count', async (c) => {
    const db = c.env.DB
    if (!db)
      return c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      )
    c.header('Cache-Control', 'public, max-age=5, stale-while-revalidate=15')
    const memo = floorCached()
    if (memo) return c.json(memo)
    const stale = floorStale()
    if (stale) {
      runAfter(c, floorFlight(db).then(() => undefined))
      return c.json(stale)
    }
    const started = performance.now()
    return withHeavySlot(c, async () => {
      const body = await floorFlight(db)
      c.header(
        'Server-Timing',
        `db;dur=${Math.round(performance.now() - started)}`,
      )
      return c.json(body)
    })
  })

  /**
   * Mandatory IN/OUT punch ingestion from the eSSL biometric device. The device
   * authenticates with the shared `ESSL_WEBHOOK_SECRET`. `device_log_id` makes
   * a retried webhook idempotent, and a repeat tap inside 20s for the same
   * badge is ignored so a turnstile double-read cannot flip the count.
   */
  app.post('/api/essl/punch', async (c) => {
    const db = c.env.DB
    if (!db)
      return c.json(
        { error: 'This app is still being set up. Please try again later.' },
        503,
      )
    const secret = c.env.ESSL_WEBHOOK_SECRET?.trim()
    if (!secret)
      return c.json({ error: 'eSSL punch ingestion is not configured.' }, 503)
    const header = c.req.header('Authorization')
    const provided =
      c.req.header('x-essl-secret')?.trim() ??
      (header?.startsWith('Bearer ') ? header.slice(7).trim() : '')
    if (!secretMatches(provided, secret))
      return c.json({ error: 'Unauthorized.' }, 401)

    const payload: unknown = await c.req.json().catch(() => null)
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
      return bad(c, 'Send a punch payload.')
    const raw = payload as Record<string, unknown>
    const deviceLogId = text(raw.device_log_id, 120)
    const biometricUserId = text(raw.biometric_user_id, 120)
    if (!deviceLogId || !biometricUserId)
      return bad(c, 'device_log_id and biometric_user_id are required.')
    const deviceId = text(raw.device_id, 120)
    const directionInput = text(raw.direction, 8).toLowerCase()
    if (directionInput && directionInput !== 'in' && directionInput !== 'out')
      return bad(c, "direction must be 'in' or 'out'.")
    const punchedAtInput = raw.punched_at
    const punchedAt =
      typeof punchedAtInput === 'number' &&
      Number.isFinite(punchedAtInput) &&
      punchedAtInput > 0
        ? Math.round(punchedAtInput)
        : Date.now()

    await ensureSchema(db)

    const inserted = await db
      .prepare(
        `INSERT OR IGNORE INTO essl_punches
           (id, device_log_id, device_id, biometric_user_id, direction, punched_at, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'essl', ?)`,
      )
      .bind(
        crypto.randomUUID(),
        deviceLogId,
        deviceId,
        biometricUserId,
        directionInput,
        punchedAt,
        Date.now(),
      )
      .run()
    if (!inserted.meta.changes)
      return c.json({
        ok: true,
        duplicate: true,
        ignored: true,
        reason: 'device_log_id already ingested.',
      })

    const presence = await db
      .prepare(
        'SELECT is_inside, last_punch_at, last_direction FROM gym_presence WHERE biometric_user_id = ?',
      )
      .bind(biometricUserId)
      .first<{
        is_inside: number
        last_punch_at: number
        last_direction: string
      }>()

    // Duplicate-tap guard: a second read inside 20s is one tap.
    if (presence && punchedAt - presence.last_punch_at < 20_000)
      return c.json({
        ok: true,
        duplicate: true,
        ignored: true,
        reason: 'Repeat tap within 20s ignored.',
        direction: presence.last_direction,
        inside: presence.is_inside === 1,
      })

    // Explicit IN/OUT wins; otherwise the badge toggles from its last state.
    const direction =
      directionInput || (presence?.is_inside === 1 ? 'out' : 'in')
    const isInside = direction === 'in' ? 1 : 0
    await db
      .prepare(
        `INSERT INTO gym_presence
           (biometric_user_id, is_inside, last_punch_at, last_direction, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(biometric_user_id) DO UPDATE SET
           is_inside = excluded.is_inside,
           last_punch_at = excluded.last_punch_at,
           last_direction = excluded.last_direction,
           updated_at = excluded.updated_at`,
      )
      .bind(biometricUserId, isInside, punchedAt, direction, Date.now())
      .run()

    const count = await db
      .prepare('SELECT COUNT(*) AS n FROM gym_presence WHERE is_inside = 1')
      .first<{ n: number }>()
    return c.json({
      ok: true,
      duplicate: false,
      direction,
      inside: isInside === 1,
      live_count: count?.n ?? 0,
    })
  })

  app.get('/api/me', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const [me, progress, stats] = await Promise.all([
      toMe(base.db, base.member),
      memberProgress(base.db, base.member.id),
      memberStats(base.db, base.member.id),
    ])
    return c.json({
      me,
      progress,
      openSince: stats.open_since,
    })
  })

  /**
   * The personal details given when creating an account. They belong to the
   * member row the account is already linked to, so nothing here can touch
   * another member's record.
   */
  /** The Me page: identity, targets, rank and a 30-day streak picture. */
  app.get('/api/me/overview', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    return c.json(await memberOverview(base.db, base.member))
  })

  app.get('/api/me/brief', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const row = await base.db
      .prepare(
        `SELECT id, week_key, bullets_json, stats_json, created_at
         FROM member_briefs
         WHERE member_id = ? AND dismissed = 0
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(base.member.id)
      .first<{
        id: string
        week_key: string
        bullets_json: string
        stats_json: string
        created_at: number
      }>()
    if (!row) return c.json({ brief: null })
    let bullets: string[] = []
    let stats: Record<string, unknown> = {}
    try {
      const parsed = JSON.parse(row.bullets_json)
      if (Array.isArray(parsed)) bullets = parsed.filter((b): b is string => typeof b === 'string')
    } catch {
      bullets = []
    }
    try {
      const parsed = JSON.parse(row.stats_json)
      if (parsed && typeof parsed === 'object') stats = parsed as Record<string, unknown>
    } catch {
      stats = {}
    }
    return c.json({
      brief: {
        id: row.id,
        weekKey: row.week_key,
        bullets,
        stats,
        createdAt: row.created_at,
      },
    })
  })

  app.post('/api/me/brief/:id/dismiss', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const id = c.req.param('id')
    if (!id || id.length > 80) return bad(c, 'Invalid brief id.')
    await base.db
      .prepare('UPDATE member_briefs SET dismissed = 1 WHERE id = ? AND member_id = ?')
      .bind(id, base.member.id)
      .run()
    return c.json({ ok: true })
  })

  app.post('/api/me/profile', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send your name and details.')
    const raw = body as Record<string, unknown>
    const checked = readProfile(raw)
    if (!checked.ok) return bad(c, checked.error)
    const details = checked.details
    // A field left out of the body keeps its stored value.
    const nextWeight =
      raw.weightKg === undefined ? (base.member.weight_kg ?? null) : details.weightKg
    const nextHeight =
      raw.heightCm === undefined ? (base.member.height_cm ?? null) : details.heightCm
    await base.db
      .prepare(
        `UPDATE members SET name = ?, phone = ?, gender = ?, age = ?, goal = ?,
          weight_kg = ?, height_cm = ?, profile_skipped = 0 WHERE id = ?`,
      )
      .bind(
        details.name,
        details.phone,
        details.gender,
        details.age,
        details.goal,
        nextWeight,
        nextHeight,
        base.member.id,
      )
      .run()
    const updated = await loadMember(base.db, base.user.sub)
    const next = updated ?? base.member
    // A new weight, height or goal moves the maintenance numbers, so the goal
    // targets are recalculated with the same formula the Me page shows. Targets
    // the member set by hand stay put when the body data did not change.
    let targets = await getTargets(base.db, base.member.id)
    const bodyMoved =
      raw.weightKg !== undefined ||
      raw.heightCm !== undefined ||
      details.goal !== base.member.goal
    if (bodyMoved && nextWeight && nextHeight) {
      targets = calculateBodyTargets({
        weightKg: nextWeight,
        heightCm: nextHeight,
        age: details.age,
        gender: details.gender,
        goal: details.goal,
      }).target
      await saveTargets(base.db, base.member.id, targets)
    }
    return c.json({ me: await toMe(base.db, next), targets })
  })

  /** "Not now" on the details form: this account is not asked again. */
  app.post('/api/me/profile/skip', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    await base.db
      .prepare('UPDATE members SET profile_skipped = 1 WHERE id = ?')
      .bind(base.member.id)
      .run()
    return c.json({ ok: true })
  })

  app.post('/api/me/checkin', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    if (base.member.active !== 1)
      return c.json({ error: 'Your membership is not active yet.' }, 403)
    const stats = await memberStats(base.db, base.member.id)
    if (stats.open_since !== null)
      return c.json({ since: stats.open_since })
    const since = Date.now()
    await base.db
      .prepare(
        'INSERT INTO visits (id, member_id, checked_in_at, checked_out_at) VALUES (?, ?, ?, NULL)',
      )
      .bind(crypto.randomUUID(), base.member.id, since)
      .run()
    return c.json({ since })
  })

  app.post('/api/me/checkout', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const closed = await base.db
      .prepare(
        "UPDATE visits SET checked_out_at = ? WHERE member_id = ? AND checked_out_at IS NULL RETURNING id",
      )
      .bind(Date.now(), base.member.id)
      .first()
    return closed ? c.json({ ok: true }) : c.json({ error: 'No open visit.' }, 409)
  })

  /** The best set for one exercise, so the detail page can show a target. */
  app.get('/api/me/sets', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const exerciseId = text(c.req.query('exerciseId'), EXERCISE_ID_MAX)
    if (!exerciseId) return bad(c, 'Choose an exercise.')
    if (!isExerciseId(exerciseId)) return bad(c, 'Invalid exerciseId format.')
    return c.json({
      exerciseId,
      ...(await bestSet(base.db, base.member.id, exerciseId)),
    })
  })

  app.post('/api/me/progress', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    if (base.member.active !== 1)
      return c.json({ error: 'Your membership is not active yet.' }, 403)
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send a bodyweight, a workout or a note.')
    const raw = body as Record<string, unknown>
    const allowed = [
      'bodyweightKg',
      'workout',
      'note',
      'weightKg',
      'reps',
      'exerciseId',
    ]
    if (Object.keys(raw).some((key) => !allowed.includes(key)))
      return bad(c, 'Unexpected field in the request.')
    let bodyweight: number | null = null
    if (raw.bodyweightKg !== undefined && raw.bodyweightKg !== null) {
      if (
        typeof raw.bodyweightKg !== 'number' ||
        !Number.isFinite(raw.bodyweightKg) ||
        raw.bodyweightKg < 20 ||
        raw.bodyweightKg > 400
      )
        return bad(c, 'Bodyweight must be between 20 and 400 kg.')
      bodyweight = Math.round(raw.bodyweightKg * 10) / 10
    }
    const workout = text(raw.workout, 120)
    const note = text(raw.note, 500)
    if (raw.exerciseId !== undefined && raw.exerciseId !== null && !isExerciseId(raw.exerciseId))
      return bad(c, 'Invalid exerciseId format.')
    const exerciseId = text(raw.exerciseId, EXERCISE_ID_MAX) || null
    let weight: number | null = null
    if (raw.weightKg !== undefined && raw.weightKg !== null) {
      if (
        typeof raw.weightKg !== 'number' ||
        !Number.isFinite(raw.weightKg) ||
        raw.weightKg < 1 ||
        raw.weightKg > 500
      )
        return bad(c, 'Log a weight between 1 and 500 kg.')
      weight = Math.round(raw.weightKg * 10) / 10
    }
    let reps: number | null = null
    if (raw.reps !== undefined && raw.reps !== null) {
      if (
        typeof raw.reps !== 'number' ||
        !Number.isInteger(raw.reps) ||
        raw.reps < 1 ||
        raw.reps > 100
      )
        return bad(c, 'Log whole reps between 1 and 100.')
      reps = raw.reps
    }
    if ((weight === null) !== (reps === null))
      return bad(c, 'Log the weight and the reps together.')
    if (weight !== null && !exerciseId)
      return bad(c, 'A logged set needs the exercise it belongs to.')
    if (exerciseId && weight === null)
      return bad(c, 'A logged set needs a weight and reps.')
    if (bodyweight === null && !workout && !note)
      return bad(c, 'Add a bodyweight, a workout or a note.')
    const previous =
      exerciseId && weight !== null
        ? await bestSet(base.db, base.member.id, exerciseId)
        : null
    const entry = {
      id: crypto.randomUUID(),
      loggedAt: Date.now(),
      bodyweightKg: bodyweight,
      workout,
      note,
      exerciseId,
      weightKg: weight,
      reps,
    }
    await base.db
      .prepare(
        `INSERT INTO progress (id, member_id, logged_at, bodyweight_kg, workout, note, weight_kg, reps, exercise_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        entry.id,
        base.member.id,
        entry.loggedAt,
        entry.bodyweightKg,
        entry.workout,
        entry.note,
        entry.weightKg,
        entry.reps,
        entry.exerciseId,
      )
      .run()
    const best = exerciseId
      ? await bestSet(base.db, base.member.id, exerciseId)
      : null
    const pr =
      weight !== null && reps !== null && previous?.best
        ? weight * (1 + reps / 30) > previous.best.e1rm + 0.01
        : false
    return c.json({ entry, pr, best: best?.best ?? null }, 201)
  })

  app.delete('/api/me/progress/:id', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const deleted = await base.db
      .prepare('DELETE FROM progress WHERE id = ? AND member_id = ? RETURNING id')
      .bind(c.req.param('id'), base.member.id)
      .first()
    return deleted
      ? c.json({ ok: true })
      : c.json({ error: 'That progress entry was not found.' }, 404)
  })

  /**
   * The suggestion box. A member tells the staff about a flaw or a feature they
   * want; the staff answers on the same note.
   */
  const listSuggestions = async (c: Ctx) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const rows = await base.db
      .prepare(
        `SELECT id, category, message, status, reply, replied_at, created_at, updated_at
         FROM suggestions WHERE member_id = ? ORDER BY created_at DESC LIMIT 50`,
      )
      .bind(base.member.id)
      .all<SuggestionRow>()
    return c.json({ suggestions: rows.results.map(toSuggestion) })
  }
  app.get('/api/me/suggestions', listSuggestions)
  app.get('/api/suggestions', listSuggestions)

  const createSuggestion = async (c: Ctx) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Write your suggestion first.')
    const raw = body as Record<string, unknown>
    const message = plainText(raw.message, 1000)
    if (message.length < 5) return bad(c, 'Write at least 5 characters.')
    const category = isSuggestionCategory(raw.category) ? raw.category : 'other'
    const now = Date.now()
    const id = crypto.randomUUID()
    await base.db
      .prepare(
        `INSERT INTO suggestions (id, member_id, category, message, status, reply, replied_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'open', '', NULL, ?, ?)`,
      )
      .bind(id, base.member.id, category, message, now, now)
      .run()
    const row = await base.db
      .prepare(
        `SELECT id, category, message, status, reply, replied_at, created_at, updated_at
         FROM suggestions WHERE id = ?`,
      )
      .bind(id)
      .first<SuggestionRow>()
    if (!row) return c.json({ error: 'Could not save your suggestion.' }, 500)
    waitPush(
      c,
      pushToRole(base.db, c.env, 'admin', {
        title: 'New gym suggestion',
        body: `${base.member.name}: "${message.slice(0, 140)}"`,
        url: '/admin',
      }),
    )
    return c.json({ suggestion: toSuggestion(row) }, 201)
  }
  app.post('/api/me/suggestions', createSuggestion)
  app.post('/api/suggestions', createSuggestion)

  /** Web Push (VAPID). Public key is open so the browser can subscribe. */
  app.get('/api/push/vapid-public-key', (c) => {
    const key = c.env.VAPID_PUBLIC_KEY?.trim()
    if (!key) return c.json({ error: 'Push is not configured.' }, 503)
    return c.json({ publicKey: key })
  })

  app.post('/api/push/subscribe', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send a push subscription.')
    const raw = body as Record<string, unknown>
    const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : ''
    const keys = raw.keys as Record<string, unknown> | undefined
    const p256dh = typeof keys?.p256dh === 'string' ? keys.p256dh.trim() : ''
    const auth = typeof keys?.auth === 'string' ? keys.auth.trim() : ''
    if (!endpoint || !p256dh || !auth)
      return bad(c, 'A complete push subscription is required.')
    if (!isAllowedPushEndpoint(endpoint))
      return bad(c, 'That push endpoint is not allowed.')
    const now = Date.now()
    const id = crypto.randomUUID()
    const userAgent = c.req.header('User-Agent')?.slice(0, 200) ?? ''
    const deviceLabel = text(raw.deviceLabel, 60)
    const role = base.member.role === 'admin' ? 'admin' : 'member'
    await base.db
      .prepare(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, role, device_label, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           user_id = excluded.user_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent,
           role = excluded.role,
           device_label = excluded.device_label,
           updated_at = excluded.updated_at`,
      )
      .bind(id, base.member.id, endpoint, p256dh, auth, userAgent, role, deviceLabel, now, now)
      .run()
    return c.json({ ok: true }, 201)
  })

  /** Turning notifications off on this device removes only its endpoint. */
  app.delete('/api/push/subscribe', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    const endpoint =
      body && typeof body === 'object' && !Array.isArray(body)
        ? text((body as Record<string, unknown>).endpoint, 500)
        : ''
    if (endpoint) {
      await base.db
        .prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
        .bind(endpoint, base.member.id)
        .run()
    } else {
      await base.db
        .prepare('DELETE FROM push_subscriptions WHERE user_id = ?')
        .bind(base.member.id)
        .run()
    }
    return c.json({ ok: true })
  })

  /** The Android app sends its FCM token here after the user allows alerts. */
  app.post('/api/push/native', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send a device token.')
    const raw = body as Record<string, unknown>
    const token = typeof raw.token === 'string' ? raw.token.trim() : ''
    if (token.length < 20 || token.length > 4096)
      return bad(c, 'That device token is not valid.')
    const platform =
      raw.platform === 'ios' || raw.platform === 'android'
        ? raw.platform
        : 'android'
    const deviceLabel = text(raw.deviceLabel, 60)
    const role = base.member.role === 'admin' ? 'admin' : 'member'
    await saveNativeToken(base.db, base.member.id, role, token, platform, deviceLabel)
    return c.json({ ok: true }, 201)
  })

  /** Turning notifications off removes this member's native tokens. */
  app.delete('/api/push/native', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    const token =
      body && typeof body === 'object' && !Array.isArray(body)
        ? text((body as Record<string, unknown>).token, 4096)
        : ''
    await deleteNativeToken(base.db, base.member.id, token || undefined)
    return c.json({ ok: true })
  })

  type PrefsRow = {
    enabled: number
    preferred_slot: string
    missed_slot_reminders: number
    streak_reminders: number
    last_reminded_date: string | null
  }

  const toPrefs = (row: PrefsRow | null) => ({
    enabled: row ? row.enabled === 1 : true,
    preferredSlot: (row && isSlotChoice(row.preferred_slot)
      ? row.preferred_slot
      : 'none') as SlotChoice,
    missedSlotReminders: row ? row.missed_slot_reminders === 1 : true,
    streakReminders: row ? row.streak_reminders === 1 : true,
    lastRemindedDate: row?.last_reminded_date ?? null,
  })

  app.get('/api/me/notification-prefs', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const row = await base.db
      .prepare(
        `SELECT enabled, preferred_slot, missed_slot_reminders, streak_reminders, last_reminded_date
         FROM member_notification_prefs WHERE user_id = ?`,
      )
      .bind(base.member.id)
      .first<PrefsRow>()
    return c.json({ prefs: toPrefs(row) })
  })

  app.put('/api/me/notification-prefs', async (c) => {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send your notification settings.')
    const raw = body as Record<string, unknown>
    const current = await base.db
      .prepare(
        `SELECT enabled, preferred_slot, missed_slot_reminders, streak_reminders, last_reminded_date
         FROM member_notification_prefs WHERE user_id = ?`,
      )
      .bind(base.member.id)
      .first<PrefsRow>()
    const enabled =
      typeof raw.enabled === 'boolean' ? (raw.enabled ? 1 : 0) : (current?.enabled ?? 1)
    let preferredSlot: string = current?.preferred_slot ?? 'none'
    if (raw.preferredSlot !== undefined) {
      if (!isSlotChoice(raw.preferredSlot))
        return bad(c, 'Choose morning, afternoon, evening or off.')
      preferredSlot = raw.preferredSlot
    }
    const missed =
      typeof raw.missedSlotReminders === 'boolean'
        ? (raw.missedSlotReminders ? 1 : 0)
        : (current?.missed_slot_reminders ?? 1)
    const streak =
      typeof raw.streakReminders === 'boolean'
        ? (raw.streakReminders ? 1 : 0)
        : (current?.streak_reminders ?? 1)
    await base.db
      .prepare(
        `INSERT INTO member_notification_prefs
           (user_id, enabled, preferred_slot, missed_slot_reminders, streak_reminders, last_reminded_date)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           enabled = excluded.enabled,
           preferred_slot = excluded.preferred_slot,
           missed_slot_reminders = excluded.missed_slot_reminders,
           streak_reminders = excluded.streak_reminders`,
      )
      .bind(
        base.member.id,
        enabled,
        preferredSlot,
        missed,
        streak,
        current?.last_reminded_date ?? null,
      )
      .run()
    const row = await base.db
      .prepare(
        `SELECT enabled, preferred_slot, missed_slot_reminders, streak_reminders, last_reminded_date
         FROM member_notification_prefs WHERE user_id = ?`,
      )
      .bind(base.member.id)
      .first<PrefsRow>()
    return c.json({ prefs: toPrefs(row) })
  })

  /** Diet features are for signed-in members whose membership is active. */
  async function activeMember(c: Ctx) {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base
    if (base.member.active !== 1)
      return { error: c.json({ error: 'Your membership is not active yet.' }, 403) as Response }
    return base
  }

  const numberOf = (value: unknown, min: number, max: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
      ? Math.round(value * 10) / 10
      : null

  function readTargets(raw: Record<string, unknown>) {
    const goal: DietGoal | null = isGoal(raw.goal) ? raw.goal : null
    const calories = numberOf(raw.calories, 500, 8000)
    const protein = numberOf(raw.protein, 0, 500)
    const carbs = numberOf(raw.carbs, 0, 1000)
    const fat = numberOf(raw.fat, 0, 300)
    if (goal === null || calories === null || protein === null || carbs === null || fat === null)
      return null
    return { goal, calories, protein, carbs, fat }
  }

  const dayParam = (c: Ctx) => {
    const value = c.req.query('date')
    return isDay(value) ? value : today()
  }

  app.post('/api/foods/discover', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const query = plainText(body?.query, 80)
    if (query.length < 2) return bad(c, 'Enter a food name between 2 and 80 characters.')
    const normalized = query.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim()

    await ensureFoods(base.db)
    // Step 1: Exact normalized D1 match first (zero AI/web cost, no false substring hits like "car" -> "carrot").
    const exactRows = await base.db
      .prepare(
        `SELECT id, name, local_name, brand, aliases, category, serving_unit,
                serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g, source
         FROM foods
         WHERE lower(name) = ? OR lower(local_name) = ?
         LIMIT 5`,
      )
      .bind(query.toLowerCase(), query.toLowerCase())
      .all<Record<string, unknown>>()
      .catch(() => ({ results: [] as Array<Record<string, unknown>> }))
    if (exactRows.results.length > 0) {
      const existing = await searchD1Foods(base.db, query, 5, base.member.id)
      if (existing.length > 0) {
        const withPortions = await attachPortions(base.db, existing)
        return c.json({ status: 'found', food: withPortions[0], matches: withPortions, cached: true })
      }
    }

    try {
      const usage = await checkAndIncrementAiUsage(base.db, base.member.id)
      // Step 2 & 3: Verify is_food guardrail + fetch verified per-100g nutrition.
      const discovered = await aiDiscoverFood(c.env, query)
      if (discovered.kind === 'not_food') {
        return c.json(
          { error: discovered.reason || "This doesn't look like a food item. Please check the spelling." },
          400,
        )
      }
      if (discovered.kind === 'found') {
        const saved = await adminAddFood(base.db, {
          name: discovered.name,
          localName: discovered.localName,
          brand: discovered.brand,
          aliases: `${discovered.aliases}, ${query}`.replace(/^,\s*/, ''),
          category: discovered.category,
          servingUnit: discovered.servingUnit,
          servingGrams: discovered.servingGrams,
          calories: discovered.calories,
          protein: discovered.protein,
          carbs: discovered.carbs,
          fat: discovered.fat,
          fiber: discovered.fiber,
        })
        await base.db
          .prepare('DELETE FROM food_requests WHERE normalized_name = ?')
          .bind(normalized)
          .run()
          .catch(() => undefined)
        const withPortions = await attachPortions(base.db, [saved])
        return c.json({
          status: 'added',
          message: 'Added to IRONHOUSE database!',
          food: withPortions[0] ?? saved,
          matches: withPortions,
          cached: false,
          usage,
        })
      }
      // Step 4: Real food, but nutrition not verified on the web -> queue for admin.
      await base.db
        .prepare(
          `INSERT INTO food_requests (id, query, normalized_name, requested_by, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(normalized_name) DO UPDATE SET created_at = excluded.created_at`,
        )
        .bind(crypto.randomUUID(), query, normalized, base.member.id, Date.now())
        .run()
      return c.json({
        status: 'queued',
        message: "We couldn't find verified nutrition details right now. Our team has been notified and will add it soon!",
        usage,
      })
    } catch (err) {
      return aiErrorResponse(c, err)
    }
  })

  app.get('/api/admin/food-requests', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const rows = await base.db
      .prepare(
        `SELECT r.id, r.query, r.normalized_name, r.requested_by, r.created_at,
                COALESCE(m.name, '') AS member_name
         FROM food_requests r
         LEFT JOIN members m ON m.id = r.requested_by
         ORDER BY r.created_at DESC
         LIMIT 100`,
      )
      .all<{
        id: string
        query: string
        normalized_name: string
        requested_by: string
        created_at: number
        member_name: string
      }>()
    return c.json({
      requests: rows.results.map((r) => ({
        id: r.id,
        query: r.query,
        normalizedName: r.normalized_name,
        requestedBy: r.member_name || r.requested_by,
        createdAt: r.created_at,
      })),
    })
  })

  app.post('/api/admin/food-requests/:id/resolve', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const id = c.req.param('id')
    const reqRow = await base.db
      .prepare('SELECT id, query, normalized_name FROM food_requests WHERE id = ?')
      .bind(id)
      .first<{ id: string; query: string; normalized_name: string }>()
    if (!reqRow) return c.json({ error: 'Food request not found.' }, 404)

    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const name = plainText(body?.name ?? reqRow.query, 100)
    const calories = Number(body?.calories ?? 0)
    const protein = Number(body?.protein ?? 0)
    const carbs = Number(body?.carbs ?? 0)
    const fat = Number(body?.fat ?? 0)
    const fiber = Number(body?.fiber ?? 0)
    if (name.length < 2 || !Number.isFinite(calories) || calories <= 0) {
      return bad(c, 'Provide a valid food name and calories (> 0).')
    }

    const saved = await adminAddFood(base.db, {
      name,
      localName: plainText(body?.localName, 100),
      brand: plainText(body?.brand, 60),
      aliases: reqRow.query.toLowerCase(),
      category: plainText(body?.category, 50) || 'Indian Dishes',
      servingUnit: plainText(body?.servingUnit, 24) || 'serving',
      servingGrams: Number(body?.servingGrams ?? 100) || 100,
      calories,
      protein: Math.max(0, protein),
      carbs: Math.max(0, carbs),
      fat: Math.max(0, fat),
      fiber: Math.max(0, fiber),
    })
    // Hard-delete completed request so /admin stays 100% clutter-free.
    await base.db.prepare('DELETE FROM food_requests WHERE id = ?').bind(id).run()
    return c.json({ ok: true, food: saved }, 201)
  })

  app.delete('/api/admin/food-requests/:id', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const id = c.req.param('id')
    const deleted = await base.db
      .prepare('DELETE FROM food_requests WHERE id = ? RETURNING id')
      .bind(id)
      .first()
    if (!deleted) return c.json({ error: 'Food request not found.' }, 404)
    return c.json({ ok: true })
  })

  app.get('/api/foods', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const rawQ = (c.req.query('q') ?? '').trim()
    if (rawQ.length > 80) return bad(c, 'Keep search queries under 80 characters.')
    const limit = await takeRate(
      c.env,
      'RATE_LIMITER_SEARCH',
      `foods:u:${base.user.sub}`,
      RATE_SEARCH_MAX,
    )
    c.header('X-RateLimit-Limit', String(RATE_SEARCH_MAX))
    c.header('X-RateLimit-Remaining', String(limit.remaining))
    if (!limit.ok) return rateLimited(c, limit)
    const term = text(rawQ, 80)
    await ensureFoods(base.db)
    return c.json(searchFoods(term))
  })

  const dietDayRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    return c.json(await dietDay(base.db, base.member.id, dayParam(c)))
  }
  app.get('/api/diet', dietDayRoute)
  app.get('/api/nutrition/day', dietDayRoute)

  const targetsRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send your daily targets.')
    const targets = readTargets(body as Record<string, unknown>)
    if (!targets) return bad(c, 'Check the goal and target numbers.')
    await saveTargets(base.db, base.member.id, targets)
    return c.json({ targets })
  }
  app.put('/api/diet/targets', targetsRoute)
  app.put('/api/nutrition/targets', targetsRoute)

  const foodLogRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the food and quantity.')
    const raw = body as Record<string, unknown>
    // `snacks` is the nutrition API's name for the app's pre/post-workout slot.
    const meal = isMeal(raw.meal)
      ? raw.meal
      : raw.meal === 'snacks'
        ? 'pre_post'
        : null
    if (!meal) return bad(c, 'Choose breakfast, lunch, pre/post-workout or dinner.')
    const day = raw.date === undefined ? today() : raw.date
    if (!isDay(day)) return bad(c, 'Use a calendar date (YYYY-MM-DD).')
    const oldest = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    if (day > today() || day < oldest)
      return bad(c, 'Log a meal from the last seven days.')
    const quantity = numberOf(raw.quantity, 0.1, 5000)
    if (quantity === null) return bad(c, 'Enter a quantity between 0.1 and 5000.')

    let name = ''
    let servingUnit = 'g'
    let servingGrams = 100
    let per100: { calories: number; protein: number; carbs: number; fat: number; fiber: number }
    let foodId: string | null = null
    let customId: string | null = null
    if (typeof raw.foodId === 'string' && raw.foodId) {
      await ensureFoods(base.db)
      const food = await base.db
        .prepare('SELECT * FROM foods WHERE id = ?')
        .bind(raw.foodId)
        .first<Record<string, unknown>>()
      if (!food) return c.json({ error: 'That food is no longer listed.' }, 404)
      foodId = String(food.id)
      name = String(food.name)
      servingUnit = String(food.serving_unit ?? 'g')
      servingGrams = Number(food.serving_grams ?? 100)
      per100 = {
        calories: Number(food.calories),
        protein: Number(food.protein_g),
        carbs: Number(food.carbs_g),
        fat: Number(food.fat_g),
        fiber: Number(food.fiber_g),
      }
    } else if (typeof raw.customFoodId === 'string' && raw.customFoodId) {
      const food = await base.db
        .prepare('SELECT * FROM custom_foods WHERE id = ? AND member_id = ?')
        .bind(raw.customFoodId, base.member.id)
        .first<Record<string, unknown>>()
      if (!food) return c.json({ error: 'That custom food was not found.' }, 404)
      customId = String(food.id)
      foodId = customId
      name = String(food.name)
      servingUnit = String(food.serving_unit)
      servingGrams = Number(food.serving_grams)
      per100 = {
        calories: Number(food.calories),
        protein: Number(food.protein_g),
        carbs: Number(food.carbs_g),
        fat: Number(food.fat_g),
        fiber: Number(food.fiber_g),
      }
    } else {
      return bad(c, 'Pick a food from the database or one of your custom foods.')
    }

    const portionId = typeof raw.portionId === 'string' ? raw.portionId.trim() : ''
    const rawUnit = raw.unit === undefined ? 'g' : raw.unit
    if (typeof rawUnit !== 'string') return bad(c, 'Choose grams, ml or a serving unit.')
    let unit =
      rawUnit === 'servings' && servingUnit === 'serving' ? 'serving' : rawUnit
    let grams = 0
    if (portionId && foodId && !customId) {
      const portion = await base.db
        .prepare('SELECT label, gram_weight FROM food_portions WHERE id = ? AND food_id = ?')
        .bind(portionId, foodId)
        .first<{ label: string; gram_weight: number }>()
      if (!portion) return bad(c, 'That serving portion was not found for this food.')
      unit = portion.label
      grams = quantity * Number(portion.gram_weight)
    } else if (unit === 'g' || (unit === 'ml' && servingUnit === 'ml')) {
      grams = quantity
    } else if (unit === servingUnit) {
      grams = quantity * (servingGrams || 100)
    } else {
      const matchedPortion =
        foodId && !customId
          ? await base.db
              .prepare(
                'SELECT label, gram_weight FROM food_portions WHERE food_id = ? AND LOWER(label) = LOWER(?)',
              )
              .bind(foodId, unit)
              .first<{ label: string; gram_weight: number }>()
          : null
      if (!matchedPortion) {
        return bad(
          c,
          `This food is measured in ${servingUnit === 'ml' ? 'ml or grams' : `grams or ${servingUnit}`}.`,
        )
      }
      unit = matchedPortion.label
      grams = quantity * Number(matchedPortion.gram_weight)
    }
    if (grams < 1 || grams > 10000) return bad(c, 'Keep a single serving between 1 and 10000 g.')
    const factor = grams / 100
    const log = {
      id: crypto.randomUUID(),
      memberId: base.member.id,
      day,
      meal,
      foodId,
      name,
      quantity,
      unit,
      grams: Math.round(grams * 10) / 10,
      calories: Math.round(per100.calories * factor),
      protein: Math.round(per100.protein * factor * 10) / 10,
      carbs: Math.round(per100.carbs * factor * 10) / 10,
      fat: Math.round(per100.fat * factor * 10) / 10,
      fiber: Math.round(per100.fiber * factor * 10) / 10,
      createdAt: Date.now(),
    }
    await base.db
      .prepare(
        `INSERT INTO diet_logs (id, member_id, day, meal, food_id, name, quantity, unit, grams,
          calories, protein_g, carbs_g, fat_g, fiber_g, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        log.id,
        log.memberId,
        log.day,
        log.meal,
        log.foodId,
        log.name,
        log.quantity,
        log.unit,
        log.grams,
        log.calories,
        log.protein,
        log.carbs,
        log.fat,
        log.fiber,
        log.createdAt,
      )
      .run()
    const awarded = await evaluateProteinBonus(base.db, base.member.id, day)
    const dayData = await dietDay(base.db, base.member.id, day)
    return c.json({ log, day: dayData, awarded }, 201)
  }
  app.post('/api/diet/logs', foodLogRoute)
  app.post('/api/nutrition/logs', foodLogRoute)

  const copyYesterdayMealRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return bad(c, 'Send the target date and meal slot.')
    }
    const raw = body as Record<string, unknown>
    const meal = isMeal(raw.meal)
      ? raw.meal
      : raw.meal === 'snacks'
        ? 'pre_post'
        : null
    if (!meal) return bad(c, 'Choose breakfast, lunch, pre/post-workout or dinner.')
    const day = raw.date === undefined ? today() : raw.date
    if (!isDay(day)) return bad(c, 'Use a calendar date (YYYY-MM-DD).')
    const oldest = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    if (day > today() || day < oldest) {
      return bad(c, 'Copy meals only into the last seven days.')
    }

    const prevDayRow = await base.db
      .prepare(
        `SELECT day FROM diet_logs
         WHERE member_id = ? AND meal = ? AND day < ? AND day >= ?
         ORDER BY day DESC
         LIMIT 1`,
      )
      .bind(base.member.id, meal, day, new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
      .first<{ day: string }>()
    if (!prevDayRow?.day) {
      return c.json({ error: 'No recent logs found for that meal to copy.' }, 404)
    }

    const prevLogs = await base.db
      .prepare(
        `SELECT food_id, name, quantity, unit, grams, calories, protein_g, carbs_g, fat_g, fiber_g
         FROM diet_logs
         WHERE member_id = ? AND day = ? AND meal = ?
         ORDER BY created_at`,
      )
      .bind(base.member.id, prevDayRow.day, meal)
      .all<Record<string, unknown>>()
    if (!prevLogs.results.length) {
      return c.json({ error: 'No recent logs found for that meal to copy.' }, 404)
    }

    const now = Date.now()
    await base.db.batch(
      prevLogs.results.map((item, idx) =>
        base.db
          .prepare(
            `INSERT INTO diet_logs (id, member_id, day, meal, food_id, name, quantity, unit, grams,
              calories, protein_g, carbs_g, fat_g, fiber_g, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            base.member.id,
            day,
            meal,
            item.food_id === null ? null : String(item.food_id),
            String(item.name),
            Number(item.quantity),
            String(item.unit),
            Number(item.grams),
            Number(item.calories),
            Number(item.protein_g),
            Number(item.carbs_g),
            Number(item.fat_g),
            Number(item.fiber_g),
            now + idx,
          ),
      ),
    )

    const awarded = await evaluateProteinBonus(base.db, base.member.id, day)
    const dayData = await dietDay(base.db, base.member.id, day)
    return c.json({ copied: prevLogs.results.length, fromDay: prevDayRow.day, day: dayData, awarded }, 201)
  }
  app.post('/api/diet/copy-yesterday', copyYesterdayMealRoute)
  app.post('/api/nutrition/copy-yesterday', copyYesterdayMealRoute)

  const updateFoodLogRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the updated quantity.')
    const raw = body as Record<string, unknown>
    const quantity = numberOf(raw.quantity, 0.1, 5000)
    if (quantity === null) return bad(c, 'Enter a quantity between 0.1 and 5000.')

    const id = c.req.param('id')
    const existing = await base.db
      .prepare('SELECT * FROM diet_logs WHERE id = ? AND member_id = ?')
      .bind(id, base.member.id)
      .first<Record<string, unknown>>()
    if (!existing) return c.json({ error: 'That log entry was not found.' }, 404)

    const oldQty = Math.max(0.01, Number(existing.quantity ?? 1))
    const gramsPerUnit = Number(existing.grams ?? 100) / oldQty
    const nextGrams = Math.round(quantity * gramsPerUnit * 10) / 10
    if (!Number.isFinite(nextGrams) || nextGrams < 1 || nextGrams > 10000)
      return bad(c, 'Keep a single serving between 1 and 10000 g.')
    const oldGrams = Math.max(0.1, Number(existing.grams ?? 100))
    const ratio = nextGrams / oldGrams
    const calories = Math.round(Number(existing.calories ?? 0) * ratio)
    const protein = Math.round(Number(existing.protein_g ?? 0) * ratio * 10) / 10
    const carbs = Math.round(Number(existing.carbs_g ?? 0) * ratio * 10) / 10
    const fat = Math.round(Number(existing.fat_g ?? 0) * ratio * 10) / 10
    const fiber = Math.round(Number(existing.fiber_g ?? 0) * ratio * 10) / 10

    await base.db
      .prepare(
        `UPDATE diet_logs
         SET quantity = ?, grams = ?, calories = ?, protein_g = ?, carbs_g = ?, fat_g = ?, fiber_g = ?
         WHERE id = ? AND member_id = ?`,
      )
      .bind(quantity, nextGrams, calories, protein, carbs, fat, fiber, id, base.member.id)
      .run()

    const day = String(existing.day)
    await syncProteinBonusAfterDelete(base.db, base.member.id, day)
    const awarded = await evaluateProteinBonus(base.db, base.member.id, day)
    return c.json({ day: await dietDay(base.db, base.member.id, day), awarded })
  }
  app.patch('/api/diet/logs/:id', updateFoodLogRoute)
  app.patch('/api/nutrition/logs/:id', updateFoodLogRoute)

  const deleteFoodLogRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    // The member id is part of the predicate: no member can delete another's log.
    const deleted = await base.db
      .prepare('DELETE FROM diet_logs WHERE id = ? AND member_id = ? RETURNING day')
      .bind(c.req.param('id'), base.member.id)
      .first<{ day: string }>()
    if (!deleted) return c.json({ error: 'That log entry was not found.' }, 404)
    await syncProteinBonusAfterDelete(base.db, base.member.id, deleted.day)
    return c.json({ ok: true, day: deleted.day })
  }
  app.delete('/api/diet/logs/:id', deleteFoodLogRoute)
  app.delete('/api/nutrition/logs/:id', deleteFoodLogRoute)

  app.get('/api/diet/custom-foods', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    return c.json({ customFoods: await customFoods(base.db, base.member.id) })
  })

  const customFoodRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the custom food details.')
    const raw = body as Record<string, unknown>
    // Accept the nutrition API's field names as well as the diet page's.
    const field = (snake: string, camel: string) => raw[snake] ?? raw[camel]
    const name = text(raw.name, 80)
    if (name.length < 2) return bad(c, 'Give the dish a name.')
    const servingUnit =
      text(field('serving_label', 'servingUnit'), 12).toLowerCase() || 'katori'
    if (!['g', 'ml', 'katori', 'piece', 'serving'].includes(servingUnit))
      return bad(c, 'Use g, ml, katori, piece or serving as the unit.')
    const servingGrams = numberOf(field('serving_grams', 'servingGrams'), 1, 2000)
    const calories = numberOf(raw.calories, 0, 900)
    const protein = numberOf(field('protein_g', 'protein'), 0, 100)
    const carbs = numberOf(field('carbs_g', 'carbs'), 0, 100)
    const fat = numberOf(field('fat_g', 'fat'), 0, 100)
    const fiber = numberOf(field('fiber_g', 'fiber'), 0, 100)
    if (
      servingGrams === null ||
      calories === null ||
      protein === null ||
      carbs === null ||
      fat === null ||
      fiber === null
    )
      return bad(c, 'Serve size must be 1-2000 g; macros are per 100 g.')
    const food = {
      id: crypto.randomUUID(),
      name,
      servingUnit,
      servingGrams,
      calories,
      protein,
      carbs,
      fat,
      fiber,
    }
    await base.db
      .prepare(
        `INSERT INTO custom_foods (id, member_id, name, serving_unit, serving_grams,
          calories, protein_g, carbs_g, fat_g, fiber_g, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        food.id,
        base.member.id,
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
    const autoShared = await promoteCustomFoodToCatalog(base.db, food)
    return c.json({ customFood: { ...food }, autoShared }, 201)
  }
  app.post('/api/diet/custom-foods', customFoodRoute)
  app.post('/api/nutrition/foods/custom', customFoodRoute)

  const deleteCustomFoodRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const deleted = await base.db
      .prepare('DELETE FROM custom_foods WHERE id = ? AND member_id = ? RETURNING id')
      .bind(c.req.param('id'), base.member.id)
      .first()
    return deleted
      ? c.json({ ok: true })
      : c.json({ error: 'That custom food was not found.' }, 404)
  }
  app.delete('/api/diet/custom-foods/:id', deleteCustomFoodRoute)
  app.delete('/api/nutrition/foods/custom/:id', deleteCustomFoodRoute)

  app.get('/api/diet/saved-meals', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    return c.json({ savedMeals: await savedMeals(base.db, base.member.id) })
  })
  app.get('/api/nutrition/saved-meals', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    return c.json({ savedMeals: await savedMeals(base.db, base.member.id) })
  })

  const createSavedMealRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the meal name and its items.')
    const raw = body as Record<string, unknown>
    const name = text(raw.name, 60)
    if (name.length < 2) return bad(c, 'Give this meal a name.')

    const fromDay = raw.date ?? raw.fromDay
    const rawFromMeal = raw.meal ?? raw.fromMeal
    const round1 = (value: number) => Math.round(value * 10) / 10
    let items: SavedMealItemInput[] = []

    if (fromDay !== undefined || rawFromMeal !== undefined) {
      // Snapshot a meal the member already logged that day.
      const targetMeal = isMeal(rawFromMeal)
        ? rawFromMeal
        : rawFromMeal === 'snacks'
          ? 'pre_post'
          : null
      if (!isDay(fromDay) || !targetMeal) return bad(c, 'Choose which logged meal to save.')
      const rows = await base.db
        .prepare(
          `SELECT food_id, name, quantity, unit, grams, calories, protein_g, carbs_g, fat_g, fiber_g
           FROM diet_logs
           WHERE member_id = ? AND day = ? AND meal = ?
           ORDER BY created_at`,
        )
        .bind(base.member.id, fromDay, targetMeal)
        .all<Record<string, unknown>>()
      if (!rows.results.length) return bad(c, 'That meal has no items to save yet.')
      items = rows.results.map((row) => ({
        foodId: row.food_id === null ? null : String(row.food_id),
        customFoodId: null,
        name: String(row.name),
        quantity: Number(row.quantity),
        unit: String(row.unit),
        grams: Number(row.grams),
        calories: Number(row.calories),
        protein: Number(row.protein_g),
        carbs: Number(row.carbs_g),
        fat: Number(row.fat_g),
        fiber: Number(row.fiber_g),
      }))
    } else if (Array.isArray(raw.items)) {
      for (const entry of (raw.items as unknown[]).slice(0, 40)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
        const item = entry as Record<string, unknown>
        const itemName = text(item.name, 80)
        const quantity = numberOf(item.quantity, 0.1, 5000)
        const grams = numberOf(item.grams, 0.1, 10000)
        const calories = numberOf(item.calories, 0, 20000)
        const protein = numberOf(item.protein, 0, 2000)
        const carbs = numberOf(item.carbs, 0, 2000)
        const fat = numberOf(item.fat, 0, 2000)
        const fiber = numberOf(item.fiber, 0, 2000)
        if (
          itemName.length < 1 ||
          quantity === null ||
          grams === null ||
          calories === null ||
          protein === null ||
          carbs === null ||
          fat === null ||
          fiber === null
        )
          continue
        items.push({
          foodId: typeof item.foodId === 'string' ? item.foodId : null,
          customFoodId: typeof item.customFoodId === 'string' ? item.customFoodId : null,
          name: itemName,
          quantity,
          unit: text(item.unit, 20) || 'g',
          grams,
          calories: Math.round(calories),
          protein: round1(protein),
          carbs: round1(carbs),
          fat: round1(fat),
          fiber: round1(fiber),
        })
      }
    } else {
      return bad(c, 'Add at least one item to this meal.')
    }

    if (!items.length) return bad(c, 'Add at least one item to this meal.')
    const savedMeal = await createSavedMeal(base.db, base.member.id, name, items)
    return c.json({ savedMeal }, 201)
  }
  app.post('/api/diet/saved-meals', createSavedMealRoute)
  app.post('/api/nutrition/saved-meals', createSavedMealRoute)

  const deleteSavedMealRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const ok = await deleteSavedMeal(base.db, base.member.id, c.req.param('id') ?? '')
    return ok
      ? c.json({ ok: true })
      : c.json({ error: 'That saved meal was not found.' }, 404)
  }
  app.delete('/api/diet/saved-meals/:id', deleteSavedMealRoute)
  app.delete('/api/nutrition/saved-meals/:id', deleteSavedMealRoute)

  const logSavedMealRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the target date and meal slot.')
    const raw = body as Record<string, unknown>
    const meal = isMeal(raw.meal)
      ? raw.meal
      : raw.meal === 'snacks'
        ? 'pre_post'
        : null
    if (!meal) return bad(c, 'Choose breakfast, lunch, pre/post-workout or dinner.')
    const day = raw.date === undefined ? today() : raw.date
    if (!isDay(day)) return bad(c, 'Use a calendar date (YYYY-MM-DD).')
    const oldest = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    if (day > today() || day < oldest)
      return bad(c, 'Add a saved meal within the last seven days.')

    const items = await savedMealItems(base.db, base.member.id, c.req.param('id') ?? '')
    if (!items) return c.json({ error: 'That saved meal was not found.' }, 404)
    if (!items.length) return bad(c, 'That saved meal has no items.')

    const now = Date.now()
    await base.db.batch(
      items.map((item, idx) =>
        base.db
          .prepare(
            `INSERT INTO diet_logs (id, member_id, day, meal, food_id, name, quantity, unit, grams,
              calories, protein_g, carbs_g, fat_g, fiber_g, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            base.member.id,
            day,
            meal,
            item.foodId ?? item.customFoodId ?? null,
            item.name,
            item.quantity,
            item.unit,
            item.grams,
            item.calories,
            item.protein,
            item.carbs,
            item.fat,
            item.fiber,
            now + idx,
          ),
      ),
    )
    const awarded = await evaluateProteinBonus(base.db, base.member.id, day)
    const dayData = await dietDay(base.db, base.member.id, day)
    return c.json({ added: items.length, day: dayData, awarded }, 201)
  }
  app.post('/api/diet/saved-meals/:id/log', logSavedMealRoute)
  app.post('/api/nutrition/saved-meals/:id/log', logSavedMealRoute)

  const waterRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send date and ml.')
    const raw = body as Record<string, unknown>
    const day = isDay(raw.date) ? raw.date : today()
    const ml = Number(raw.ml)
    if (!Number.isFinite(ml) || ml < 0 || ml > 10000)
      return bad(c, 'Water intake must be between 0 and 10000 ml.')
    const rawTarget = raw.targetMl === undefined ? undefined : Number(raw.targetMl)
    if (rawTarget !== undefined && (!Number.isFinite(rawTarget) || rawTarget < 500 || rawTarget > 10000))
      return bad(c, 'Water target must be between 500 and 10000 ml.')
    const water = await setWater(base.db, base.member.id, day, ml, rawTarget)
    return c.json({
      waterMl: water.ml,
      waterTargetMl: water.targetMl,
      day: await dietDay(base.db, base.member.id, day),
    })
  }
  app.put('/api/diet/water', waterRoute)
  app.put('/api/nutrition/water', waterRoute)

  /* ---------- Day-wise workout log ---------- */

  const logDay = (c: Ctx) => {
    const value = c.req.query('date')
    return isDay(value) ? value : today()
  }

  const workoutExercise = (value: unknown) => {
    const id = text(value, EXERCISE_ID_MAX)
    return isExerciseId(id) ? id : null
  }

  /** Body of a day: sessions, movements, sets, month dots and totals. */
  const dayRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    return c.json(await dayLog(base.db, base.user.sub, logDay(c)))
  }
  app.get('/api/logs/by-date', dayRoute)
  app.get('/api/workout/day', dayRoute)

  /** Opens (or reuses) the log for a date, optionally from a saved routine. */
  app.post('/api/logs/sessions', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the date for this workout.')
    const raw = body as Record<string, unknown>
    const date = raw.date === undefined ? today() : raw.date
    if (!isDay(date)) return bad(c, 'Use a calendar date (YYYY-MM-DD).')
    const title = text(raw.title, 80)
    const routineId = text(raw.routineId, 120) || null
    let ownedRoutine: string | null = null
    if (routineId) {
      const routine = await base.db
        .prepare('SELECT id FROM workout_routines WHERE id = ? AND user_id = ?')
        .bind(routineId, base.user.sub)
        .first<{ id: string }>()
      ownedRoutine = routine?.id ?? null
    }
    const opened = await openSession(
      base.db,
      base.user.sub,
      date,
      title,
      ownedRoutine,
      Boolean(raw.repeatLast),
    )
    return c.json(
      {
        sessionId: opened.id,
        created: opened.created,
        day: await dayLog(base.db, base.user.sub, date),
      },
      opened.created ? 201 : 200,
    )
  })

  app.patch('/api/logs/sessions/:sessionId', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send session updates.')
    const raw = body as Record<string, unknown>
    const patch: {
      title?: string
      notes?: string
      completed?: boolean
      durationSec?: number
    } = {}
    if (raw.title !== undefined) patch.title = text(raw.title, 80)
    if (raw.notes !== undefined) patch.notes = text(raw.notes, 500)
    if (raw.completed !== undefined) {
      if (typeof raw.completed !== 'boolean')
        return bad(c, 'Completed flag must be true or false.')
      patch.completed = raw.completed
    }
    if (raw.durationSec !== undefined) {
      const sec = numberOf(raw.durationSec, 0, 86400)
      if (sec === null) return bad(c, 'Duration must be between 0 and 86400 seconds.')
      patch.durationSec = Math.round(sec)
    }
    const date = await updateSession(
      base.db,
      base.user.sub,
      c.req.param('sessionId'),
      patch,
    )
    if (!date) return c.json({ error: 'That workout was not found.' }, 404)
    return c.json({ day: await dayLog(base.db, base.user.sub, date) })
  })

  const deleteSessionRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const sessionId = c.req.param('sessionId') ?? ''
    if (!sessionId) return bad(c, 'Missing workout id.')
    const date = await deleteSession(
      base.db,
      base.user.sub,
      sessionId,
    )
    if (!date) return c.json({ error: 'That workout was not found.' }, 404)
    return c.json({ ok: true, day: await dayLog(base.db, base.user.sub, date) })
  }
  app.delete('/api/logs/sessions/:sessionId', deleteSessionRoute)
  app.delete('/api/workout/sessions/:sessionId', deleteSessionRoute)

  app.post('/api/logs/sessions/:sessionId/exercises', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const sessionId = c.req.param('sessionId')
    const date = await sessionDate(base.db, base.user.sub, sessionId)
    if (!date) return c.json({ error: 'That workout was not found.' }, 404)
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Choose the movements to add.')
    const raw = body as Record<string, unknown>
    if (!Array.isArray(raw.exerciseIds))
      return bad(c, 'Choose the movements to add.')
    const ids = [...new Set(raw.exerciseIds.map(workoutExercise))]
      .filter((id): id is string => id !== null)
      .slice(0, 30)
    if (!ids.length) return bad(c, 'Choose at least one movement.')
    const added = await addExercises(base.db, sessionId, ids)
    return c.json({ added, day: await dayLog(base.db, base.user.sub, date) }, 201)
  })

  app.patch('/api/logs/sessions/:sessionId/exercises/:exerciseId', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const sessionId = c.req.param('sessionId')
    const exerciseId = decodeSegment(c.req.param('exerciseId')).slice(0, EXERCISE_ID_MAX)
    if (!isExerciseId(exerciseId)) return bad(c, 'Invalid exerciseId format.')
    const date = await sessionDate(base.db, base.user.sub, sessionId)
    if (!date) return c.json({ error: 'That workout was not found.' }, 404)
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send movement targets.')
    const raw = body as Record<string, unknown>
    const patch: { targetSets?: number; targetReps?: number; defaultRestSec?: number } = {}
    if (raw.targetSets !== undefined) {
      const sets = numberOf(raw.targetSets, 1, 20)
      if (sets === null) return bad(c, 'Target sets run from 1 to 20.')
      patch.targetSets = Math.round(sets)
    }
    if (raw.targetReps !== undefined) {
      const reps = numberOf(raw.targetReps, 1, 100)
      if (reps === null) return bad(c, 'Target reps run from 1 to 100.')
      patch.targetReps = Math.round(reps)
    }
    if (raw.defaultRestSec !== undefined) {
      const rest = numberOf(raw.defaultRestSec, 0, 900)
      if (rest === null) return bad(c, 'Rest timer runs from 0 to 900 seconds.')
      patch.defaultRestSec = Math.round(rest)
    }
    const ok = await updateSessionExercise(
      base.db,
      base.user.sub,
      sessionId,
      exerciseId,
      patch,
    )
    if (!ok) return c.json({ error: 'That movement was not found in this session.' }, 404)
    return c.json({ day: await dayLog(base.db, base.user.sub, date) })
  })

  const saveSetRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the set details.')
    const raw = body as Record<string, unknown>
    if (raw.exerciseId !== undefined && raw.exerciseId !== null && !isExerciseId(raw.exerciseId))
      return bad(c, 'Invalid exerciseId format.')
    const sessionId = text(raw.sessionId, 120)
    const exerciseId = workoutExercise(raw.exerciseId)
    if (!sessionId || !exerciseId)
      return bad(c, 'A set needs its workout and movement.')
    const setType: SetType = raw.setType === undefined ? 'working' : isSetType(raw.setType) ? raw.setType : 'working'
    const weightKg = numberOf(raw.weightKg, 0, 1000)
    if (weightKg === null) return bad(c, 'Log a weight between 0 and 1000 kg.')
    if (typeof raw.reps !== 'number' || !Number.isInteger(raw.reps) || raw.reps < 1 || raw.reps > 500)
      return bad(c, 'Log whole reps between 1 and 500.')
    let rpe: number | null = null
    if (raw.rpe !== undefined && raw.rpe !== null) {
      rpe = numberOf(raw.rpe, 1, 10)
      if (rpe === null) return bad(c, 'RPE runs from 1 to 10.')
    }
    const date = await sessionDate(base.db, base.user.sub, sessionId)
    if (!date) return c.json({ error: 'That workout was not found.' }, 404)
    const saved = await saveSet(base.db, base.user.sub, {
      ...(typeof raw.id === 'string' && raw.id ? { id: text(raw.id, 120) } : {}),
      sessionId,
      exerciseId,
      setType,
      weightKg,
      reps: raw.reps,
      rpe,
    })
    if (!saved) return c.json({ error: 'That set was not found.' }, 404)
    const day = await dayLog(base.db, base.user.sub, date)
    return c.json({ set: saved.set, pr: saved.pr, stats: day.stats, day }, 201)
  }
  app.post('/api/logs/sets', saveSetRoute)
  app.post('/api/workout/sets', saveSetRoute)

  const deleteSetRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const setId = c.req.param('setId') ?? ''
    if (!setId) return bad(c, 'Missing set id.')
    const sessionId = await deleteSet(base.db, base.user.sub, setId)
    if (!sessionId) return c.json({ error: 'That set was not found.' }, 404)
    const date = await sessionDate(base.db, base.user.sub, sessionId)
    if (!date) return c.json({ ok: true })
    return c.json({ ok: true, day: await dayLog(base.db, base.user.sub, date) })
  }
  app.delete('/api/logs/sets/:setId', deleteSetRoute)
  app.delete('/api/workout/sets/:setId', deleteSetRoute)

  app.delete('/api/logs/sessions/:sessionId/exercises/:exerciseId', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const sessionId = c.req.param('sessionId')
    const date = await sessionDate(base.db, base.user.sub, sessionId)
    if (!date) return c.json({ error: 'That workout was not found.' }, 404)
    const removed = await deleteExercise(
      base.db,
      base.user.sub,
      sessionId,
      decodeSegment(c.req.param('exerciseId')),
    )
    if (!removed) return c.json({ error: 'That workout was not found.' }, 404)
    return c.json({ ok: true, day: await dayLog(base.db, base.user.sub, date) })
  })

  const historyRoute = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const exerciseId = decodeSegment(c.req.param('exerciseId') ?? '').slice(0, EXERCISE_ID_MAX)
    if (!exerciseId) return bad(c, 'Choose a movement.')
    if (!isExerciseId(exerciseId)) return bad(c, 'Invalid exerciseId format.')
    return c.json(await exerciseHistory(base.db, base.user.sub, exerciseId))
  }
  app.get('/api/logs/exercises/:exerciseId/history', historyRoute)
  app.get('/api/workout/progress/:exerciseId', historyRoute)

  app.get('/api/routines', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    return c.json({ routines: await listRoutines(base.db, base.user.sub) })
  })

  app.post('/api/routines', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the routine name and its movements.')
    const raw = body as Record<string, unknown>
    const name = text(raw.name, 60)
    if (name.length < 2) return bad(c, 'Give the routine a name.')
    let dayOfWeek: number | null = null
    if (raw.dayOfWeek !== undefined && raw.dayOfWeek !== null) {
      if (
        typeof raw.dayOfWeek !== 'number' ||
        !Number.isInteger(raw.dayOfWeek) ||
        raw.dayOfWeek < 0 ||
        raw.dayOfWeek > 6
      )
        return bad(c, 'Pick a weekday between Sunday (0) and Saturday (6).')
      dayOfWeek = raw.dayOfWeek
    }
    const list = Array.isArray(raw.exercises) ? raw.exercises.slice(0, 50) : []
    const exercises: {
      exerciseId: string
      targetSets: number
      targetReps: number
      defaultRestSec: number
    }[] = []
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const entry = item as Record<string, unknown>
      const exerciseId = workoutExercise(entry.exerciseId)
      if (!exerciseId) continue
      const targetSets = numberOf(entry.targetSets ?? 3, 1, 20)
      const targetReps = numberOf(entry.targetReps ?? 10, 1, 100)
      const rest = numberOf(entry.defaultRestSec ?? 90, 0, 900)
      if (targetSets === null || targetReps === null || rest === null) continue
      exercises.push({
        exerciseId,
        targetSets: Math.round(targetSets),
        targetReps: Math.round(targetReps),
        defaultRestSec: Math.round(rest),
      })
    }
    if (!exercises.length) return bad(c, 'Add at least one movement to the routine.')
    const routine = await createRoutine(base.db, base.user.sub, {
      name,
      dayOfWeek,
      exercises,
    })
    return c.json({ routine }, 201)
  })

  app.delete('/api/routines/:id', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const removed = await deleteRoutine(base.db, base.user.sub, c.req.param('id'))
    return removed
      ? c.json({ ok: true })
      : c.json({ error: 'That routine was not found.' }, 404)
  })

  /* ---------- Streak & 90-day heatmap ---------- */

  const streakSummary = async (c: Ctx) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const tz = Number(c.req.query('tz_offset'))
    const target = Number(c.req.query('weekly_target'))
    return c.json(
      await workoutStreak(base.db, base.user.sub, {
        // The browser sends -getTimezoneOffset(), so east of UTC is positive.
        tzOffsetMinutes: Number.isFinite(tz)
          ? Math.max(-840, Math.min(840, tz))
          : undefined,
        weeklyTarget:
          Number.isFinite(target) && target > 0 ? target : undefined,
      }),
    )
  }

  app.get('/api/workout/streak', streakSummary)
  app.get('/api/logs/streak', streakSummary)

  /* ---------- Nutrition read-through (D1 foods + Open Food Facts + USDA) ---------- */

  app.get('/api/nutrition/recent', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    await ensureFoods(base.db)
    return c.json({ foods: await recentFoods(base.db, base.member.id) })
  })

  app.get('/api/nutrition/search', async (c) => {
    const started = performance.now()
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const rawQ = (c.req.query('q') ?? '').trim()
    if (rawQ.length > 80) return bad(c, 'Keep search queries under 80 characters.')
    const [userLimit, ipLimit] = await Promise.all([
      takeRate(
        c.env,
        'RATE_LIMITER_SEARCH',
        `nut-search:u:${base.user.sub}`,
        RATE_SEARCH_MAX,
      ),
      takeRate(
        c.env,
        'RATE_LIMITER_SEARCH',
        `nut-search:ip:${clientIp(c)}`,
        RATE_SEARCH_MAX * 2,
      ),
    ])
    c.header('X-RateLimit-Limit', String(RATE_SEARCH_MAX))
    c.header('X-RateLimit-Remaining', String(userLimit.remaining))
    if (!userLimit.ok || !ipLimit.ok)
      return rateLimited(c, userLimit.ok ? ipLimit : userLimit)
    const term = text(rawQ, 80)
    if (term.trim().length < 2)
      return c.json({ foods: [], external: [], cached: false })

    await ensureFoods(base.db)
    const forceExternal = c.req.query('external') === '1'
    const d1Matches = await searchD1Foods(base.db, term, 40, base.member.id)
    if (!forceExternal && d1Matches.length >= MIN_LOCAL_MATCHES) {
      c.header('Server-Timing', `search;dur=${Math.round(performance.now() - started)}`)
      return c.json({
        foods: d1Matches,
        exact: true,
        fallback: false,
        suggestions: [],
        external: [],
        cached: true,
      })
    }

    let external: Food[] = []
    let usdaFoods: Food[] = []
    let cached = false
    let externalAdded = 0
    if (term.trim().length >= 3) {
      const extLimit = await takeRate(
        c.env,
        'RATE_LIMITER_SEARCH',
        `nut-ext:u:${base.user.sub}`,
        RATE_EXTERNAL_MAX,
      )
      if (!extLimit.ok) {
        if (forceExternal) {
          c.header('Retry-After', String(extLimit.retryAfter))
          return c.json({ error: 'External food lookup rate limit reached. Try again shortly.' }, 429)
        }
      } else {
        const fetched = await coalescedExternalFoods(
        base.db,
        c.env.USDA_API_KEY,
        term,
      )
        external = fetched.external
        usdaFoods = fetched.usdaFoods
        cached = fetched.cached
        externalAdded = fetched.added
      }
    }

    const seen = new Set<string>()
    const merged: Food[] = []
    for (const food of [...d1Matches, ...usdaFoods, ...external]) {
      if (seen.has(food.id)) continue
      seen.add(food.id)
      merged.push(food)
    }

    if (externalAdded > 0) {
      for (const food of [...usdaFoods, ...external]) {
        await resolveMissingFoodQueries(base.db, food.name, food.aliases ?? '', 'auto_added', externalAdded)
      }
      await logFoodSearch(base.db, {
        query: term,
        memberId: base.member.id,
        d1Count: d1Matches.length,
        externalAdded,
        topFood: merged[0] ?? null,
        status: 'auto_added',
      })
    } else if (merged.length === 0) {
      await logFoodSearch(base.db, {
        query: term,
        memberId: base.member.id,
        d1Count: d1Matches.length,
        externalAdded: 0,
        topFood: null,
        status: 'missing',
      })
    } else if (d1Matches.length < 3) {
      await logFoodSearch(base.db, {
        query: term,
        memberId: base.member.id,
        d1Count: d1Matches.length,
        externalAdded: 0,
        topFood: merged[0] ?? null,
        status: 'low_hits',
      })
    }

    if (merged.length > 0) {
      const withPortions = await attachPortions(base.db, merged.slice(0, 40))
      c.header('Server-Timing', `search;dur=${Math.round(performance.now() - started)}`)
      return c.json({
        foods: withPortions,
        exact: true,
        fallback: false,
        suggestions: [],
        external: [],
        cached,
        autoAddedCount: externalAdded,
      })
    }

    // No D1/USDA match yet: fall back to the typo-tolerant/synonym food index.
    const local = searchFoods(term)
    const fallbackWithPortions = await attachPortions(base.db, local.foods)
    c.header('Server-Timing', `search;dur=${Math.round(performance.now() - started)}`)
    return c.json({ ...local, foods: fallbackWithPortions, external, cached, autoAddedCount: 0 })
  })

  /**
   * User-triggered instant internet lookup & automatic catalog ingestion.
   * Bypassing admin/moderator approval: fetches from Open Food Facts + USDA,
   * validates & stores directly in D1 foods/food_portions, and returns results.
   */
  app.post('/api/nutrition/auto-fetch', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    const rawQ =
      body && typeof body === 'object' && !Array.isArray(body)
        ? String((body as Record<string, unknown>).query ?? '').trim()
        : ''
    if (rawQ.length < 2 || rawQ.length > 80) {
      return bad(c, 'Enter a food name between 2 and 80 characters.')
    }
    const extLimit = await takeRate(
      c.env,
      'RATE_LIMITER_SEARCH',
      `nut-ext:u:${base.user.sub}`,
      RATE_EXTERNAL_MAX,
    )
    c.header('X-RateLimit-Limit', String(RATE_EXTERNAL_MAX))
    c.header('X-RateLimit-Remaining', String(extLimit.remaining))
    if (!extLimit.ok) {
      c.header('Retry-After', String(extLimit.retryAfter))
      return c.json({ error: 'Too many internet food lookups. Wait a moment and try again.' }, 429)
    }

    await ensureFoods(base.db)
    const fetched = await coalescedExternalFoods(
      base.db,
      c.env.USDA_API_KEY,
      rawQ,
      { refreshEmpty: true },
    )

    const combined: Food[] = []
    const seen = new Set<string>()
    for (const food of [...fetched.usdaFoods, ...fetched.external]) {
      if (seen.has(food.id)) continue
      seen.add(food.id)
      combined.push(food)
      await resolveMissingFoodQueries(base.db, food.name, food.aliases ?? '', 'auto_added', Math.max(1, fetched.added))
    }

    if (combined.length > 0) {
      await logFoodSearch(base.db, {
        query: rawQ,
        memberId: base.member.id,
        d1Count: 0,
        externalAdded: fetched.added || combined.length,
        topFood: combined[0] ?? null,
        status: 'auto_added',
      })
    }

    const d1Now = await searchD1Foods(base.db, rawQ, 40, base.member.id)
    const finalFoods: Food[] = []
    const finalSeen = new Set<string>()
    for (const food of [...combined, ...d1Now]) {
      if (finalSeen.has(food.id)) continue
      finalSeen.add(food.id)
      finalFoods.push(food)
    }
    const withPortions = await attachPortions(base.db, finalFoods.slice(0, 40))

    return c.json({
      ok: true,
      query: rawQ,
      addedCount: fetched.added,
      fetchedCount: combined.length,
      cached: fetched.cached,
      foods: withPortions,
    })
  })

  app.get('/api/nutrition/barcode/:code', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const limit = await takeRate(
      c.env,
      'RATE_LIMITER_SEARCH',
      `nut-barcode:u:${base.user.sub}`,
      RATE_EXTERNAL_MAX,
    )
    c.header('X-RateLimit-Limit', String(RATE_EXTERNAL_MAX))
    c.header('X-RateLimit-Remaining', String(limit.remaining))
    if (!limit.ok) {
      c.header('Retry-After', String(limit.retryAfter))
      return c.json({ error: 'Too many barcode lookups. Please wait a moment.' }, 429)
    }
    const found = await barcodeProduct(base.db, c.req.param('code'))
    if (!found)
      return c.json({ error: 'That barcode is not in Open Food Facts.' }, 404)
    const rawFood = found.d1Food ?? toFood(found.product)
    const [withPortions] = await attachPortions(base.db, [rawFood])
    return c.json({ food: withPortions ?? rawFood, cached: found.cached })
  })

  app.post('/api/nutrition/barcode', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const limit = await takeRate(
      c.env,
      'RATE_LIMITER_SEARCH',
      `nut-barcode:u:${base.user.sub}`,
      RATE_EXTERNAL_MAX,
    )
    c.header('X-RateLimit-Limit', String(RATE_EXTERNAL_MAX))
    c.header('X-RateLimit-Remaining', String(limit.remaining))
    if (!limit.ok) {
      c.header('Retry-After', String(limit.retryAfter))
      return c.json({ error: 'Too many barcode submissions. Please wait a moment.' }, 429)
    }
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return bad(c, 'Send the scanned barcode product details.')
    }
    const raw = body as Record<string, unknown>
    const code = text(raw.code, 20)
    const name = text(raw.name, 90)
    const brand = text(raw.brand, 60)
    const servingUnit = text(raw.servingUnit, 20) || 'serving'
    const servingGrams = numberOf(raw.servingGrams, 1, 2000)
    const basis = raw.basis === 'perServing' ? 'perServing' : 'per100'
    const maxCal = basis === 'perServing' ? 5000 : 900
    const maxMacro = basis === 'perServing' ? 500 : 100
    const calories = numberOf(raw.calories, 0, maxCal)
    const protein = numberOf(raw.protein, 0, maxMacro)
    const carbs = numberOf(raw.carbs, 0, maxMacro)
    const fat = numberOf(raw.fat, 0, maxMacro)
    const fiber = raw.fiber === undefined || raw.fiber === '' ? 0 : numberOf(raw.fiber, 0, maxMacro)

    if (!code || !name || servingGrams === null || calories === null || protein === null || carbs === null || fat === null || fiber === null) {
      return bad(c, 'Enter barcode, product name, serving size, and valid nutrition values.')
    }

    const saved = await saveBarcodeProduct(base.db, {
      code,
      name,
      brand,
      servingUnit,
      servingGrams,
      basis,
      calories,
      protein,
      carbs,
      fat,
      fiber,
    })
    if ('error' in saved) return bad(c, saved.error)
    const [withPortions] = await attachPortions(base.db, [saved.food])
    return c.json({ food: withPortions ?? saved.food, created: saved.created }, saved.created ? 201 : 200)
  })

  /** Saves a packaged food into the member's own dishes, then logs as usual. */
  app.post('/api/nutrition/import', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the barcode to import.')
    const code = text((body as Record<string, unknown>).code, 20)
    if (!code) return bad(c, 'Send the barcode to import.')
    const customFood = await importProduct(base.db, base.member.id, code)
    if (!customFood)
      return c.json({ error: 'That barcode is not in Open Food Facts.' }, 404)
    return c.json({ customFood }, 201)
  })

  async function adminOnly(c: Ctx) {
    const base = await resolve(c, authenticate)
    if ('error' in base) return base
    if (base.member.role !== 'admin')
      return { error: c.json({ error: 'Admin access required.' }, 403) as Response }
    return base
  }

  app.get('/api/admin/members', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    return c.json({ members: await listMembers(base.db) })
  })

  app.post('/api/sponsors/event', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const raw = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const sponsorName = plainText(raw?.sponsorName, 60)
    const eventType = raw?.eventType
    if (
      !sponsorName ||
      (eventType !== 'impression' && eventType !== 'click' && eventType !== 'coupon_claim')
    ) {
      return bad(c, 'Provide sponsorName and eventType (impression, click, or coupon_claim).')
    }
    await base.db
      .prepare(
        'INSERT INTO sponsor_events (id, sponsor_name, event_type, member_id, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(crypto.randomUUID(), sponsorName, eventType, base.member.id, Date.now())
      .run()
    return c.json({ ok: true }, 201)
  })

  app.get('/api/workout/overload', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const userId = base.member.user_sub
    if (!userId) return c.json({ suggestions: {} })
    const rows = await base.db
      .prepare(
        `SELECT s.exercise_id, w.session_date, s.weight_kg, s.reps
         FROM workout_sets s
         JOIN workout_sessions w ON w.id = s.session_id
         WHERE w.user_id = ? AND s.set_type != 'warmup' AND s.weight_kg > 0
         ORDER BY w.session_date DESC, s.completed_at DESC
         LIMIT 500`,
      )
      .bind(userId)
      .all<{ exercise_id: string; session_date: string; weight_kg: number; reps: number }>()

    const byEx = new Map<string, Map<string, { maxW: number; minReps: number }>>()
    for (const r of rows.results) {
      let sessions = byEx.get(r.exercise_id)
      if (!sessions) {
        sessions = new Map()
        byEx.set(r.exercise_id, sessions)
      }
      if (!sessions.has(r.session_date) && sessions.size >= 3) continue
      const cur = sessions.get(r.session_date)
      if (!cur) sessions.set(r.session_date, { maxW: r.weight_kg, minReps: r.reps })
      else {
        cur.maxW = Math.max(cur.maxW, r.weight_kg)
        cur.minReps = Math.min(cur.minReps, r.reps)
      }
    }

    const suggestions: Record<
      string,
      { suggestedKg: number; deltaKg: number; lastWeightKg: number; lastReps: number; reason: string }
    > = {}
    for (const [exerciseId, sessions] of byEx.entries()) {
      const list = Array.from(sessions.values())
      if (list.length < 2) continue
      const latest = list[0]!
      const allClean = list.every((s) => s.minReps >= 8)
      const deltaKg = allClean ? 2.5 : 0
      if (deltaKg > 0) {
        suggestions[exerciseId] = {
          suggestedKg: Math.round((latest.maxW + deltaKg) * 10) / 10,
          deltaKg,
          lastWeightKg: latest.maxW,
          lastReps: latest.minReps,
          reason: `Hit ${latest.minReps}+ reps cleanly across last ${list.length} sessions`,
        }
      }
    }
    return c.json({ suggestions })
  })

  app.get('/api/admin/sponsors/report', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000
    const rows = await base.db
      .prepare(
        `SELECT sponsor_name,
                SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END) AS impressions,
                SUM(CASE WHEN event_type = 'click' THEN 1 ELSE 0 END) AS clicks,
                SUM(CASE WHEN event_type = 'coupon_claim' THEN 1 ELSE 0 END) AS coupon_claims,
                COUNT(DISTINCT CASE WHEN event_type = 'impression' THEN member_id END) AS unique_viewers
         FROM sponsor_events
         WHERE created_at >= ?
         GROUP BY sponsor_name
         ORDER BY impressions DESC, clicks DESC`,
      )
      .bind(since)
      .all<{
        sponsor_name: string
        impressions: number
        clicks: number
        coupon_claims: number
        unique_viewers: number
      }>()
      .catch(() => ({
        results: [] as Array<{
          sponsor_name: string
          impressions: number
          clicks: number
          coupon_claims: number
          unique_viewers: number
        }>,
      }))

    const sponsors = rows.results.map((r) => {
      const impressions = Number(r.impressions ?? 0)
      const clicks = Number(r.clicks ?? 0)
      const couponClaims = Number(r.coupon_claims ?? 0)
      return {
        name: r.sponsor_name,
        impressions,
        uniqueViewers: Number(r.unique_viewers ?? 0),
        clicks,
        couponClaims,
        ctrPct: impressions > 0 ? Math.round((clicks / impressions) * 1000) / 10 : 0,
      }
    })
    return c.json({ windowDays: 30, sponsors })
  })

  app.get('/api/admin/at-risk', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const daysRaw = Number(c.req.query('days') ?? 3)
    const days = Number.isFinite(daysRaw) ? Math.max(1, Math.min(90, Math.round(daysRaw))) : 3
    return c.json(await listAtRiskMembers(base.db, Date.now(), days))
  })

  app.post('/api/admin/members', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the member details.')
    const raw = body as Record<string, unknown>
    const name = text(raw.name, 80)
    if (name.length < 2) return bad(c, 'Enter the member name.')
    const nickname = text(raw.nickname, 24) || name.split(/\s+/)[0]!
    if (raw.role !== undefined && raw.role !== 'member' && raw.role !== 'admin')
      return bad(c, 'Choose member or admin.')
    const role = raw.role === 'admin' ? 'admin' : 'member'
    const row = {
      id: crypto.randomUUID(),
      name,
      nickname,
      phone: text(raw.phone, 20),
      email: text(raw.email, 120).toLowerCase(),
      plan: text(raw.plan, 20) || 'monthly',
      role,
    }
    if (row.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email))
      return bad(c, 'That email address does not look right.')
    try {
      await base.db
        .prepare(
          'INSERT INTO members (id, user_sub, name, nickname, phone, email, plan, role, active, joined_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 1, ?)',
        )
        .bind(
          row.id,
          row.name,
          row.nickname,
          row.phone,
          row.email,
          row.plan,
          row.role,
          Date.now(),
        )
        .run()
    } catch {
      return c.json({ error: 'That nickname is already taken.' }, 409)
    }
    return c.json({ member: row }, 201)
  })

  app.patch('/api/admin/members/:id', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Nothing to update.')
    const raw = body as Record<string, unknown>
    const id = c.req.param('id')
    const target = await base.db
      .prepare('SELECT * FROM members WHERE id = ?')
      .bind(id)
      .first<MemberRow>()
    if (!target) return c.json({ error: 'Member not found.' }, 404)
    if (target.id === base.member.id && raw.role && raw.role !== 'admin')
      return bad(c, 'You cannot remove your own admin access.')
    const active =
      raw.active === undefined ? target.active : raw.active ? 1 : 0
    const plan = raw.plan === undefined ? target.plan : text(raw.plan, 20)
    const role = raw.role === undefined ? target.role : text(raw.role, 10)
    if (role !== 'admin' && role !== 'member')
      return bad(c, 'Role must be admin or member.')
    if (target.role === 'admin' && role !== 'admin') {
      const admins = await base.db
        .prepare("SELECT COUNT(*) AS n FROM members WHERE role = 'admin'")
        .first<{ n: number }>()
      if ((admins?.n ?? 0) <= 1) {
        return bad(c, 'Cannot demote the last remaining admin.')
      }
    }
    await base.db
      .prepare('UPDATE members SET active = ?, plan = ?, role = ? WHERE id = ?')
      .bind(active, plan, role, id)
      .run()
    if (role !== target.role) await writeAdminAudit(base.db, base.member.id, `role_${role}`, id)
    if (plan !== target.plan) await writeAdminAudit(base.db, base.member.id, `plan_${plan}`, id)
    return c.json({ ok: true })
  })

  app.delete('/api/admin/members/:id', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const id = c.req.param('id')
    if (id === base.member.id)
      return bad(c, 'You cannot delete your own admin account.')
    const target = await base.db
      .prepare('SELECT id, user_sub FROM members WHERE id = ?')
      .bind(id)
      .first<{ id: string; user_sub: string | null }>()
    if (!target) return c.json({ error: 'Member not found.' }, 404)
    const deletes: D1PreparedStatement[] = [
      base.db.prepare('DELETE FROM visits WHERE member_id = ?').bind(id),
      base.db.prepare('DELETE FROM progress WHERE member_id = ?').bind(id),
      base.db.prepare('DELETE FROM diet_logs WHERE member_id = ?').bind(id),
      base.db.prepare('DELETE FROM custom_foods WHERE member_id = ?').bind(id),
      base.db.prepare('DELETE FROM diet_targets WHERE member_id = ?').bind(id),
      base.db.prepare('DELETE FROM diet_plans WHERE member_id = ?').bind(id),
      base.db.prepare('DELETE FROM diet_bonus WHERE member_id = ?').bind(id),
      base.db.prepare('DELETE FROM water_logs WHERE member_id = ?').bind(id),
    ]
    if (target.user_sub) {
      deletes.push(
        base.db
          .prepare(
            'DELETE FROM workout_sets WHERE session_id IN (SELECT id FROM workout_sessions WHERE user_id = ?)',
          )
          .bind(target.user_sub),
        base.db
          .prepare(
            'DELETE FROM workout_session_exercises WHERE session_id IN (SELECT id FROM workout_sessions WHERE user_id = ?)',
          )
          .bind(target.user_sub),
        base.db
          .prepare('DELETE FROM workout_sessions WHERE user_id = ?')
          .bind(target.user_sub),
        base.db
          .prepare(
            'DELETE FROM routine_exercises WHERE routine_id IN (SELECT id FROM workout_routines WHERE user_id = ?)',
          )
          .bind(target.user_sub),
        base.db
          .prepare('DELETE FROM workout_routines WHERE user_id = ?')
          .bind(target.user_sub),
      )
    }
    deletes.push(base.db.prepare('DELETE FROM members WHERE id = ?').bind(id))
    await base.db.batch(deletes)
    return c.json({ ok: true })
  })

  app.post('/api/admin/members/:id/checkin', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const id = c.req.param('id')
    const member = await base.db
      .prepare('SELECT id FROM members WHERE id = ?')
      .bind(id)
      .first()
    if (!member) return c.json({ error: 'Member not found.' }, 404)
    const open = await base.db
      .prepare(
        'SELECT id FROM visits WHERE member_id = ? AND checked_out_at IS NULL AND checked_in_at >= ?',
      )
      .bind(id, Date.now() - 5 * 60 * 60 * 1000)
      .first()
    if (open) return c.json({ error: 'Already inside.' }, 409)
    await base.db
      .prepare(
        'INSERT INTO visits (id, member_id, checked_in_at, checked_out_at) VALUES (?, ?, ?, NULL)',
      )
      .bind(crypto.randomUUID(), id, Date.now())
      .run()
    return c.json({ ok: true })
  })

  app.post('/api/admin/visits/:id/checkout', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const closed = await base.db
      .prepare(
        'UPDATE visits SET checked_out_at = ? WHERE id = ? AND checked_out_at IS NULL RETURNING member_id',
      )
      .bind(Date.now(), c.req.param('id'))
      .first()
    return closed ? c.json({ ok: true }) : c.json({ error: 'Visit not found.' }, 404)
  })

  app.get('/api/admin/live', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const rows = await base.db
      .prepare(
        `SELECT v.id, v.checked_in_at, m.name, m.nickname, m.plan
         FROM visits v JOIN members m ON m.id = v.member_id
         WHERE v.checked_out_at IS NULL AND v.checked_in_at >= ?
         ORDER BY v.checked_in_at`,
      )
      .bind(Date.now() - 5 * 60 * 60 * 1000)
      .all<{
        id: string
        checked_in_at: number
        name: string
        nickname: string
        plan: string
      }>()
    return c.json({
      inside: rows.results.map((row) => ({
        visitId: row.id,
        since: row.checked_in_at,
        name: row.name,
        nickname: row.nickname,
        plan: row.plan,
      })),
    })
  })

  app.get('/api/admin/diet', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const day = dayParam(c)
    return c.json({ date: day, members: await adminDietRows(base.db, day) })
  })

  app.get('/api/admin/members/:id/diet', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const id = c.req.param('id')
    const member = await base.db
      .prepare('SELECT id, name, nickname FROM members WHERE id = ?')
      .bind(id)
      .first<{ id: string; name: string; nickname: string }>()
    if (!member) return c.json({ error: 'Member not found.' }, 404)
    const day = dayParam(c)
    return c.json({ member, day: await dietDay(base.db, id, day) })
  })

  app.post('/api/admin/members/:id/diet-plan', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const id = c.req.param('id')
    const member = await base.db
      .prepare('SELECT id FROM members WHERE id = ?')
      .bind(id)
      .first()
    if (!member) return c.json({ error: 'Member not found.' }, 404)
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the plan targets.')
    const raw = body as Record<string, unknown>
    const targets = readTargets(raw)
    if (!targets) return bad(c, 'Check the goal and plan numbers.')
    const notes = text(raw.notes, 500)
    const plan = { ...targets, notes, assignedAt: Date.now() }
    await base.db
      .prepare(
        `INSERT INTO diet_plans (id, member_id, assigned_by, goal, calories, protein_g,
          carbs_g, fat_g, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        id,
        base.member.id,
        plan.goal,
        plan.calories,
        plan.protein,
        plan.carbs,
        plan.fat,
        plan.notes,
        plan.assignedAt,
      )
      .run()
    // An assigned plan becomes the member's target until they change it.
    await saveTargets(base.db, id, targets)
    return c.json({ plan }, 201)
  })

  app.get('/api/admin/food-review', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    await ensureFoods(base.db)
    return c.json(await adminFoodReview(base.db))
  })

  app.post('/api/admin/foods/fetch', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    await ensureFoods(base.db)
    const body: unknown = await c.req.json().catch(() => null)
    const raw =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {}

    if (raw.autoResolveMissing === true) {
      const pending = await base.db
        .prepare(
          `SELECT DISTINCT query FROM food_search_logs
           WHERE status IN ('missing', 'low_hits')
           ORDER BY created_at DESC LIMIT 8`,
        )
        .all<{ query: string }>()
      let totalAdded = 0
      const details: Array<{ query: string; fetched: number; added: number }> = []
      for (const row of pending.results) {
        const fetched = await fetchAndAutoSaveFoods(base.db, c.env.USDA_API_KEY, row.query)
        const combined = [...fetched.usdaFoods, ...fetched.external]
        totalAdded += fetched.added
        if (combined.length > 0) {
          await base.db
            .prepare(
              `UPDATE food_search_logs
               SET status = 'auto_added', external_added = MAX(external_added, ?),
                   top_food_id = CASE WHEN top_food_id = '' THEN ? ELSE top_food_id END,
                   top_food_name = CASE WHEN top_food_name = '' THEN ? ELSE top_food_name END
               WHERE query = ? AND status IN ('missing', 'low_hits')`,
            )
            .bind(fetched.added, combined[0]!.id, combined[0]!.name, row.query)
            .run()
        }
        details.push({ query: row.query, fetched: combined.length, added: fetched.added })
      }
      return c.json({ processed: pending.results.length, addedCount: totalAdded, details })
    }

    const q = text(raw.q, 60)
    if (q.length < 2) return bad(c, 'Enter at least 2 characters or a barcode to fetch.')
    const fetched = await fetchAndAutoSaveFoods(base.db, c.env.USDA_API_KEY, q)
    const combined = [...fetched.usdaFoods, ...fetched.external]
    const withPortions = combined.length ? await attachPortions(base.db, combined.slice(0, 25)) : []
    if (combined.length > 0) {
      const norm = q.toLowerCase()
      await base.db
        .prepare(
          `UPDATE food_search_logs
           SET status = 'auto_added', external_added = MAX(external_added, ?),
               top_food_id = CASE WHEN top_food_id = '' THEN ? ELSE top_food_id END,
               top_food_name = CASE WHEN top_food_name = '' THEN ? ELSE top_food_name END
           WHERE query = ? AND status IN ('missing', 'low_hits')`,
        )
        .bind(fetched.added, combined[0]!.id, combined[0]!.name, norm)
        .run()
        .catch(() => undefined)
    }
    return c.json({
      query: q,
      addedCount: fetched.added,
      cached: fetched.cached,
      foods: withPortions,
    })
  })

  app.post('/api/admin/foods', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    await ensureFoods(base.db)
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the food details.')
    const raw = body as Record<string, unknown>
    const name = text(raw.name, 90)
    if (name.length < 2) return bad(c, 'Food name must be at least 2 characters.')
    const servingUnit = text(raw.servingUnit ?? 'g', 16).toLowerCase() || 'g'
    if (!['g', 'ml', 'serving', 'piece', 'katori', 'plate', 'bowl', 'cup'].includes(servingUnit))
      return bad(c, 'Choose g, ml, serving, piece, katori, plate, bowl, or cup.')
    const servingGrams = numberOf(raw.servingGrams ?? 100, 1, 2000)
    const calories = numberOf(raw.calories, 0, 900)
    const protein = numberOf(raw.protein ?? 0, 0, 100)
    const carbs = numberOf(raw.carbs ?? 0, 0, 100)
    const fat = numberOf(raw.fat ?? 0, 0, 100)
    const fiber = numberOf(raw.fiber ?? 0, 0, 100)
    if (
      servingGrams === null ||
      calories === null ||
      protein === null ||
      carbs === null ||
      fat === null ||
      fiber === null
    )
      return bad(c, 'Macros must be per 100 g/ml (calories 0-900, macros 0-100, serving 1-2000 g).')

    const food = await adminAddFood(base.db, {
      name,
      localName: text(raw.localName, 80),
      brand: text(raw.brand, 60),
      aliases: text(raw.aliases, 200),
      category: text(raw.category, 50) || 'Indian Staples',
      servingUnit,
      servingGrams,
      portionLabel: text(raw.portionLabel, 40),
      calories,
      protein,
      carbs,
      fat,
      fiber,
    })
    return c.json({ food }, 201)
  })

  app.put('/api/admin/foods/:id', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    await ensureFoods(base.db)
    const id = decodeURIComponent(c.req.param('id')).slice(0, 120)
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send the food details.')
    const raw = body as Record<string, unknown>
    const name = text(raw.name, 90)
    if (name.length < 2) return bad(c, 'Food name must be at least 2 characters.')
    const servingUnit = text(raw.servingUnit ?? 'g', 16).toLowerCase() || 'g'
    if (!['g', 'ml', 'serving', 'piece', 'katori', 'plate', 'bowl', 'cup'].includes(servingUnit))
      return bad(c, 'Choose g, ml, serving, piece, katori, plate, bowl, or cup.')
    const servingGrams = numberOf(raw.servingGrams ?? 100, 1, 2000)
    const calories = numberOf(raw.calories, 0, 900)
    const protein = numberOf(raw.protein ?? 0, 0, 100)
    const carbs = numberOf(raw.carbs ?? 0, 0, 100)
    const fat = numberOf(raw.fat ?? 0, 0, 100)
    const fiber = numberOf(raw.fiber ?? 0, 0, 100)
    if (
      servingGrams === null ||
      calories === null ||
      protein === null ||
      carbs === null ||
      fat === null ||
      fiber === null
    )
      return bad(c, 'Macros must be per 100 g/ml.')
    const updated = await base.db
      .prepare(
        `UPDATE foods SET name = ?, local_name = ?, brand = ?, aliases = ?, category = ?,
          serving_unit = ?, serving_grams = ?, calories = ?, protein_g = ?, carbs_g = ?,
          fat_g = ?, fiber_g = ? WHERE id = ? RETURNING id`,
      )
      .bind(
        name,
        text(raw.localName, 80),
        text(raw.brand, 60),
        text(raw.aliases, 200) || name.toLowerCase(),
        text(raw.category, 50) || 'Indian Staples',
        servingUnit,
        servingGrams,
        calories,
        protein,
        carbs,
        fat,
        fiber,
        id,
      )
      .first<{ id: string }>()
    if (!updated) return c.json({ error: 'Food not found.' }, 404)
    return c.json({ ok: true })
  })

  app.delete('/api/admin/foods/:id', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const id = decodeURIComponent(c.req.param('id')).slice(0, 120)
    const deleted = await base.db
      .prepare('DELETE FROM foods WHERE id = ? RETURNING id')
      .bind(id)
      .first<{ id: string }>()
    if (!deleted) return c.json({ error: 'Food not found.' }, 404)
    return c.json({ ok: true })
  })

  app.delete('/api/admin/food-review/:query', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const q = decodeURIComponent(c.req.param('query')).trim().toLowerCase().slice(0, 80)
    await base.db.prepare('DELETE FROM food_search_logs WHERE query = ?').bind(q).run()
    return c.json({ ok: true })
  })

  /** Staff side of the suggestion box: who raised it, and the reply. */
  app.get('/api/admin/suggestions', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const wanted = c.req.query('status')
    const select = `SELECT s.id, s.category, s.message, s.status, s.reply, s.replied_at,
        s.created_at, s.updated_at, m.id AS member_id, m.name, m.nickname, m.phone,
        m.email, m.role, m.plan
      FROM suggestions s LEFT JOIN members m ON m.id = s.member_id`
    const rows = isSuggestionStatus(wanted)
      ? await base.db
          .prepare(`${select} WHERE s.status = ? ORDER BY s.created_at DESC LIMIT 300`)
          .bind(wanted)
          .all<SuggestionRow & {
            member_id: string | null
            name: string | null
            nickname: string | null
            phone: string | null
            email: string | null
            role: string | null
            plan: string | null
          }>()
      : await base.db
          .prepare(`${select} ORDER BY s.created_at DESC LIMIT 300`)
          .all<SuggestionRow & {
            member_id: string | null
            name: string | null
            nickname: string | null
            phone: string | null
            email: string | null
            role: string | null
            plan: string | null
          }>()
    return c.json({
      suggestions: rows.results.map((row) => ({
        ...toSuggestion(row),
        member: {
          id: row.member_id ?? '',
          name: row.name ?? 'Deleted member',
          nickname: row.nickname ?? '',
          phone: row.phone ?? '',
          email: row.email ?? '',
          role: row.role === 'admin' ? 'admin' : 'member',
          plan: row.plan ?? '',
        },
        memberId: row.member_id ?? '',
      })),
    })
  })

  app.post('/api/admin/suggestions/:id/reply', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Write a reply first.')
    const reply = plainText((body as Record<string, unknown>).reply, 1000)
    if (reply.length < 2) return bad(c, 'Write a reply first.')
    const now = Date.now()
    const updated = await base.db
      .prepare(
        `UPDATE suggestions SET reply = ?, status = 'replied', replied_at = ?, updated_at = ?
         WHERE id = ? RETURNING id, member_id`,
      )
      .bind(reply, now, now, c.req.param('id'))
      .first<{ id: string; member_id: string }>()
    if (!updated) return c.json({ error: 'Suggestion not found.' }, 404)
    // The member gets a push, and their open Me page polls the same reply.
    waitPush(
      c,
      pushToMember(base.db, c.env, updated.member_id, {
        title: 'The gym replied to your suggestion',
        body: reply.slice(0, 140),
        url: '/me',
      }),
    )
    return c.json({ ok: true })
  })

  app.patch('/api/admin/suggestions/:id', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Nothing to update.')
    const raw = body as Record<string, unknown>
    if (!isSuggestionStatus(raw.status))
      return bad(c, 'Status must be open, replied or resolved.')
    const updated = await base.db
      .prepare('UPDATE suggestions SET status = ?, updated_at = ? WHERE id = ? RETURNING id')
      .bind(raw.status, Date.now(), c.req.param('id'))
      .first()
    if (!updated) return c.json({ error: 'Suggestion not found.' }, 404)
    return c.json({ ok: true })
  })

  app.delete('/api/admin/suggestions/:id', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const deleted = await base.db
      .prepare('DELETE FROM suggestions WHERE id = ? RETURNING id')
      .bind(c.req.param('id'))
      .first()
    if (!deleted) return c.json({ error: 'Suggestion not found.' }, 404)
    return c.json({ ok: true })
  })

  /** Sends a test alert to this admin's own subscribed devices. */
  app.post('/api/admin/push/test', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const result = await pushToMember(base.db, c.env, base.member.id, {
      title: 'IRONHOUSE admin alerts are on',
      body: 'This is a test alert from your gym app.',
      url: '/admin',
    })
    return c.json(result)
  })

  /** Sends a single live test email via Brevo/Resend to the logged-in admin. */
  app.post('/api/admin/test-email', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const to = (base.member.email || '').trim()
    if (!to) {
      return c.json({ error: 'Your admin account has no email address on file.' }, 400)
    }
    const appUrl = c.env.APP_ORIGIN?.trim() || 'https://web-app.pratikyeokar8b40.workers.dev'
    const result = await sendEmail(c.env, {
      to,
      subject: 'IRONHOUSE — Live email test',
      text: `Live Resend email delivery is working for IRONHOUSE. Open admin: ${appUrl}/admin`,
      html: renderEmailTemplate({
        title: 'Live email is active',
        bodyHtml: `<p>Hi ${escapeHtml(base.member.name)},</p><p>Your Resend REST integration is connected and delivering branded IRONHOUSE emails from Cloudflare Workers.</p>`,
        ctaLabel: 'Open Admin Desk',
        ctaUrl: `${appUrl}/admin`,
      }),
    })
    if (result.ok) {
      return c.json({ ok: true, id: result.id, to })
    }
    if (result.skipped) {
      return c.json({ ok: false, skipped: true, reason: result.reason }, 503)
    }
    return c.json({ ok: false, error: result.error }, 502)
  })

  /** One-time idempotent backfill: sends the welcome email to existing members who have not received it yet. */
  app.post('/api/admin/send-welcome-backfill', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const rows = await base.db
      .prepare(
        `SELECT id, name, email, email_opt_out, welcome_sent_at
         FROM members
         WHERE welcome_sent_at IS NULL AND email != '' AND email_opt_out = 0`,
      )
      .all<{
        id: string
        name: string
        email: string
        email_opt_out: number
        welcome_sent_at: number | null
      }>()

    let sent = 0
    let skipped = 0
    let failed = 0
    for (const m of rows.results) {
      const outcome = await sendWelcomeEmail(c.env, base.db, m)
      if (outcome.ok) sent += 1
      else if (outcome.skipped) skipped += 1
      else failed += 1
    }
    return c.json({ total: rows.results.length, sent, skipped, failed })
  })

  /** Staff sends an alert to every subscribed browser and Android device (and optionally email). */
  app.post('/api/admin/push/broadcast', async (c) => {
    const base = await adminOnly(c)
    if ('error' in base) return base.error
    const body: unknown = await c.req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return bad(c, 'Send a title and message.')
    const raw = body as Record<string, unknown>
    const channel: 'push' | 'email' | 'both' =
      raw.channel === 'email' || raw.channel === 'both' ? raw.channel : 'push'
    const recipientId = typeof raw.recipientId === 'string' && raw.recipientId.trim() ? raw.recipientId.trim().slice(0, 80) : null
    const wantPush = channel === 'push' || channel === 'both'
    const wantEmail = channel === 'email' || channel === 'both'

    if (recipientId) {
      const target = await base.db
        .prepare('SELECT id, name, email, email_opt_out FROM members WHERE id = ?')
        .bind(recipientId)
        .first<{ id: string; name: string; email: string; email_opt_out: number }>()
      if (!target) return c.json({ error: 'Member not found.' }, 404)
      const title = text(raw.title, 80)
      if (!title) return bad(c, 'A title is required.')
      const message = text(raw.body, 240)
      const url = typeof raw.url === 'string' ? raw.url.trim().slice(0, 200) : '/me'
      const pushRes = wantPush
        ? await pushToMember(base.db, c.env, target.id, { title, body: message, url })
        : { sent: 0, failed: 0, removed: 0, total: 0 }
      let email = { sent: 0, skipped: 0, failed: 0 }
      if (wantEmail) {
        const appUrl = c.env.APP_ORIGIN?.trim() || 'https://web-app.pratikyeokar8b40.workers.dev'
        const outcome = await sendEmail(c.env, {
          to: target.email,
          optOut: target.email_opt_out,
          subject: title,
          text: `${title}\n\n${message}\n\n${appUrl}${url.startsWith('/') ? url : ''}`,
          html: renderEmailTemplate({
            title,
            bodyHtml: `<p>${escapeHtml(message)}</p>`,
            ctaLabel: 'Open IRONHOUSE',
            ctaUrl: `${appUrl}${url.startsWith('/') ? url : ''}`,
          }),
        })
        email = outcome.ok
          ? { sent: 1, skipped: 0, failed: 0 }
          : outcome.skipped
            ? { sent: 0, skipped: 1, failed: 0 }
            : { sent: 0, skipped: 0, failed: 1 }
      }
      return c.json({ channel, recipientId: target.id, ...pushRes, email })
    }

    const vapidPublicKey = c.env.VAPID_PUBLIC_KEY?.trim()
    const vapidPrivateKey = c.env.VAPID_PRIVATE_KEY?.trim()
    const vapidSubject = c.env.VAPID_SUBJECT?.trim()
    const hasWebPush = Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject)
    if (wantPush && !wantEmail && !hasWebPush && !c.env.FCM_SERVICE_ACCOUNT?.trim())
      return c.json({ error: 'Push is not configured on the server.' }, 503)
    const title = text(raw.title, 80)
    if (!title) return bad(c, 'A title is required.')
    const message = text(raw.body, 240)
    const url = typeof raw.url === 'string' ? raw.url.trim().slice(0, 200) : '/me'
    const payload = JSON.stringify({ title, body: message, url })
    let sent = 0
    let failed = 0
    let removed = 0
    let total = 0
    if (wantPush && vapidPublicKey && vapidPrivateKey && vapidSubject) {
      const vapid: Vapid = {
        publicKey: vapidPublicKey,
        privateKey: vapidPrivateKey,
        subject: vapidSubject,
      }
    const rows = await base.db
      .prepare(
        'SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions',
      )
      .all<{
        id: string
        user_id: string
        endpoint: string
        p256dh: string
        auth: string
      }>()
      total = rows.results.length
      for (const row of rows.results) {
        const sub: Subscription = {
        endpoint: row.endpoint,
        keys: { p256dh: row.p256dh, auth: row.auth },
      }
      try {
        const res = await sendPush(sub, payload, vapid)
        await res.body?.cancel()
        if (res.status === 404 || res.status === 410) {
          await base.db
            .prepare('DELETE FROM push_subscriptions WHERE id = ?')
            .bind(row.id)
            .run()
          removed += 1
        } else if (res.ok || res.status === 201) {
          sent += 1
        } else {
          failed += 1
        }
        } catch {
          failed += 1
        }
      }
    }
    const native = wantPush
      ? await nativeToAll(base.db, c.env, { title, body: message, url })
      : { sent: 0, failed: 0, removed: 0, total: 0 }
    let email = { sent: 0, skipped: 0, failed: 0 }
    if (wantEmail) {
      const appUrl = c.env.APP_ORIGIN?.trim() || 'https://web-app.pratikyeokar8b40.workers.dev'
      const recipients = await base.db
        .prepare('SELECT email, email_opt_out FROM members WHERE active = 1')
        .all<{ email: string; email_opt_out: number }>()
      email = await sendBatchEmails(c.env, recipients.results, () => ({
        subject: title,
        text: `${title}\n\n${message}\n\n${appUrl}${url.startsWith('/') ? url : ''}`,
        html: renderEmailTemplate({
          title,
          bodyHtml: `<p>${escapeHtml(message)}</p>`,
          ctaLabel: 'Open IRONHOUSE',
          ctaUrl: `${appUrl}${url.startsWith('/') ? url : ''}`,
        }),
      }))
    }
    return c.json({
      channel,
      sent: sent + native.sent,
      failed: failed + native.failed,
      removed: removed + native.removed,
      total: total + native.total,
      email,
    })
  })

  /* ------------------ Multimodal AI Layer (/api/ai/*) ------------------ */

  const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
  const ALLOWED_AUDIO_MIMES = new Set([
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/wav',
    'audio/aac',
    'audio/m4a',
  ])

  const stripDataUrl = (raw: string): { base64: string; mime?: string } => {
    const match = /^data:([^;]+);base64,(.+)$/s.exec(raw.trim())
    if (match) return { mime: match[1]!.toLowerCase(), base64: match[2]!.trim() }
    return { base64: raw.trim() }
  }

  const aiErrorResponse = (c: Ctx, err: unknown) => {
    if (err instanceof AiUsageLimitError) return c.json({ error: err.message }, 429)
    if (err instanceof AiConfigError) return c.json({ error: err.message }, 503)
    return c.json(
      { error: err instanceof Error ? err.message : 'AI request failed. Please try again.' },
      502,
    )
  }

  app.post('/api/ai/food-lookup', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const query = plainText(body?.query, 80)
    if (query.length < 2) return bad(c, 'Enter a food name between 2 and 80 characters.')

    await ensureFoods(base.db)
    // Zero-cost D1 cache first.
    const existing = await searchD1Foods(base.db, query, 5, base.member.id)
    if (existing.length > 0) {
      const withPortions = await attachPortions(base.db, existing)
      return c.json({ food: withPortions[0], matches: withPortions, cached: true })
    }

    try {
      const usage = await checkAndIncrementAiUsage(base.db, base.member.id)
      const result = await aiLookupFood(c.env, query)
      if (!result.is_food) {
        return c.json({ error: result.reason || 'Please search for a valid food item.' }, 400)
      }
      const saved = await adminAddFood(base.db, {
        name: result.name,
        localName: result.localName,
        brand: result.brand,
        aliases: `${result.aliases}, ${query}`.replace(/^,\s*/, ''),
        category: result.category,
        servingUnit: result.servingUnit,
        servingGrams: result.servingGrams,
        calories: result.calories,
        protein: result.protein,
        carbs: result.carbs,
        fat: result.fat,
        fiber: result.fiber,
      })
      const withPortions = await attachPortions(base.db, [saved])
      return c.json({ food: withPortions[0] ?? saved, matches: withPortions, cached: false, usage })
    } catch (err) {
      return aiErrorResponse(c, err)
    }
  })

  app.post('/api/ai/food-photo', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const rawImage = typeof body?.imageBase64 === 'string' ? body.imageBase64 : ''
    if (!rawImage) return bad(c, 'Attach a food photo to analyze.')
    const parsed = stripDataUrl(rawImage)
    const mimeType = String(body?.mimeType ?? parsed.mime ?? 'image/jpeg').toLowerCase()
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return bad(c, 'Unsupported image format. Use JPEG, PNG, or WebP.')
    }
    if (parsed.base64.length > 2_000_000) {
      return bad(c, 'Photo is too large. Please resize before uploading.')
    }

    try {
      const usage = await checkAndIncrementAiUsage(base.db, base.member.id)
      const result = await aiAnalyzeFoodPhoto(c.env, parsed.base64, mimeType)
      if (!result.is_food) {
        return c.json({ error: result.reason || 'No food detected in this photo.' }, 400)
      }
      return c.json({ items: result.items, usage })
    } catch (err) {
      return aiErrorResponse(c, err)
    }
  })

  const readAudioInput = (
    body: Record<string, unknown> | null,
  ): { error: string } | { audioBase64?: string; mimeType?: string } => {
    const rawAudio = typeof body?.audioBase64 === 'string' ? body.audioBase64 : ''
    if (!rawAudio) return {}
    const parsed = stripDataUrl(rawAudio)
    const mimeType = String(body?.mimeType ?? parsed.mime ?? 'audio/webm').toLowerCase().split(';')[0]
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) return { error: 'Unsupported audio format.' }
    if (parsed.base64.length > 2_000_000) return { error: 'Audio clip is too long. Keep it under 15 seconds.' }
    return { audioBase64: parsed.base64, mimeType }
  }

  app.post('/api/ai/food-voice', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const transcript = plainText(body?.transcript, 300)
    const audio = readAudioInput(body)
    if ('error' in audio) return bad(c, audio.error)
    if (transcript.length < 2 && !audio.audioBase64) {
      return bad(c, 'Speak or type what you ate (e.g. "2 roti, 1 bowl dal").')
    }
    try {
      const usage = await checkAndIncrementAiUsage(base.db, base.member.id)
      const result = await aiParseFoodVoice(c.env, { transcript, ...audio })
      if (!result.is_food) {
        return c.json({ error: result.reason || 'No food items detected.' }, 400)
      }
      return c.json({ items: result.items, usage })
    } catch (err) {
      return aiErrorResponse(c, err)
    }
  })

  app.post('/api/ai/workout-voice', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const transcript = plainText(body?.transcript, 300)
    const audio = readAudioInput(body)
    if ('error' in audio) return bad(c, audio.error)
    if (transcript.length < 2 && !audio.audioBase64) {
      return bad(c, 'Speak or type your set (e.g. "Bench press 60 kg 3 sets of 8").')
    }
    try {
      const usage = await checkAndIncrementAiUsage(base.db, base.member.id)
      const result = await aiParseWorkoutVoice(c.env, { transcript, ...audio })
      if (!result.is_workout) {
        return c.json({ error: result.reason || 'No workout set detected.' }, 400)
      }
      return c.json({
        exerciseQuery: result.exerciseQuery,
        sets: result.sets,
        usage,
      })
    } catch (err) {
      return aiErrorResponse(c, err)
    }
  })

  app.post('/api/ai/machine-photo', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const rawImage = typeof body?.imageBase64 === 'string' ? body.imageBase64 : ''
    if (!rawImage) return bad(c, 'Attach a photo of the gym machine to identify.')
    const parsed = stripDataUrl(rawImage)
    const mimeType = String(body?.mimeType ?? parsed.mime ?? 'image/jpeg').toLowerCase()
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return bad(c, 'Unsupported image format. Use JPEG, PNG, or WebP.')
    }
    if (parsed.base64.length > 2_000_000) {
      return bad(c, 'Photo is too large. Please resize before uploading.')
    }

    try {
      const usage = await checkAndIncrementAiUsage(base.db, base.member.id)
      const result = await aiIdentifyMachine(c.env, parsed.base64, mimeType)
      if (!result.is_gym_equipment) {
        return c.json({ error: result.reason || 'No gym equipment detected in this photo.' }, 400)
      }
      return c.json({
        machineName: result.machineName,
        targetMuscles: result.targetMuscles,
        keywords: result.keywords,
        usage,
      })
    } catch (err) {
      return aiErrorResponse(c, err)
    }
  })

  /* ------------------ Layer 2: Unified Command Agent (/api/agent) ------------------ */

  app.post('/api/agent', async (c) => {
    const base = await activeMember(c)
    if ('error' in base) return base.error
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') {
      return bad(c, 'Send a text command, voice clip, or compressed photo.')
    }

    const text = typeof body.text === 'string' ? body.text : ''
    if (text.length > 1000) {
      return bad(c, 'Text command is too long (max 1,000 characters).')
    }
    const safeText = plainText(text, 1000)
    const tool = plainText(body.tool, 40)
    const meal = plainText(body.meal, 20)
    const daysRaw = Number(body.days)
    const days = Number.isFinite(daysRaw) ? Math.max(1, Math.min(90, Math.round(daysRaw))) : undefined
    const dietPref =
      body.dietPref === 'veg' ||
      body.dietPref === 'egg' ||
      body.dietPref === 'non_veg' ||
      body.dietPref === 'any'
        ? body.dietPref
        : undefined

    let imageBase64: string | undefined
    let imageMimeType: string | undefined
    const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64 : ''
    if (rawImage) {
      const parsed = stripDataUrl(rawImage)
      const mime = String(body.mimeType ?? parsed.mime ?? 'image/jpeg').toLowerCase()
      if (!ALLOWED_IMAGE_MIMES.has(mime)) {
        return bad(c, 'Unsupported image format. Use JPEG, PNG, or WebP.')
      }
      // 200 KB decoded ≈ 275,000 base64 characters.
      if (parsed.base64.length > 275_000) {
        return c.json({ error: 'Photo exceeds 200 KB limit. Please compress before uploading.' }, 413)
      }
      imageBase64 = parsed.base64
      imageMimeType = mime
    }

    const audio = readAudioInput(body)
    if ('error' in audio) return bad(c, audio.error)

    await ensureFoods(base.db)
    try {
      const result = await executeAgentCommand(base.db, c.env, base.member, {
        text: safeText || undefined,
        tool: tool || undefined,
        meal: meal || undefined,
        days,
        dietPref,
        imageBase64,
        imageMimeType,
        audioBase64: audio.audioBase64,
        audioMimeType: audio.mimeType,
      })
      return c.json(result)
    } catch (err) {
      if (err instanceof AgentHttpError) {
        return c.json({ error: err.message }, err.status as 400 | 403 | 429 | 502)
      }
      return aiErrorResponse(c, err)
    }
  })

  app.notFound(async (c) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
      return c.json({ error: 'Endpoint not found.' }, 404)
    }
    const asset = await c.env.ASSETS.fetch(c.req.raw)
    return new Response(asset.body, {
      status: asset.status,
      statusText: asset.statusText,
      headers: new Headers(asset.headers),
    })
  })
  app.onError(() =>
    Response.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } },
    ),
  )
  return app
}
