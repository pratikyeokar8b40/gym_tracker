import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const EXERCISES_PATH = path.join(ROOT, 'public', 'exercises.json')
const OUT_GIF_DIR = path.join(ROOT, 'public', 'exercise-gifs')
const OUT_MAP_PATH = path.join(ROOT, 'src', 'data', 'exerciseGifMap.ts')

const HASANEY_JSON =
  'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json'
const HASANEY_CDN =
  'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@main/'

/**
 * Explicit canonical mapping from our existing app / D1 / Indian-alias IDs
 * onto their exact animated GIF entry IDs in `hasaneyldrm/exercises-dataset`.
 */
const CANONICAL_TO_HASANEY_ID = {
  // Back
  'Wide-Grip_Lat_Pulldown': '0150', // cable bar lateral pulldown
  Full_Range_Lat_Pulldown: '2330', // cable lat pulldown full range of motion
  Seated_Cable_Rows: '0180', // cable low seated row
  Bent_Over_Barbell_Row: '0027', // barbell bent over row
  Pullups: '0652', // pull-up
  'Chin-Up': '1326', // chin-up
  Hyperextensions_Back_Extensions: '0489', // hyperextension
  Reverse_Hyperextension: '0593', // lever reverse hyperextension
  'T-Bar_Row_with_Handle': '1349', // lever reverse t-bar row
  'One-Arm_Dumbbell_Row': '0292', // dumbbell one arm bent-over row
  Barbell_Deadlift: '0032', // barbell deadlift
  Romanian_Deadlift: '0085', // barbell romanian deadlift

  // Triceps
  Triceps_Pushdown: '0201', // cable pushdown
  'Triceps_Pushdown_-_Rope_Attachment': '0200', // cable pushdown (with rope attachment)
  Cable_Rope_Overhead_Triceps_Extension: '0194', // cable overhead triceps extension (rope attachment)
  Standing_Dumbbell_Triceps_Extension: '0430', // dumbbell standing triceps extension
  Lying_Triceps_Press: '0816', // triceps press
  'Dips_-_Triceps_Version': '0814', // triceps dip
  Tricep_Dumbbell_Kickback: '0333', // dumbbell kickback

  // Chest
  'Barbell_Bench_Press_-_Medium_Grip': '0025', // barbell bench press
  'Barbell_Incline_Bench_Press_-_Medium_Grip': '0047', // barbell incline bench press
  Dumbbell_Bench_Press: '0289', // dumbbell bench press
  Incline_Dumbbell_Press: '0314', // dumbbell incline bench press
  Dumbbell_Flyes: '0308', // dumbbell fly
  Butterfly: '0596', // lever seated fly
  'Dips_-_Chest_Version': '0251', // chest dip
  Pushups: '0662', // push-up

  // Biceps
  Barbell_Curl: '0031', // barbell curl
  Dumbbell_Bicep_Curl: '0285', // dumbbell alternate biceps curl
  Hammer_Curls: '0313', // dumbbell hammer curl
  Preacher_Curl: '0070', // barbell preacher curl
  'EZ-Bar_Curl': '0447', // ez barbell curl
  Concentration_Curls: '1770', // biceps leg concentration curl

  // Shoulders
  Standing_Military_Press: '1456', // barbell standing close grip military press
  Dumbbell_Shoulder_Press: '0405', // dumbbell seated shoulder press
  Seated_Dumbbell_Press: '0404', // dumbbell seated shoulder press (parallel grip)
  Arnold_Dumbbell_Press: '2137', // dumbbell arnold press
  Side_Lateral_Raise: '0334', // dumbbell lateral raise
  Face_Pull: '3697', // cable kneeling rear delt row (with rope)
  Barbell_Shrug: '0095', // barbell shrug

  // Legs
  Barbell_Full_Squat: '0043', // barbell full squat
  Barbell_Squat: '0043', // barbell full squat (alias fallback if queried)
  Leg_Press: '0739', // sled 45° leg press
  Leg_Extensions: '0585', // lever leg extension
  Lying_Leg_Curls: '0586', // lever lying leg curl
  Dumbbell_Lunges: '0336', // dumbbell lunge
  Standing_Calf_Raises: '1373', // bodyweight standing calf raise
  Seated_Calf_Raise: '0594', // lever seated calf raise

  // Abs / Core
  Hanging_Leg_Raise: '0472', // hanging leg raise
  Russian_Twist: '0687', // russian twist
  Mountain_Climbers: '0630', // mountain climber
  Ab_Roller: '0103', // barbell standing ab rollerout
}

const VALID_MUSCLES = new Set([
  'abdominals',
  'abductors',
  'adductors',
  'biceps',
  'calves',
  'chest',
  'forearms',
  'glutes',
  'hamstrings',
  'lats',
  'lower back',
  'middle back',
  'neck',
  'obliques',
  'quadriceps',
  'shoulders',
  'traps',
  'triceps',
])

const MUSCLE_REMAP = {
  abs: 'abdominals',
  abdominals: 'abdominals',
  obliques: 'obliques',
  quads: 'quadriceps',
  quadriceps: 'quadriceps',
  pectorals: 'chest',
  chest: 'chest',
  'serratus anterior': 'chest',
  delts: 'shoulders',
  shoulders: 'shoulders',
  'upper back': 'middle back',
  'middle back': 'middle back',
  spine: 'lower back',
  'lower back': 'lower back',
  lats: 'lats',
  traps: 'traps',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  glutes: 'glutes',
  hamstrings: 'hamstrings',
  calves: 'calves',
  adductors: 'adductors',
  abductors: 'abductors',
  'levator scapulae': 'neck',
  neck: 'neck',
  'cardiovascular system': 'quadriceps',
}

function mapMuscle(raw, muscleGroup) {
  const m = String(raw || '').toLowerCase().trim()
  const mg = String(muscleGroup || '').toLowerCase().trim()
  if (m === 'abs' && mg === 'obliques') return 'obliques'
  const mapped = MUSCLE_REMAP[m] ?? MUSCLE_REMAP[mg]
  return mapped && VALID_MUSCLES.has(mapped) ? mapped : null
}

function mapEquipment(raw) {
  const e = String(raw || '').toLowerCase().trim()
  if (!e || e === 'body weight') return 'body only'
  if (e === 'olympic barbell' || e === 'trap bar' || e === 'barbell') return 'barbell'
  if (e === 'ez barbell') return 'e-z curl bar'
  if (e === 'dumbbell') return 'dumbbell'
  if (e === 'cable' || e === 'rope') return 'cable'
  if (e === 'kettlebell') return 'kettlebell'
  if (e === 'band' || e === 'resistance band') return 'bands'
  if (e === 'medicine ball') return 'medicine ball'
  if (e === 'stability ball') return 'exercise ball'
  if (
    e === 'leverage machine' ||
    e === 'sled machine' ||
    e === 'smith machine' ||
    e === 'hammer' ||
    e === 'assisted' ||
    e === 'elliptical machine' ||
    e === 'stationary bike' ||
    e === 'stepmill machine' ||
    e === 'skierg machine' ||
    e === 'upper body ergometer'
  ) {
    return 'machine'
  }
  return 'other'
}

const UPPERCASE_WORDS = new Set(['ez', 't-bar', 'v-bar', 'hiit', 'emom', 'amrap', '3d'])

function titleCaseExercise(raw) {
  return String(raw || '')
    .trim()
    .split(/\s+/)
    .map((token) => {
      const lower = token.toLowerCase()
      if (lower === 'v.' || /^\d+$/.test(lower)) return token
      if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase()
      if (lower === 'on' || lower === 'with' || lower === 'to' || lower === 'of' || lower === 'and') {
        return lower
      }
      return token.replace(/([a-zA-Z])([a-zA-Z]*)/, (_, a, b) => a.toUpperCase() + b.toLowerCase())
    })
    .join(' ')
    .replace(/^[a-z]/, (c) => c.toUpperCase())
}

const normalize = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\btriceps\b/g, 'tricep')
    .replace(/\bbiceps\b/g, 'bicep')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

function slugifyId(name, hId) {
  const base = String(name || 'exercise')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
  return `${base || 'exercise'}_${hId}`
}

function inferForce(h) {
  const name = String(h.name || '').toLowerCase()
  const target = String(h.target || '').toLowerCase()
  if (/pull|row|curl|deadlift|shrug|chin-up|raise|face pull|fly.*reverse/.test(name)) {
    return 'pull'
  }
  if (/press|push|extension|squat|lunge|dip|calf|fly|crunch|sit-up|plank|kickback|thrust/.test(name)) {
    return 'push'
  }
  if (['lats', 'upper back', 'biceps', 'forearms', 'traps', 'hamstrings'].includes(target)) {
    return 'pull'
  }
  if (['pectorals', 'triceps', 'delts', 'quads', 'calves', 'abs'].includes(target)) {
    return 'push'
  }
  return null
}

function inferLevel(h) {
  const eq = String(h.equipment || '').toLowerCase()
  const name = String(h.name || '').toLowerCase()
  if (/snatch|clean|jerk|muscle-up|pistol|plyo|handstand|flag|one arm.*pull/.test(name)) {
    return 'expert'
  }
  if (/assisted|band|stability ball|body weight/.test(eq) && !/pull-up|dip|muscle-up/.test(name)) {
    return 'beginner'
  }
  return 'intermediate'
}

function inferCategory(h) {
  const cat = String(h.category || '').toLowerCase()
  const name = String(h.name || '').toLowerCase()
  if (cat === 'cardio' || h.target === 'cardiovascular system' || /burpee|jump|run|sprint|bike|row machine|skierg|skipping/.test(name)) {
    return 'cardio'
  }
  if (/stretch|yoga|mobility/.test(name)) {
    return 'stretching'
  }
  if (/snatch|clean|jerk/.test(name)) {
    return 'olympic weightlifting'
  }
  return 'strength'
}

function toCanonicalExercise(h, customId, existingRecord) {
  const primary = mapMuscle(h.target, h.muscle_group)
  const primaryMuscles = primary
    ? [primary]
    : existingRecord?.primaryMuscles?.length
      ? existingRecord.primaryMuscles
      : ['abdominals']

  const secondarySet = new Set()
  for (const s of h.secondary_muscles || []) {
    const mapped = mapMuscle(s, h.muscle_group)
    if (mapped && !primaryMuscles.includes(mapped)) secondarySet.add(mapped)
  }

  let instructions = Array.isArray(h.instruction_steps?.en)
    ? h.instruction_steps.en.map((s) => String(s || '').trim()).filter(Boolean)
    : []
  if (!instructions.length && h.instructions?.en) {
    instructions = String(h.instructions.en)
      .split(/(?<=\.)\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  if (!instructions.length && existingRecord?.instructions?.length) {
    instructions = existingRecord.instructions
  }

  const gifPath = String(h.gif_url || '').replace(/^\/+/, '')
  const gifUrl = HASANEY_CDN + gifPath

  return {
    id: customId || slugifyId(h.name, h.id),
    name: existingRecord?.name || titleCaseExercise(h.name),
    force: existingRecord?.force ?? inferForce(h),
    level: existingRecord?.level || inferLevel(h),
    mechanic: existingRecord?.mechanic ?? (secondarySet.size > 0 ? 'compound' : 'isolation'),
    equipment: existingRecord?.equipment || mapEquipment(h.equipment),
    primaryMuscles: existingRecord?.primaryMuscles?.length ? existingRecord.primaryMuscles : primaryMuscles,
    secondaryMuscles: existingRecord?.secondaryMuscles?.length
      ? existingRecord.secondaryMuscles
      : [...secondarySet],
    instructions,
    category: existingRecord?.category || inferCategory(h),
    images: [],
    gifUrl,
  }
}

async function fetchWithRetry(url, method = 'GET', attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 15000)
      const res = await fetch(url, { method, signal: controller.signal })
      clearTimeout(timer)
      if (res.ok) return res
      if (res.status === 404 && i === attempts - 1) return res
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300 * (i + 1)))
  }
  return null
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length)
  let nextIndex = 0
  async function worker() {
    while (true) {
      const idx = nextIndex++
      if (idx >= items.length) return
      results[idx] = await fn(items[idx], idx)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return results
}

async function main() {
  const existing = fs.existsSync(EXERCISES_PATH)
    ? JSON.parse(fs.readFileSync(EXERCISES_PATH, 'utf8'))
    : []
  const existingById = new Map(existing.map((ex) => [ex.id, ex]))
  console.log(`Loaded ${existing.length} existing exercises from public/exercises.json`)

  const res = await fetchWithRetry(HASANEY_JSON)
  if (!res || !res.ok) throw new Error('Failed to fetch hasaneyldrm/exercises-dataset JSON')
  const raw = await res.json()
  const hList = (Array.isArray(raw) ? raw : raw.exercises || []).filter((h) => Boolean(h.gif_url))
  console.log(`Fetched ${hList.length} animated GIF exercises from hasaneyldrm/exercises-dataset`)

  const hById = new Map(hList.map((h) => [String(h.id), h]))
  const claimedHasaneyIds = new Set()
  const finalCatalog = []
  const seenIds = new Set()

  // 1. Preserve every canonical / D1 / Indian-alias ID mapped to its exact hasaneyldrm GIF.
  for (const [legacyId, hId] of Object.entries(CANONICAL_TO_HASANEY_ID)) {
    const h = hById.get(String(hId))
    if (!h) throw new Error(`Missing canonical hasaneyldrm ID ${hId} for ${legacyId}`)
    claimedHasaneyIds.add(String(hId))
    const prev = existingById.get(legacyId)
    finalCatalog.push(toCanonicalExercise(h, legacyId, prev))
    seenIds.add(legacyId)
  }

  // 2. Preserve remaining exact normalized name matches from legacy non-generated IDs
  // (e.g., if a user previously bookmarked an old /library/<id> that shares an exact title).
  const hByNorm = new Map()
  for (const h of hList) {
    const k = normalize(h.name)
    if (!hByNorm.has(k)) hByNorm.set(k, h)
  }
  for (const prev of existing) {
    if (seenIds.has(prev.id)) continue
    if (/_\d{4}$/.test(prev.id)) continue // will be re-emitted cleanly below
    const h = hByNorm.get(normalize(prev.name))
    if (!h || claimedHasaneyIds.has(String(h.id))) continue
    claimedHasaneyIds.add(String(h.id))
    finalCatalog.push(toCanonicalExercise(h, prev.id, prev))
    seenIds.add(prev.id)
  }

  // 3. Add every remaining exercise from all 1,324 hasaneyldrm exercises so 100% are included!
  for (const h of hList) {
    if (claimedHasaneyIds.has(String(h.id))) continue
    const id = slugifyId(h.name, h.id)
    const prev = existingById.get(id)
    finalCatalog.push(toCanonicalExercise(h, id, prev))
    seenIds.add(id)
  }

  // Verify all unique GIF URLs resolve with HTTP 200 on jsDelivr CDN.
  const uniqueGifUrls = [...new Set(finalCatalog.map((ex) => ex.gifUrl))]
  console.log(`Verifying ${uniqueGifUrls.length} unique hasaneyldrm GIF URLs...`)
  let failedUrls = 0
  await mapPool(uniqueGifUrls, 32, async (url) => {
    const head = await fetchWithRetry(url, 'HEAD', 2)
    if (!head || !head.ok) {
      failedUrls++
      console.warn('Warning: GIF URL failed check:', url)
    }
  })

  // Clean out legacy generated 2-frame image-loop GIFs so only real animated GIFs remain.
  if (fs.existsSync(OUT_GIF_DIR)) {
    fs.rmSync(OUT_GIF_DIR, { recursive: true, force: true })
  }

  // Sort deterministically by name after keeping clean stable order
  fs.writeFileSync(EXERCISES_PATH, JSON.stringify(finalCatalog, null, 2), 'utf8')

  const lines = [
    '// Auto-generated by scripts/sync-exercise-gifs.mjs from hasaneyldrm/exercises-dataset only.',
    'export type GifSource = "hasaneyldrm"',
    '',
    `export const HASANEY_EXERCISE_COUNT = ${finalCatalog.length}`,
    '',
    'export const EXERCISE_GIF_MAP: Record<string, string> = {',
  ]
  for (const ex of finalCatalog) {
    lines.push(`  ${JSON.stringify(ex.id)}: ${JSON.stringify(ex.gifUrl)},`)
  }
  lines.push('}')
  lines.push('')
  lines.push('export const HAS_GYMVISUAL_GIFS = true')
  lines.push('export const HAS_REPDB_MEDIA = false')
  lines.push('')

  fs.mkdirSync(path.dirname(OUT_MAP_PATH), { recursive: true })
  fs.writeFileSync(OUT_MAP_PATH, lines.join('\n'), 'utf8')

  console.log('Done! Catalog upgraded strictly to hasaneyldrm/exercises-dataset:', {
    totalCatalog: finalCatalog.length,
    uniqueHasaneyGifs: uniqueGifUrls.length,
    failedUrlChecks: failedUrls,
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
