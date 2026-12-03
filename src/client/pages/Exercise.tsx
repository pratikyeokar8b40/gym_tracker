import { useEffect, useState } from 'react'
import type { Exercise } from '../../shared/types'
import { Link, send, useApp } from '../core'
import { imageUrl, loadExercises, titleCase } from './Library'

/** Loops the start and finish photos so the movement reads at a glance. */
function FormLoop({ exercise }: { exercise: Exercise }) {
  const [playing, setPlaying] = useState(true)
  const [start, finish] = exercise.images
  if (!start) return null
  return (
    <figure className={playing ? 'pose player playing' : 'pose player'}>
      <div className="form-stack big">
        <img src={imageUrl(start)} alt={`${exercise.name} start position`} />
        {finish && (
          <img
            className="b"
            src={imageUrl(finish)}
            alt={`${exercise.name} finish position`}
          />
        )}
      </div>
      <figcaption className="player-bar">
        <span>Form loop · start ⇄ finish</span>
        {finish && (
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setPlaying((value) => !value)}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
        )}
      </figcaption>
    </figure>
  )
}

export function ExercisePage({ id }: { id: string }) {
  const { me, reload } = useApp()
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    loadExercises()
      .then((all) => {
        if (!live) return
        const found = all.find((item) => item.id === id)
        if (found) setExercise(found)
        else setMissing(true)
      })
      .catch(() => live && setMissing(true))
    return () => {
      live = false
    }
  }, [id])

  async function log() {
    if (!exercise || busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send('/api/me/progress', 'POST', {
        workout: exercise.name.slice(0, 120),
        note: 'Logged from the exercise library.',
      })
      await reload()
      setFlash('Added to today’s log.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log this exercise.')
    } finally {
      setBusy(false)
    }
  }

  if (missing)
    return (
      <main className="wrap section">
        <h1>Exercise not found</h1>
        <p className="lede">That exercise is not in the library.</p>
        <Link href="/library" className="btn">
          Back to the library
        </Link>
      </main>
    )

  if (!exercise)
    return (
      <main className="wrap section">
        <p className="muted">Loading…</p>
      </main>
    )

  return (
    <main className="wrap section detail">
      <Link href="/library" className="link back">
        ← All exercises
      </Link>
      <header className="detail-head">
        <div>
          <h1>{exercise.name}</h1>
          <div className="chips">
            <span className={`chip level-${exercise.level}`}>{exercise.level}</span>
            <span className="chip">
              {exercise.equipment === 'body only'
                ? 'Bodyweight'
                : titleCase(exercise.equipment ?? 'Any equipment')}
            </span>
            {exercise.mechanic && (
              <span className="chip">{titleCase(exercise.mechanic)}</span>
            )}
            {exercise.force && <span className="chip">{titleCase(exercise.force)}</span>}
            <span className="chip">{titleCase(exercise.category)}</span>
          </div>
        </div>
        {me?.active && (
          <button className="btn" onClick={() => void log()} disabled={busy}>
            {busy ? 'Logging…' : 'Log this'}
          </button>
        )}
      </header>
      {flash && <p className="notice">{flash}</p>}
      {error && <p className="error">{error}</p>}

      <FormLoop exercise={exercise} />

      <div className="poses">
        {[0, 1].map((index) => {
          const image = exercise.images[index]
          return (
            <figure className="pose" key={index}>
              {image ? (
                <img
                  src={imageUrl(image)}
                  alt={`${exercise.name} ${index === 0 ? 'start' : 'finish'} position`}
                  loading="eager"
                />
              ) : (
                <div className="pose-empty" />
              )}
              <figcaption>{index === 0 ? 'Start position' : 'Finish position'}</figcaption>
            </figure>
          )
        })}
      </div>

      <div className="detail-grid">
        <section className="panel">
          <h2>How to do it</h2>
          <ol className="steps-list">
            {exercise.instructions.map((step, index) => (
              <li key={index}>
                <span>{index + 1}</span>
                <p>{step}</p>
              </li>
            ))}
          </ol>
        </section>
        <aside className="panel">
          <h2>Targets</h2>
          <h3 className="label">Primary</h3>
          <ul className="muscles">
            {exercise.primaryMuscles.map((muscle) => (
              <li key={muscle}>{titleCase(muscle)}</li>
            ))}
          </ul>
          <h3 className="label">Secondary</h3>
          {exercise.secondaryMuscles.length ? (
            <ul className="muscles">
              {exercise.secondaryMuscles.map((muscle) => (
                <li key={muscle}>{titleCase(muscle)}</li>
              ))}
            </ul>
          ) : (
            <p className="muted small">None listed.</p>
          )}
        </aside>
      </div>
    </main>
  )
}
