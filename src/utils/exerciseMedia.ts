import type { Exercise } from '../shared/types'
import {
  EXERCISE_GIF_MAP,
  HAS_GYMVISUAL_GIFS,
} from '../data/exerciseGifMap'

const HASANEY_HOST = 'hasaneyldrm/exercises-dataset'

export function isHasaneyGifUrl(url?: string | null): boolean {
  const clean = (url ?? '').trim()
  return clean.includes(HASANEY_HOST) && clean.endsWith('.gif')
}

/**
 * Resolves a verified animated GIF URL from `hasaneyldrm/exercises-dataset` only.
 */
export function resolveExerciseGifUrl(
  exercise?: Pick<Exercise, 'id' | 'gifUrl'> | null,
): string | null {
  if (!exercise) return null
  const mapped = EXERCISE_GIF_MAP[exercise.id]
  if (isHasaneyGifUrl(mapped)) return mapped
  if (isHasaneyGifUrl(exercise.gifUrl)) return exercise.gifUrl ?? null
  return null
}

export function hasHasaneyGif(exercise?: Pick<Exercise, 'id' | 'gifUrl'> | null): boolean {
  return Boolean(resolveExerciseGifUrl(exercise))
}

/**
 * Disabled image-lap pose fallbacks so components only play real animated GIFs.
 */
export function resolveExerciseFallbackImages(
  _exercise: Pick<Exercise, 'images'>,
): string[] {
  return []
}

/** Hydrates an exercise record with its canonical resolved `hasaneyldrm` `gifUrl`. */
export function hydrateExerciseMedia(exercise: Exercise): Exercise {
  const gifUrl = resolveExerciseGifUrl(exercise)
  if (exercise.gifUrl === gifUrl) return exercise
  return { ...exercise, gifUrl }
}

export const MEDIA_CREDITS: string[] = [
  ...(HAS_GYMVISUAL_GIFS ? ['© Gym visual (gymvisual.com) via hasaneyldrm/exercises-dataset'] : []),
]
