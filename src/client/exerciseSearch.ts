import type { Exercise } from '../shared/types'
import {
  EXERCISE_SYNONYMS,
  rankSearch,
  type SearchOutcome,
} from '../shared/search'

export type ExerciseSearch = SearchOutcome<Exercise>

/**
 * Searches the local catalog: the name, both muscle lists, equipment, level,
 * mechanic and category all count, so "chest", "back", "dumbbell", "lat" and
 * typos like "bnech" still return relevant movements. Animated GIF movements
 * are placed first within matching results so form demos are immediately visible.
 */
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
  const outcome = rankSearch(
    query,
    pool.length > 0 ? pool : items,
    (exercise) => ({
      primary: exercise.name,
      secondary: [
        ...exercise.primaryMuscles,
        ...exercise.secondaryMuscles,
        exercise.equipment ?? '',
        exercise.level,
        exercise.mechanic ?? '',
        exercise.category,
      ].join(' '),
    }),
    EXERCISE_SYNONYMS,
    0,
    ['Squat', 'Bench press', 'Deadlift', 'Pull-up', 'Plank', 'Dumbbell'],
  )
  const withGif: Exercise[] = []
  const withoutGif: Exercise[] = []
  for (const item of outcome.items) {
    if (item.gifUrl) withGif.push(item)
    else withoutGif.push(item)
  }
  return {
    ...outcome,
    items: [...withGif, ...withoutGif],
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
