import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Check, Plus, Trophy, X } from 'lucide-react'
import type { Exercise, MySets, SetRecord } from '../../shared/types'
import { Link, api, send, useApp } from '../core'
import { loadExercises, titleCase } from './Library'
import { imageUrl } from '../media'
import { Anatomy, AthleteFallback } from '../components/Anatomy'
import { MovementMedia } from '../components/MovementMedia'

const estimated = (weightKg: number, reps: number) =>
  Math.round(weightKg * (1 + reps / 30) * 10) / 10

/** One crisp still so start and finish can be compared side by side. */
function PoseShot({
  path,
  label,
  name,
}: {
  path?: string
  label: string
  name: string
}) {
  const [broken, setBroken] = useState(false)
  return (
    <figure className="pose">
      {path && !broken ? (
        <img
          src={imageUrl(path)}
          alt={`${name}, ${label.toLowerCase()} position`}
          loading="eager"
          onError={() => setBroken(true)}
        />
      ) : (
        <AthleteFallback label={`${name}, ${label}`} />
      )}
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export function ExercisePage({ id }: { id: string }) {
  const { me, reload } = useApp()
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [missing, setMissing] = useState(false)
  const [guideTab, setGuideTab] = useState<'steps' | 'muscles' | 'poses'>('steps')
  const [logging, setLogging] = useState(false)
  const [mine, setMine] = useState<MySets | null>(null)
  const [weight, setWeight] = useState('')
  const [reps, setReps] = useState('5')
  const [busy, setBusy] = useState(false)
  const [pr, setPr] = useState(false)
  const [flash, setFlash] = useState('')
  const [error, setError] = useState('')
  const weightRef = useRef<HTMLInputElement>(null)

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

  useEffect(() => {
    if (!exercise || !me?.active) return
    let live = true
    api<MySets>(`/api/me/sets?exerciseId=${encodeURIComponent(exercise.id)}`)
      .then((data) => live && setMine(data))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [exercise, me?.active])

  function openLogger() {
    if (!me?.active) return
    setLogging(true)
    setFlash('')
    setError('')
    window.setTimeout(() => {
      weightRef.current?.focus()
      document
        .getElementById('log-set')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 30)
  }

  async function logSet(event: FormEvent) {
    event.preventDefault()
    if (!exercise || busy) return
    const kg = Number(weight)
    const count = Number(reps)
    if (!Number.isFinite(kg) || kg < 1 || kg > 500)
      return setError('Enter a weight between 1 and 500 kg.')
    if (!Number.isInteger(count) || count < 1 || count > 100)
      return setError('Enter whole reps between 1 and 100.')
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const result = await send<{ pr: boolean; best: SetRecord | null }>(
        '/api/me/progress',
        'POST',
        {
          workout: exercise.name,
          exerciseId: exercise.id,
          weightKg: kg,
          reps: count,
          note: `${kg} kg × ${count} ${count === 1 ? 'rep' : 'reps'}`,
        },
      )
      setPr(result.pr)
      setFlash(
        result.pr
          ? `New PR — ${kg} kg × ${count}. Estimated 1RM ${estimated(kg, count)} kg.`
          : `Logged ${kg} kg × ${count}. Estimated 1RM ${estimated(kg, count)} kg.`,
      )
      setMine({
        exerciseId: exercise.id,
        best: result.best,
        count: (mine?.count ?? 0) + 1,
      })
      setWeight('')
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log that set.')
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

  const best = mine?.best ?? null

  return (
    <main className="wrap section detail">
      <Link href="/library" className="link back">
        <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
        All exercises
      </Link>
      <header className="detail-head">
        <div>
          <span className="eyebrow">Movement</span>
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
        {me?.active ? (
          <button className="btn" onClick={openLogger}>
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            Log a set
          </button>
        ) : (
          <Link href="/me" className="btn ghost">
            Sign in to log sets
          </Link>
        )}
      </header>
      {flash && (
        <p className={pr ? 'notice pr-notice' : 'notice'}>
          {pr && (
            <span className="pr-badge">
              <Trophy size={12} strokeWidth={1.5} aria-hidden="true" />
              PR
            </span>
          )}
          {flash}
        </p>
      )}
      {error && <p className="error">{error}</p>}

      <div className="detail-hero">
        <MovementMedia exercise={exercise} variant="detail" />
        <section className="panel jf-guide-summary">
          <div className="anatomy-head">
            <h2>Quick specs &amp; PR</h2>
            <span className="muted small">{titleCase(exercise.primaryMuscles[0] ?? 'full body')}</span>
          </div>
          <dl className="lift-stats">
            <div>
              <dt>Your best set</dt>
              <dd>{best ? `${best.weightKg} kg × ${best.reps}` : '—'}</dd>
            </div>
            <div>
              <dt>Est. 1RM</dt>
              <dd>{best ? `${best.e1rm} kg` : '—'}</dd>
            </div>
            <div>
              <dt>Tracked sets</dt>
              <dd>{mine?.count ?? 0}</dd>
            </div>
          </dl>
          <div className="jf-target-badges">
            <div>
              <span className="eyebrow">Primary</span>
              <div className="chips">
                {exercise.primaryMuscles.map((muscle) => (
                  <span key={muscle} className="chip on">
                    {titleCase(muscle)}
                  </span>
                ))}
              </div>
            </div>
            {exercise.secondaryMuscles.length > 0 && (
              <div>
                <span className="eyebrow">Secondary</span>
                <div className="chips">
                  {exercise.secondaryMuscles.map((muscle) => (
                    <span key={muscle} className="chip">
                      {titleCase(muscle)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {logging && me?.active && (
        <section className="panel overload" id="log-set" aria-label="Log a set">
          <div className="overload-head">
            <div>
              <span className="eyebrow">Progressive overload</span>
              <h2>Log a set of {exercise.name}</h2>
              <p className="muted small">
                Pre-selected from this exercise. Your best set and estimated
                1-rep max come from every set you have logged here.
              </p>
            </div>
            <div className="overload-actions">
              {pr && (
                <span className="pr-badge">
                  <Trophy size={12} strokeWidth={1.5} aria-hidden="true" />
                  New PR
                </span>
              )}
              <button className="btn ghost small" onClick={() => setLogging(false)}>
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </div>
          </div>
          <form className="form lift-form" onSubmit={logSet}>
            <label className="field">
              <span>Weight (kg)</span>
              <input
                ref={weightRef}
                className="input"
                inputMode="decimal"
                placeholder="80"
                value={weight}
                onChange={(event) => setWeight(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Reps</span>
              <input
                className="input"
                inputMode="numeric"
                placeholder="5"
                value={reps}
                onChange={(event) => setReps(event.target.value)}
              />
            </label>
            <button className="btn" disabled={busy}>
              <Check size={16} strokeWidth={1.5} aria-hidden="true" />
              {busy ? 'Logging…' : 'Log set'}
            </button>
          </form>
        </section>
      )}

      <div className="wl-tabs jf-guide-tabs" role="tablist" aria-label="Exercise guide">
        <button
          type="button"
          role="tab"
          aria-selected={guideTab === 'steps'}
          className={guideTab === 'steps' ? 'on' : undefined}
          onClick={() => setGuideTab('steps')}
        >
          Instructions
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={guideTab === 'muscles'}
          className={guideTab === 'muscles' ? 'on' : undefined}
          onClick={() => setGuideTab('muscles')}
        >
          Muscle map
        </button>
        {exercise.images.length > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={guideTab === 'poses'}
            className={guideTab === 'poses' ? 'on' : undefined}
            onClick={() => setGuideTab('poses')}
          >
            Start &amp; Finish
          </button>
        )}
      </div>

      {guideTab === 'steps' && (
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
      )}

      {guideTab === 'muscles' && (
        <div className="detail-grid">
          <section className="panel anatomy-panel">
            <div className="anatomy-head">
              <h2>What it trains</h2>
              <span className="muted small">Hover or tap any muscle</span>
            </div>
            <Anatomy exercise={exercise} showLegend />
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
      )}

      {guideTab === 'poses' && (
        <div className="poses">
          {[0, 1].map((index) => (
            <PoseShot
              key={index}
              path={exercise.images[index]}
              label={index === 0 ? 'Start position' : 'Finish position'}
              name={exercise.name}
            />
          ))}
        </div>
      )}
    </main>
  )
}
