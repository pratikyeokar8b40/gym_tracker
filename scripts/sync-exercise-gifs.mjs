import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import gifenc from 'gifenc'

const { GIFEncoder, quantize, applyPalette } = gifenc

const ROOT = process.cwd()
const EXERCISES_PATH = path.join(ROOT, 'public', 'exercises.json')
const OUT_GIF_DIR = path.join(ROOT, 'public', 'exercise-gifs')
const OUT_MAP_PATH = path.join(ROOT, 'src', 'data', 'exerciseGifMap.ts')

const HASANEY_JSON =
  'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json'
const HASANEY_CDN =
  'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@main/'
const REPDB_JSON =
  'https://raw.githubusercontent.com/RepDB/exercise-dataset/main/exercises.json'
const REPDB_CDN =
  'https://cdn.jsdelivr.net/gh/RepDB/exercise-dataset@main/'
const YUHONAS_CDN =
  'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/'

const FORCE = process.argv.includes('--force')

const STOP_WORDS = new Set([
  'with',
  'and',
  'the',
  'on',
  'in',
  'to',
  'of',
  'a',
  'an',
  'for',
  'using',
  'grip',
  'medium',
  'wide',
  'close',
  'single',
  'one',
  'arm',
])

const normalize = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\btriceps\b/g, 'tricep')
    .replace(/\bbiceps\b/g, 'bicep')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const tokenize = (value) =>
  normalize(value)
    .split(' ')
    .filter((w) => w && !STOP_WORDS.has(w))

function equipmentCompatible(localEq, remoteEq) {
  const a = normalize(localEq || 'body')
  const b = normalize(remoteEq || 'body')
  if (!a || !b) return true
  if (a.includes(b) || b.includes(a)) return true
  if (a.includes('body') && b.includes('body')) return true
  if (a.includes('cable') && b.includes('cable')) return true
  if (a.includes('dumbbell') && b.includes('dumbbell')) return true
  if (a.includes('barbell') && (b.includes('barbell') || b.includes('olympic'))) return true
  if (a.includes('machine') && (b.includes('leverage') || b.includes('lever') || b.includes('assisted') || b.includes('sled'))) return true
  return false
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
    await new Promise((r) => setTimeout(r, 350 * (i + 1)))
  }
  return null
}

async function fetchBufferOptional(url) {
  const candidates = [url]
  if (url.startsWith(YUHONAS_CDN)) {
    candidates.push(
      'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/' +
        url.slice(YUHONAS_CDN.length),
    )
  }
  for (const candidate of candidates) {
    const res = await fetchWithRetry(candidate, 'GET', 2)
    if (res && res.ok) {
      return Buffer.from(await res.arrayBuffer())
    }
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

function blendFrames(a, b, alpha) {
  const out = Buffer.allocUnsafe(a.length)
  const inv = 1 - alpha
  for (let i = 0; i < a.length; i++) {
    out[i] = Math.round(a[i] * inv + b[i] * alpha)
  }
  return out
}

async function buildLoopingGif(frameUrls, fallbackUrls, outPath) {
  const size = 160
  let buffers = (await Promise.all(frameUrls.map(fetchBufferOptional))).filter(Boolean)
  if (buffers.length === 0 && fallbackUrls?.length) {
    buffers = (await Promise.all(fallbackUrls.map(fetchBufferOptional))).filter(Boolean)
  }
  if (!buffers.length) {
    throw new Error(`No downloadable frames for ${outPath}`)
  }

  const decoded = await Promise.all(
    buffers.map((buf) =>
      sharp(buf)
        .resize(size, size, { fit: 'cover', position: 'centre' })
        .ensureAlpha()
        .raw()
        .toBuffer(),
    ),
  )

  // If only 1 valid still exists upstream, create a gentle zoomed keyframe so it still animates.
  if (decoded.length === 1) {
    const zoomed = await sharp(buffers[0])
      .resize(176, 176, { fit: 'cover', position: 'centre' })
      .extract({ left: 8, top: 8, width: size, height: size })
      .ensureAlpha()
      .raw()
      .toBuffer()
    decoded.push(zoomed)
  }

  const sequence = []
  if (decoded.length === 2) {
    const [start, peak] = decoded
    const mid = blendFrames(start, peak, 0.5)
    sequence.push(
      { data: start, delay: 480 },
      { data: mid, delay: 140 },
      { data: peak, delay: 480 },
      { data: mid, delay: 140 },
    )
  } else {
    for (let i = 0; i < decoded.length; i++) {
      sequence.push({ data: decoded[i], delay: 420 })
      const next = decoded[(i + 1) % decoded.length]
      sequence.push({ data: blendFrames(decoded[i], next, 0.5), delay: 140 })
    }
  }

  const encoder = GIFEncoder()
  for (let i = 0; i < sequence.length; i++) {
    const { data, delay } = sequence[i]
    const palette = quantize(data, 72)
    const index = applyPalette(data, palette)
    encoder.writeFrame(index, size, size, {
      palette,
      delay,
      repeat: i === 0 ? 0 : undefined,
    })
  }
  encoder.finish()
  fs.writeFileSync(outPath, Buffer.from(encoder.bytes()))
}

function findHasaneyMatch(ex, hList, hExactMap) {
  const cleanName = normalize(ex.name)
  const exact = hExactMap.get(cleanName)
  if (exact) return exact

  const et = tokenize(ex.name)
  if (!et.length) return null

  let best = null
  let bestScore = 0
  for (const h of hList) {
    if (!h.gif_url) continue
    const xt = tokenize(h.name)
    if (!xt.length) continue
    const inter = et.filter((t) => xt.includes(t)).length
    if (inter < 2) continue
    const union = new Set([...et, ...xt]).size
    let score = inter / union
    if (equipmentCompatible(ex.equipment, h.equipment)) score += 0.1
    if (score > bestScore) {
      bestScore = score
      best = h
    }
  }
  return bestScore >= 0.72 ? best : null
}

function findRepdbFrames(ex, rList) {
  const cleanName = normalize(ex.name)
  const exact = rList.find((r) => normalize(r.name_en || r.id) === cleanName)
  const match =
    exact ??
    (() => {
      const et = tokenize(ex.name)
      let best = null
      let bestScore = 0
      for (const r of rList) {
        const xt = tokenize(r.name_en || r.id)
        const inter = et.filter((t) => xt.includes(t)).length
        const score = inter / Math.max(et.length, xt.length, 1)
        if (inter >= 2 && score > bestScore) {
          bestScore = score
          best = r
        }
      }
      return bestScore >= 0.78 ? best : null
    })()

  if (!match?.images) return null
  const styles = Object.values(match.images)
  for (const s of styles) {
    if (s && s.start && s.peak) {
      return [REPDB_CDN + s.start, REPDB_CDN + s.peak]
    }
    if (s && s.main) {
      return [REPDB_CDN + s.main, REPDB_CDN + s.main]
    }
  }
  return null
}

async function main() {
  fs.mkdirSync(OUT_GIF_DIR, { recursive: true })
  const exercises = JSON.parse(fs.readFileSync(EXERCISES_PATH, 'utf8'))
  console.log(`Loaded ${exercises.length} exercises from exercises.json`)

  const [hRaw, rRaw] = await Promise.all([
    fetchWithRetry(HASANEY_JSON).then((r) => r.json()),
    fetchWithRetry(REPDB_JSON).then((r) => r.json()),
  ])
  const hList = Array.isArray(hRaw) ? hRaw : hRaw.exercises || []
  const hExactMap = new Map()
  for (const item of hList) {
    const k = normalize(item.name)
    if (item.gif_url && !hExactMap.has(k)) hExactMap.set(k, item)
  }
  const rList = rRaw.exercises || []
  console.log(`Datasets ready: hasaneyldrm=${hList.length}, RepDB=${rList.length}`)

  // Pre-resolve candidate remote GIFs and verify they return HTTP 200.
  const resolved = new Map()
  const urlCheckCache = new Map()

  async function verifyRemoteUrl(url) {
    if (urlCheckCache.has(url)) return urlCheckCache.get(url)
    const res = await fetchWithRetry(url, 'HEAD', 2)
    const ok = Boolean(res && res.ok)
    urlCheckCache.set(url, ok)
    return ok
  }

  const candidateUrls = []
  for (const ex of exercises) {
    if (ex.gifUrl) {
      candidateUrls.push({ ex, url: ex.gifUrl, source: 'existing' })
      continue
    }
    const hMatch = findHasaneyMatch(ex, hList, hExactMap)
    if (hMatch) {
      candidateUrls.push({
        ex,
        url: HASANEY_CDN + String(hMatch.gif_url).replace(/^\/+/, ''),
        source: 'hasaneyldrm',
      })
    }
  }

  console.log(`Verifying ${candidateUrls.length} remote GIF URLs...`)
  await mapPool(candidateUrls, 24, async ({ ex, url, source }) => {
    const ok = await verifyRemoteUrl(url)
    if (ok) {
      resolved.set(ex.id, { gifUrl: url, source })
    }
  })
  console.log(`Verified ${resolved.size} remote GIF URLs.`)

  // Generate local compact looping GIFs for every remaining exercise.
  const pendingLocal = exercises.filter((ex) => !resolved.has(ex.id))
  console.log(`Generating/checking local looping GIFs for ${pendingLocal.length} exercises...`)

  let generated = 0
  let reused = 0
  const repdbById = new Map(rList.map((r) => [r.id, r]))

  await mapPool(pendingLocal, 14, async (ex, idx) => {
    const filename = `${ex.id}.gif`
    const outPath = path.join(OUT_GIF_DIR, filename)
    const publicUrl = `/exercise-gifs/${filename}`

    let frameUrls = null
    let source = 'yuhonas-gif'

    if (ex.id === 'Kettlebell_Halo_With_Overhead_Extension') {
      const hFrames = repdbById.get('kettlebell-halo')?.images?.flat
      const tFrames = repdbById.get('kettlebell-overhead-tricep-extension')?.images?.flat
      if (hFrames?.start && hFrames?.peak && tFrames?.start && tFrames?.peak) {
        frameUrls = [
          REPDB_CDN + hFrames.start,
          REPDB_CDN + hFrames.peak,
          REPDB_CDN + tFrames.start,
          REPDB_CDN + tFrames.peak,
        ]
        source = 'repdb-gif'
      }
    } else if (ex.id === 'Kettlebell_Overhead_Triceps_Extension') {
      const tFrames = repdbById.get('kettlebell-overhead-tricep-extension')?.images?.flat
      if (tFrames?.start && tFrames?.peak) {
        frameUrls = [REPDB_CDN + tFrames.start, REPDB_CDN + tFrames.peak]
        source = 'repdb-gif'
      }
    } else if (Array.isArray(ex.images) && ex.images.length >= 2) {
      frameUrls = [YUHONAS_CDN + ex.images[0], YUHONAS_CDN + ex.images[1]]
      source = 'yuhonas-gif'
    } else {
      const rFrames = findRepdbFrames(ex, rList)
      if (rFrames) {
        frameUrls = rFrames
        source = 'repdb-gif'
      }
    }

    if (!frameUrls) {
      throw new Error(`No paired frames found for exercise: ${ex.id} (${ex.name})`)
    }

    if (!FORCE && fs.existsSync(outPath) && fs.statSync(outPath).size > 500) {
      reused++
      resolved.set(ex.id, { gifUrl: publicUrl, source })
      return
    }

    const repdbFallback = findRepdbFrames(ex, rList)
    await buildLoopingGif(frameUrls, repdbFallback, outPath)
    generated++
    if ((generated + reused) % 50 === 0) {
      console.log(`Progress: ${generated + reused}/${pendingLocal.length} local GIFs ready`)
    }
    resolved.set(ex.id, { gifUrl: publicUrl, source })
  })

  // Write TypeScript mapping file preserving original catalog order.
  const counts = { existing: 0, hasaneyldrm: 0, 'yuhonas-gif': 0, 'repdb-gif': 0 }
  const lines = [
    '// Auto-generated by scripts/sync-exercise-gifs.mjs — do not edit manually.',
    'export type GifSource = "existing" | "hasaneyldrm" | "yuhonas-gif" | "repdb-gif"',
    '',
    'export const EXERCISE_GIF_MAP: Record<string, string> = {',
  ]
  for (const ex of exercises) {
    const hit = resolved.get(ex.id)
    if (!hit) throw new Error(`Missing GIF mapping for ${ex.id}`)
    counts[hit.source] = (counts[hit.source] || 0) + 1
    lines.push(`  ${JSON.stringify(ex.id)}: ${JSON.stringify(hit.gifUrl)},`)
  }
  lines.push('}')
  lines.push('')
  lines.push(`export const HAS_GYMVISUAL_GIFS = ${counts.hasaneyldrm > 0 || counts.existing > 0}`)
  lines.push(`export const HAS_REPDB_MEDIA = ${counts['repdb-gif'] > 0}`)
  lines.push('')

  fs.mkdirSync(path.dirname(OUT_MAP_PATH), { recursive: true })
  fs.writeFileSync(OUT_MAP_PATH, lines.join('\n'), 'utf8')

  console.log('Done! GIF mapping summary:', {
    totalCatalog: exercises.length,
    mapped: resolved.size,
    generated,
    reused,
    counts,
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
