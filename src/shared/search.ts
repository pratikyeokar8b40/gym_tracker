/**
 * One search engine for the whole app: exercises and foods both normalize
 * (lowercase, trim, ignore hyphens, possessives and plurals), expand gym and
 * Indian-kitchen synonyms, tolerate typos and always fall back to the closest
 * matches instead of a blank "no items" screen.
 */

export type SynonymMap = Record<string, string[]>

export type SearchField<T> = (item: T) => {
  primary: string
  secondary?: string
}

export type SearchOutcome<T> = {
  items: T[]
  /** A query word matched a name, muscle, category or equipment directly. */
  exact: boolean
  /** Nothing scored at all, so the most popular items are shown instead. */
  fallback: boolean
  /** One-click related terms or typo corrections. */
  suggestions: string[]
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'of',
  'for',
  'with',
  'to',
  'in',
  'on',
  'at',
  'by',
  'or',
  'my',
  'your',
])

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

/** "biceps" -> "bicep", "quads" -> "quad", "calves" -> "calf". */
export function singularWord(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 4 && word.endsWith('ves')) return `${word.slice(0, -3)}f`
  if (
    word.length > 4 &&
    word.endsWith('es') &&
    /(ch|sh|x|z|ss|o)$/.test(word.slice(0, -2))
  )
    return word.slice(0, -2)
  if (
    word.length > 3 &&
    word.endsWith('s') &&
    !word.endsWith('ss') &&
    !word.endsWith('us')
  )
    return word.slice(0, -1)
  return word
}

export function titleCase(value: string): string {
  return value
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ')
}

function wordsOf(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter(Boolean)
    .map(singularWord)
}

function expandedWords(normalized: string): string[] {
  const raw = normalized.split(' ').filter(Boolean)
  const out = new Set<string>()
  for (const w of raw) {
    out.add(w)
    out.add(singularWord(w))
  }
  return [...out]
}

export function queryTokens(query: string): string[] {
  return [...new Set(wordsOf(query).filter((word) => !STOP_WORDS.has(word)))]
}

function bigrams(value: string): Map<string, number> {
  const map = new Map<string, number>()
  for (let index = 0; index < value.length - 1; index += 1) {
    const pair = value.slice(index, index + 2)
    map.set(pair, (map.get(pair) ?? 0) + 1)
  }
  return map
}

function diceSimilarity(left: string, right: string): number {
  const a = bigrams(left)
  const b = bigrams(right)
  let overlap = 0
  for (const [pair, count] of a) overlap += Math.min(count, b.get(pair) ?? 0)
  let total = 0
  for (const count of a.values()) total += count
  for (const count of b.values()) total += count
  return total > 0 ? (2 * overlap) / total : 0
}

/** Levenshtein ratio, which catches swapped letters like "sqaut". */
function editSimilarity(left: string, right: string): number {
  const a = left.length
  const b = right.length
  if (Math.abs(a - b) > 2) return 0
  let previous = Array.from({ length: b + 1 }, (_, index) => index)
  for (let row = 1; row <= a; row += 1) {
    const current = [row]
    for (let column = 1; column <= b; column += 1) {
      current[column] = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) +
          (left[row - 1] === right[column - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  const distance = previous[b] ?? 0
  return Math.max(0, 1 - distance / Math.max(a, b))
}

/** Best of Dice bigrams and edit distance, for typos like "bnech"/"sqaut". */
export function similarity(left: string, right: string): number {
  if (left === right) return 1
  if (left.length < 2 || right.length < 2) return 0
  return Math.max(diceSimilarity(left, right), editSimilarity(left, right))
}

function tokenScore(token: string, list: string[]): number {
  let best = 0
  for (const word of list) {
    if (word === token) return 1
    if (token.length >= 3 && word.startsWith(token)) best = Math.max(best, 0.92)
    else if (word.length >= 4 && token.startsWith(word))
      // A shorter word inside the query word is a weaker signal, so
      // "pulldwn" still prefers "pulldown" over the bare "pull".
      best = Math.max(best, 0.1 + 0.6 * (word.length / token.length))
    else if (token.length >= 3 && word.includes(token))
      best = Math.max(best, 0.78)
  }
  return best
}

function relatedScore(
  token: string,
  titleWords: string[],
  extraWords: string[],
  synonyms: SynonymMap,
): number {
  const related = synonyms[token]
  if (!related) return 0
  let best = 0
  let index = 0
  for (const term of related) {
    const target = normalizeText(term)
    if (!target) continue
    const head = singularWord(target.split(' ')[0] ?? '')
    if (!head) continue
    // The first listed movement is the best example of the body part, so
    // "leg" leads with squats, lunges and presses before curls.
    const rank = 1 - Math.min(index, 8) * 0.03
    index += 1
    const value =
      Math.max(tokenScore(head, titleWords), tokenScore(head, extraWords)) *
      2.2 *
      rank
    if (value > best) best = value
  }
  return best
}

function swapped(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let first = -1
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] === right[index]) continue
    if (first < 0) {
      first = index
      continue
    }
    return (
      index === first + 1 &&
      left[first] === right[index] &&
      left[index] === right[first]
    )
  }
  return false
}

/**
 * A typo matches a word that starts with the same letters, is one letter
 * apart, or is the same word with two letters swapped, e.g. "bnech".
 */
function typoScore(token: string, word: string): number {
  if (word.length < 3 || token.length < 3) return 0
  if (Math.abs(token.length - word.length) > 2) return 0
  const score = similarity(token, word)
  if (score < 0.6) return 0
  const shared = token.slice(0, 2) === word.slice(0, 2)
  if (!shared && !swapped(token, word) && score < 0.85) return 0
  if (Math.abs(token.length - word.length) > 1 && score < 0.78) return 0
  return score
}

function fuzzyScore(token: string, list: string[]): number {
  let best = 0
  for (const word of list) {
    const score = typoScore(token, word)
    if (score > best) best = score
  }
  return best
}

const vocabularies = new WeakMap<object, string[]>()

function vocabularyFor<T>(items: T[], field: SearchField<T>): string[] {
  const key = items as unknown as object
  const cached = vocabularies.get(key)
  if (cached) return cached
  const vocabulary = new Set<string>()
  for (const item of items) {
    const { primary, secondary = '' } = field(item)
    for (const word of wordsOf(`${primary} ${secondary}`)) {
      if (word.length >= 3 && !STOP_WORDS.has(word)) vocabulary.add(word)
    }
  }
  const list = [...vocabulary]
  vocabularies.set(key, list)
  return list
}

function suggestionsFor<T>(
  tokens: string[],
  items: T[],
  field: SearchField<T>,
  synonyms: SynonymMap,
): string[] {
  const chips: string[] = []
  const push = (value: string) => {
    const label = titleCase(value)
    if (!label) return
    if (chips.some((chip) => chip.toLowerCase() === label.toLowerCase()))
      return
    chips.push(label)
  }
  for (const token of tokens) {
    const related = synonyms[token]
    if (related) for (const term of related) push(term)
  }
  // Correct the query words that matched nothing, e.g. "bnech" -> "bench".
  const vocabulary = vocabularyFor(items, field)
  for (const token of tokens) {
    if (synonyms[token]) continue
    let closest = ''
    let best = 0
    for (const word of vocabulary) {
      if (word === token) continue
      const score = typoScore(token, word)
      if (score > best) {
        best = score
        closest = word
      }
    }
    if (best > 0) push(closest)
  }
  return chips.slice(0, 6)
}

/**
 * Ranks items by relevance: exact name, name words, muscles/equipment/category,
 * synonyms, then fuzzy typo matches. Ties keep the caller's order, so files
 * pre-sorted by popularity stay popular-first.
 */
export function rankSearch<T>(
  query: string,
  items: T[],
  field: SearchField<T>,
  synonyms: SynonymMap = {},
  limit = 0,
  fallbackChips: string[] = [],
): SearchOutcome<T> {
  const tokens = queryTokens(query)
  if (!tokens.length)
    return {
      items: limit > 0 ? items.slice(0, limit) : items,
      exact: true,
      fallback: false,
      suggestions: [],
    }
  const phrase = normalizeText(query)
  const broad = tokens.some((token) => synonyms[token] !== undefined)
  const chips = () => {
    const suggestions = suggestionsFor(tokens, items, field, synonyms)
    return suggestions.length > 0 ? suggestions : fallbackChips
  }
  const scored: { item: T; score: number }[] = []
  let exact = false
  for (const item of items) {
    const { primary, secondary = '' } = field(item)
    const title = normalizeText(primary)
    const extra = normalizeText(secondary)
    const titleWords = expandedWords(title)
    const extraWords = expandedWords(extra)
    let score = 0
    let direct = false
    if (title === phrase) {
      score += 160
      direct = true
    } else if (phrase.length > 3 && title.includes(phrase)) {
      // A broad muscle word in a name is a weaker signal than its synonyms.
      score += broad ? 0 : 110
      direct = true
    }
    let covered = 0
    for (const token of tokens) {
      const inTitle = tokenScore(token, titleWords)
      const inExtra = tokenScore(token, extraWords)
      const related = relatedScore(token, titleWords, extraWords, synonyms)
      if (inTitle > 0 || inExtra > 0 || related > 0) direct = true
      // For a broad muscle word the trained muscles and synonyms outrank
      // the word simply appearing in the movement's name.
      const narrow = synonyms[token] !== undefined
      let best =
        inTitle * (narrow ? 1.8 : 6) + inExtra * (narrow ? 4.2 : 3.2)
      if (related > best) best = related
      // A typo only fills in when nothing matched directly, so a real word in
      // the name is never tied with a fuzzy guess.
      if (best === 0) {
        const fuzzy = Math.max(
          fuzzyScore(token, titleWords),
          fuzzyScore(token, extraWords),
        )
        if (fuzzy > 0) best = fuzzy * 4
      }
      if (best > 0) covered += 1
      score += best
    }
    if (covered === tokens.length) score += 24
    else if (covered > 0) score += Math.round((24 * covered) / tokens.length)
    if (score <= 0) continue
    scored.push({ item, score })
    if (direct) exact = true
  }
  scored.sort((left, right) => right.score - left.score)
  if (!scored.length)
    return {
      items: limit > 0 ? items.slice(0, limit) : items,
      exact: false,
      fallback: true,
      suggestions: chips(),
    }
  const chosen = limit > 0 ? scored.slice(0, limit) : scored
  return {
    items: chosen.map((entry) => entry.item),
    exact,
    fallback: false,
    suggestions: exact ? [] : chips(),
  }
}

/** Gym names for the muscle groups and movements members actually type. */
export const EXERCISE_SYNONYMS: SynonymMap = {
  chest: ['bench', 'press', 'fly', 'flye', 'pushup', 'dip', 'pec', 'pectoral'],
  pec: ['chest', 'bench', 'fly', 'flye', 'press'],
  pectoral: ['chest', 'bench', 'fly', 'flye', 'press'],
  back: [
    'row',
    'pulldown',
    'pullup',
    'chinup',
    'deadlift',
    'lat',
    'trap',
    'rhomboid',
    'erector',
    'hyperextension',
  ],
  lat: ['pulldown', 'pullup', 'row', 'chinup'],
  wing: ['lat', 'pulldown', 'pullup', 'row'],
  trap: ['shrug', 'row', 'back', 'shoulder'],
  shoulder: ['delt', 'overhead', 'press', 'lateral', 'raise', 'rear', 'front', 'arnold'],
  delt: ['shoulder', 'lateral', 'rear', 'overhead', 'press', 'raise', 'front'],
  deltoid: ['shoulder', 'delt', 'lateral', 'press', 'raise'],
  leg: ['squat', 'lunge', 'press', 'rdl', 'deadlift', 'curl', 'extension', 'calf', 'thrust'],
  quad: ['squat', 'lunge', 'press', 'extension', 'leg'],
  quadricep: ['squat', 'lunge', 'press', 'extension', 'leg'],
  thigh: ['squat', 'lunge', 'leg', 'quadricep', 'hamstring'],
  glute: ['thrust', 'squat', 'lunge', 'deadlift', 'kickback', 'abduction', 'bridge'],
  booty: ['glute', 'thrust', 'bridge', 'squat', 'lunge'],
  butt: ['glute', 'thrust', 'bridge', 'squat', 'lunge'],
  hip: ['glute', 'thrust', 'abductor', 'adductor', 'bridge', 'deadlift'],
  abductor: ['abductors', 'hip', 'glute', 'band', 'side'],
  adductor: ['adductors', 'hip', 'groin', 'thigh', 'squat'],
  ham: ['rdl', 'curl', 'deadlift', 'good morning', 'leg'],
  hamstring: ['rdl', 'curl', 'deadlift', 'good morning', 'leg'],
  rdl: ['deadlift', 'hamstring', 'romanian'],
  arm: ['bicep', 'tricep', 'curl', 'pushdown', 'extension', 'skull', 'dip'],
  bi: ['bicep', 'curl'],
  bicep: ['curl', 'arm', 'preacher', 'hammer'],
  tri: ['tricep', 'pushdown', 'extension', 'skull', 'dip'],
  tricep: ['pushdown', 'extension', 'skull', 'dip', 'arm', 'kickback'],
  abs: ['ab', 'abdominal', 'core', 'plank', 'crunch', 'leg raise', 'situp', 'oblique'],
  ab: ['abs', 'abdominal', 'core', 'plank', 'crunch', 'leg raise', 'situp'],
  abdominal: ['abs', 'ab', 'core', 'plank', 'crunch', 'leg raise', 'situp'],
  core: ['abs', 'plank', 'crunch', 'leg raise', 'oblique', 'abdominal'],
  oblique: ['abdominals', 'twist', 'russian', 'side', 'plank', 'crunch'],
  calf: ['raise', 'leg', 'gastrocnemius', 'soleus'],
  forearm: ['wrist', 'curl', 'grip'],
  wrist: ['forearm', 'curl', 'grip'],
  neck: ['shrug', 'extension', 'curl'],
  push: ['bench', 'press', 'pushup', 'dip', 'shoulder', 'tricep', 'fly'],
  pull: ['row', 'pulldown', 'pullup', 'chinup', 'deadlift', 'curl', 'bicep'],
  upper: ['chest', 'back', 'shoulder', 'bench', 'row', 'press', 'pullup'],
  lower: ['squat', 'deadlift', 'lunge', 'leg', 'quadricep', 'hamstring', 'glute', 'calf'],
  cardio: ['run', 'sprint', 'jump', 'rope', 'burpee', 'mountain', 'bike', 'kettlebell'],
  hiit: ['burpee', 'mountain', 'jump', 'sprint', 'kettlebell', 'battle'],
  full: ['burpee', 'thruster', 'clean', 'snatch', 'deadlift', 'squat', 'kettlebell'],
}

/** Indian kitchen and macro terms, mapped to foods in the three datasets. */
export const FOOD_SYNONYMS: SynonymMap = {
  roti: ['chapati', 'flatbread', 'wheat', 'paratha', 'naan'],
  chapati: ['roti', 'flatbread', 'wheat', 'paratha'],
  paratha: ['roti', 'chapati', 'flatbread'],
  naan: ['roti', 'chapati', 'flatbread'],
  dal: ['daal', 'dhal', 'lentil', 'pulse', 'sambhar', 'gram', 'legume'],
  daal: ['dal', 'dhal', 'lentil'],
  dhal: ['dal', 'daal', 'lentil'],
  lentil: ['dal', 'daal', 'gram', 'legume'],
  chicken: ['poultry', 'breast', 'tandoori', 'curry', 'leg'],
  egg: ['poultry', 'omelette', 'boiled'],
  paneer: ['cottage', 'cheese', 'tofu'],
  soya: ['soy', 'tofu', 'chunk', 'bean'],
  oats: ['oat', 'porridge', 'dalia', 'cereal'],
  banana: ['plantain', 'fruit'],
  rice: ['chawal', 'pulao', 'biryani', 'paddy'],
  milk: ['doodh', 'dairy', 'curd', 'yogurt'],
  curd: ['yogurt', 'dahi', 'dairy', 'milk'],
  dahi: ['curd', 'yogurt', 'dairy'],
  sabzi: ['vegetable', 'curry', 'bhaji'],
  sabji: ['vegetable', 'curry', 'bhaji'],
  bhaji: ['vegetable', 'sabzi', 'curry'],
  ghee: ['butter', 'fat', 'clarified'],
  atta: ['wheat', 'flour', 'roti'],
  besan: ['gram', 'flour', 'chickpea'],
  chana: ['chickpea', 'gram', 'legume'],
  rajma: ['kidney', 'bean'],
  aloo: ['potato'],
  palak: ['spinach'],
  mutton: ['goat', 'lamb'],
  fish: ['seafood'],
  peanut: ['groundnut', 'nut'],
  almond: ['badam', 'nut'],
  protein: ['whey', 'soy', 'paneer', 'chicken', 'egg'],
}
