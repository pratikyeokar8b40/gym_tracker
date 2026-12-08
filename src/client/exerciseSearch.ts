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
