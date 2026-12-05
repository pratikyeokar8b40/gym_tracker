import { useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import type { Exercise } from '../../shared/types'
import { imageUrl } from '../media'
import { AthleteSilhouette } from './Anatomy'

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A lazy, individually replaceable start/finish still. */
function Still({
  path,
  label,
  name,
  onBroken,
}: {
  path?: string
  label: string
  name: string
  onBroken: () => void
}) {
  const [broken, setBroken] = useState(false)
  return (
    <figure className="form-shot">
      {path && !broken ? (
        <img
          src={imageUrl(path)}
          alt={`${name}, ${label.toLowerCase()} position`}
          loading="lazy"
          decoding="async"
          onError={() => {
            setBroken(true)
            onBroken()
          }}
        />
      ) : (
        <div className="form-shot-missing">
          <AthleteSilhouette />
        </div>
      )}
      <figcaption>{label}</figcaption>
    </figure>
  )
}

type Props = {
  exercise: Exercise
  variant: 'card' | 'detail'
}

/**
 * Movement media never requests a GIF on the library page until the member
 * asks for it. The detail page may autoplay one. If the GIF fails or is slow,
 * the start/finish stills show underneath and the fallback walks
 * gif -> finish -> start -> athletic silhouette.
 */
export function MovementMedia({ exercise, variant }: Props) {
  const [start, finish] = exercise.images
  const gif = exercise.gifUrl ?? ''
  const hasGif = Boolean(gif)

  const [playing, setPlaying] = useState(
    () =>
      variant === 'detail' &&
      !reduceMotion() &&
      Boolean(gif || (start && finish)),
  )
  const [gifFailed, setGifFailed] = useState(false)
  const [gifReady, setGifReady] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [startFailed, setStartFailed] = useState(false)
  const [finishFailed, setFinishFailed] = useState(false)

  const gifLive = hasGif && playing && !gifFailed
  const loop = !hasGif && Boolean(start && finish) && !startFailed && !finishFailed

  const fallback =
    !finishFailed && finish
      ? { path: finish, label: 'Finish position' }
      : !startFailed && start
        ? { path: start, label: 'Start position' }
        : null

  const active = gifLive || (loop && playing)

  function toggle() {
    if (playing) {
      // Unmounting the GIF is the only reliable pause: it stops decoding and
      // bandwidth use instead of leaving an invisible animation running.
      setPlaying(false)
      setGifReady(false)
      return
    }
    if (hasGif && gifFailed) {
      setGifFailed(false)
      setGifReady(false)
      setAttempt((value) => value + 1)
    }
    setPlaying(true)
  }

  if (variant === 'card') {
    return (
      <div className="movement-media card">
        {gifLive ? (
          <div className="media-frame square">
            {start && !startFailed && (
              <img
                className="media-poster"
                src={imageUrl(start)}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                onError={() => setStartFailed(true)}
              />
            )}
            <img
              key={attempt}
              className={gifReady ? 'media-gif ready' : 'media-gif'}
              src={gif}
              alt={`${exercise.name}, animated movement`}
              loading="lazy"
              decoding="async"
              onLoad={() => setGifReady(true)}
              onError={() => {
                setGifFailed(true)
                setGifReady(false)
              }}
            />
            <div className="media-overlay">
              <span className="media-note">Animated</span>
              <button
                type="button"
                className="btn ghost small"
                onClick={toggle}
                aria-pressed="true"
              >
                <Pause size={13} strokeWidth={1.5} aria-hidden="true" />
                Pause
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="form-pair">
              <Still
                path={start}
                label="Start"
                name={exercise.name}
                onBroken={() => setStartFailed(true)}
              />
              <Still
                path={finish}
                label="Finish"
                name={exercise.name}
                onBroken={() => setFinishFailed(true)}
              />
            </div>
            {hasGif && (
              <div className="media-control">
                <span className="media-note">
                  {gifFailed ? 'Animation unavailable' : 'Static form'}
                </span>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={toggle}
                  aria-pressed="false"
                >
                  {gifFailed ? (
                    <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Play size={13} strokeWidth={1.5} aria-hidden="true" />
                  )}
                  {gifFailed ? 'Retry' : 'Play animation'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <figure className={`media-detail hero-loop${playing ? ' playing' : ''}`}>
      {gifLive ? (
        <div className="media-frame">
          {start && !startFailed && (
            <img
              className="media-poster"
              src={imageUrl(start)}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              onError={() => setStartFailed(true)}
            />
          )}
          <img
            key={attempt}
            className={gifReady ? 'media-gif ready' : 'media-gif'}
            src={gif}
            alt={`${exercise.name}, animated movement`}
            loading="eager"
            decoding="async"
            onLoad={() => setGifReady(true)}
            onError={() => {
              setGifFailed(true)
              setGifReady(false)
            }}
          />
          <span className="media-flag">GIF</span>
        </div>
      ) : loop ? (
        <div className="form-stack big">
          <img
            src={imageUrl(start!)}
            alt={`${exercise.name} start position`}
            loading="eager"
            decoding="async"
            onError={() => setStartFailed(true)}
          />
          <img
            className="b"
            src={imageUrl(finish!)}
            alt={`${exercise.name} finish position`}
            loading="eager"
            decoding="async"
            onError={() => setFinishFailed(true)}
          />
        </div>
      ) : (
        <div className="media-frame">
          {fallback ? (
            <img
              className="media-img"
              src={imageUrl(fallback.path)}
              alt={`${exercise.name}, ${fallback.label.toLowerCase()}`}
              loading="eager"
              decoding="async"
              onError={() => {
                if (fallback.path === finish) setFinishFailed(true)
                else setStartFailed(true)
              }}
            />
          ) : (
            <div className="pose-empty">
              <AthleteSilhouette />
            </div>
          )}
        </div>
      )}

      <figcaption className="player-bar">
        <span>
          {gifLive
            ? 'Animated movement · CDN GIF'
            : gifFailed
              ? 'Animation unavailable · still fallback'
              : hasGif
                ? 'Paused · still image'
                : loop
                  ? 'Animate form · start to finish'
                  : (fallback?.label ?? 'Movement preview unavailable')}
        </span>
        {(hasGif || loop) && (
          <button
            type="button"
            className="btn ghost small"
            onClick={toggle}
            aria-pressed={active}
            aria-label={
              gifFailed
                ? 'Retry movement animation'
                : active
                  ? 'Pause movement animation'
                  : 'Play movement animation'
            }
          >
            {gifFailed ? (
              <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
            ) : active ? (
              <Pause size={14} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Play size={14} strokeWidth={1.5} aria-hidden="true" />
            )}
            {gifFailed ? 'Retry animation' : active ? 'Pause' : 'Play animation'}
          </button>
        )}
      </figcaption>
    </figure>
  )
}
