import { useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Exercise } from '../../shared/types'
import { resolveExerciseGifUrl } from '../../utils/exerciseMedia'
import { ExerciseGifPreview } from './ExerciseGifPreview'

const EMPTY_FALLBACKS: string[] = []

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Props = {
  exercise: Exercise
  variant: 'card' | 'detail'
}

/**
 * Movement media powered by `hasaneyldrm/exercises-dataset` animated GIFs.
 * Supports smooth in-frame Play and Pause on every card and detail view.
 */
export function MovementMedia({ exercise, variant }: Props) {
  const gif = resolveExerciseGifUrl(exercise)
  const [playing, setPlaying] = useState(() => !reduceMotion())

  function toggle() {
    setPlaying((current) => !current)
  }

  if (variant === 'card') {
    return (
      <div className="movement-media card">
        <div className="media-frame square">
          <ExerciseGifPreview
            name={exercise.name}
            gifUrl={gif}
            fallbackImages={EMPTY_FALLBACKS}
            muscle={exercise.primaryMuscles[0]}
            size="xl"
            loading="lazy"
            paused={!playing}
            alt={`${exercise.name}, animated movement`}
          />
          <div className="media-overlay">
            <span className="media-note">{playing ? 'GIF' : 'PAUSED'}</span>
            {gif && (
              <button
                type="button"
                className="btn ghost small"
                onClick={toggle}
                aria-pressed={!playing}
                aria-label={
                  playing
                    ? `Pause ${exercise.name} animation`
                    : `Play ${exercise.name} animation`
                }
              >
                {playing ? (
                  <Pause size={13} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Play size={13} strokeWidth={1.5} aria-hidden="true" />
                )}
                {playing ? 'Pause' : 'Play'}
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <figure className={`media-detail hero-loop${playing ? ' playing' : ''}`}>
      <div className="media-frame">
        <ExerciseGifPreview
          name={exercise.name}
          gifUrl={gif}
          fallbackImages={EMPTY_FALLBACKS}
          muscle={exercise.primaryMuscles[0]}
          size="xl"
          loading="eager"
          paused={!playing}
          alt={`${exercise.name}, animated movement`}
        />
        <span className="media-flag">{playing ? 'GIF' : 'PAUSED'}</span>
      </div>

      <figcaption className="player-bar">
        <span>
          {gif
            ? playing
              ? 'Animated movement · Playing'
              : 'Movement paused · Tap play to resume'
            : 'Movement preview unavailable'}
        </span>
        {gif && (
          <button
            type="button"
            className="btn ghost small"
            onClick={toggle}
            aria-pressed={!playing}
            aria-label={
              playing ? 'Pause movement animation' : 'Play movement animation'
            }
          >
            {playing ? (
              <Pause size={14} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Play size={14} strokeWidth={1.5} aria-hidden="true" />
            )}
            {playing ? 'Pause' : 'Play animation'}
          </button>
        )}
      </figcaption>
    </figure>
  )
}
