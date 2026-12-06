import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Save,
  Timer,
  Trash2,
  Trophy,
  X,
} from 'lucide-react'
import type {
  DayLog,
  Exercise,
  SetType,
  WorkoutExercise,
  WorkoutRoutine,
  WorkoutSession,
  WorkoutSet,
  WorkoutStreak,
} from '../../shared/types'
import { api, send, useApp } from '../core'
import { localDay, shiftDay } from '../logApi'
import { useCatalog } from '../catalog'
import { searchExercises } from '../exerciseSearch'
import { titleCase } from './Library'
import { ExercisePicker } from '../components/ExercisePicker'
import { ExerciseSparkline, ProgressPanel } from '../components/ProgressChart'
import { StreakPill, StreakSheet } from '../components/StreakHeatmap'
import { ExerciseThumbnail } from '../components/ExerciseThumbnail'

const pad = (value: number) => String(value).padStart(2, '0')

const weekday = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' })

const longDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  })

const estimated = (weightKg: number, reps: number) =>
  Math.round(weightKg * (1 + reps / 30) * 10) / 10

const volume = (kg: number, reps: number) => Math.round(kg * reps).toLocaleString('en-IN')

/** Sets from the previous workout, formatted for the PREVIOUS column. */
const prevLabel = (exercise: WorkoutExercise, index: number) => {
  const set = exercise.previous?.sets[index]
  if (!set) return '—'
  return `${set.weightKg} × ${set.reps}`
}

const setLabel = (set: { setType: SetType; setNumber: number }, index: number) =>
  set.setType === 'warmup' ? 'W' : String(index + 1)

/* ------------------------------ calendar ------------------------------ */

function CalendarStrip({
  date,
  logged,
  onPick,
}: {
  date: string
  logged: string[]
  onPick: (date: string) => void
}) {
  const start = useMemo(() => {
    const at = new Date(`${date}T00:00:00`)
    const offset = (at.getDay() + 6) % 7
    return shiftDay(date, -offset)
  }, [date])
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, index) => shiftDay(start, index)),
    [start],
  )
  const today = localDay()

  return (
    <div className="cal-strip" role="group" aria-label="Week">
      {days.map((day) => {
        const on = day === date
        return (
          <button
            key={day}
            type="button"
            className={`cal-day${on ? ' on' : ''}${day === today ? ' today' : ''}`}
            onClick={() => onPick(day)}
            aria-pressed={on}
          >
            <span className="cal-dow">{weekday(day).slice(0, 1)}</span>
            <span className="cal-num">{Number(day.slice(8))}</span>
            <span className={`cal-dot${logged.includes(day) ? ' has' : ''}`} />
          </button>
        )
      })}
    </div>
  )
}

/* ----------------------------- rest timer ----------------------------- */

function RestTimer({
  endsAt,
  seconds,
  open,
  onToggle,
  onStart,
  onAdjust,
  onStop,
}: {
  endsAt: number
  seconds: number
  open: boolean
  onToggle: () => void
  onStart: (seconds: number) => void
  onAdjust: (delta: number) => void
  onStop: () => void
}) {
  return (
    <div className={`rest-bar${open ? ' open' : ''}${seconds === 0 ? ' done' : ''}`}>
      <button type="button" className="rest-head" onClick={onToggle} aria-expanded={open}>
        <Timer size={15} strokeWidth={1.5} aria-hidden="true" />
        <span className="rest-time mono">
          {seconds > 0 ? `${Math.floor(seconds / 60)}:${pad(seconds % 60)}` : 'Rest done'}
        </span>
        <span className="muted small">{open ? 'Hide' : 'Rest timer'}</span>
      </button>
      {open && (
        <div className="rest-body">
          {[60, 90, 120, 180].map((preset) => (
            <button
              key={preset}
              type="button"
              className="chip-btn"
              onClick={() => onStart(preset)}
            >
              {preset}s
            </button>
          ))}
          <span className="rest-spacer" />
          <button type="button" className="btn ghost small" onClick={() => onAdjust(-15)}>
            <Minus size={13} strokeWidth={1.5} aria-hidden="true" />
            15
          </button>
          <button type="button" className="btn ghost small" onClick={() => onAdjust(15)}>
            <Plus size={13} strokeWidth={1.5} aria-hidden="true" />
            15
          </button>
          <button type="button" className="btn ghost small" onClick={onStop}>
            <X size={13} strokeWidth={1.5} aria-hidden="true" />
            Skip
          </button>
        </div>
      )}
      {!open && endsAt > 0 && <span className="rest-progress" aria-hidden="true" />}
    </div>
  )
}

/* --------------------------- exercise logger --------------------------- */

function ExerciseCard({
  session,
  exercise,
  catalog,
  onDay,
  onRest,
  onChart,
}: {
  session: WorkoutSession
  exercise: WorkoutExercise
  catalog: Map<string, Exercise>
  onDay: (day: DayLog) => void
  onRest: (seconds: number) => void
  onChart: () => void
}) {
  const meta = catalog.get(exercise.exerciseId)
  const last = exercise.sets[exercise.sets.length - 1]
  const [weight, setWeight] = useState(last ? String(last.weightKg) : '')
  const [reps, setReps] = useState(last ? String(last.reps) : String(exercise.targetReps))
  const [setType, setSetType] = useState<SetType>('working')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const kg = Number(weight)
  const count = Number(reps)
  const preview =
    Number.isFinite(kg) && kg >= 0 && Number.isInteger(count) && count >= 1
      ? estimated(kg, count)
      : 0

  async function logSet() {
    if (busy) return
    if (!Number.isFinite(kg) || kg < 0 || kg > 600)
      return setError('Enter a weight between 0 and 600 kg.')
    if (!Number.isInteger(count) || count < 1 || count > 200)
      return setError('Enter whole reps between 1 and 200.')
    setBusy(true)
    setError('')
    try {
      const result = await send<{ pr: boolean; day: DayLog }>('/api/logs/sets', 'POST', {
        sessionId: session.id,
        exerciseId: exercise.exerciseId,
        setType,
        weightKg: kg,
        reps: count,
      })
      onDay(result.day)
      onRest(exercise.defaultRestSec || 90)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log that set.')
    } finally {
      setBusy(false)
    }
  }

  async function removeSet(id: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await send<{ day?: DayLog }>(`/api/logs/sets/${id}`, 'DELETE')
      if (result.day) onDay(result.day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that set.')
    } finally {
      setBusy(false)
    }
  }

  async function removeExercise() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await send<{ day: DayLog }>(
        `/api/logs/sessions/${session.id}/exercises/${encodeURIComponent(exercise.exerciseId)}`,
        'DELETE',
      )
      onDay(result.day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that movement.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="ex-card">
      <header className="ex-head">
        <ExerciseThumbnail
          name={meta?.name ?? exercise.exerciseId.replace(/_/g, ' ')}
          gifUrl={meta?.gifUrl}
          muscle={meta?.primaryMuscles[0]}
          size="sm"
        />
        <div>
          <h4>{meta?.name ?? exercise.exerciseId.replace(/_/g, ' ')}</h4>
          <div className="ex-tags">
            <span className="tag">
              {titleCase(meta?.primaryMuscles[0] ?? 'full body')}
            </span>
            {meta?.equipment && (
              <span className="tag">
                {meta.equipment === 'body only' ? 'Bodyweight' : titleCase(meta.equipment)}
              </span>
            )}
            <span className="muted small mono">
              target {exercise.targetSets} × {exercise.targetReps}
            </span>
            <ExerciseSparkline
              points={exercise.recent ?? []}
              onOpen={onChart}
              label={meta?.name ?? exercise.exerciseId}
            />
          </div>
        </div>
        <div className="ex-actions">
          <button
            type="button"
            className="btn ghost small"
            onClick={onChart}
            aria-label={`Progress for ${meta?.name ?? exercise.exerciseId}`}
          >
            <BarChart3 size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn ghost small danger"
            onClick={() => void removeExercise()}
            disabled={busy}
            aria-label="Remove exercise"
          >
            <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </header>

      {exercise.previous && (
        <p className="last-time">
          <span className="mono">LAST TIME · {exercise.previous.date}</span>
          {exercise.previous.sets.map((set, index) => (
            <span key={index} className="mono">
              {set.weightKg} kg × {set.reps}
            </span>
          ))}
        </p>
      )}

      <div className="table-wrap">
        <table className="set-table">
          <thead>
            <tr>
              <th>Set</th>
              <th>Previous</th>
              <th>Kg</th>
              <th>Reps</th>
              <th>1RM</th>
              <th aria-label="Done" />
            </tr>
          </thead>
          <tbody>
            {exercise.sets.map((set, index) => (
              <tr key={set.id} className={set.isPr ? 'is-pr' : undefined}>
                <td>
                  <span className={`set-badge${set.setType === 'warmup' ? ' warm' : ''}`}>
                    {setLabel(set, index)}
                  </span>
                </td>
                <td className="mono muted">{prevLabel(exercise, index)}</td>
                <td className="mono">{set.weightKg}</td>
                <td className="mono">{set.reps}</td>
                <td className="mono">{set.estimated1rm}</td>
                <td className="set-done">
                  {set.isPr && (
                    <span className="pr-badge" title="Personal record">
                      <Trophy size={11} strokeWidth={1.6} aria-hidden="true" />
                      PR
                    </span>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void removeSet(set.id)}
                    disabled={busy}
                    aria-label={`Remove set ${index + 1}`}
                  >
                    <X size={13} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
            <tr className="set-input">
              <td>
                <button
                  type="button"
                  className={`set-badge${setType === 'warmup' ? ' warm' : ''}`}
                  onClick={() =>
                    setSetType((current) => (current === 'warmup' ? 'working' : 'warmup'))
                  }
                  title="Toggle warm-up"
                >
                  {setType === 'warmup' ? 'W' : exercise.sets.length + 1}
                </button>
              </td>
              <td className="mono muted">{prevLabel(exercise, exercise.sets.length)}</td>
              <td>
                <input
                  className="set-input-field"
                  inputMode="decimal"
                  placeholder="kg"
                  value={weight}
                  onChange={(event) => setWeight(event.target.value)}
                  aria-label="Weight in kg"
                />
              </td>
              <td>
                <input
                  className="set-input-field"
                  inputMode="numeric"
                  placeholder="reps"
                  value={reps}
                  onChange={(event) => setReps(event.target.value)}
                  aria-label="Reps"
                />
              </td>
              <td className="mono accent">{preview || '—'}</td>
              <td>
                <button
                  type="button"
                  className="check-btn"
                  onClick={() => void logSet()}
                  disabled={busy}
                  aria-label="Complete set"
                >
                  <Check size={15} strokeWidth={2} aria-hidden="true" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {error && <p className="error small">{error}</p>}
    </article>
  )
}

/* ------------------------------ progress ------------------------------ */

function ProgressTab({ catalog }: { catalog: Map<string, Exercise> | null }) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Exercise | null>(null)

  const matches = useMemo(() => {
    if (!catalog || !query.trim()) return []
    return searchExercises([...catalog.values()], query).items.slice(0, 6)
  }, [catalog, query])

  return (
    <div className="progress-tab">
      <div className="section-head tight">
        <h3>Exercise progress</h3>
        <span className="muted small">search any movement</span>
      </div>
      <input
        className="input"
        type="search"
        placeholder="Which movement? bench, squat, curl…"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setPicked(null)
        }}
        aria-label="Search a movement to chart"
      />
      {!!matches.length && !picked && (
        <ul className="progress-picks">
          {matches.map((exercise) => (
            <li key={exercise.id}>
              <button
                type="button"
                className="picker-item"
                onClick={() => {
                  setPicked(exercise)
                  setQuery(exercise.name)
                }}
              >
                <span className="picker-copy">
                  <strong>{exercise.name}</strong>
                  <span className="muted small">
                    {titleCase(exercise.primaryMuscles[0] ?? 'full body')} ·{' '}
                    {exercise.equipment === 'body only'
                      ? 'Bodyweight'
                      : titleCase(exercise.equipment ?? 'Any')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked ? (
        <ProgressPanel exerciseId={picked.id} name={picked.name} />
      ) : (
        !matches.length && (
          <p className="empty small">
            Pick a movement above to see estimated 1RM, top weight and session
            volume over time.
          </p>
        )
      )}
    </div>
  )
}

/* -------------------------------- page -------------------------------- */

export function WorkoutLog() {
  const { me } = useApp()
  const catalog = useCatalog()
  const [tab, setTab] = useState<'log' | 'progress'>('log')
  const [date, setDate] = useState(localDay())
  const [day, setDay] = useState<DayLog | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [picker, setPicker] = useState(false)
  const [chart, setChart] = useState<{ id: string; name: string } | null>(null)
  const [rest, setRest] = useState<{ endsAt: number; duration: number } | null>(null)
  const [restOpen, setRestOpen] = useState(true)
  const [tick, setTick] = useState(Date.now())
  const [routines, setRoutines] = useState<WorkoutRoutine[]>([])
  const [routineFor, setRoutineFor] = useState<WorkoutSession | null>(null)
  const [routineName, setRoutineName] = useState('')
  const [notice, setNotice] = useState('')
  const [streak, setStreak] = useState<WorkoutStreak | null>(null)
  const [streakOpen, setStreakOpen] = useState(false)

  const load = useCallback(async (value: string) => {
    try {
      setError('')
      const data = await api<DayLog>(`/api/logs/by-date?date=${encodeURIComponent(value)}`)
      setDay(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load that day.')
    }
  }, [])

  useEffect(() => {
    if (me?.active) void load(date)
  }, [date, load, me?.active])

  useEffect(() => {
    if (!me?.active) return
    let live = true
    api<{ routines: WorkoutRoutine[] }>('/api/routines')
      .then((data) => {
        if (live) setRoutines(data.routines)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [me?.active])

  // The streak and heatmap follow the day being viewed, so a logged set is
  // reflected as soon as the server returns the updated day.
  useEffect(() => {
    if (!me?.active) return
    let live = true
    const tz = -new Date().getTimezoneOffset()
    api<WorkoutStreak>(`/api/workout/streak?tz_offset=${tz}`)
      .then((data) => {
        if (live) setStreak(data)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [me?.active, day])

  useEffect(() => {
    if (!rest) return
    const timer = window.setInterval(() => setTick(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [rest])

  const restSeconds = rest
    ? Math.max(0, Math.ceil((rest.endsAt - tick) / 1000))
    : 0

  const startRest = (seconds: number) => {
    setRest({ endsAt: Date.now() + seconds * 1000, duration: seconds })
    setTick(Date.now())
    setRestOpen(true)
  }

  async function startSession() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await send<{ day: DayLog }>('/api/logs/sessions', 'POST', { date })
      setDay(result.day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start that workout.')
    } finally {
      setBusy(false)
    }
  }

  async function startFromRoutine(routineId: string) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await send<{ day: DayLog }>('/api/logs/sessions', 'POST', {
        date,
        routineId,
      })
      setDay(result.day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start that routine.')
    } finally {
      setBusy(false)
    }
  }

  function openRoutine(session: WorkoutSession) {
    setRoutineFor(session)
    setRoutineName(session.title || 'My routine')
    setError('')
    setNotice('')
  }

  /** Saves the day's movements, in order, with the sets actually done. */
  async function saveAsRoutine(event: FormEvent) {
    event.preventDefault()
    if (!routineFor || busy) return
    const name = routineName.trim()
    if (name.length < 2) return setError('Give the routine a name.')
    const exercises = routineFor.exercises.map((exercise) => {
      const working = exercise.sets.filter((set) => set.setType !== 'warmup')
      const top = working.reduce<WorkoutSet | null>(
        (best, set) => (!best || set.estimated1rm > best.estimated1rm ? set : best),
        null,
      )
      return {
        exerciseId: exercise.exerciseId,
        targetSets: Math.max(1, Math.min(20, working.length || exercise.targetSets)),
        targetReps: Math.max(1, Math.min(100, top?.reps ?? exercise.targetReps)),
        defaultRestSec: exercise.defaultRestSec || 90,
      }
    })
    if (!exercises.length)
      return setError('Add a movement before saving this day as a routine.')
    setBusy(true)
    setError('')
    try {
      const result = await send<{ routine: WorkoutRoutine }>('/api/routines', 'POST', {
        name,
        exercises,
      })
      setRoutines((current) => [...current, result.routine])
      setRoutineFor(null)
      setNotice(`Saved “${result.routine.name}”. Start a new day from it any time.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that routine.')
    } finally {
      setBusy(false)
    }
  }

  async function addExercises(ids: string[]) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      let sessionId = day?.sessions[0]?.id
      if (!sessionId) {
        const opened = await send<{ sessionId: string }>('/api/logs/sessions', 'POST', {
          date,
        })
        sessionId = opened.sessionId
      }
      const result = await send<{ day: DayLog }>(
        `/api/logs/sessions/${sessionId}/exercises`,
        'POST',
        { exerciseIds: ids },
      )
      setDay(result.day)
      setPicker(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add those movements.')
    } finally {
      setBusy(false)
    }
  }

  const added = useMemo(
    () => day?.sessions.flatMap((session) => session.exercises.map((e) => e.exerciseId)) ?? [],
    [day],
  )

  if (!me?.active) return null

  return (
    <section className="workout-log">
      <div className="wl-tabs" role="tablist" aria-label="My log sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'log'}
          className={tab === 'log' ? 'on' : undefined}
          onClick={() => setTab('log')}
        >
          Log
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'progress'}
          className={tab === 'progress' ? 'on' : undefined}
          onClick={() => setTab('progress')}
        >
          Progress
        </button>
      </div>

      {tab === 'progress' ? (
        <ProgressTab catalog={catalog} />
      ) : (
        <>
          <header className="wl-head">
            <div>
              <span className="eyebrow">Workout log</span>
              <h2 className="display">{longDate(date)}</h2>
            </div>
            <StreakPill data={streak} onOpen={() => setStreakOpen(true)} />
            <div className="date-nav">
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setDate((value) => shiftDay(value, -1))}
                aria-label="Previous day"
              >
                <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
              <input
                className="input date-input"
                type="date"
                value={date}
                onChange={(event) => {
                  if (event.target.value) setDate(event.target.value)
                }}
                aria-label="Workout date"
              />
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setDate((value) => shiftDay(value, 1))}
                aria-label="Next day"
              >
                <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setDate(localDay())}
              >
                Today
              </button>
            </div>
          </header>

          <div className="cal-nav">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDate((value) => shiftDay(value, -7))}
              aria-label="Previous week"
            >
              <ChevronLeft size={15} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <CalendarStrip
              date={date}
              logged={day?.daysWithWorkouts ?? []}
              onPick={setDate}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDate((value) => shiftDay(value, 7))}
              aria-label="Next week"
            >
              <ChevronRight size={15} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <dl className="day-stats">
            <div>
              <dt>Exercises</dt>
              <dd>{day?.stats.exercises ?? 0}</dd>
            </div>
            <div>
              <dt>Working sets</dt>
              <dd>{day?.stats.workingSets ?? 0}</dd>
            </div>
            <div>
              <dt>Volume</dt>
              <dd>{volume(day?.stats.volumeKg ?? 0, 1)} kg</dd>
            </div>
            <div>
              <dt>PRs</dt>
              <dd className={day?.stats.prs ? 'accent' : undefined}>
                {day?.stats.prs ? (
                  <>
                    <Trophy size={13} strokeWidth={1.6} aria-hidden="true" />
                    {day.stats.prs}
                  </>
                ) : (
                  0
                )}
              </dd>
            </div>
          </dl>

          {error && <p className="error">{error}</p>}
          {notice && <p className="notice small">{notice}</p>}

          {!day && !error && <p className="muted small">Loading this day…</p>}

          {day && !day.sessions.length && (
            <div className="empty-card">
              <p className="muted">
                Nothing logged for {date}. Start a workout to add movements and
                sets.
              </p>
              <div className="actions">
                <button type="button" className="btn" onClick={() => void startSession()} disabled={busy}>
                  <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                  Start workout
                </button>
                <button type="button" className="btn ghost" onClick={() => setPicker(true)}>
                  <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                  Add exercise
                </button>
              </div>
              {!!routines.length && (
                <div className="routine-picks">
                  <span className="eyebrow">Start from a routine</span>
                  <div className="chip-row">
                    {routines.map((routine) => (
                      <button
                        key={routine.id}
                        type="button"
                        className="chip-btn"
                        disabled={busy}
                        onClick={() => void startFromRoutine(routine.id)}
                      >
                        {routine.name} · {routine.exercises.length}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {day?.sessions.map((session) => (
            <div className="wl-session" key={session.id}>
              <div className="wl-session-head">
                <h3>{session.title || 'Workout'}</h3>
                <div className="wl-session-tools">
                  <span className="muted small mono">
                    {session.exercises.length}{' '}
                    {session.exercises.length === 1 ? 'movement' : 'movements'}
                  </span>
                  {!!session.exercises.length && (
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => openRoutine(session)}
                    >
                      <Save size={13} strokeWidth={1.5} aria-hidden="true" />
                      Save routine
                    </button>
                  )}
                </div>
              </div>
              {session.exercises.map((exercise) => (
                <ExerciseCard
                  key={`${session.id}-${exercise.exerciseId}`}
                  session={session}
                  exercise={exercise}
                  catalog={catalog ?? new Map()}
                  onDay={setDay}
                  onRest={startRest}
                  onChart={() =>
                    setChart({
                      id: exercise.exerciseId,
                      name:
                        catalog?.get(exercise.exerciseId)?.name ??
                        exercise.exerciseId.replace(/_/g, ' '),
                    })
                  }
                />
              ))}
              <button
                type="button"
                className="btn ghost wl-add"
                onClick={() => setPicker(true)}
              >
                <Plus size={15} strokeWidth={1.5} aria-hidden="true" />
                Add exercise
              </button>
            </div>
          ))}
        </>
      )}

      {routineFor && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Save this day as a routine"
        >
          <form className="picker chart-sheet routine-form" onSubmit={saveAsRoutine}>
            <header className="picker-head">
              <div>
                <span className="eyebrow">Routine</span>
                <h2>Save this day</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setRoutineFor(null)}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>
            <p className="muted small">
              {routineFor.exercises.length}{' '}
              {routineFor.exercises.length === 1 ? 'movement' : 'movements'} with
              their target sets are saved. Start any new day from it.
            </p>
            <label className="field">
              <span>Routine name</span>
              <input
                className="input"
                maxLength={60}
                placeholder="Push — chest & triceps"
                value={routineName}
                onChange={(event) => setRoutineName(event.target.value)}
                autoFocus
              />
            </label>
            <button className="btn" disabled={busy}>
              <Save size={15} strokeWidth={1.5} aria-hidden="true" />
              {busy ? 'Saving…' : 'Save routine'}
            </button>
          </form>
        </div>
      )}

      <ExercisePicker
        open={picker}
        onClose={() => setPicker(false)}
        onAdd={addExercises}
        added={added}
        busy={busy}
      />

      {chart && (
        <div className="picker-scrim" role="dialog" aria-modal="true" aria-label="Exercise progress">
          <div className="picker chart-sheet">
            <header className="picker-head">
              <div>
                <span className="eyebrow">Progress</span>
                <h2>{chart.name}</h2>
              </div>
              <button type="button" className="btn ghost small" onClick={() => setChart(null)}>
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>
            <ProgressPanel exerciseId={chart.id} name={chart.name} />
          </div>
        </div>
      )}

      {streakOpen && streak && (
        <StreakSheet data={streak} onClose={() => setStreakOpen(false)} />
      )}

      {rest && (
        <RestTimer
          endsAt={rest.endsAt}
          seconds={restSeconds}
          open={restOpen}
          onToggle={() => setRestOpen((value) => !value)}
          onStart={startRest}
          onAdjust={(delta) =>
            setRest((current) =>
              current
                ? { ...current, endsAt: current.endsAt + delta * 1000 }
                : current,
            )
          }
          onStop={() => setRest(null)}
        />
      )}
    </section>
  )
}
