import type { Env } from './auth'
import { today } from './diet'

export const AI_DAILY_LIMIT = 20
const GEMINI_MODEL = 'gemini-3.5-flash-lite'
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

const cleanStr = (value: unknown, max: number) =>
  typeof value === 'string'
    ? value
        .replace(/<\/?[a-z][^>]*>/gi, ' ')
        .replace(/[<>]/g, '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : ''

const clampNum = (value: unknown, min: number, max: number) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return min
  return Math.max(min, Math.min(max, Math.round(n * 10) / 10))
}

export class AiConfigError extends Error {
  constructor(message = 'AI features are not configured yet (missing GEMINI_API_KEY).') {
    super(message)
    this.name = 'AiConfigError'
  }
}

export class AiUsageLimitError extends Error {
  constructor(public limit: number) {
    super(`Daily AI limit reached (${limit}/day). Try again tomorrow or log manually.`)
    this.name = 'AiUsageLimitError'
  }
}

/**
 * Atomic per-member daily usage cap stored in D1 (`ai_usage`).
 * Prevents API abuse and keeps running costs predictable.
 */
export async function checkAndIncrementAiUsage(
  db: D1Database,
  memberId: string,
  limit = AI_DAILY_LIMIT,
): Promise<{ used: number; remaining: number; limit: number }> {
  const day = today()
  const now = Date.now()
  await db
    .prepare(
      `INSERT INTO ai_usage (member_id, day, count, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(member_id, day) DO UPDATE SET
         count = count + 1,
         updated_at = excluded.updated_at`,
    )
    .bind(memberId, day, now)
    .run()

  const row = await db
    .prepare('SELECT count FROM ai_usage WHERE member_id = ? AND day = ?')
    .bind(memberId, day)
    .first<{ count: number }>()

  const used = Number(row?.count ?? 1)
  if (used > limit) {
    throw new AiUsageLimitError(limit)
  }
  return { used, remaining: Math.max(0, limit - used), limit }
}

export type MacroCheck = {
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

/**
 * Rejects impossible or hallucinated per-100g macros before saving to D1.
 */
export function sanityCheckMacros(m: MacroCheck): { ok: true; value: MacroCheck } | { ok: false; reason: string } {
  const protein = clampNum(m.protein, 0, 100)
  const carbs = clampNum(m.carbs, 0, 100)
  const fat = clampNum(m.fat, 0, 100)
  const fiber = clampNum(m.fiber, 0, Math.max(0, carbs + 5))
  const calories = clampNum(m.calories, 0, 950)

  if (protein + carbs + fat > 108) {
    return { ok: false, reason: 'Macros exceed 100 g per 100 g serving.' }
  }
  const atwater = 4 * protein + 4 * carbs + 9 * fat
  // Allow reasonable tolerance for fiber/alcohol/rounding, reject wild mismatches.
  if (atwater > 20 && Math.abs(calories - atwater) > Math.max(85, atwater * 0.45)) {
    return { ok: false, reason: 'Calories do not align with protein, carbs, and fat.' }
  }
  return {
    ok: true,
    value: {
      calories: Math.round(calories),
      protein,
      carbs,
      fat,
      fiber,
    },
  }
}

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }

export async function callGeminiJson<T>(
  env: Env,
  parts: GeminiPart[],
  responseSchema: Record<string, unknown>,
  systemInstruction: string,
): Promise<T> {
  const apiKey = env.GEMINI_API_KEY?.trim()
  if (!apiKey) throw new AiConfigError()

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 18_000)
  let response: Response
  try {
    response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
    })
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error('AI request timed out. Please try again.')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error?: { status?: string; message?: string }
    } | null
    const detail = errBody?.error?.status ? ` (${errBody.error.status})` : ` (${response.status})`
    const msg =
      response.status === 429
        ? 'AI service is busy right now. Please wait a moment and try again.'
        : `AI service could not process that request${detail}.`
    throw new Error(msg)
  }

  const payload = (await response.json().catch(() => null)) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> }
    }>
  } | null

  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text
  if (!rawText) {
    throw new Error('AI returned an empty response. Please try again.')
  }
  return JSON.parse(rawText) as T
}

/* ------------------ 1. Auto Food Lookup + Guardrail ------------------ */

export type AiFoodLookupResult =
  | { is_food: false; reason: string }
  | {
      is_food: true
      name: string
      localName: string
      brand: string
      category: string
      aliases: string
      servingUnit: string
      servingGrams: number
      calories: number
      protein: number
      carbs: number
      fat: number
      fiber: number
    }

const FOOD_LOOKUP_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_food: { type: 'BOOLEAN' },
    reason: { type: 'STRING' },
    name: { type: 'STRING' },
    localName: { type: 'STRING' },
    brand: { type: 'STRING' },
    category: { type: 'STRING' },
    aliases: { type: 'STRING' },
    servingUnit: { type: 'STRING' },
    servingGrams: { type: 'NUMBER' },
    calories: { type: 'NUMBER' },
    protein: { type: 'NUMBER' },
    carbs: { type: 'NUMBER' },
    fat: { type: 'NUMBER' },
    fiber: { type: 'NUMBER' },
  },
  required: ['is_food'],
}

export type AiDiscoverFoodResult =
  | { kind: 'not_food'; reason: string }
  | { kind: 'unfound'; reason: string }
  | {
      kind: 'found'
      name: string
      localName: string
      brand: string
      category: string
      aliases: string
      servingUnit: string
      servingGrams: number
      calories: number
      protein: number
      carbs: number
      fat: number
      fiber: number
    }

const DISCOVER_FOOD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_food: { type: 'BOOLEAN' },
    found_nutrition: { type: 'BOOLEAN' },
    reason: { type: 'STRING' },
    name: { type: 'STRING' },
    localName: { type: 'STRING' },
    brand: { type: 'STRING' },
    category: { type: 'STRING' },
    aliases: { type: 'STRING' },
    servingUnit: { type: 'STRING' },
    servingGrams: { type: 'NUMBER' },
    calories: { type: 'NUMBER' },
    protein: { type: 'NUMBER' },
    carbs: { type: 'NUMBER' },
    fat: { type: 'NUMBER' },
    fiber: { type: 'NUMBER' },
  },
  required: ['is_food'],
}

/**
 * Verifies whether `query` is a real edible food (English/Hindi/Marathi/Hinglish)
 * and looks up verified per-100g nutrition. Distinguishes non-food (reject 400)
 * from real foods with missing/unverified web nutrition (queue for admin).
 */
export async function aiDiscoverFood(env: Env, query: string): Promise<AiDiscoverFoodResult> {
  const safeQuery = cleanStr(query, 80)
  const raw = await callGeminiJson<Record<string, unknown>>(
    env,
    [{ text: `Verify if "${safeQuery}" is a real food/dish/drink/supplement and return nutrition PER 100g.` }],
    DISCOVER_FOOD_SCHEMA,
    [
      'You are a nutrition database curator for Indian and global foods (English, Hindi, Marathi, Hinglish).',
      '1) Decide if the query is an actual edible food, dish, drink, or supplement. If NOT food (gibberish, object, spam, person), set is_food=false.',
      '2) If IS food but you cannot provide reliable verified nutrition data, set is_food=true and found_nutrition=false.',
      '3) If IS food AND you have reliable nutrition values, set is_food=true, found_nutrition=true, and fill per-100g values (calories > 0).',
    ].join(' '),
  )

  if (raw.is_food !== true) {
    return {
      kind: 'not_food',
      reason: cleanStr(raw.reason, 120) || "This doesn't look like a food item. Please check the spelling.",
    }
  }

  if (raw.found_nutrition === false) {
    return {
      kind: 'unfound',
      reason: cleanStr(raw.reason, 120) || 'Verified nutrition details not found.',
    }
  }

  const check = sanityCheckMacros({
    calories: Number(raw.calories ?? 0),
    protein: Number(raw.protein ?? 0),
    carbs: Number(raw.carbs ?? 0),
    fat: Number(raw.fat ?? 0),
    fiber: Number(raw.fiber ?? 0),
  })
  if (!check.ok || check.value.calories <= 0) {
    return {
      kind: 'unfound',
      reason: check.ok ? 'Missing calorie data.' : check.reason,
    }
  }

  return {
    kind: 'found',
    name: cleanStr(raw.name, 100) || safeQuery,
    localName: cleanStr(raw.localName, 100),
    brand: cleanStr(raw.brand, 60),
    category: cleanStr(raw.category, 50) || 'Indian Dishes',
    aliases: cleanStr(raw.aliases, 200),
    servingUnit: cleanStr(raw.servingUnit, 24) || 'serving',
    servingGrams: clampNum(raw.servingGrams, 5, 1000) || 100,
    ...check.value,
  }
}

export async function aiLookupFood(env: Env, query: string): Promise<AiFoodLookupResult> {
  const safeQuery = cleanStr(query, 80)
  const raw = await callGeminiJson<Record<string, unknown>>(
    env,
    [{ text: `Nutrition per 100g for: "${safeQuery}"` }],
    FOOD_LOOKUP_SCHEMA,
    [
      'You are a nutrition database curator focused on Indian and global foods.',
      'First decide if the query is an actual edible food, dish, drink, or supplement.',
      'If it is NOT food (e.g. phone, car, electronics, person, gibberish, profanity), set is_food=false and explain briefly in reason.',
      'If it IS food, set is_food=true and return realistic nutrition values PER 100 GRAMS (or 100 ml for liquids).',
      'Include common Hindi/Marathi/Hinglish aliases if applicable.',
    ].join(' '),
  )

  if (raw.is_food !== true) {
    return {
      is_food: false,
      reason: cleanStr(raw.reason, 120) || 'Please search for a valid food item.',
    }
  }

  const check = sanityCheckMacros({
    calories: Number(raw.calories ?? 0),
    protein: Number(raw.protein ?? 0),
    carbs: Number(raw.carbs ?? 0),
    fat: Number(raw.fat ?? 0),
    fiber: Number(raw.fiber ?? 0),
  })
  if (!check.ok) {
    return { is_food: false, reason: check.reason }
  }

  return {
    is_food: true,
    name: cleanStr(raw.name, 100) || safeQuery,
    localName: cleanStr(raw.localName, 100),
    brand: cleanStr(raw.brand, 60),
    category: cleanStr(raw.category, 50) || 'Indian Dishes',
    aliases: cleanStr(raw.aliases, 200),
    servingUnit: cleanStr(raw.servingUnit, 24) || 'serving',
    servingGrams: clampNum(raw.servingGrams, 5, 1000) || 100,
    ...check.value,
  }
}

/* ------------------ 2. Food Photo Logging ------------------ */

export type AiFoodItem = {
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

export type AiFoodPhotoResult =
  | { is_food: false; reason: string }
  | { is_food: true; items: AiFoodItem[] }

const FOOD_ITEMS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_food: { type: 'BOOLEAN' },
    reason: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          grams: { type: 'NUMBER' },
          calories: { type: 'NUMBER' },
          protein: { type: 'NUMBER' },
          carbs: { type: 'NUMBER' },
          fat: { type: 'NUMBER' },
          fiber: { type: 'NUMBER' },
        },
        required: ['name', 'grams', 'calories', 'protein', 'carbs', 'fat', 'fiber'],
      },
    },
  },
  required: ['is_food'],
}

export async function aiAnalyzeFoodPhoto(
  env: Env,
  base64Data: string,
  mimeType: string,
): Promise<AiFoodPhotoResult> {
  const raw = await callGeminiJson<Record<string, unknown>>(
    env,
    [
      { inlineData: { mimeType, data: base64Data } },
      { text: 'Identify every visible food item, estimate portion grams, and return total macros for that portion.' },
    ],
    FOOD_ITEMS_SCHEMA,
    [
      'You are an Indian and global meal nutrition estimator.',
      'If the image does NOT clearly show edible food or drink, set is_food=false with a short reason.',
      'If it shows food, set is_food=true and list each distinct item (e.g., Roti, Dal tadka, Paneer bhurji, Steamed rice).',
      'Return estimated portion weight in grams and total calories/protein/carbs/fat/fiber for that estimated portion.',
    ].join(' '),
  )

  if (raw.is_food !== true) {
    return {
      is_food: false,
      reason: cleanStr(raw.reason, 120) || 'No food detected in this photo. Try a clearer shot of your meal.',
    }
  }

  const list = Array.isArray(raw.items) ? raw.items : []
  const items: AiFoodItem[] = []
  for (const entry of list.slice(0, 12)) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    const name = cleanStr(rec.name, 80)
    if (!name) continue
    const grams = clampNum(rec.grams, 5, 2000) || 100
    items.push({
      name,
      grams,
      calories: Math.round(clampNum(rec.calories, 0, 3000)),
      protein: clampNum(rec.protein, 0, 250),
      carbs: clampNum(rec.carbs, 0, 400),
      fat: clampNum(rec.fat, 0, 200),
      fiber: clampNum(rec.fiber, 0, 80),
    })
  }

  if (!items.length) {
    return { is_food: false, reason: 'Could not identify food items in this photo.' }
  }
  return { is_food: true, items }
}

/* ------------------ 3. Voice Food Logging ------------------ */

export async function aiParseFoodVoice(
  env: Env,
  input: { transcript?: string; audioBase64?: string; mimeType?: string },
): Promise<AiFoodPhotoResult> {
  const parts: GeminiPart[] = []
  if (input.audioBase64 && input.mimeType) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: input.audioBase64 } })
    parts.push({ text: 'Transcribe this meal log (English, Hindi, Marathi, or Hinglish) and extract each food item with estimated grams and macros.' })
  } else {
    parts.push({ text: `Parse this meal log into structured foods, estimated grams, and total macros: "${cleanStr(input.transcript, 300)}"` })
  }

  const raw = await callGeminiJson<Record<string, unknown>>(
    env,
    parts,
    FOOD_ITEMS_SCHEMA,
    [
      'You parse spoken or typed meal logs in English, Hindi, Marathi, and Hinglish (e.g. "2 roti, 1 katori dal, 150g paneer").',
      'If the input is NOT about food or meals, set is_food=false with a short reason.',
      'Otherwise set is_food=true and return each item with realistic estimated grams and total macros for the stated quantity.',
    ].join(' '),
  )

  if (raw.is_food !== true) {
    return {
      is_food: false,
      reason: cleanStr(raw.reason, 120) || 'No food items detected. Try saying something like "2 eggs and 1 toast".',
    }
  }

  const list = Array.isArray(raw.items) ? raw.items : []
  const items: AiFoodItem[] = []
  for (const entry of list.slice(0, 12)) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    const name = cleanStr(rec.name, 80)
    if (!name) continue
    items.push({
      name,
      grams: clampNum(rec.grams, 5, 2000) || 100,
      calories: Math.round(clampNum(rec.calories, 0, 3000)),
      protein: clampNum(rec.protein, 0, 250),
      carbs: clampNum(rec.carbs, 0, 400),
      fat: clampNum(rec.fat, 0, 200),
      fiber: clampNum(rec.fiber, 0, 80),
    })
  }

  if (!items.length) {
    return { is_food: false, reason: 'Could not extract any food items. Please try again.' }
  }
  return { is_food: true, items }
}

/* ------------------ 4. Voice Workout Logging ------------------ */

export type AiWorkoutVoiceResult =
  | { is_workout: false; reason: string }
  | {
      is_workout: true
      exerciseQuery: string
      sets: Array<{ weightKg: number; reps: number; setType: 'warmup' | 'working' | 'drop' | 'failure' }>
    }

const WORKOUT_VOICE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_workout: { type: 'BOOLEAN' },
    reason: { type: 'STRING' },
    exerciseQuery: { type: 'STRING' },
    sets: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          weightKg: { type: 'NUMBER' },
          reps: { type: 'NUMBER' },
          setType: { type: 'STRING' },
        },
        required: ['weightKg', 'reps'],
      },
    },
  },
  required: ['is_workout'],
}

export async function aiParseWorkoutVoice(
  env: Env,
  input: { transcript?: string; audioBase64?: string; mimeType?: string },
): Promise<AiWorkoutVoiceResult> {
  const parts: GeminiPart[] = []
  if (input.audioBase64 && input.mimeType) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: input.audioBase64 } })
    parts.push({ text: 'Transcribe this workout log (English, Hindi, Marathi, or Hinglish) and extract the exercise name and sets.' })
  } else {
    parts.push({ text: `Parse this workout log: "${cleanStr(input.transcript, 300)}"` })
  }

  const raw = await callGeminiJson<Record<string, unknown>>(
    env,
    parts,
    WORKOUT_VOICE_SCHEMA,
    [
      'You parse gym workout logs spoken in English, Hindi, Marathi, or Hinglish.',
      'Example: "Incline dumbbell press 25 kg 3 sets of 10" -> exerciseQuery="incline dumbbell press", 3 set entries with weightKg=25, reps=10.',
      'If the user says lbs/pounds, convert to kg (1 lb = 0.4536 kg, rounded to 0.5).',
      'If the input is NOT a gym exercise/set log, set is_workout=false with a short reason.',
      'setType must be one of: warmup, working, drop, failure (default working).',
    ].join(' '),
  )

  if (raw.is_workout !== true) {
    return {
      is_workout: false,
      reason: cleanStr(raw.reason, 120) || 'No workout set detected. Try saying "Bench press 60 kg 3 sets of 8".',
    }
  }

  const exerciseQuery = cleanStr(raw.exerciseQuery, 80)
  const list = Array.isArray(raw.sets) ? raw.sets : []
  const validTypes = new Set(['warmup', 'working', 'drop', 'failure'])
  const sets: Array<{ weightKg: number; reps: number; setType: 'warmup' | 'working' | 'drop' | 'failure' }> = []
  for (const entry of list.slice(0, 12)) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    const reps = Math.round(clampNum(rec.reps, 1, 200))
    const weightKg = clampNum(rec.weightKg, 0, 600)
    const rawType = cleanStr(rec.setType, 16).toLowerCase()
    const setType = (validTypes.has(rawType) ? rawType : 'working') as
      | 'warmup'
      | 'working'
      | 'drop'
      | 'failure'
    sets.push({ weightKg, reps, setType })
  }

  if (!exerciseQuery || !sets.length) {
    return { is_workout: false, reason: 'Could not extract exercise name and reps. Please try again.' }
  }
  return { is_workout: true, exerciseQuery, sets }
}

/* ------------------ 5. Machine Photo -> Exercises ------------------ */

export type AiMachinePhotoResult =
  | { is_gym_equipment: false; reason: string }
  | {
      is_gym_equipment: true
      machineName: string
      targetMuscles: string[]
      keywords: string[]
    }

const MACHINE_PHOTO_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_gym_equipment: { type: 'BOOLEAN' },
    reason: { type: 'STRING' },
    machineName: { type: 'STRING' },
    targetMuscles: { type: 'ARRAY', items: { type: 'STRING' } },
    keywords: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['is_gym_equipment'],
}

export async function aiIdentifyMachine(
  env: Env,
  base64Data: string,
  mimeType: string,
): Promise<AiMachinePhotoResult> {
  const raw = await callGeminiJson<Record<string, unknown>>(
    env,
    [
      { inlineData: { mimeType, data: base64Data } },
      { text: 'Identify this gym machine or equipment and return its name, primary muscles, and exercise search keywords.' },
    ],
    MACHINE_PHOTO_SCHEMA,
    [
      'You are an experienced gym coach identifying gym machines and equipment from photos.',
      'If the photo does NOT show gym equipment (machines, cables, racks, benches, dumbbells, kettlebells, etc.), set is_gym_equipment=false with a brief reason.',
      'If it IS gym equipment, set is_gym_equipment=true, provide a concise machineName (e.g. "Lat Pulldown Machine", "Pec Deck Fly"), targetMuscles (e.g. ["lats", "back"]), and 2-5 search keywords.',
    ].join(' '),
  )

  if (raw.is_gym_equipment !== true) {
    return {
      is_gym_equipment: false,
      reason: cleanStr(raw.reason, 120) || 'No gym equipment detected in this photo. Try snapping the machine clearly.',
    }
  }

  const machineName = cleanStr(raw.machineName, 80)
  const targetMuscles = (Array.isArray(raw.targetMuscles) ? raw.targetMuscles : [])
    .map((m) => cleanStr(m, 32).toLowerCase())
    .filter(Boolean)
    .slice(0, 6)
  const keywords = (Array.isArray(raw.keywords) ? raw.keywords : [])
    .map((k) => cleanStr(k, 40).toLowerCase())
    .filter(Boolean)
    .slice(0, 6)

  if (!machineName) {
    return { is_gym_equipment: false, reason: 'Could not identify this equipment. Please try again.' }
  }
  return { is_gym_equipment: true, machineName, targetMuscles, keywords }
}
