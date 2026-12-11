import type { Exercise } from '../shared/types'
import {
  EXERCISE_SYNONYMS,
  normalizeText,
  queryTokens,
  rankSearch,
  similarity,
  type SearchOutcome,
} from '../shared/search'
import { INDIAN_EXERCISE_ALIASES } from '../data/indianExerciseAliases'

export type ExerciseSearch = SearchOutcome<Exercise>

function aliasMatchRank(exercise: Exercise, phrase: string, isBroadSingle: boolean): number {
  const entry = INDIAN_EXERCISE_ALIASES[exercise.id]
  if (!entry || phrase.length < 4 || isBroadSingle) return 0
  const candidates = [entry.displayName, ...entry.aliases].map(normalizeText)
  let best = 0
  for (let index = 0; index < candidates.length; index += 1) {
    const alias = candidates[index]!
    if (!alias) continue
    // Primary aliases listed earlier win ties (e.g. Triceps_Pushdown over variants).
    const orderBonus = Math.max(0, 10 - index)
    if (alias === phrase) best = Math.max(best, 1000 + orderBonus)
    else if (
      (phrase.includes(' ') || phrase.length >= 6) &&
      alias.startsWith(`${phrase} `)
    )
      best = Math.max(best, 700 + orderBonus)
    else if (
      (phrase.includes(' ') || phrase.length >= 8) &&
      Math.abs(alias.length - phrase.length) <= 2 &&
      similarity(alias, phrase) >= 0.85
    )
      best = Math.max(best, 800 + orderBonus)
  }
  return best
}

/**
 * Searches the local catalog: the name, Indian gym aliases, both muscle lists,
 * equipment, level, mechanic and category all count, so "lat pull down",
 * "rowing", "hyperextention", "chest", "back", and typos like "bnech" return
 * the right movements immediately. Exact alias hits rank #1, while broad and
 * general searches place animated GIF movements first.
 */

/** Prefers a hand-written title over a machine id such as foo_bar_1234. */
function naturalNameScore(name: string): number {
  const words = name.trim().split(/\s+/)
  const looksMachine = /[_\d]/.test(name)
  return (looksMachine ? 0 : 10) - words.length
}

export function searchExercises(
  items: Exercise[],
  query: string,
): ExerciseSearch {
  // Mobility work is its own intent: "chest" returns pressing movements,
  // while "chest stretch" still finds the stretches.
  const wantsStretch = /stretch|mobility|flexib|warm.?up/i.test(query)
  const pool = wantsStretch
    ? items
    : items.filter((exercise) => exercise.category !== 'stretching')
  const candidatePool = pool.length > 0 ? pool : items
  const outcome = rankSearch(
    query,
    candidatePool,
    (exercise) => {
      const alias = INDIAN_EXERCISE_ALIASES[exercise.id]
      return {
        primary: exercise.name,
        secondary: [
          alias?.displayName ?? '',
          ...(alias?.aliases ?? []),
          ...exercise.primaryMuscles,
          ...exercise.secondaryMuscles,
          exercise.equipment ?? '',
          exercise.level,
          exercise.mechanic ?? '',
          exercise.category,
        ].join(' '),
      }
    },
    EXERCISE_SYNONYMS,
    0,
    ['Squat', 'Bench press', 'Deadlift', 'Pull-up', 'Plank', 'Dumbbell'],
  )

  const phrase = normalizeText(query)
  const tokens = queryTokens(query)
  const isBroadSingle =
    tokens.length === 1 && EXERCISE_SYNONYMS[tokens[0]!] !== undefined
  const isBroadQuery =
    tokens.length <= 1 || /^(lower|middle|upper)\s+back$/.test(phrase)
  const aliasScored = candidatePool
    .map((item) => ({ item, score: aliasMatchRank(item, phrase, isBroadSingle) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)

  const isExactTitle = (item: Exercise) =>
    !isBroadQuery && phrase.length > 0 && normalizeText(item.name) === phrase

  const isStrongNameMatch = (item: Exercise) => {
    if (!phrase || isBroadQuery) return false
    const title = normalizeText(item.name)
    if (phrase.length > 3 && title.includes(phrase)) return true
    if (tokens.length >= 2) {
      const titleSet = new Set(queryTokens(item.name))
      if (tokens.every((t) => titleSet.has(t) || title.includes(t))) return true
    }
    return false
  }

  const exactTitle: Exercise[] = []
  const exactTitleIds = new Set<string>()
  for (const item of outcome.items) {
    if (isExactTitle(item)) {
      exactTitle.push(item)
      exactTitleIds.add(item.id)
    }
  }
  // Several catalog rows can share one title (the GIF import adds long,
  // machine-named duplicates). The shortest, cleanest name is the real one.
  exactTitle.sort(
    (left, right) =>
      naturalNameScore(right.name) - naturalNameScore(left.name) ||
      left.name.length - right.name.length,
  )

  const filteredAliases = aliasScored.filter(
    (entry) => !exactTitleIds.has(entry.item.id),
  )
  const aliasIds = new Set(filteredAliases.map((entry) => entry.item.id))
  const strongMatch: Exercise[] = []
  const withGif: Exercise[] = []
  const withoutGif: Exercise[] = []
  for (const item of outcome.items) {
    if (exactTitleIds.has(item.id) || aliasIds.has(item.id)) continue
    if (isStrongNameMatch(item)) {
      strongMatch.push(item)
    } else if (item.gifUrl) {
      withGif.push(item)
    } else {
      withoutGif.push(item)
    }
  }

  return {
    ...outcome,
    exact: outcome.exact || aliasScored.length > 0,
    fallback: aliasScored.length > 0 ? false : outcome.fallback,
    items: [
      ...exactTitle,
      ...filteredAliases.map((entry) => entry.item),
      ...strongMatch,
      ...withGif,
      ...withoutGif,
    ],
  }
}

const OBLIQUE_MOVEMENT =
  /\b(oblique|twist|side[- ]?bend|side[- ]?plank|side[- ]?bridge|windmill|woodchop|bicycle|russian|cross[- ]?body|heel touch|windshield)\b/i

const COMPOUND_MUSCLE_GROUPS: Record<string, string[]> = {
  legs: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abductors', 'adductors'],
  back: ['lats', 'middle back', 'lower back', 'traps'],
  arms: ['biceps', 'triceps', 'forearms'],
  abs: ['abdominals'],
}

/**
 * Filters exercises for a tapped anatomy muscle or quick group pill.
 * `free-exercise-db` files rotational/oblique exercises under `abdominals`, so
 * selecting `obliques` returns dedicated oblique/rotational movements first.
 */
export function filterByMuscle(items: Exercise[], muscle: string): Exercise[] {
  const target = muscle.trim().toLowerCase()
  if (!target || target === 'all') return items
  const group = COMPOUND_MUSCLE_GROUPS[target]
  if (group) {
    return items.filter((exercise) =>
      exercise.primaryMuscles.some((m) => group.includes(m)),
    )
  }
  if (target === 'obliques') {
    const dedicated: Exercise[] = []
    const abdominal: Exercise[] = []
    for (const exercise of items) {
      const hasPrimaryAbs = exercise.primaryMuscles.includes('abdominals')
      const hasObliqueTag =
        exercise.primaryMuscles.includes('obliques') ||
        exercise.secondaryMuscles.includes('obliques')
      const isObliqueMove = OBLIQUE_MOVEMENT.test(exercise.name)
      if (hasObliqueTag || isObliqueMove) {
        dedicated.push(exercise)
      } else if (hasPrimaryAbs) {
        abdominal.push(exercise)
      }
    }
    return [...dedicated, ...abdominal]
  }
  const primary = items.filter((exercise) =>
    exercise.primaryMuscles.includes(target),
  )
  if (primary.length > 0) return primary
  return items.filter((exercise) =>
    exercise.secondaryMuscles.includes(target),
  )
}
