import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, FormEvent, SetStateAction } from 'react'
import {
  ArrowLeftRight,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  GripVertical,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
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
import { Link, api, readCached, send, useApp, writeCached } from '../core'
import { localDay, shiftDay } from '../logApi'
import { AiWorkoutVoice, type MatchedVoiceWorkout } from '../components/AiWorkoutVoice'
import { EXERCISE_ID_RE } from '../ai'
import {
  enqueueOfflineWrite,
  haptic,
  isNetworkError,
  scheduleUndoableDelete,
  useOfflineQueue,
  useRestTimer,
} from '../floorState'
import { useCatalog } from '../catalog'
import {
  QUICK_PRACTICE_SPLITS,
  exerciseDisplayName,
} from '../../data/indianExerciseAliases'
import { searchExercises } from '../exerciseSearch'
import { sortByPopularity } from '../popularity'
import { titleCase } from './Library'
import { Anatomy } from '../components/Anatomy'
import { ExercisePicker } from '../components/ExercisePicker'
import { ExerciseSparkline, ProgressPanel } from '../components/ProgressChart'
import { StreakPill, StreakSheet } from '../components/StreakHeatmap'
import { hasHasaneyGif, resolveExerciseGifUrl } from '../../utils/exerciseMedia'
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

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const SET_TYPE_CYCLE: SetType[] = ['working', 'warmup', 'dropset', 'failure']

const nextSetType = (current: SetType): SetType =>
  SET_TYPE_CYCLE[(SET_TYPE_CYCLE.indexOf(current) + 1) % SET_TYPE_CYCLE.length]!

const estimated = (weightKg: number, reps: number) =>
  Math.round(weightKg * (1 + reps / 30) * 10) / 10

function withSessionStats(day: DayLog, sessions: WorkoutSession[]): DayLog {
  let exercises = 0
  let workingSets = 0
  let volumeKg = 0
  let prs = 0
  for (const s of sessions) {
    exercises += s.exercises.length
    for (const ex of s.exercises) {
      for (const st of ex.sets) {
        if (st.setType !== 'warmup') workingSets += 1
        volumeKg += st.weightKg * st.reps
        if (st.isPr) prs += 1
      }
    }
  }
  return {
    ...day,
    sessions,
    stats: {
      exercises,
      workingSets,
      volumeKg: Math.round(volumeKg),
      prs,
    },
  }
}

const volume = (kg: number, reps: number) => Math.round(kg * reps).toLocaleString('en-IN')

/** Sets from the previous workout, formatted for the PREVIOUS column. */
const prevLabel = (exercise: WorkoutExercise, index: number) => {
  const set = exercise.previous?.sets[index]
  if (!set) return '—'
  return `${set.weightKg} × ${set.reps}`
}

const setLabel = (set: { setType: SetType; setNumber: number }, index: number) => {
  if (set.setType === 'warmup') return 'W'
  if (set.setType === 'dropset') return 'D'
  if (set.setType === 'failure') return 'F'
  return String(index + 1)
}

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
  duration,
  seconds,
  open,
  onToggle,
  onStart,
  onAdjust,
  onStop,
}: {
  endsAt: number
  duration: number
  seconds: number
  open: boolean
  onToggle: () => void
  onStart: (seconds: number) => void
  onAdjust: (delta: number) => void
  onStop: () => void
}) {
  const pct = duration > 0 ? Math.max(0, Math.min(100, (seconds / duration) * 100)) : 0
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
      {endsAt > 0 && (
        <span
          className="rest-progress"
          style={{ width: `${pct}%` }}
          aria-hidden="true"
        />
      )}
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
  onNotice,
}: {
  session: WorkoutSession
  exercise: WorkoutExercise
  catalog: Map<string, Exercise>
  onDay: Dispatch<SetStateAction<DayLog | null>>
  onRest: (seconds: number, label?: string) => void
  onChart: () => void
  onNotice?: (message: string) => void
}) {
  const { reload } = useApp()
  const catalogItem = catalog.get(exercise.exerciseId)
  const displayLabel = catalogItem
    ? exerciseDisplayName(catalogItem)
    : { primary: exercise.exerciseId.replace(/_/g, ' '), subtitle: null }
  const last = exercise.sets[exercise.sets.length - 1]
  const prevNext =
    exercise.previous?.sets[exercise.sets.length] ?? exercise.previous?.sets[0]
  const seedSet = last ?? prevNext
  const [weight, setWeight] = useState(seedSet ? String(seedSet.weightKg) : '')
  const [reps, setReps] = useState(
    seedSet ? String(seedSet.reps) : String(exercise.targetReps),
  )
  const [gifPaused, setGifPaused] = useState(false)
  // The sets table stays folded away until the card's arrow is tapped.
  const [setsOpen, setSetsOpen] = useState(false)

  useEffect(() => {
    const curLast = exercise.sets[exercise.sets.length - 1]
    const curPrev =
      exercise.previous?.sets[exercise.sets.length] ?? exercise.previous?.sets[0]
    const nextSeed = curLast ?? curPrev
    if (nextSeed) {
      setWeight(String(nextSeed.weightKg))
      setReps(String(nextSeed.reps))
    }
  }, [exercise.sets.length, exercise.previous?.date])
  const [rpe, setRpe] = useState('')
  const [setType, setSetType] = useState<SetType>('working')
  const [editingSetId, setEditingSetId] = useState<string | null>(null)
  const [editWeight, setEditWeight] = useState('')
  const [editReps, setEditReps] = useState('')
  const [editRpe, setEditRpe] = useState('')
  const [editType, setEditType] = useState<SetType>('working')
  const [editTargets, setEditTargets] = useState(false)
  const [targetSets, setTargetSets] = useState(String(exercise.targetSets))
  const [targetReps, setTargetReps] = useState(String(exercise.targetReps))
  const [restSec, setRestSec] = useState(String(exercise.defaultRestSec))
  const [busy, setBusy] = useState(false)
  const [prFlash, setPrFlash] = useState(false)
  const [error, setError] = useState('')

  const kg = Number(weight)
  const count = Number(reps)
  const preview =
    Number.isFinite(kg) && kg >= 0 && Number.isInteger(count) && count >= 1
      ? estimated(kg, count)
      : 0

  function adjustWeight(delta: number) {
    const base = Number.isFinite(Number(weight)) && weight.trim() !== '' ? Number(weight) : 0
    const next = Math.max(0, Math.min(600, Math.round((base + delta) * 10) / 10))
    setWeight(String(next))
  }

  function adjustReps(delta: number) {
    const base = Number.isFinite(Number(reps)) && reps.trim() !== '' ? Math.round(Number(reps)) : exercise.targetReps || 8
    const next = Math.max(1, Math.min(200, base + delta))
    setReps(String(next))
  }

  async function logSet() {
    if (!Number.isFinite(kg) || kg < 0 || kg > 600)
      return setError('Enter a weight between 0 and 600 kg.')
    if (!Number.isInteger(count) || count < 1 || count > 200)
      return setError('Enter whole reps between 1 and 200.')
    const parsedRpe = rpe.trim() ? Number(rpe) : null
    if (parsedRpe !== null && (!Number.isFinite(parsedRpe) || parsedRpe < 1 || parsedRpe > 10))
      return setError('RPE runs from 1 to 10.')

    setError('')
    const payload = {
      sessionId: session.id,
      exerciseId: exercise.exerciseId,
      setType,
      weightKg: kg,
      reps: count,
      ...(parsedRpe !== null ? { rpe: parsedRpe } : {}),
    }

    const est = estimated(kg, count)
    const bestPrior = Math.max(
      0,
      ...exercise.sets.map((s) => s.estimated1rm),
      ...(exercise.previous?.sets.map((s) => estimated(s.weightKg, s.reps)) ?? []),
      ...(exercise.recent?.map((p) => p.best1rm) ?? []),
    )
    const optimisticPr = setType === 'working' && bestPrior > 0 && est > bestPrior
    const optimisticSet: WorkoutSet = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sessionId: session.id,
      exerciseId: exercise.exerciseId,
      setNumber: exercise.sets.length + 1,
      setType,
      weightKg: kg,
      reps: count,
      rpe: parsedRpe,
      estimated1rm: est,
      isPr: optimisticPr,
      completedAt: Date.now(),
    }

    let snapshot: DayLog | null = null
    onDay((prev) => {
      snapshot = prev
      if (!prev) return prev
      const nextSessions = prev.sessions.map((s) =>
        s.id === session.id
          ? {
              ...s,
              exercises: s.exercises.map((ex) =>
                ex.exerciseId === exercise.exerciseId
                  ? { ...ex, sets: [...ex.sets, optimisticSet] }
                  : ex,
              ),
            }
          : s,
      )
      return {
        ...prev,
        sessions: nextSessions,
        stats: {
          ...prev.stats,
          workingSets: prev.stats.workingSets + (setType === 'warmup' ? 0 : 1),
          volumeKg: Math.round(prev.stats.volumeKg + kg * count),
          prs: prev.stats.prs + (optimisticPr ? 1 : 0),
        },
      }
    })

    haptic(optimisticPr ? [35, 35, 70] : 25)
    if (optimisticPr) {
      setPrFlash(true)
      window.setTimeout(() => setPrFlash(false), 3500)
    }
    onRest(exercise.defaultRestSec || 90, displayLabel.primary)
    setRpe('')

    try {
      const result = await send<{ pr: boolean; day: DayLog }>('/api/logs/sets', 'POST', payload)
      onDay(result.day)
      if (result.pr && !optimisticPr) {
        haptic([35, 35, 70])
        setPrFlash(true)
        window.setTimeout(() => setPrFlash(false), 3500)
      }
      void reload()
    } catch (e) {
      if (isNetworkError(e)) {
        enqueueOfflineWrite({
          kind: 'workout-set',
          url: '/api/logs/sets',
          method: 'POST',
          body: payload,
        })
        onNotice?.('Saved offline · Will sync when connection returns.')
      } else {
        if (snapshot) onDay(snapshot)
        setError(e instanceof Error ? e.message : 'Could not log that set.')
      }
    }
  }

  function startEditSet(set: WorkoutSet) {
    setEditingSetId(set.id)
    setEditWeight(String(set.weightKg))
    setEditReps(String(set.reps))
    setEditRpe(set.rpe !== null ? String(set.rpe) : '')
    setEditType(set.setType)
    setError('')
  }

  async function saveEditSet(id: string) {
    if (busy) return
    const nextKg = Number(editWeight)
    const nextReps = Number(editReps)
    if (!Number.isFinite(nextKg) || nextKg < 0 || nextKg > 600)
      return setError('Enter a weight between 0 and 600 kg.')
    if (!Number.isInteger(nextReps) || nextReps < 1 || nextReps > 200)
      return setError('Enter whole reps between 1 and 200.')
    const parsedRpe = editRpe.trim() ? Number(editRpe) : null
    if (parsedRpe !== null && (!Number.isFinite(parsedRpe) || parsedRpe < 1 || parsedRpe > 10))
      return setError('RPE runs from 1 to 10.')
    setBusy(true)
    setError('')
    try {
      const result = await send<{ day: DayLog }>('/api/logs/sets', 'POST', {
        id,
        sessionId: session.id,
        exerciseId: exercise.exerciseId,
        setType: editType,
        weightKg: nextKg,
        reps: nextReps,
        rpe: parsedRpe,
      })
      setEditingSetId(null)
      onDay(result.day)
      void reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update that set.')
    } finally {
      setBusy(false)
    }
  }

  async function saveTargets(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const sets = Number(targetSets)
    const repsVal = Number(targetReps)
    const rest = Number(restSec)
    if (!Number.isInteger(sets) || sets < 1 || sets > 20)
      return setError('Target sets run from 1 to 20.')
    if (!Number.isInteger(repsVal) || repsVal < 1 || repsVal > 100)
      return setError('Target reps run from 1 to 100.')
    if (!Number.isFinite(rest) || rest < 0 || rest > 900)
      return setError('Rest seconds run from 0 to 900.')
    setBusy(true)
    setError('')
    try {
      const result = await send<{ day: DayLog }>(
        `/api/logs/sessions/${session.id}/exercises/${encodeURIComponent(exercise.exerciseId)}`,
        'PATCH',
        { targetSets: sets, targetReps: repsVal, defaultRestSec: Math.round(rest) },
      )
      setEditTargets(false)
      onDay(result.day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update targets.')
    } finally {
      setBusy(false)
    }
  }

  function removeSet(id: string) {
    const targetSet = exercise.sets.find((s) => s.id === id)
    if (!targetSet) return
    setError('')
    let deletedIndex = -1
    onDay((prev) => {
      if (!prev) return prev
      const nextSessions = prev.sessions.map((s) => {
        if (s.id !== session.id) return s
        return {
          ...s,
          exercises: s.exercises.map((ex) => {
            if (ex.exerciseId !== exercise.exerciseId) return ex
            const idx = ex.sets.findIndex((st) => st.id === id)
            if (idx >= 0) deletedIndex = idx
            return { ...ex, sets: ex.sets.filter((st) => st.id !== id) }
          }),
        }
      })
      const nextDay = withSessionStats(prev, nextSessions)
      writeCached(`workout:${prev.date}`, nextDay)
      return nextDay
    })

    const restore = () => {
      onDay((prev) => {
        if (!prev) return prev
        const nextSessions = prev.sessions.map((s) => {
          if (s.id !== session.id) return s
          return {
            ...s,
            exercises: s.exercises.map((ex) => {
              if (ex.exerciseId !== exercise.exerciseId) return ex
              if (ex.sets.some((st) => st.id === id)) return ex
              const nextSets = [...ex.sets]
              const at =
                deletedIndex >= 0
                  ? Math.min(deletedIndex, nextSets.length)
                  : nextSets.length
              nextSets.splice(at, 0, targetSet)
              return { ...ex, sets: nextSets }
            }),
          }
        })
        const nextDay = withSessionStats(prev, nextSessions)
        writeCached(`workout:${prev.date}`, nextDay)
        return nextDay
      })
    }

    scheduleUndoableDelete({
      label: `Removed set (${targetSet.weightKg}kg × ${targetSet.reps})`,
      durationMs: 4000,
      onRestore: () => {
        restore()
        onNotice?.(`Restored set on ${displayLabel.primary}.`)
      },
      onCommit: async () => {
        if (id.startsWith('local-')) return
        try {
          const result = await send<{ day?: DayLog }>(`/api/logs/sets/${id}`, 'DELETE')
          if (result.day) {
            onDay(result.day)
            writeCached(`workout:${result.day.date}`, result.day)
          }
          void reload()
        } catch (err) {
          if (isNetworkError(err)) {
            enqueueOfflineWrite({
              kind: 'workout-set',
              url: `/api/logs/sets/${id}`,
              method: 'DELETE',
              body: undefined,
            })
            return
          }
          throw err
        }
      },
      onCommitError: (err) => {
        restore()
        setError(err instanceof Error ? err.message : 'Could not remove that set.')
      },
    })
  }

  function removeExercise() {
    setError('')
    let deletedIndex = -1
    const snapshotExercise = exercise
    onDay((prev) => {
      if (!prev) return prev
      const nextSessions = prev.sessions.map((s) => {
        if (s.id !== session.id) return s
        const idx = s.exercises.findIndex((ex) => ex.exerciseId === exercise.exerciseId)
        if (idx >= 0) deletedIndex = idx
        return {
          ...s,
          exercises: s.exercises.filter((ex) => ex.exerciseId !== exercise.exerciseId),
        }
      })
      const nextDay = withSessionStats(prev, nextSessions)
      writeCached(`workout:${prev.date}`, nextDay)
      return nextDay
    })

    const restore = () => {
      onDay((prev) => {
        if (!prev) return prev
        const nextSessions = prev.sessions.map((s) => {
          if (s.id !== session.id) return s
          if (s.exercises.some((ex) => ex.exerciseId === snapshotExercise.exerciseId))
            return s
          const nextExercises = [...s.exercises]
          const at =
            deletedIndex >= 0
              ? Math.min(deletedIndex, nextExercises.length)
              : nextExercises.length
          nextExercises.splice(at, 0, snapshotExercise)
          return { ...s, exercises: nextExercises }
        })
        const nextDay = withSessionStats(prev, nextSessions)
        writeCached(`workout:${prev.date}`, nextDay)
        return nextDay
      })
    }

    scheduleUndoableDelete({
      label: `Removed ${displayLabel.primary}`,
      durationMs: 4000,
      onRestore: () => {
        restore()
        onNotice?.(`Restored ${displayLabel.primary}.`)
      },
      onCommit: async () => {
        const result = await send<{ day: DayLog }>(
          `/api/logs/sessions/${session.id}/exercises/${encodeURIComponent(exercise.exerciseId)}`,
          'DELETE',
        )
        onDay(result.day)
        writeCached(`workout:${result.day.date}`, result.day)
        void reload()
      },
      onCommitError: (err) => {
        restore()
        setError(err instanceof Error ? err.message : 'Could not remove that movement.')
      },
    })
  }

  return (
    <article className="ex-card">
      <header className="ex-head">
        <ExerciseThumbnail
          name={displayLabel.primary}
          gifUrl={resolveExerciseGifUrl(catalogItem)}
          fallbackImages={[]}
          muscle={catalogItem?.primaryMuscles[0]}
          size="sm"
          paused={gifPaused}
          onTogglePlay={() => setGifPaused((p) => !p)}
        />
        <div>
          <h4>{displayLabel.primary}</h4>
          {displayLabel.subtitle && (
            <p className="muted small jf-catalog-sub">{displayLabel.subtitle}</p>
          )}
          <div className="ex-tags">
            <span className="tag">
              {titleCase(catalogItem?.primaryMuscles[0] ?? 'full body')}
            </span>
            {catalogItem?.equipment && (
              <span className="tag">
                {catalogItem.equipment === 'body only'
                  ? 'Bodyweight'
                  : titleCase(catalogItem.equipment)}
              </span>
            )}
            <button
              type="button"
              className={`chip-btn target-chip${
                exercise.sets.filter((s) => s.setType !== 'warmup').length >=
                exercise.targetSets
                  ? ' on'
                  : ''
              }`}
              onClick={() => {
                setTargetSets(String(exercise.targetSets))
                setTargetReps(String(exercise.targetReps))
                setRestSec(String(exercise.defaultRestSec))
                setEditTargets((v) => !v)
              }}
              title="Edit target sets, reps, and rest"
            >
              <SlidersHorizontal size={11} strokeWidth={1.6} aria-hidden="true" />
              {exercise.sets.filter((s) => s.setType !== 'warmup').length}/
              {exercise.targetSets} sets · {exercise.targetReps} reps ·{' '}
              {exercise.defaultRestSec}s
            </button>
            <ExerciseSparkline
              points={exercise.recent ?? []}
              onOpen={onChart}
              label={catalogItem?.name ?? exercise.exerciseId}
            />
          </div>
        </div>
        <div className="ex-actions">
          <button
            type="button"
            className={`btn ghost small ex-toggle${setsOpen ? ' open' : ''}`}
            onClick={() => setSetsOpen((value) => !value)}
            aria-expanded={setsOpen}
            aria-controls={`sets-${exercise.exerciseId}`}
            aria-label={`${setsOpen ? 'Hide' : 'Show'} sets for ${
              catalogItem?.name ?? exercise.exerciseId
            }`}
          >
            <span className="ex-arrow" aria-hidden="true">
              {setsOpen ? '▾' : '▸'}
            </span>
            <span className="ex-set-count">{exercise.sets.length}</span>
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={onChart}
            aria-label={`Progress for ${catalogItem?.name ?? exercise.exerciseId}`}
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

      {editTargets && (
        <form className="target-editor" onSubmit={saveTargets}>
          <label className="field">
            <span>Sets</span>
            <input
              className="input"
              inputMode="numeric"
              value={targetSets}
              onChange={(event) => setTargetSets(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Reps</span>
            <input
              className="input"
              inputMode="numeric"
              value={targetReps}
              onChange={(event) => setTargetReps(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Rest (sec)</span>
            <input
              className="input"
              inputMode="numeric"
              value={restSec}
              onChange={(event) => setRestSec(event.target.value)}
            />
          </label>
          <button className="btn small" disabled={busy}>
            <Check size={14} strokeWidth={1.6} aria-hidden="true" />
            Save
          </button>
        </form>
      )}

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

      {prFlash && (
        <div className="pr-celebration" role="status" aria-live="polite">
          <Trophy size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>New PR unlocked on {displayLabel.primary}!</span>
        </div>
      )}

      {setsOpen && (
      <div className="table-wrap" id={`sets-${exercise.exerciseId}`}>
        <table className="set-table">
          <thead>
            <tr>
              <th>Set</th>
              <th>Previous</th>
              <th>Kg</th>
              <th>Reps</th>
              <th>RPE</th>
              <th>1RM</th>
              <th aria-label="Done" />
            </tr>
          </thead>
          <tbody>
            {exercise.sets.map((set, index) =>
              editingSetId === set.id ? (
                <tr key={set.id} className="set-input">
                  <td>
                    <button
                      type="button"
                      className={`set-badge${editType !== 'working' ? ' warm' : ''}`}
                      onClick={() => setEditType(nextSetType(editType))}
                      title={`Type: ${editType} (click to cycle)`}
                    >
                      {setLabel({ setType: editType, setNumber: index + 1 }, index)}
                    </button>
                  </td>
                  <td className="mono muted">{prevLabel(exercise, index)}</td>
                  <td>
                    <input
                      className="set-input-field"
                      inputMode="decimal"
                      value={editWeight}
                      onChange={(event) => setEditWeight(event.target.value)}
                      aria-label="Edit weight in kg"
                    />
                  </td>
                  <td>
                    <input
                      className="set-input-field"
                      inputMode="numeric"
                      value={editReps}
                      onChange={(event) => setEditReps(event.target.value)}
                      aria-label="Edit reps"
                    />
                  </td>
                  <td>
                    <input
                      className="set-input-field"
                      inputMode="decimal"
                      placeholder="—"
                      value={editRpe}
                      onChange={(event) => setEditRpe(event.target.value)}
                      aria-label="Edit RPE"
                    />
                  </td>
                  <td className="mono accent">
                    {Number.isFinite(Number(editWeight)) && Number(editReps) >= 1
                      ? estimated(Number(editWeight), Number(editReps))
                      : '—'}
                  </td>
                  <td className="set-done">
                    <button
                      type="button"
                      className="check-btn"
                      onClick={() => void saveEditSet(set.id)}
                      disabled={busy}
                      aria-label="Save set edit"
                    >
                      <Check size={14} strokeWidth={2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setEditingSetId(null)}
                      disabled={busy}
                      aria-label="Cancel edit"
                    >
                      <X size={13} strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={set.id} className={set.isPr ? 'is-pr' : undefined}>
                  <td>
                    <span className={`set-badge${set.setType !== 'working' ? ' warm' : ''}`}>
                      {setLabel(set, index)}
                    </span>
                  </td>
                  <td className="mono muted">{prevLabel(exercise, index)}</td>
                  <td className="mono">{set.weightKg}</td>
                  <td className="mono">{set.reps}</td>
                  <td className="mono muted">{set.rpe ?? '—'}</td>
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
                      onClick={() => startEditSet(set)}
                      disabled={busy}
                      aria-label={`Edit set ${index + 1}`}
                      title="Edit set"
                    >
                      <Pencil size={12} strokeWidth={1.6} aria-hidden="true" />
                    </button>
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
              ),
            )}
            <tr className="set-input">
              <td>
                <button
                  type="button"
                  className={`set-badge${setType !== 'working' ? ' warm' : ''}`}
                  onClick={() => setSetType((current) => nextSetType(current))}
                  title={`Type: ${setType} (click to cycle working / warmup / dropset / failure)`}
                >
                  {setType === 'working'
                    ? exercise.sets.length + 1
                    : setLabel({ setType, setNumber: exercise.sets.length + 1 }, exercise.sets.length)}
                </button>
              </td>
              <td className="mono muted">{prevLabel(exercise, exercise.sets.length)}</td>
              <td>
                <div className="set-stepper-cell">
                  <input
                    className="set-input-field"
                    inputMode="decimal"
                    placeholder="kg"
                    value={weight}
                    onChange={(event) => setWeight(event.target.value)}
                    aria-label="Weight in kg"
                  />
                  <div className="set-stepper-row">
                    <button
                      type="button"
                      className="set-step-btn"
                      onClick={() => adjustWeight(-2.5)}
                      aria-label="Decrease weight by 2.5 kg"
                    >
                      −2.5
                    </button>
                    <button
                      type="button"
                      className="set-step-btn"
                      onClick={() => adjustWeight(2.5)}
                      aria-label="Increase weight by 2.5 kg"
                    >
                      +2.5
                    </button>
                  </div>
                </div>
              </td>
              <td>
                <div className="set-stepper-cell">
                  <input
                    className="set-input-field"
                    inputMode="numeric"
                    placeholder="reps"
                    value={reps}
                    onChange={(event) => setReps(event.target.value)}
                    aria-label="Reps"
                  />
                  <div className="set-stepper-row">
                    <button
                      type="button"
                      className="set-step-btn"
                      onClick={() => adjustReps(-1)}
                      aria-label="Decrease reps by 1"
                    >
                      −1
                    </button>
                    <button
                      type="button"
                      className="set-step-btn"
                      onClick={() => adjustReps(1)}
                      aria-label="Increase reps by 1"
                    >
                      +1
                    </button>
                  </div>
                </div>
              </td>
              <td>
                <input
                  className="set-input-field"
                  inputMode="decimal"
                  placeholder="RPE"
                  value={rpe}
                  onChange={(event) => setRpe(event.target.value)}
                  aria-label="RPE (1-10)"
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
      )}
      {error && <p className="error small">{error}</p>}
    </article>
  )
}

/* ------------------------------ session block ------------------------------ */

function SessionHeader({
  session,
  busy,
  onSaveMeta,
  onComplete,
  onSaveRoutine,
  onDeleteSession,
}: {
  session: WorkoutSession
  busy: boolean
  onSaveMeta: (sessionId: string, patch: { title?: string; notes?: string }) => Promise<void>
  onComplete: (session: WorkoutSession) => Promise<void>
  onSaveRoutine: (session: WorkoutSession) => void
  onDeleteSession: (session: WorkoutSession) => void
}) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(session.title)
  const [notes, setNotes] = useState(session.notes)

  useEffect(() => {
    setTitle(session.title)
    setNotes(session.notes)
    setEditing(false)
  }, [session.id, session.title, session.notes])

  async function save(event: FormEvent) {
    event.preventDefault()
    await onSaveMeta(session.id, { title, notes })
    setEditing(false)
  }

  const doneSets = session.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.setType !== 'warmup').length,
    0,
  )
  const targetTotalSets = session.exercises.reduce(
    (sum, ex) => sum + Math.max(1, ex.targetSets),
    0,
  )
  const sessionPct =
    targetTotalSets > 0 ? Math.min(100, Math.round((doneSets / targetTotalSets) * 100)) : 0

  return (
    <div className="wl-session-block-head">
      <div className="wl-session-head">
        <div>
          <h3>{session.title || 'Workout'}</h3>
          {session.notes && !editing && <p className="muted small">{session.notes}</p>}
        </div>
        <div className="wl-session-tools">
          <span className="muted small mono">
            {session.exercises.length}{' '}
            {session.exercises.length === 1 ? 'movement' : 'movements'}
            {targetTotalSets > 0 ? ` · ${doneSets}/${targetTotalSets} sets` : ''}
            {session.completedAt ? ` · ${Math.max(1, Math.round(session.durationSec / 60))} min` : ''}
          </span>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setEditing((v) => !v)}
            title="Edit session title and notes"
          >
            <Pencil size={13} strokeWidth={1.5} aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            className={`btn ghost small${session.completedAt ? ' on' : ''}`}
            disabled={busy}
            onClick={() => void onComplete(session)}
          >
            <Clock size={13} strokeWidth={1.5} aria-hidden="true" />
            {session.completedAt ? 'Completed' : 'Finish'}
          </button>
          {!!session.exercises.length && (
            <button
              type="button"
              className="btn ghost small"
              onClick={() => onSaveRoutine(session)}
            >
              <Save size={13} strokeWidth={1.5} aria-hidden="true" />
              Save routine
            </button>
          )}
          <button
            type="button"
            className="btn ghost small danger"
            disabled={busy}
            onClick={() => onDeleteSession(session)}
            aria-label="Delete workout session"
          >
            <Trash2 size={13} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      {targetTotalSets > 0 && (
        <div
          className="jf-session-progress"
          role="progressbar"
          aria-valuenow={sessionPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Session set completion"
        >
          <span style={{ width: `${sessionPct}%` }} />
        </div>
      )}

      {editing && (
        <form className="session-meta-form" onSubmit={save}>
          <label className="field">
            <span>Session title</span>
            <input
              className="input"
              maxLength={80}
              placeholder="Push day, heavy squats…"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Notes</span>
            <input
              className="input"
              maxLength={500}
              placeholder="Energy, cues, PR thoughts…"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
          <button className="btn small" disabled={busy}>
            <Check size={14} strokeWidth={1.5} aria-hidden="true" />
            Save details
          </button>
        </form>
      )}
    </div>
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

function routinePreviewExercise(
  routine: WorkoutRoutine,
  catalog: Map<string, Exercise> | null,
): Exercise | null {
  if (!catalog || !routine.exercises.length) return null
  const primary = new Set<string>()
  const secondary = new Set<string>()
  for (const item of routine.exercises) {
    const ex = catalog.get(item.exerciseId)
    if (!ex) continue
    for (const m of ex.primaryMuscles) primary.add(m)
    for (const m of ex.secondaryMuscles) secondary.add(m)
  }
  if (!primary.size && !secondary.size) return null
  return {
    id: `preview-${routine.id}`,
    name: routine.name,
    category: 'strength',
    primaryMuscles: [...primary],
    secondaryMuscles: [...secondary],
    equipment: null,
    level: 'intermediate',
    force: null,
    mechanic: null,
    instructions: [],
    images: [],
  }
}

export function WorkoutLog() {
  const { me, reload } = useApp()
  const catalog = useCatalog()
  const [tab, setTab] = useState<'find' | 'planned' | 'instant' | 'progress'>('planned')
  const [planView, setPlanView] = useState<'overview' | 'details'>('overview')
  const [date, setDate] = useState(localDay())
  const [day, setDay] = useState<DayLog | null>(() =>
    readCached<DayLog>(`workout:${localDay()}`),
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [picker, setPicker] = useState(false)
  const [dayBuilderOpen, setDayBuilderOpen] = useState(false)
  const [dayBuilderName, setDayBuilderName] = useState('')
  const [dayBuilderWeekday, setDayBuilderWeekday] = useState<string>('1')
  const [dayBuilderQuery, setDayBuilderQuery] = useState('')
  const [dayBuilderIds, setDayBuilderIds] = useState<string[]>([])
  const [findQuery, setFindQuery] = useState('')
  const [chart, setChart] = useState<{ id: string; name: string } | null>(null)
  const { rest, secondsLeft: restSeconds, startRest: triggerRest, adjustRest, stopRest } =
    useRestTimer()
  const [restOpen, setRestOpen] = useState(true)
  const [routines, setRoutines] = useState<WorkoutRoutine[]>(() =>
    readCached<WorkoutRoutine[]>('routines-v1') ?? [],
  )
  const [routineFor, setRoutineFor] = useState<WorkoutSession | null>(null)
  const [routineName, setRoutineName] = useState('')
  const [routineDay, setRoutineDay] = useState<string>('')
  const [notice, setNotice] = useState('')
  const [streak, setStreak] = useState<WorkoutStreak | null>(() =>
    readCached<WorkoutStreak>('streak-v1'),
  )
  const [streakOpen, setStreakOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<WorkoutSession | null>(null)
  const autoSwitched = useRef(false)

  const load = useCallback(async (value: string) => {
    const cachedDay = readCached<DayLog>(`workout:${value}`)
    if (cachedDay) {
      setDay(cachedDay)
      if (!autoSwitched.current && cachedDay.sessions.some((s) => s.exercises.length > 0)) {
        autoSwitched.current = true
        setPlanView('details')
      }
    }
    try {
      setError('')
      const data = await api<DayLog>(`/api/logs/by-date?date=${encodeURIComponent(value)}`)
      setDay(data)
      writeCached(`workout:${value}`, data)
      if (!autoSwitched.current && data.sessions.some((s) => s.exercises.length > 0)) {
        autoSwitched.current = true
        setPlanView('details')
      }
    } catch (e) {
      if (!cachedDay) setError(e instanceof Error ? e.message : 'Could not load that day.')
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
        if (!live) return
        setRoutines(data.routines)
        writeCached('routines-v1', data.routines)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [me?.active])

  // The streak and heatmap follow the day being viewed, so a logged set is
  // reflected as soon as the server returns the updated day.
  // Wait for the day to load. Without this the streak was fetched once on
  // mount and again when the day arrived, two calls on every first Me tap.
  useEffect(() => {
    if (!me?.active || !day) return
    let live = true
    const tz = -new Date().getTimezoneOffset()
    api<WorkoutStreak>(`/api/workout/streak?tz_offset=${tz}`)
      .then((data) => {
        if (!live) return
        setStreak(data)
        writeCached('streak-v1', data)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [me?.active, day])

  const startRest = useCallback(
    (seconds: number, label = 'Rest timer') => {
      triggerRest(seconds, label)
      setRestOpen(true)
    },
    [triggerRest],
  )

  useOfflineQueue(
    useCallback(
      (kinds: Set<'workout-set' | 'diet-log'>) => {
        if (kinds.has('workout-set')) {
          setNotice('Offline sets synced to cloud.')
          void load(date)
        }
      },
      [date, load],
    ),
  )

  // Keep the screen awake while an incomplete workout session is active on the floor.
  const wakeActive = Boolean(
    me?.active && day?.sessions.some((s) => s.exercises.length > 0 && !s.completedAt),
  )
  useEffect(() => {
    if (!wakeActive) return
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> }
    }
    if (!nav.wakeLock?.request) return
    let sentinel: { release: () => Promise<void> } | null = null
    let cancelled = false

    const acquire = () => {
      if (cancelled || document.visibilityState !== 'visible') return
      void nav.wakeLock
        ?.request('screen')
        .then((s) => {
          if (cancelled) {
            void s.release().catch(() => undefined)
          } else {
            sentinel = s
          }
        })
        .catch(() => undefined)
    }

    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', acquire)
      if (sentinel) void sentinel.release().catch(() => undefined)
    }
  }, [wakeActive])

  async function startSession(repeatLast = false) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await send<{ day: DayLog }>('/api/logs/sessions', 'POST', {
        date,
        ...(repeatLast ? { repeatLast: true } : {}),
      })
      setDay(result.day)
      setTab('planned')
      setPlanView('details')
      if (repeatLast) {
        const count = result.day.sessions[0]?.exercises.length ?? 0
        setNotice(
          count > 0
            ? `Loaded ${count} exercises from your last workout.`
            : 'No previous workout found — started a fresh session.',
        )
      }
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
      setTab('planned')
      setPlanView('details')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start that routine.')
    } finally {
      setBusy(false)
    }
  }

  async function updateSessionMeta(
    sessionId: string,
    patch: { title?: string; notes?: string },
  ) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await send<{ day: DayLog }>(
        `/api/logs/sessions/${sessionId}`,
        'PATCH',
        patch,
      )
      setDay(result.day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save session details.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleCompleteSession(session: WorkoutSession) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await send<{ day: DayLog }>(
        `/api/logs/sessions/${session.id}`,
        'PATCH',
        { completed: !session.completedAt },
      )
      setDay(result.day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update session.')
    } finally {
      setBusy(false)
    }
  }

  function removeSession(sessionId: string) {
    setError('')
    let deletedIndex = -1
    let removedSession: WorkoutSession | undefined
    setDay((prev) => {
      if (!prev) return prev
      const idx = prev.sessions.findIndex((s) => s.id === sessionId)
      if (idx >= 0) {
        deletedIndex = idx
        removedSession = prev.sessions[idx]
      }
      const nextDay = withSessionStats(
        prev,
        prev.sessions.filter((s) => s.id !== sessionId),
      )
      writeCached(`workout:${prev.date}`, nextDay)
      return nextDay
    })

    const restore = () => {
      if (!removedSession) return
      const restored = removedSession
      setDay((prev) => {
        if (!prev || prev.sessions.some((s) => s.id === restored.id)) return prev
        const nextSessions = [...prev.sessions]
        const at =
          deletedIndex >= 0
            ? Math.min(deletedIndex, nextSessions.length)
            : nextSessions.length
        nextSessions.splice(at, 0, restored)
        const nextDay = withSessionStats(prev, nextSessions)
        writeCached(`workout:${prev.date}`, nextDay)
        return nextDay
      })
    }

    scheduleUndoableDelete({
      label: `Deleted ${removedSession?.title || 'workout'}`,
      durationMs: 4000,
      onRestore: () => {
        restore()
        setNotice(`Restored ${removedSession?.title || 'workout'}.`)
      },
      onCommit: async () => {
        const result = await send<{ day: DayLog }>(
          `/api/logs/sessions/${sessionId}`,
          'DELETE',
        )
        setDay(result.day)
        writeCached(`workout:${result.day.date}`, result.day)
        void reload()
      },
      onCommitError: (err) => {
        restore()
        setError(err instanceof Error ? err.message : 'Could not delete that session.')
      },
    })
  }

  function openRoutine(session: WorkoutSession) {
    setRoutineFor(session)
    setRoutineName(session.title || 'My routine')
    setRoutineDay('')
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
      const dayOfWeek = routineDay === '' ? null : Number(routineDay)
      const result = await send<{ routine: WorkoutRoutine }>('/api/routines', 'POST', {
        name,
        dayOfWeek,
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

  function removeRoutine(routine: WorkoutRoutine) {
    setError('')
    let deletedIndex = -1
    setRoutines((current) => {
      const idx = current.findIndex((item) => item.id === routine.id)
      if (idx >= 0) deletedIndex = idx
      const next = current.filter((item) => item.id !== routine.id)
      writeCached('routines-v1', next)
      return next
    })

    const restore = () => {
      setRoutines((current) => {
        if (current.some((item) => item.id === routine.id)) return current
        const next = [...current]
        const at = deletedIndex >= 0 ? Math.min(deletedIndex, next.length) : next.length
        next.splice(at, 0, routine)
        writeCached('routines-v1', next)
        return next
      })
    }

    scheduleUndoableDelete({
      label: `Removed routine “${routine.name}”`,
      durationMs: 4000,
      onRestore: () => {
        restore()
        setNotice(`Restored routine “${routine.name}”.`)
      },
      onCommit: async () => {
        await send(`/api/routines/${routine.id}`, 'DELETE')
      },
      onCommitError: (err) => {
        restore()
        setError(err instanceof Error ? err.message : 'Could not remove that routine.')
      },
    })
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
      setTab('planned')
      setPlanView('details')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add those movements.')
    } finally {
      setBusy(false)
    }
  }

  async function createPlannedDay(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const name = dayBuilderName.trim()
    if (name.length < 2) return setError('Give this workout day a name.')
    if (!dayBuilderIds.length)
      return setError('Pick at least one exercise for this workout day.')
    setBusy(true)
    setError('')
    try {
      const dayOfWeek = dayBuilderWeekday === '' ? null : Number(dayBuilderWeekday)
      const result = await send<{ routine: WorkoutRoutine }>('/api/routines', 'POST', {
        name,
        dayOfWeek,
        exercises: dayBuilderIds.map((exerciseId) => ({
          exerciseId,
          targetSets: 3,
          targetReps: 10,
          defaultRestSec: 90,
        })),
      })
      setRoutines((current) => [...current, result.routine])
      setDayBuilderOpen(false)
      setDayBuilderName('')
      setDayBuilderIds([])
      setDayBuilderQuery('')
      setNotice(`Added “${result.routine.name}” to your workout plan.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that workout day.')
    } finally {
      setBusy(false)
    }
  }

  const added = useMemo(
    () => day?.sessions.flatMap((session) => session.exercises.map((e) => e.exerciseId)) ?? [],
    [day],
  )
  const selectedWeekday = new Date(`${date}T00:00:00`).getDay()

  const orderedRoutines = useMemo(() => {
    const order = (d: number | null) => (d === null ? 99 : d === 0 ? 7 : d)
    return [...routines].sort((a, b) => order(a.dayOfWeek) - order(b.dayOfWeek))
  }, [routines])

  const findResults = useMemo(() => {
    if (!catalog) return []
    const all = [...catalog.values()].filter(hasHasaneyGif)
    if (!findQuery.trim()) return sortByPopularity(all).slice(0, 12)
    return searchExercises(all, findQuery).items.slice(0, 20)
  }, [catalog, findQuery])

  const builderResults = useMemo(() => {
    if (!catalog) return []
    const all = [...catalog.values()].filter(hasHasaneyGif)
    if (!dayBuilderQuery.trim()) return sortByPopularity(all).slice(0, 30)
    return searchExercises(all, dayBuilderQuery).items.slice(0, 30)
  }, [catalog, dayBuilderQuery])

  const activeSession = day?.sessions[0] ?? null
  const planHeadline =
    activeSession?.title ||
    orderedRoutines.find((r) => r.dayOfWeek === selectedWeekday)?.name ||
    'New Workout'
  const weekDashes = streak?.weekProgress.days ?? Array(7).fill(false)

  if (!me?.active) return null

  async function logAiWorkout(match: MatchedVoiceWorkout) {
    if (!EXERCISE_ID_RE.test(match.exercise.id)) {
      throw new Error('Invalid exercise id.')
    }
    const opened = await send<{ sessionId: string; day: DayLog }>(
      '/api/logs/sessions',
      'POST',
      { date },
    )
    const sessionId = opened.sessionId
    await send<{ day: DayLog }>(`/api/logs/sessions/${sessionId}/exercises`, 'POST', {
      exerciseIds: [match.exercise.id],
    })
    let latestDay: DayLog | null = null
    for (const s of match.sets) {
      const saved = await send<{ day: DayLog }>('/api/logs/sets', 'POST', {
        sessionId,
        exerciseId: match.exercise.id,
        setType: s.setType,
        weightKg: s.weightKg,
        reps: s.reps,
      })
      latestDay = saved.day
    }
    if (latestDay) setDay(latestDay)
    haptic(25)
    setNotice(`Logged ${match.sets.length} sets of ${match.exercise.name} via voice.`)
    setTab('planned')
    setPlanView('details')
    void reload()
  }

  return (
    <section className="workout-log">
      <AiWorkoutVoice onConfirm={logAiWorkout} />
      {/* Jefit Top Navigation Bar: Find | Planned | Instant | Progress */}
      <div className="jf-top-tabs" role="tablist" aria-label="Workout sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'find'}
          className={tab === 'find' ? 'on' : undefined}
          onClick={() => setTab('find')}
        >
          Find
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'planned'}
          className={tab === 'planned' ? 'on' : undefined}
          onClick={() => setTab('planned')}
        >
          Planned
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'instant'}
          className={tab === 'instant' ? 'on' : undefined}
          onClick={() => setTab('instant')}
        >
          Instant
          <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'progress'}
          className={tab === 'progress' ? 'on' : undefined}
          onClick={() => setTab('progress')}
        >
          <BarChart3 size={15} strokeWidth={1.7} aria-hidden="true" />
          Progress
        </button>
      </div>

      {tab === 'progress' ? (
        <ProgressTab catalog={catalog} />
      ) : tab === 'find' ? (
        <div className="jf-find-pane">
          <div className="section-head tight">
            <div>
              <span className="eyebrow">Movement &amp; routine finder</span>
              <h2>Add exercises to today</h2>
            </div>
            <Link href="/library" className="btn ghost small">
              Full library
            </Link>
          </div>
          <label className="search-field">
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search lat pull down, rowing, bench, squat…"
              value={findQuery}
              onChange={(event) => setFindQuery(event.target.value)}
              aria-label="Search exercises to add"
            />
          </label>
          {!findQuery.trim() && (
            <div className="picker-splits" role="group" aria-label="Quick Practice Splits">
              <span className="eyebrow">Quick Practice Splits</span>
              <div className="chip-row">
                {QUICK_PRACTICE_SPLITS.map((split) => {
                  const remaining = split.exerciseIds.filter((id) => !added.includes(id))
                  const allAdded = remaining.length === 0
                  return (
                    <button
                      key={split.id}
                      type="button"
                      className={`chip-btn${allAdded ? ' on' : ''}`}
                      disabled={busy || allAdded}
                      onClick={() => void addExercises(remaining)}
                    >
                      <Sparkles size={12} strokeWidth={1.7} aria-hidden="true" />
                      {split.label} · {split.exerciseIds.length}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <ul className="jf-find-list">
            {findResults.map((exercise) => {
              const already = added.includes(exercise.id)
              const label = exerciseDisplayName(exercise)
              return (
                <li key={exercise.id} className="jf-find-row">
                  <ExerciseThumbnail
                    name={label.primary}
                    gifUrl={resolveExerciseGifUrl(exercise)}
                    fallbackImages={[]}
                    muscle={exercise.primaryMuscles[0]}
                    size="sm"
                  />
                  <Link href={`/library/${encodeURIComponent(exercise.id)}`} className="jf-find-copy">
                    <strong>{label.primary}</strong>
                    {label.subtitle && (
                      <span className="muted small">{label.subtitle}</span>
                    )}
                    <span className="muted small">
                      {titleCase(exercise.primaryMuscles[0] ?? 'full body')} ·{' '}
                      {exercise.equipment === 'body only'
                        ? 'Bodyweight'
                        : titleCase(exercise.equipment ?? 'Any')}
                    </span>
                  </Link>
                  <button
                    type="button"
                    className={`btn small${already ? ' ghost' : ''}`}
                    disabled={busy || already}
                    onClick={() => void addExercises([exercise.id])}
                  >
                    {already ? <Check size={14} strokeWidth={1.8} /> : <Plus size={14} strokeWidth={1.8} />}
                    {already ? 'Added' : 'Add'}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : tab === 'instant' ? (
        <div className="jf-instant-pane empty-card">
          <span className="eyebrow">Instant workout</span>
          <h2 className="display">{activeSession ? activeSession.title || 'Active session' : 'Freestyle session'}</h2>
          <p className="muted">
            {activeSession
              ? `${activeSession.exercises.length} exercises already queued for ${longDate(date)}. Jump straight in or add more movements.`
              : `Start an open workout for ${longDate(date)} and add exercises on the fly without locking into a weekly split.`}
          </p>
          <div className="actions">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                if (activeSession) {
                  setTab('planned')
                  setPlanView('details')
                } else {
                  void startSession()
                }
              }}
            >
              <Sparkles size={16} strokeWidth={1.7} aria-hidden="true" />
              {activeSession ? 'Resume session' : 'Start empty workout'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setPicker(true)}>
              <Plus size={16} strokeWidth={1.6} aria-hidden="true" />
              Pick exercises
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Jefit Plan Hero Banner */}
          <div className="jf-plan-banner">
            <div className="jf-plan-banner-top">
              <div>
                <h2 className="jf-plan-title">{planHeadline}</h2>
                <span className="muted small">
                  Week Streak · {streak?.weekProgress.completedCount ?? 0}/
                  {streak?.weekProgress.weeklyTarget ?? 5} days
                </span>
              </div>
              <div className="jf-plan-pills">
                <button
                  type="button"
                  className="jf-pill-btn"
                  onClick={() => setPlanView((v) => (v === 'overview' ? 'details' : 'overview'))}
                >
                  <ArrowLeftRight size={13} strokeWidth={1.8} aria-hidden="true" />
                  Plan
                </button>
                <button
                  type="button"
                  className="jf-pill-btn icon"
                  onClick={() => {
                    if (activeSession && activeSession.exercises.length > 0) {
                      openRoutine(activeSession)
                    } else {
                      setDayBuilderOpen(true)
                    }
                  }}
                  aria-label="Manage routine"
                  title="Save or create workout day"
                >
                  <MoreHorizontal size={15} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="jf-plan-dashes" aria-hidden="true">
              {weekDashes.map((done, idx) => (
                <span key={idx} className={done ? 'on' : undefined} />
              ))}
            </div>

            <div className="jf-plan-meta mono">
              <span>{longDate(date)}</span>
              <span>{routines.length ? `${routines.length} planned days` : 'Ready to train'}</span>
            </div>
          </div>

          {/* Jefit Sub-Tabs: Overview | Day Details */}
          <div className="jf-subtabs" role="tablist" aria-label="Plan view">
            <button
              type="button"
              role="tab"
              aria-selected={planView === 'overview'}
              className={planView === 'overview' ? 'on' : undefined}
              onClick={() => setPlanView('overview')}
            >
              Overview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={planView === 'details'}
              className={planView === 'details' ? 'on' : undefined}
              onClick={() => setPlanView('details')}
            >
              Day Details
            </button>
          </div>

          {error && <p className="error">{error}</p>}
          {notice && <p className="notice small">{notice}</p>}

          {planView === 'overview' ? (
            <div className="jf-overview">
              {activeSession && (
                <div className="jf-day-card active" onClick={() => setPlanView('details')}>
                  <span className="jf-grip" aria-hidden="true">
                    <GripVertical size={16} />
                  </span>
                  <div className="jf-day-thumb">
                    <Dumbbell size={20} strokeWidth={1.7} />
                  </div>
                  <div className="jf-day-copy">
                    <span className="jf-weekday-pill active">TODAY</span>
                    <strong>{activeSession.title || 'Active Workout'}</strong>
                    <span className="muted small">
                      {activeSession.exercises.length} exercises · {day?.stats.workingSets ?? 0} sets logged
                    </span>
                  </div>
                  <span className={`jf-day-status${activeSession.completedAt ? ' done' : ''}`}>
                    {activeSession.completedAt ? 'Completed' : 'In Progress'}
                  </span>
                </div>
              )}

              {orderedRoutines.length > 0 ? (
                <div className="jf-day-list">
                  {orderedRoutines.map((routine) => {
                    const previewEx = routinePreviewExercise(routine, catalog)
                    const estMins = Math.max(15, routine.exercises.length * 9)
                    const isTodayRoutine = routine.dayOfWeek === selectedWeekday
                    const dayShort =
                      routine.dayOfWeek !== null
                        ? WEEKDAY_NAMES[routine.dayOfWeek]!.slice(0, 3).toUpperCase()
                        : 'ANY'
                    return (
                      <div
                        key={routine.id}
                        className={`jf-day-card${isTodayRoutine ? ' today' : ''}`}
                      >
                        <span className="jf-grip" aria-hidden="true">
                          <GripVertical size={16} />
                        </span>
                        <button
                          type="button"
                          className="jf-day-main"
                          disabled={busy}
                          onClick={() => void startFromRoutine(routine.id)}
                        >
                          <div className="jf-day-thumb">
                            {previewEx ? (
                              <Anatomy exercise={previewEx} variant="card" />
                            ) : (
                              <Dumbbell size={20} strokeWidth={1.7} />
                            )}
                          </div>
                          <div className="jf-day-copy">
                            <span className={`jf-weekday-pill${isTodayRoutine ? ' active' : ''}`}>
                              {dayShort}
                            </span>
                            <strong>{routine.name}</strong>
                            <span className="muted small">
                              Est. {estMins}m, {routine.exercises.length} exercises
                            </span>
                          </div>
                        </button>
                        <div className="jf-day-right">
                          <span className="jf-day-status">
                            {isTodayRoutine && activeSession?.routineId === routine.id
                              ? activeSession.completedAt
                                ? 'Completed'
                                : 'Active'
                              : 'Not Started'}
                          </span>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={busy}
                            onClick={() => void removeRoutine(routine)}
                            aria-label={`Delete ${routine.name}`}
                            title="Delete day"
                          >
                            <Trash2 size={14} strokeWidth={1.6} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                !activeSession && (
                  <div className="empty-card">
                    <p className="muted">
                      No weekly workout days yet. Tap <strong>+ Add a day</strong> below to create your split (like Mon: Push, Wed: Legs) or start today&apos;s log right away.
                    </p>
                    <div className="actions">
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => void startSession()}
                      >
                        <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                        Start workout today
                      </button>
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={busy}
                        onClick={() => void startSession(true)}
                      >
                        <RotateCcw size={15} strokeWidth={1.6} aria-hidden="true" />
                        Repeat last workout
                      </button>
                    </div>
                  </div>
                )
              )}

              <div className="jf-overview-foot">
                <span className="muted small">Day Limit · {routines.length} / 7 days</span>
                <button
                  type="button"
                  className="jf-add-day-btn"
                  onClick={() => setDayBuilderOpen(true)}
                >
                  <Plus size={15} strokeWidth={2} aria-hidden="true" />
                  Add a day
                </button>
              </div>
            </div>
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

              {!day && !error && <p className="muted small">Loading this day…</p>}

              {day && !day.sessions.length && (
                <div className="empty-card">
                  <p className="muted">
                    Nothing logged for {date}. Start a workout to add movements and sets.
                  </p>
                  <div className="actions">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void startSession()}
                      disabled={busy}
                    >
                      <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                      Start workout
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => void startSession(true)}
                      disabled={busy}
                    >
                      <RotateCcw size={15} strokeWidth={1.6} aria-hidden="true" />
                      Repeat last workout
                    </button>
                    <button type="button" className="btn ghost" onClick={() => setPicker(true)}>
                      <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                      Add exercise
                    </button>
                  </div>
                </div>
              )}

              {day?.sessions.map((session) => (
                <div className="wl-session" key={session.id}>
                  <SessionHeader
                    session={session}
                    busy={busy}
                    onSaveMeta={updateSessionMeta}
                    onComplete={toggleCompleteSession}
                    onSaveRoutine={openRoutine}
                    onDeleteSession={setDeleteTarget}
                  />
                  {!session.exercises.length && !!routines.length && (
                    <div className="routine-picks">
                      <span className="eyebrow">Load a saved routine</span>
                      <div className="chip-row">
                        {routines.map((routine) => (
                          <button
                            key={routine.id}
                            type="button"
                            className={`chip-btn${routine.dayOfWeek === selectedWeekday ? ' on' : ''}`}
                            disabled={busy}
                            onClick={() => void startFromRoutine(routine.id)}
                          >
                            {routine.name} · {routine.exercises.length}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {session.exercises.map((exercise) => (
                    <ExerciseCard
                      key={`${session.id}-${exercise.exerciseId}`}
                      session={session}
                      exercise={exercise}
                      catalog={catalog ?? new Map()}
                      onDay={setDay}
                      onRest={startRest}
                      onNotice={setNotice}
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
        </>
      )}

      {dayBuilderOpen && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Add a workout day"
        >
          <form className="picker chart-sheet routine-form" onSubmit={createPlannedDay}>
            <header className="picker-head">
              <div>
                <span className="eyebrow">Weekly split</span>
                <h2>Add a workout day</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setDayBuilderOpen(false)}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>

            <label className="field">
              <span>Day title</span>
              <input
                className="input"
                maxLength={60}
                placeholder="Leg and shoulders, Back tricep…"
                value={dayBuilderName}
                onChange={(event) => setDayBuilderName(event.target.value)}
                autoFocus
              />
            </label>

            <label className="field">
              <span>Weekday</span>
              <select
                className="input"
                value={dayBuilderWeekday}
                onChange={(event) => setDayBuilderWeekday(event.target.value)}
              >
                {WEEKDAY_NAMES.map((name, idx) => (
                  <option key={name} value={String(idx)}>
                    {name}
                  </option>
                ))}
                <option value="">Any day</option>
              </select>
            </label>

            <label className="field">
              <span>Pick exercises ({dayBuilderIds.length} selected)</span>
              <input
                className="input"
                type="search"
                placeholder="Search bench, squat, lateral raise…"
                value={dayBuilderQuery}
                onChange={(event) => setDayBuilderQuery(event.target.value)}
              />
            </label>

            <ul className="picker-list jf-builder-list">
              {builderResults.map((ex) => {
                const picked = dayBuilderIds.includes(ex.id)
                const label = exerciseDisplayName(ex)
                return (
                  <li key={ex.id}>
                    <button
                      type="button"
                      className={`picker-item${picked ? ' on' : ''}`}
                      onClick={() =>
                        setDayBuilderIds((cur) =>
                          cur.includes(ex.id)
                            ? cur.filter((id) => id !== ex.id)
                            : [...cur, ex.id],
                        )
                      }
                    >
                      <ExerciseThumbnail
                        name={label.primary}
                        gifUrl={resolveExerciseGifUrl(ex)}
                        fallbackImages={[]}
                        muscle={ex.primaryMuscles[0]}
                        size="sm"
                      />
                      <span className="picker-copy">
                        <strong>{label.primary}</strong>
                        {label.subtitle && (
                          <span className="muted small">{label.subtitle}</span>
                        )}
                        <span className="muted small">
                          {titleCase(ex.primaryMuscles[0] ?? 'full body')}
                        </span>
                      </span>
                      <span className="picker-mark">{picked ? <Check size={15} /> : <Plus size={15} />}</span>
                    </button>
                  </li>
                )
              })}
            </ul>

            <button className="btn" disabled={busy}>
              <Save size={15} strokeWidth={1.5} aria-hidden="true" />
              {busy ? 'Saving…' : `Save day (${dayBuilderIds.length} exercises)`}
            </button>
          </form>
        </div>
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
            <label className="field">
              <span>Preferred weekday (optional)</span>
              <select
                className="input"
                value={routineDay}
                onChange={(event) => setRoutineDay(event.target.value)}
              >
                <option value="">Any day</option>
                {WEEKDAY_NAMES.map((dayName, index) => (
                  <option key={dayName} value={String(index)}>
                    {dayName}
                  </option>
                ))}
              </select>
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

      {deleteTarget && (
        <div
          className="picker-scrim confirm-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete workout"
          onClick={() => {
            if (!busy) setDeleteTarget(null)
          }}
        >
          <div
            className="picker confirm-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="picker-head">
              <div>
                <span className="eyebrow">Workout plan</span>
                <h2>Delete workout</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>
            <p className="muted">
              Delete <strong>{deleteTarget.title || 'this workout'}</strong> ({deleteTarget.date}) and all of its logged sets?
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn confirm-danger-btn"
                disabled={busy}
                onClick={() => {
                  const id = deleteTarget.id
                  setDeleteTarget(null)
                  void removeSession(id)
                }}
              >
                <Trash2 size={15} strokeWidth={1.7} aria-hidden="true" />
                Delete workout
              </button>
            </div>
          </div>
        </div>
      )}

      {rest && (
        <RestTimer
          endsAt={rest.endsAt}
          duration={rest.duration}
          seconds={restSeconds}
          open={restOpen}
          onToggle={() => setRestOpen((value) => !value)}
          onStart={(seconds) => startRest(seconds, rest.label)}
          onAdjust={adjustRest}
          onStop={stopRest}
        />
      )}
    </section>
  )
}
