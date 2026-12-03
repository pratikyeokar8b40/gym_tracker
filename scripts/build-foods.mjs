/**
 * Builds src/worker/data/foods.json from the three public datasets.
 *
 *   node scripts/build-foods.mjs
 *
 * Sources
 *  - nodef/ifct2017            Indian Food Composition Tables (raw staples, per 100 g)
 *  - akashthawaitcc/sangat-food-db  cooked Indian dishes with katori serving weights
 *  - chpalitom09-bot/Open-food-calories  general foods (per 100 g, optional piece weight)
 *
 * Downloads are cached in node_modules/.cache/foods; delete that folder to pick
 * up upstream dataset changes. The output is a compact array of rows so the
 * Worker bundle stays small:
 * [name, localName, category, servingUnit, servingGrams, kcal, protein, carbs, fat, fiber, source]
 * All macro values are per 100 g; servingUnit/servingGrams describe one household portion.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'src/worker/data/foods.json')
const CACHE = join(ROOT, 'node_modules/.cache/foods')

const SOURCES = {
  ifct: 'https://raw.githubusercontent.com/nodef/ifct2017/main/compositions/index.csv',
  sangat:
    'https://raw.githubusercontent.com/akashthawaitcc/sangat-food-db/main/data/north/dal-tadka.json',
  ofc: 'https://raw.githubusercontent.com/chpalitom09-bot/Open-food-calories/main/data/Open-food-calories.json',
}

async function fetchText(url) {
  const cached = join(CACHE, url.split('/').pop())
  if (existsSync(cached)) return readFileSync(cached, 'utf8')
  let lastError
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`${url} returned ${response.status}`)
      const text = await response.text()
      mkdirSync(CACHE, { recursive: true })
      writeFileSync(cached, text)
      return text
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 1500))
    }
  }
  throw lastError
}

/** Minimal RFC 4180 parser: quoted fields, embedded commas, escaped quotes. */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') field += char
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

const round = (value, decimals = 2) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  const factor = 10 ** decimals
  return Math.round(n * factor) / factor
}

const clean = (value, max = 120) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** IFCT carries many regional names in one cell; prefer the Hindi gloss. */
function ifctLocalName(lang) {
  const parts = String(lang || '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
  const hindi = parts.find((part) => /^H\.\s/.test(part))
  const chosen = hindi || parts[0] || ''
  return clean(chosen.replace(/^[A-Za-z]+\.\s*/, '').replace(/\.$/, ''), 80)
}

function buildIfct(csv) {
  const rows = parseCsv(csv)
  const header = rows[0].map((cell) => cell.trim())
  const at = (name) => header.indexOf(name)
  const col = {
    code: at('code'),
    name: at('name'),
    lang: at('lang'),
    grup: at('grup'),
    enerc: at('enerc'),
    prot: at('protcnt'),
    fat: at('fatce'),
    carb: at('choavldf'),
    fiber: at('fibtg'),
  }
  const out = []
  for (const row of rows.slice(1)) {
    const name = clean(row[col.name], 110)
    if (!name) continue
    // IFCT energy is kJ per 100 g.
    const kcal = round(Number(row[col.enerc]) / 4.184, 0)
    out.push([
      name,
      ifctLocalName(row[col.lang]),
      clean(row[col.grup], 60) || 'Indian staples',
      'g',
      100,
      kcal,
      round(row[col.prot]),
      round(row[col.carb]),
      round(row[col.fat]),
      round(row[col.fiber]),
      'ifct2017',
    ])
  }
  return out
}

function buildSangat(dish) {
  const macros = dish.macros_per_100g || {}
  return [
    [
      clean(dish.name_en, 110),
      clean(dish.name_hi, 80),
      clean(dish.category, 60) || 'Indian dishes',
      clean(dish.serving_unit, 20) || 'katori',
      round(dish.serving_grams_default || 100, 1),
      round(macros.kcal, 0),
      round(macros.protein_g),
      round(macros.carbs_g),
      round(macros.fat_g),
      round(macros.fiber_g),
      'sangat-food-db',
    ],
  ].filter(([name]) => Boolean(name))
}

function buildOfc(items) {
  const out = []
  for (const item of items) {
    const name = clean(item.name?.en || item.name?.fr, 110)
    if (!name) continue
    const kcal = round(item.kcal_per_100g, 0)
    // A few rows are beverages per 100 ml; the tracker treats them as per 100 g.
    const unit = item.weight_per_unit ? 'piece' : 'g'
    out.push([
      name,
      clean(item.name?.fr && item.name?.en ? item.name.fr : '', 80),
      clean(item.category, 60) || 'food',
      unit,
      item.weight_per_unit ? round(item.weight_per_unit, 1) : 100,
      kcal,
      round(item.protein_g),
      round(item.carbs_g),
      round(item.fat_g),
      round(item.fiber_g),
      'open-food-calories',
    ])
  }
  return out
}

/** Only collapse rows that are the same food with the same numbers; keep
 *  genuinely different preparations (raw vs cooked, per-piece weights). */
const key = (row) =>
  [row[0], row[2], row[5], row[6], row[7], row[8]]
    .map((cell) => String(cell).toLowerCase().trim())
    .join('|')

async function main() {
  const [ifctCsv, sangatText, ofcText] = await Promise.all([
    fetchText(SOURCES.ifct),
    fetchText(SOURCES.sangat),
    fetchText(SOURCES.ofc),
  ])
  const rows = []
  const seen = new Set()
  const add = (row) => {
    const k = key(row)
    if (!k || seen.has(k)) return
    seen.add(k)
    rows.push(row)
  }
  // Indian staples first, then cooked dishes, then the general catalogue.
  buildIfct(ifctCsv).forEach(add)
  buildSangat(JSON.parse(sangatText)).forEach(add)
  buildOfc(JSON.parse(ofcText)).forEach(add)

  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, `${JSON.stringify(rows)}\n`)
  console.log(
    `wrote ${rows.length} foods (${(JSON.stringify(rows).length / 1024).toFixed(0)} kB) to ${OUT}`,
  )
}

await main()
