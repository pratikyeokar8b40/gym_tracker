import { ExerciseGifPreview } from './ExerciseGifPreview'

/**
 * Movement thumbnail delegating to `<ExerciseGifPreview />`: renders the animated
 * GIF when resolved, walking fallback pose frames and initials tile if offline.
 */
export function ExerciseThumbnail({
  name,
  gifUrl,
  fallbackImages,
  muscle,
  size = 'md',
}: {
  name: string
  gifUrl?: string | null
  fallbackImages?: string[]
  muscle?: string | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  return (
    <ExerciseGifPreview
      name={name}
      gifUrl={gifUrl}
      fallbackImages={fallbackImages}
      muscle={muscle}
      size={size}
    />
  )
}
