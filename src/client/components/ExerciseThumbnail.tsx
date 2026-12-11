import { Play } from 'lucide-react'
import { ExerciseGifPreview } from './ExerciseGifPreview'

/**
 * Movement thumbnail delegating to `<ExerciseGifPreview />`: renders the animated
 * GIF from `hasaneyldrm/exercises-dataset`, with optional tap-to-pause/play.
 */
export function ExerciseThumbnail({
  name,
  gifUrl,
  fallbackImages,
  muscle,
  size = 'md',
  paused = false,
  onTogglePlay,
}: {
  name: string
  gifUrl?: string | null
  fallbackImages?: string[]
  muscle?: string | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
  paused?: boolean
  onTogglePlay?: () => void
}) {
  const preview = (
    <ExerciseGifPreview
      name={name}
      gifUrl={gifUrl}
      fallbackImages={fallbackImages}
      muscle={muscle}
      size={size}
      paused={paused}
    />
  )

  if (!onTogglePlay) return preview

  return (
    <button
      type="button"
      className="ex-thumb-btn"
      onClick={onTogglePlay}
      aria-pressed={paused}
      aria-label={paused ? `Play ${name} animation` : `Pause ${name} animation`}
      title={paused ? 'Tap to play GIF' : 'Tap to pause GIF'}
    >
      {preview}
      {paused && (
        <span className="ex-thumb-play-badge" aria-hidden="true">
          <Play size={11} strokeWidth={2.3} fill="currentColor" />
        </span>
      )}
    </button>
  )
}
