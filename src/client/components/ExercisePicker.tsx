import { useEffect, useMemo, useState } from 'react'
import { Check, Search, Sparkles, X } from 'lucide-react'
import type { Exercise } from '../../shared/types'
import {
  QUICK_PRACTICE_SPLITS,
  exerciseDisplayName,
} from '../../data/indianExerciseAliases'
import { searchExercises } from '../exerciseSearch'
import { titleCase } from '../pages/Library'
import { sortByPopularity } from '../popularity'
import { useCatalog } from '../catalog'
import { hasHasaneyGif, resolveExerciseGifUrl } from '../../utils/exerciseMedia'
import { ExerciseThumbnail } from './ExerciseThumbnail'

const EMPTY_FALLBACKS: string[] = []

const GROUPS = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Core']

const GROUP_MUSCLES: Record<string, string[]> = {
  Chest: ['chest'],
  Back: ['lats', 'middle back', 'lower back', 'traps'],
  Shoulders: ['shoulders', 'neck'],
  Biceps: ['biceps', 'forearms'],
  Triceps: ['triceps'],
  Legs: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abductors', 'adductors'],
  Core: ['abdominals', 'obliques'],
}

const EQUIPMENT = [
  { label: 'Barbell', values: ['barbell', 'e-z curl bar'] },
  { label: 'Dumbbell', values: ['dumbbell'] },
  { label: 'Machine', values: ['machine'] },
  { label: 'Cable', values: ['cable'] },
  { label: 'Bodyweight', values: ['body only', 'other'] },
]

const equipmentLabel = (value: string | null) =>
  value === 'body only' ? 'Bodyweight' : titleCase(value ?? 'Any')

export function ExercisePicker({
  open,
  onClose,
  onAdd,
  added = [],
  busy = false,
}: {
  open: boolean
  onClose: () => void
  onAdd: (ids: string[]) => void | Promise<void>
  /** Movements already in today's log, shown as added. */
  added?: string[]
  busy?: boolean
}) {
  const catalog = useCatalog()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [equipment, setEquipment] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 120)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setPicked([])
      setGroup(null)
      setEquipment(null)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const all = useMemo(
    () => (catalog ? [...catalog.values()].filter(hasHasaneyGif) : []),
    [catalog],
  )

  const filtered = useMemo(() => {
    const equipmentValues = equipment
      ? EQUIPMENT.find((item) => item.label === equipment)?.values ?? []
      : null
    const base = all.filter((exercise) => {
      if (group) {
        const muscles = GROUP_MUSCLES[group] ?? []
        if (!exercise.primaryMuscles.some((muscle) => muscles.includes(muscle)))
          return false
      }
      if (equipmentValues && !equipmentValues.includes(exercise.equipment ?? ''))
        return false
      return true
    })
    if (!debouncedQuery.trim()) return sortByPopularity(base).slice(0, 80)
    return searchExercises(base, debouncedQuery).items.slice(0, 80)
  }, [all, group, equipment, debouncedQuery])

  if (!open) return null

  const toggle = (id: string) => {
    if (added.includes(id)) return
    setPicked((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    )
  }

  return (
    <div className="picker-scrim" role="dialog" aria-modal="true" aria-label="Add exercises">
      <div className="picker">
        <header className="picker-head">
          <div>
            <span className="eyebrow">Movement library</span>
            <h2>Add exercises</h2>
          </div>
          <button type="button" className="btn ghost small" onClick={onClose}>
            <X size={14} strokeWidth={1.5} aria-hidden="true" />
            Close
          </button>
        </header>

        <label className="search-field picker-search">
          <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          <input
            type="search"
            autoFocus
            placeholder="Search lat pull down, rowing, bench, squat…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search movements"
          />
        </label>

        {!query.trim() && (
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
                    onClick={() => void onAdd(remaining)}
                  >
                    <Sparkles size={12} strokeWidth={1.7} aria-hidden="true" />
                    {split.label} · {split.exerciseIds.length}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="picker-filters">
          <div className="chip-row" role="group" aria-label="Muscle group">
            <button
              type="button"
              className={group === null ? 'chip-btn on' : 'chip-btn'}
              onClick={() => setGroup(null)}
            >
              All muscles
            </button>
            {GROUPS.map((item) => (
              <button
                key={item}
                type="button"
                className={group === item ? 'chip-btn on' : 'chip-btn'}
                onClick={() => setGroup(group === item ? null : item)}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="chip-row" role="group" aria-label="Equipment">
            <button
              type="button"
              className={equipment === null ? 'chip-btn on' : 'chip-btn'}
              onClick={() => setEquipment(null)}
            >
              Any gear
            </button>
            {EQUIPMENT.map((item) => (
              <button
                key={item.label}
                type="button"
                className={equipment === item.label ? 'chip-btn on' : 'chip-btn'}
                onClick={() =>
                  setEquipment(equipment === item.label ? null : item.label)
                }
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <ul className="picker-list">
          {!catalog && <li className="empty small">Loading the library…</li>}
          {catalog && !filtered.length && (
            <li className="empty small">
              Nothing matches those filters. Try a broader search.
            </li>
          )}
          {filtered.map((exercise) => {
            const already = added.includes(exercise.id)
            const on = picked.includes(exercise.id)
            const label = exerciseDisplayName(exercise)
            return (
              <li key={exercise.id}>
                <button
                  type="button"
                  className={`picker-item${on ? ' on' : ''}${already ? ' added' : ''}`}
                  onClick={() => toggle(exercise.id)}
                  aria-pressed={on}
                  disabled={already}
                >
                  <span className="picker-check" aria-hidden="true">
                    {(on || already) && <Check size={13} strokeWidth={2} />}
                  </span>
                  <ExerciseThumbnail
                    name={label.primary}
                    gifUrl={resolveExerciseGifUrl(exercise)}
                    fallbackImages={EMPTY_FALLBACKS}
                    muscle={exercise.primaryMuscles[0]}
                    size="sm"
                  />
                  <span className="picker-copy">
                    <strong>{label.primary}</strong>
                    {label.subtitle && (
                      <span className="muted small">{label.subtitle}</span>
                    )}
                    <span className="muted small">
                      {titleCase(exercise.primaryMuscles[0] ?? 'full body')} ·{' '}
                      {equipmentLabel(exercise.equipment)} · {exercise.level}
                    </span>
                  </span>
                  {already && <span className="tag on">Added</span>}
                </button>
              </li>
            )
          })}
        </ul>

        <footer className="picker-foot">
          <span className="muted small">
            {picked.length
              ? `${picked.length} selected`
              : `${filtered.length} movements shown`}
          </span>
          <button
            type="button"
            className="btn"
            disabled={!picked.length || busy}
            onClick={() => void onAdd(picked)}
          >
            <Check size={16} strokeWidth={1.5} aria-hidden="true" />
            {busy ? 'Adding…' : `Add ${picked.length || ''} to log`}
          </button>
        </footer>
      </div>
    </div>
  )
}

export type { Exercise }
