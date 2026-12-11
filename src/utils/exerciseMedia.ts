import type { Exercise } from '../shared/types'
import {
  EXERCISE_GIF_MAP,
  HAS_GYMVISUAL_GIFS,
  HAS_REPDB_MEDIA,
} from '../data/exerciseGifMap'
import { imageUrl } from '../client/media'

/**
 * Resolves a verified animated GIF URL (remote CDN or self-hosted `/exercise-gifs/<id>.gif`)
 * for every exercise in the 876-movement catalog.
 */
export function resolveExerciseGifUrl(exercise: Pick<Exercise, 'id' | 'gifUrl'>): string {
  return (
    EXERCISE_GIF_MAP[exercise.id] ||
    exercise.gifUrl ||
    `/exercise-gifs/${encodeURIComponent(exercise.id)}.gif`
  )
}

/**
 * Returns secondary fallback pose image URLs (from `yuhonas/free-exercise-db`)
 * so `<ExerciseGifPreview />` never renders a broken image icon if offline or blocked.
 */
export function resolveExerciseFallbackImages(
  exercise: Pick<Exercise, 'images'>,
): string[] {
  if (!Array.isArray(exercise.images)) return []
  return exercise.images.filter(Boolean).map((path) => imageUrl(path))
}

/** Hydrates an exercise record with its canonical resolved `gifUrl`. */
export function hydrateExerciseMedia(exercise: Exercise): Exercise {
  const gifUrl = resolveExerciseGifUrl(exercise)
  if (exercise.gifUrl === gifUrl) return exercise
  return { ...exercise, gifUrl }
}

export const MEDIA_CREDITS: string[] = [
  ...(HAS_GYMVISUAL_GIFS ? ['© Gym visual (gymvisual.com)'] : []),
  ...(HAS_REPDB_MEDIA ? ['Exercise data by RepDB (repdb.co)'] : []),
]
