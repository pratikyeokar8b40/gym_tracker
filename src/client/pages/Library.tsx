import { useEffect, useMemo, useState } from 'react'
import type { Exercise } from '../../shared/types'
import { Link } from '../core'

let cache: Exercise[] | null = null

export async function loadExercises(): Promise<Exercise[]> {
  if (!cache) {
    const response = await fetch('/exercises.json')
    if (!response.ok) throw new Error('Could not load the exercise library.')
    cache = (await response.json()) as Exercise[]
  }
  return cache
}

export const imageUrl = (path: string) =>
  `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/${path}`

export const titleCase = (value: string) =>
  value.replace(/(^|\s)\S/g, (match) => match.toUpperCase())

/**
 * The dataset has two form photos per exercise, not video. Stacking them and
 * looping the pair shows the movement far better than a single still.
 */
export function ExerciseThumb({ exercise }: { exercise: Exercise }) {
  const [broken, setBroken] = useState(false)
  if (!exercise.images.length || broken)
    return <div className="ex-thumb empty-thumb" aria-hidden="true" />
  const [start, finish] = exercise.images
  return (
    <div className="ex-thumb form-stack">
      <img
        src={imageUrl(start!)}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setBroken(true)}
      />
      {finish && (
        <img className="b" src={imageUrl(finish)} alt="" loading="lazy" decoding="async" />
      )}
    </div>
  )
}

export function LibraryPage() {
  const [all, setAll] = useState<Exercise[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [equipment, setEquipment] = useState('all')
  const [muscle, setMuscle] = useState('all')
  const [level, setLevel] = useState('all')
  const [visible, setVisible] = useState(48)

  useEffect(() => {
    let live = true
    loadExercises()
      .then((data) => live && setAll(data))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Failed.'))
    return () => {
      live = false
    }
  }, [])

  const equipmentOptions = useMemo(() => {
    const set = new Set<string>()
    for (const exercise of all ?? []) if (exercise.equipment) set.add(exercise.equipment)
    return [...set].sort()
  }, [all])

  const muscleOptions = useMemo(() => {
    const set = new Set<string>()
    for (const exercise of all ?? [])
      for (const name of exercise.primaryMuscles) set.add(name)
    return [...set].sort()
  }, [all])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (all ?? []).filter((exercise) => {
      if (equipment !== 'all' && exercise.equipment !== equipment) return false
      if (muscle !== 'all' && !exercise.primaryMuscles.includes(muscle)) return false
      if (level !== 'all' && exercise.level !== level) return false
      if (!needle) return true
      return (
        exercise.name.toLowerCase().includes(needle) ||
        exercise.primaryMuscles.some((m) => m.includes(needle)) ||
        (exercise.equipment ?? '').includes(needle)
      )
    })
  }, [all, query, equipment, muscle, level])

  useEffect(() => setVisible(48), [query, equipment, muscle, level])

  return (
    <main className="wrap section">
      <header className="page-head">
        <span className="eyebrow">Free exercise library</span>
        <h1>876 exercises, with the form.</h1>
        <p className="lede">
          Every lift mapped to its equipment, target muscles, difficulty and
          step-by-step setup, with start and finish photos. Public domain data
          from free-exercise-db.
        </p>
      </header>

      <div className="filters">
        <input
          className="input"
          type="search"
          placeholder="Search bench, squat, abdominals…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search exercises"
        />
        <select
          className="select"
          value={equipment}
          onChange={(event) => setEquipment(event.target.value)}
          aria-label="Equipment"
        >
          <option value="all">All equipment</option>
          {equipmentOptions.map((option) => (
            <option key={option} value={option}>
              {titleCase(option)}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={muscle}
          onChange={(event) => setMuscle(event.target.value)}
          aria-label="Target muscle"
        >
          <option value="all">All muscles</option>
          {muscleOptions.map((option) => (
            <option key={option} value={option}>
              {titleCase(option)}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={level}
          onChange={(event) => setLevel(event.target.value)}
          aria-label="Difficulty"
        >
          <option value="all">Any level</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="expert">Expert</option>
        </select>
      </div>

      {error && <p className="error">{error}</p>}
      {!all && !error && <p className="muted">Loading the library…</p>}

      {all && (
        <>
          <p className="muted small count">
            {filtered.length} of {all.length} exercises
          </p>
          <div className="lib-grid">
            {filtered.slice(0, visible).map((exercise) => (
              <Link
                key={exercise.id}
                href={`/library/${encodeURIComponent(exercise.id)}`}
                className="lib-card"
              >
                <ExerciseThumb exercise={exercise} />
                <div className="lib-meta">
                  <h3>{exercise.name}</h3>
                  <p className="muted small">
                    {titleCase(exercise.primaryMuscles[0] ?? 'full body')} ·{' '}
                    {exercise.equipment === 'body only'
                      ? 'Bodyweight'
                      : titleCase(exercise.equipment ?? 'Any')}
                  </p>
                  <div className="chips">
                    <span className={`chip level-${exercise.level}`}>
                      {exercise.level}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          {filtered.length > visible && (
            <div className="more">
              <button className="btn ghost" onClick={() => setVisible((n) => n + 48)}>
                Show more ({filtered.length - visible} left)
              </button>
            </div>
          )}
          {!filtered.length && (
            <p className="empty">
              Nothing matches those filters. Try a broader search.
            </p>
          )}
        </>
      )}
    </main>
  )
}
