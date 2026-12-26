/**
 * Layer 2 — Unified "Do-It-For-Me" Command Agent (`POST /api/agent`).
 *
 * Strict Tool Registry (no raw SQL ever):
 *   Member tools (JWT authenticated + active membership):
 *     - log_food_items
 *     - log_workout_sets
 *     - identify_machine
 *     - fill_remaining_macros
 *   Admin tools (strictly `role === 'admin'`, otherwise 403):
 *     - query_expiring_members
 *     - draft_broadcast
 *     - sponsor_report
 *
 * Every mutating tool returns a human-in-the-loop preview payload
 * (`requiresConfirmation: true`) so the user always confirms before saving/sending.
 */
import type { Env } from './auth'
import {
  aiAnalyzeFoodPhoto,
  aiIdentifyMachine,
  aiParseFoodVoice,
  aiParseWorkoutVoice,
  callGeminiJson,
  checkAndIncrementAiUsage,
  sanityCheckMacros,
  type AiFoodItem,
  type AiUsageLimitError,
} from './ai'
import { listAtRiskMembers, type AtRiskMember } from './autopilot'
import type { MemberRow } from './db'
import { getTargets, today } from './diet'

export const AGENT_MEMBER_LIMIT = 20
export const AGENT_ADMIN_LIMIT = 50

export const MEMBER_TOOLS = [
  'log_food_items',
  'log_workout_sets',
  'identify_machine',
  'fill_remaining_macros',
] as const

export const ADMIN_TOOLS = [
  'query_expiring_members',
  'draft_broadcast',
  'sponsor_report',
] as const

export type MemberTool = (typeof MEMBER_TOOLS)[number]
export type AdminTool = (typeof ADMIN_TOOLS)[number]
export type AgentTool = MemberTool | AdminTool

const ALL_TOOLS = new Set<string>([...MEMBER_TOOLS, ...ADMIN_TOOLS])
const ADMIN_TOOL_SET = new Set<string>(ADMIN_TOOLS)

const clean = (value: unknown, max: number) =>
  typeof value === 'string'
    ? value
        .replace(/<\/?[a-z][^>]*>/gi, ' ')
        .replace(/[<>]/g, '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : ''

const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

export type AgentInput = {
  text?: string
  tool?: string
  imageBase64?: string
  imageMimeType?: string
  audioBase64?: string
  audioMimeType?: string
  meal?: string
  dietPref?: 'veg' | 'egg' | 'non_veg' | 'any'
  days?: number
}

export type AgentMatchedFoodItem = AiFoodItem & {
  foodId: string | null
  matchedFromD1: boolean
}

export type MacroCombo = {
  title: string
  calories: number
  protein: number
  items: Array<{
    foodId: string
    name: string
    grams: number
    calories: number
    protein: number
  }>
}

export type AgentResponse =
  | {
      tool: 'log_food_items'
      requiresConfirmation: true
      isFood: true
      meal: string
      items: AgentMatchedFoodItem[]
      usage?: { used: number; remaining: number; limit: number }
    }
  | {
      tool: 'log_workout_sets'
      requiresConfirmation: true
      isWorkout: true
      exerciseQuery: string
      sets: Array<{ weightKg: number; reps: number; setType: 'warmup' | 'working' | 'drop' | 'failure' }>
      overloadSuggestion: string
      usage?: { used: number; remaining: number; limit: number }
    }
  | {
      tool: 'identify_machine'
      requiresConfirmation: false
      machineName: string
      targetMuscles: string[]
      keywords: string[]
      usage?: { used: number; remaining: number; limit: number }
    }
  | {
      tool: 'fill_remaining_macros'
      requiresConfirmation: true
      remaining: { calories: number; protein: number }
      dietPref: 'veg' | 'egg' | 'non_veg' | 'any'
      combos: MacroCombo[]
      usage?: { used: number; remaining: number; limit: number }
    }
  | {
      tool: 'query_expiring_members'
      requiresConfirmation: false
      days: number
      members: AtRiskMember[]
      usage?: { used: number; remaining: number; limit: number }
    }
  | {
      tool: 'draft_broadcast'
      requiresConfirmation: true
      draft: { title: string; body: string; url: string; audience: 'all' | 'members' | 'admins' }
      usage?: { used: number; remaining: number; limit: number }
    }
  | {
      tool: 'sponsor_report'
      requiresConfirmation: false
      summary: {
        totalImpressions: number
        totalClicks: number
        totalCouponClaims: number
        ctrPct: number
        sponsors: Array<{ name: string; impressions: number; clicks: number; couponClaims: number; ctrPct: number }>
      }
      usage?: { used: number; remaining: number; limit: number }
    }

const ROUTER_SCHEMA = {
  type: 'OBJECT',
  properties: {
    tool: { type: 'STRING' },
    days: { type: 'NUMBER' },
    broadcast_title: { type: 'STRING' },
    broadcast_body: { type: 'STRING' },
    broadcast_audience: { type: 'STRING' },
    meal: { type: 'STRING' },
  },
  required: ['tool'],
}

const NON_VEG_RE =
  /\b(chicken|mutton|lamb|beef|pork|fish|salmon|tuna|prawn|shrimp|egg|anda|keema|bacon|ham|meat|turkey|sausage|seafood)\b/i

/**
 * Matches parsed AI food items against D1 `foods` first so macros remain grounded
 * in IRONHOUSE's curated Indian/global nutrition catalog.
 */
async function matchFoodItemsInD1(
  db: D1Database,
  items: AiFoodItem[],
): Promise<AgentMatchedFoodItem[]> {
  const out: AgentMatchedFoodItem[] = []
  for (const item of items) {
    const safeName = clean(item.name, 60)
    if (!safeName) continue
    const row = await db
      .prepare(
        `SELECT id, name, calories, protein_g, carbs_g, fat_g, fiber_g
         FROM foods
         WHERE lower(name) LIKE ? OR lower(aliases) LIKE ?
         ORDER BY CASE WHEN lower(name) = ? THEN 0 ELSE 1 END, length(name) ASC
         LIMIT 1`,
      )
      .bind(`%${safeName.toLowerCase()}%`, `%${safeName.toLowerCase()}%`, safeName.toLowerCase())
      .first<{
        id: string
        name: string
        calories: number
        protein_g: number
        carbs_g: number
        fat_g: number
        fiber_g: number
      }>()
      .catch(() => null)

    if (row) {
      const factor = item.grams / 100
      out.push({
        name: row.name,
        grams: item.grams,
        calories: Math.round(row.calories * factor),
        protein: Math.round(row.protein_g * factor * 10) / 10,
        carbs: Math.round(row.carbs_g * factor * 10) / 10,
        fat: Math.round(row.fat_g * factor * 10) / 10,
        fiber: Math.round(row.fiber_g * factor * 10) / 10,
        foodId: row.id,
        matchedFromD1: true,
      })
    } else {
      // Sanity-check per-100g equivalent before returning an unverified item.
      const scale = item.grams > 0 ? 100 / item.grams : 1
      const check = sanityCheckMacros({
        calories: item.calories * scale,
        protein: item.protein * scale,
        carbs: item.carbs * scale,
        fat: item.fat * scale,
        fiber: item.fiber * scale,
      })
      if (check.ok) {
        out.push({ ...item, name: safeName, foodId: null, matchedFromD1: false })
      }
    }
  }
  return out
}

/**
 * Generates up to 3 realistic Indian meal combos from D1 `foods` to help close
 * the member's remaining daily calories & protein (respects veg/non_veg).
 */
async function buildMacroCombos(
  db: D1Database,
  memberId: string,
  dietPref: 'veg' | 'egg' | 'non_veg' | 'any',
): Promise<{ remaining: { calories: number; protein: number }; combos: MacroCombo[] }> {
  const day = today()
  const targets = await getTargets(db, memberId)
  const logged = await db
    .prepare(
      `SELECT COALESCE(SUM(calories), 0) AS cal, COALESCE(SUM(protein_g), 0) AS pro
       FROM diet_logs WHERE member_id = ? AND day = ?`,
    )
    .bind(memberId, day)
    .first<{ cal: number; pro: number }>()

  const remCal = Math.max(0, Math.round(targets.calories - Number(logged?.cal ?? 0)))
  const remPro = Math.max(0, Math.round(targets.protein - Number(logged?.pro ?? 0)))

  const candidates = await db
    .prepare(
      `SELECT id, name, category, serving_grams, calories, protein_g
       FROM foods
       WHERE protein_g >= 8 AND calories > 0 AND calories <= 480
       ORDER BY (protein_g / CASE WHEN calories > 0 THEN calories ELSE 1 END) DESC
       LIMIT 60`,
    )
    .all<{
      id: string
      name: string
      category: string
      serving_grams: number
      calories: number
      protein_g: number
    }>()

  const isEggOnly = (name: string) => /\b(egg|anda|omelette|omelet)\b/i.test(name)
  const filtered = candidates.results.filter((f) => {
    const nonVeg = NON_VEG_RE.test(f.name)
    if (dietPref === 'veg') return !nonVeg
    if (dietPref === 'egg') return !nonVeg || isEggOnly(f.name)
    if (dietPref === 'non_veg') return nonVeg
    return true
  })

  const pool = filtered.length >= 3 ? filtered : candidates.results
  const combos: MacroCombo[] = []
  const targetPro = Math.max(20, Math.min(remPro || 30, 50))

  for (let i = 0; i < Math.min(3, pool.length); i += 1) {
    const primary = pool[i]!
    const grams = Math.max(
      50,
      Math.min(300, Math.round((targetPro / Math.max(primary.protein_g, 1)) * 100 / 10) * 10),
    )
    const cal = Math.round((primary.calories * grams) / 100)
    const pro = Math.round(((primary.protein_g * grams) / 100) * 10) / 10
    combos.push({
      title: `Combo ${i + 1}: ${primary.name}`,
      calories: cal,
      protein: pro,
      items: [
        {
          foodId: primary.id,
          name: primary.name,
          grams,
          calories: cal,
          protein: pro,
        },
      ],
    })
  }

  return { remaining: { calories: remCal, protein: remPro }, combos }
}

/**
 * Aggregates sponsor banner impressions & clicks from D1 into a shareable summary.
 */
async function buildSponsorReport(db: D1Database) {
  const rows = await db
    .prepare(
      `SELECT sponsor_name,
              SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END) AS impressions,
              SUM(CASE WHEN event_type = 'click' THEN 1 ELSE 0 END) AS clicks,
              SUM(CASE WHEN event_type = 'coupon_claim' THEN 1 ELSE 0 END) AS coupon_claims
       FROM sponsor_events
       GROUP BY sponsor_name
       ORDER BY impressions DESC, clicks DESC
       LIMIT 25`,
    )
    .all<{ sponsor_name: string; impressions: number; clicks: number; coupon_claims: number }>()
    .catch(() => ({ results: [] as Array<{ sponsor_name: string; impressions: number; clicks: number; coupon_claims: number }> }))

  let totalImpressions = 0
  let totalClicks = 0
  let totalCouponClaims = 0
  const sponsors = rows.results.map((r) => {
    const impressions = Number(r.impressions ?? 0)
    const clicks = Number(r.clicks ?? 0)
    const couponClaims = Number(r.coupon_claims ?? 0)
    totalImpressions += impressions
    totalClicks += clicks
    totalCouponClaims += couponClaims
    const ctrPct = impressions > 0 ? Math.round((clicks / impressions) * 1000) / 10 : 0
    return { name: r.sponsor_name, impressions, clicks, couponClaims, ctrPct }
  })

  return {
    totalImpressions,
    totalClicks,
    totalCouponClaims,
    ctrPct: totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 1000) / 10 : 0,
    sponsors,
  }
}

export class AgentHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
    this.name = 'AgentHttpError'
  }
}

function overloadTip(
  sets: Array<{ weightKg: number; reps: number; setType: string }>,
): string {
  const working = sets.filter((s) => s.setType !== 'warmup')
  const top = (working.length ? working : sets).sort((a, b) => b.weightKg - a.weightKg)[0]
  if (!top) return 'Keep clean form and add 1 rep next session.'
  if (top.weightKg === 0) return `Next session: aim for ${top.reps + 2} clean reps.`
  if (top.reps >= 10) return `Next session: bump to ${top.weightKg + 2.5} kg × ${Math.max(6, top.reps - 2)} reps.`
  return `Next session: keep ${top.weightKg} kg and aim for ${top.reps + 1} reps.`
}

/**
 * Main entrypoint for `POST /api/agent`.
 * Enforces RBAC, daily usage caps, strict tool registry, and non-food / non-equipment checks.
 */
export async function executeAgentCommand(
  db: D1Database,
  env: Env,
  member: MemberRow,
  input: AgentInput,
): Promise<AgentResponse> {
  const text = clean(input.text, 400)
  const requestedTool = clean(input.tool, 40)
  const hasImage = Boolean(input.imageBase64)
  const hasAudio = Boolean(input.audioBase64)

  // Strict RBAC check BEFORE consuming AI quota if caller explicitly requests an admin tool.
  if (requestedTool && ADMIN_TOOL_SET.has(requestedTool) && member.role !== 'admin') {
    throw new AgentHttpError(403, 'Admin access required for this agent tool.')
  }

  if (requestedTool && !ALL_TOOLS.has(requestedTool)) {
    throw new AgentHttpError(400, `Unknown agent tool: ${requestedTool}`)
  }

  const dailyLimit = member.role === 'admin' ? AGENT_ADMIN_LIMIT : AGENT_MEMBER_LIMIT
  const usage = await checkAndIncrementAiUsage(db, member.id, dailyLimit)

  let tool: AgentTool | null = requestedTool && ALL_TOOLS.has(requestedTool)
    ? (requestedTool as AgentTool)
    : null
  let routedDays = clampInt(input.days, 1, 90, 3)
  let routedMeal = clean(input.meal, 20) || 'lunch'
  let broadcastTitle = ''
  let broadcastBody = ''
  let broadcastAudience: 'all' | 'members' | 'admins' = 'members'

  if (!tool) {
    if (hasImage && !text) {
      tool = 'log_food_items'
    } else if (!text && !hasAudio && !hasImage) {
      throw new AgentHttpError(400, 'Type a command, speak, or attach a photo.')
    } else {
      const available =
        member.role === 'admin'
          ? [...MEMBER_TOOLS, ...ADMIN_TOOLS]
          : [...MEMBER_TOOLS]
      const route = await callGeminiJson<Record<string, unknown>>(
        env,
        [{ text: text || 'Route this voice/image gym request to the best tool.' }],
        ROUTER_SCHEMA,
        [
          `You are the IRONHOUSE gym command router. Choose exactly ONE tool from: ${available.join(', ')}.`,
          'Pick log_food_items for meals/food/calories/roti/dal/protein shakes.',
          'Pick log_workout_sets for exercises/sets/reps/kg/lbs (e.g. "bench press 60kg 3x10").',
          'Pick identify_machine for asking what a gym machine/equipment is.',
          'Pick fill_remaining_macros for asking what to eat to hit remaining calories/protein.',
          member.role === 'admin'
            ? 'Pick query_expiring_members for listing expiring/renewal memberships; draft_broadcast for drafting notifications/promos; sponsor_report for sponsor stats.'
            : 'Never pick admin tools.',
        ].join(' '),
      )
      const picked = clean(route.tool, 40)
      if (!ALL_TOOLS.has(picked)) {
        throw new AgentHttpError(400, 'Could not match your request to a supported tool.')
      }
      if (ADMIN_TOOL_SET.has(picked) && member.role !== 'admin') {
        throw new AgentHttpError(403, 'Admin access required for this agent tool.')
      }
      tool = picked as AgentTool
      routedDays = clampInt(route.days, 1, 90, routedDays)
      routedMeal = clean(route.meal, 20) || routedMeal
      broadcastTitle = clean(route.broadcast_title, 80)
      broadcastBody = clean(route.broadcast_body, 200)
      const aud = clean(route.broadcast_audience, 16)
      if (aud === 'all' || aud === 'admins' || aud === 'members') broadcastAudience = aud
    }
  }

  // Final defense-in-depth RBAC check.
  if (ADMIN_TOOL_SET.has(tool) && member.role !== 'admin') {
    throw new AgentHttpError(403, 'Admin access required for this agent tool.')
  }

  switch (tool) {
    case 'log_food_items': {
      const result = hasImage
        ? await aiAnalyzeFoodPhoto(env, input.imageBase64!, input.imageMimeType || 'image/jpeg')
        : await aiParseFoodVoice(env, {
            transcript: text,
            audioBase64: input.audioBase64,
            mimeType: input.audioMimeType,
          })
      if (!result.is_food) {
        throw new AgentHttpError(400, result.reason || 'Invalid food item.')
      }
      const matched = await matchFoodItemsInD1(db, result.items)
      return {
        tool: 'log_food_items',
        requiresConfirmation: true,
        isFood: true,
        meal: ['breakfast', 'lunch', 'pre_post', 'dinner'].includes(routedMeal)
          ? routedMeal
          : 'lunch',
        items: matched.length ? matched : result.items.map((i) => ({ ...i, foodId: null, matchedFromD1: false })),
        usage,
      }
    }

    case 'log_workout_sets': {
      const result = await aiParseWorkoutVoice(env, {
        transcript: text,
        audioBase64: input.audioBase64,
        mimeType: input.audioMimeType,
      })
      if (!result.is_workout) {
        throw new AgentHttpError(400, result.reason || 'No workout sets detected.')
      }
      return {
        tool: 'log_workout_sets',
        requiresConfirmation: true,
        isWorkout: true,
        exerciseQuery: result.exerciseQuery,
        sets: result.sets,
        overloadSuggestion: overloadTip(result.sets),
        usage,
      }
    }

    case 'identify_machine': {
      if (!hasImage) {
        throw new AgentHttpError(400, 'Attach a photo of the gym machine to identify.')
      }
      const result = await aiIdentifyMachine(
        env,
        input.imageBase64!,
        input.imageMimeType || 'image/jpeg',
      )
      if (!result.is_gym_equipment) {
        throw new AgentHttpError(400, result.reason || 'No gym equipment detected.')
      }
      return {
        tool: 'identify_machine',
        requiresConfirmation: false,
        machineName: result.machineName,
        targetMuscles: result.targetMuscles,
        keywords: result.keywords,
        usage,
      }
    }

    case 'fill_remaining_macros': {
      const pref =
        input.dietPref === 'veg' || input.dietPref === 'egg' || input.dietPref === 'non_veg'
          ? input.dietPref
          : member.diet_pref === 'veg' || member.diet_pref === 'egg' || member.diet_pref === 'non_veg'
            ? member.diet_pref
            : 'any'
      const { remaining, combos } = await buildMacroCombos(db, member.id, pref)
      return {
        tool: 'fill_remaining_macros',
        requiresConfirmation: true,
        remaining,
        dietPref: pref,
        combos,
        usage,
      }
    }

    case 'query_expiring_members': {
      const { expiring } = await listAtRiskMembers(db, Date.now(), routedDays)
      return {
        tool: 'query_expiring_members',
        requiresConfirmation: false,
        days: routedDays,
        members: expiring,
        usage,
      }
    }

    case 'draft_broadcast': {
      if (!broadcastTitle || !broadcastBody) {
        const draft = await callGeminiJson<{ title?: string; body?: string; url?: string }>(
          env,
          [{ text: text || 'Draft a friendly gym notification encouraging members to train today.' }],
          {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              body: { type: 'STRING' },
              url: { type: 'STRING' },
            },
            required: ['title', 'body'],
          },
          'Draft a concise, high-energy IRONHOUSE push notification (title max 50 chars, body max 140 chars). Return JSON only.',
        )
        broadcastTitle = clean(draft.title, 80) || 'IRONHOUSE Update'
        broadcastBody = clean(draft.body, 200) || 'See you on the floor today.'
      }
      return {
        tool: 'draft_broadcast',
        requiresConfirmation: true,
        draft: {
          title: broadcastTitle,
          body: broadcastBody,
          url: '/',
          audience: broadcastAudience,
        },
        usage,
      }
    }

    case 'sponsor_report': {
      const summary = await buildSponsorReport(db)
      return {
        tool: 'sponsor_report',
        requiresConfirmation: false,
        summary,
        usage,
      }
    }
  }
}

export type { AiUsageLimitError }
