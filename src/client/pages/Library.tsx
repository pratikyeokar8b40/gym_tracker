import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, ChevronDown, Loader2, Mic, Plus, Search, X } from 'lucide-react'
import type { Exercise } from '../../shared/types'
import { Link, useApp } from '../core'
import { addExerciseToToday } from '../logApi'
import { exerciseDisplayName } from '../../data/indianExerciseAliases'
import {
  filterByMuscle,
  searchExercises,
  type ExerciseSearch,
} from '../exerciseSearch'
import { Anatomy } from '../components/Anatomy'
import { MovementMedia } from '../components/MovementMedia'
import { sortByPopularity } from '../popularity'
import { MEDIA_CREDITS, hydrateExerciseMedia } from '../../utils/exerciseMedia'
import { aiIdentifyMachineFile } from '../ai'

let cache: Exercise[] | null = null
let pending: Promise<Exercise[]> | null = null

const CATALOG_CACHE = 'ironhouse-catalog-v4'
const CATALOG_URL = '/exercises.json?v=1325'

async function fetchCatalog(): Promise<Exercise[]> {
  try {
    if (typeof caches !== 'undefined') {
      void caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('ironhouse-catalog-') && k !== CATALOG_CACHE)
              .map((k) => caches.delete(k)),
          ),
        )
        .catch(() => undefined)
      const store = await caches.open(CATALOG_CACHE)
      const hit = await store.match(CATALOG_URL)
      if (hit) {
        const parsed = (await hit.json()) as Exercise[]
        return parsed.map(hydrateExerciseMedia)
      }
      const response = await fetch(CATALOG_URL)
      if (!response.ok) throw new Error('Could not load the exercise library.')
      const copy = response.clone()
      const data = (await response.json()) as Exercise[]
      void store.put(CATALOG_URL, copy).catch(() => undefined)
      return data.map(hydrateExerciseMedia)
    }
  } catch {
    // Cache Storage is unavailable in some privacy modes; use the network.
  }
  const response = await fetch(CATALOG_URL)
  if (!response.ok) throw new Error('Could not load the exercise library.')
  const data = (await response.json()) as Exercise[]
  return data.map(hydrateExerciseMedia)
}

/**
 * One shared catalog for the whole session, persisted in Cache Storage so a
 * reload or a second tab does not download the 876-exercise list again.
 * Filters and searches always run against this local list.
 */
export async function loadExercises(): Promise<Exercise[]> {
  if (cache) return cache
  if (!pending) {
    pending = fetchCatalog()
      .then((data) => {
        cache = data
        return data
      })
      .catch((error: unknown) => {
        pending = null
        throw error
      })
  }
  return pending
}

export const titleCase = (value: string) =>
  value.replace(/(^|\s)\S/g, (match) => match.toUpperCase())

type VoiceResult = { transcript: string }
type VoiceEvent = {
  results: { length: number; [index: number]: { [index: number]: VoiceResult } }
}
type VoiceRecognition = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: VoiceEvent) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
}
type VoiceWindow = {
  SpeechRecognition?: new () => VoiceRecognition
  webkitSpeechRecognition?: new () => VoiceRecognition
}

const LibraryCard = memo(function LibraryCard({ exercise }: { exercise: Exercise }) {
  const { me } = useApp()
  const [open, setOpen] = useState(false)
  const [added, setAdded] = useState(false)
  const [adding, setAdding] = useState(false)
  const inFlightRef = useRef(false)
  const [addError, setAddError] = useState('')
  const drawerId = `description-${exercise.id}`
  const label = exerciseDisplayName(exercise)

  async function addToLog() {
    if (inFlightRef.current || added) return
    inFlightRef.current = true
    setAdding(true)
    setAddError('')
    try {
      await addExerciseToToday(exercise.id)
      setAdded(true)
    } catch (e) {
      setAdded(false)
      setAddError(e instanceof Error ? e.message : 'Could not add movement.')
    } finally {
      inFlightRef.current = false
      setAdding(false)
    }
  }

  return (
    <article className="lib-card">
      <div className="lib-visuals">
        <div className="lib-form">
          <MovementMedia exercise={exercise} variant="card" />
        </div>
        <Anatomy exercise={exercise} variant="card" showLegend />
      </div>
      <Link
        href={`/library/${encodeURIComponent(exercise.id)}`}
        className="lib-meta"
      >
        <h3>{label.primary}</h3>
        {label.subtitle && (
          <p className="muted small jf-catalog-sub">{label.subtitle}</p>
        )}
        <p className="muted small">
          {titleCase(exercise.primaryMuscles[0] ?? 'full body')} ·{' '}
          {exercise.equipment === 'body only'
            ? 'Bodyweight'
            : titleCase(exercise.equipment ?? 'Any')}
        </p>
        <div className="chips">
          {exercise.gifUrl && <span className="chip jf-gif-chip">GIF demo</span>}
          <span className={`chip level-${exercise.level}`}>{exercise.level}</span>
          {exercise.mechanic && (
            <span className="chip">{exercise.mechanic}</span>
          )}
        </div>
      </Link>
      {me?.active && (
        <div className="lib-log-row">
          {addError && <span className="error small">{addError}</span>}
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void addToLog()}
            disabled={adding || added}
          >
            {added ? (
              <Check size={14} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
            )}
            {added ? 'Added to today' : adding ? 'Adding…' : "Add to today's log"}
          </button>
        </div>
      )}
      <div className="lib-drawer">
        <button
          type="button"
          className="lib-drawer-toggle"
          aria-expanded={open}
          aria-controls={drawerId}
          onClick={() => setOpen((current) => !current)}
        >
          <span>Description</span>
          <ChevronDown size={15} strokeWidth={1.5} aria-hidden="true" />
        </button>
        {open && (
          <div className="lib-drawer-body" id={drawerId}>
            <ol className="cues">
              {exercise.instructions.map((step, index) => (
                <li key={index}>
                  <span>{index + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </article>
  )
})

const JEFIT_QUICK_PARTS = [
  { key: 'all', label: 'All' },
  { key: 'chest', label: 'Chest' },
  { key: 'back', label: 'Back' },
  { key: 'shoulders', label: 'Shoulders' },
  { key: 'biceps', label: 'Biceps' },
  { key: 'triceps', label: 'Triceps' },
  { key: 'legs', label: 'Legs' },
  { key: 'abdominals', label: 'Abs' },
  { key: 'obliques', label: 'Obliques' },
  { key: 'glutes', label: 'Glutes' },
  { key: 'calves', label: 'Calves' },
  { key: 'forearms', label: 'Forearms' },
]

export function LibraryPage() {
  const [all, setAll] = useState<Exercise[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [equipment, setEquipment] = useState('all')
  const [muscle, setMuscle] = useState('all')
  const [level, setLevel] = useState('all')
  const [visible, setVisible] = useState(24)
  const [mapOpen, setMapOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 760 : true,
  )
  const [listening, setListening] = useState(false)
  const [voiceNote, setVoiceNote] = useState('')
  const [scanningMachine, setScanningMachine] = useState(false)
  const [machineNote, setMachineNote] = useState('')
  const recognitionRef = useRef<VoiceRecognition | null>(null)
  const machineFileRef = useRef<HTMLInputElement | null>(null)
  const countRef = useRef<HTMLParagraphElement | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  async function onSnapMachine(file: File | undefined) {
    if (!file || scanningMachine) return
    setScanningMachine(true)
    setMachineNote('')
    setError('')
    try {
      const res = await aiIdentifyMachineFile(file)
      setMachineNote(`Detected: ${res.machineName} (${res.targetMuscles.join(', ')})`)
      const firstQuery = res.keywords[0] || res.machineName
      setQuery(firstQuery)
      setDebouncedQuery(firstQuery)
      if (res.targetMuscles[0]) {
        const m = res.targetMuscles[0].toLowerCase()
        if (muscleOptions.includes(m)) setMuscle(m)
      }
      window.setTimeout(
        () => countRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        80,
      )
    } catch (e) {
      setMachineNote(e instanceof Error ? e.message : 'Could not identify gym machine.')
    } finally {
      setScanningMachine(false)
      if (machineFileRef.current) machineFileRef.current.value = ''
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 130)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    let live = true
    loadExercises()
      .then((data) => live && setAll(data))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Failed.'))
    return () => {
      live = false
    }
  }, [])

  useEffect(
    () => () => {
      recognitionRef.current?.abort()
      recognitionRef.current = null
    },
    [],
  )

  const equipmentOptions = useMemo(() => {
    const set = new Set<string>()
    for (const exercise of all ?? []) if (exercise.equipment) set.add(exercise.equipment)
    return [...set].sort()
  }, [all])

  const muscleOptions = useMemo(() => {
    const set = new Set<string>(['back', 'legs', 'obliques'])
    for (const exercise of all ?? [])
      for (const name of exercise.primaryMuscles) set.add(name)
    return [...set].sort()
  }, [all])

  const sortedBase = useMemo(() => {
    const prefiltered = (all ?? []).filter((exercise) => {
      if (equipment !== 'all' && exercise.equipment !== equipment) return false
      if (level !== 'all' && exercise.level !== level) return false
      return true
    })
    return filterByMuscle(sortByPopularity(prefiltered), muscle)
  }, [all, equipment, muscle, level])

  const search = useMemo((): ExerciseSearch & { widened?: boolean } => {
    if (!debouncedQuery.trim())
      return {
        items: sortedBase,
        exact: true,
        fallback: false,
        suggestions: [],
      }
    const narrow = searchExercises(sortedBase, debouncedQuery)
    if (narrow.items.length || !sortedBase.length) return narrow
    // The selects emptied the list: search the whole library instead of a dead end.
    return { ...searchExercises(all ?? [], debouncedQuery), widened: true }
  }, [all, sortedBase, debouncedQuery])

  const filtered = search.items

  useEffect(() => setVisible(24), [debouncedQuery, equipment, muscle, level])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || filtered.length <= visible || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible((n) => Math.min(filtered.length, n + 24))
        }
      },
      { rootMargin: '400px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [filtered.length, visible])

  const pick = useCallback(
    (name: string) => setMuscle((current) => (current === name ? 'all' : name)),
    [],
  )

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const voiceWindow = window as unknown as VoiceWindow
    const Recognition =
      voiceWindow.SpeechRecognition ?? voiceWindow.webkitSpeechRecognition
    if (!Recognition) {
      setVoiceNote('Voice search needs Chrome, Edge or Safari. Type the name instead.')
      return
    }
    const recognition = recognitionRef.current ?? new Recognition()
    recognitionRef.current = recognition
    recognition.lang = 'en-US'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const said = event.results?.[0]?.[0]?.transcript?.trim() ?? ''
      if (said) {
        setQuery(said)
        setVoiceNote('')
        window.setTimeout(
          () => countRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          60,
        )
      }
    }
    recognition.onerror = (event) => {
      setVoiceNote(
        event.error === 'not-allowed'
          ? 'Microphone access was blocked. Allow it in your browser settings.'
          : 'Could not hear that. Try again or type the name.',
      )
    }
    recognition.onend = () => setListening(false)
    try {
      recognition.start()
      setListening(true)
      setVoiceNote('')
    } catch {
      setListening(false)
      setVoiceNote('Voice search is busy. Try again in a moment.')
    }
  }

  return (
    <main className="wrap section">
      <header className="page-head">
        <span className="eyebrow">Movement library</span>
        <h1>Exercise library</h1>
        <p className="lede">
          1,324+ exercises with animated form GIFs, step-by-step cues and a
          front-and-back anatomy map that lights up the muscles each lift trains.
          Filter by tapping the body or by equipment.
        </p>
      </header>

      <form
        className="lib-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          countRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
      >
        <label className="search-field">
          <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search lat pull down, rowing, bench, squat…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search exercises"
          />
        </label>
        <button type="submit" className="btn">
          <Search size={15} strokeWidth={1.5} aria-hidden="true" />
          Search
        </button>
        <button
          type="button"
          className={`btn ghost${listening ? ' is-listening' : ''}`}
          onClick={toggleVoice}
          aria-pressed={listening}
          aria-label={listening ? 'Stop voice search' : 'Search by voice'}
        >
          <Mic size={16} strokeWidth={1.5} aria-hidden="true" />
          {listening ? 'Listening…' : 'Speak'}
        </button>
        <input
          ref={machineFileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => void onSnapMachine(e.target.files?.[0])}
        />
        <button
          type="button"
          className="btn ghost"
          disabled={scanningMachine}
          onClick={() => machineFileRef.current?.click()}
          aria-label="Identify gym machine from photo"
        >
          {scanningMachine ? (
            <Loader2 size={16} className="spin" aria-hidden="true" />
          ) : (
            <Camera size={16} strokeWidth={1.5} aria-hidden="true" />
          )}
          {scanningMachine ? 'Scanning…' : 'Snap machine'}
        </button>
      </form>
      {voiceNote && <p className="muted small lib-search-note">{voiceNote}</p>}
      {machineNote && <p className="muted small lib-search-note">{machineNote}</p>}

      <div className="jf-muscle-bar">
        <div className="jf-muscle-rail" role="group" aria-label="Quick muscle filter">
          {JEFIT_QUICK_PARTS.map((part) => (
            <button
              key={part.key}
              type="button"
              className={muscle === part.key ? 'chip-btn on' : 'chip-btn'}
              onClick={() =>
                setMuscle((cur) => (cur === part.key && part.key !== 'all' ? 'all' : part.key))
              }
            >
              {part.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn ghost small jf-map-toggle"
          onClick={() => setMapOpen((v) => !v)}
          aria-expanded={mapOpen}
        >
          {mapOpen ? 'Hide body map' : 'Body map'}
        </button>
      </div>

      {mapOpen && (
        <section className="body-filter">
          <div className="body-filter-copy">
            <span className="eyebrow">Filter by body part</span>
            <h2>Tap a muscle.</h2>
            <p className="muted small">
              Tap any muscle on the front or back map to list every exercise that
              targets it. Tap it again to clear.
            </p>
            <p className="body-filter-pick">
              {muscle === 'all'
                ? 'No body part selected'
                : `${titleCase(muscle)} · ${filtered.length} ${
                    filtered.length === 1 ? 'exercise' : 'exercises'
                  }`}
            </p>
            {muscle !== 'all' && (
              <button className="btn ghost small" onClick={() => setMuscle('all')}>
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Clear body filter
              </button>
            )}
          </div>
          <Anatomy
            variant="filter"
            selected={muscle === 'all' ? [] : [muscle]}
            onPick={pick}
          />
        </section>
      )}

      <div className="filters">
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
          <p className="muted small count" ref={countRef}>
            {filtered.length} of {all.length}{' '}
            {query.trim() ? 'matches' : 'exercises'} · most searched first
          </p>
          {query.trim() && !search.exact && filtered.length > 0 && (
            <div className="search-fallback">
              <p className="notice">
                {search.fallback
                  ? `No close match for “${query.trim()}”. Showing popular movements instead.`
                  : `Showing similar matches for “${query.trim()}”.`}
              </p>
              {search.suggestions.length > 0 && (
                <div className="search-chips">
                  {search.suggestions.map((word) => (
                    <button
                      key={word}
                      type="button"
                      className="chip-btn"
                      onClick={() => setQuery(word)}
                    >
                      {word}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {search.widened && (
            <p className="muted small">
              No movements match those filters — searching the whole library.
            </p>
          )}
          <div className="lib-grid">
            {filtered.slice(0, visible).map((exercise) => (
              <LibraryCard key={exercise.id} exercise={exercise} />
            ))}
          </div>
          {filtered.length > visible && (
            <>
              <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />
              <div className="more">
                <button className="btn ghost" onClick={() => setVisible((n) => n + 24)}>
                  <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
                  Show more ({filtered.length - visible} left)
                </button>
              </div>
            </>
          )}
          {!filtered.length && (
            <p className="empty">
              Nothing matches those filters. Try a broader search.
            </p>
          )}
          {MEDIA_CREDITS.length > 0 && (
            <p className="muted small mt" style={{ textAlign: 'center' }}>
              Media attribution: {MEDIA_CREDITS.join(' · ')}
            </p>
          )}
        </>
      )}
    </main>
  )
}
