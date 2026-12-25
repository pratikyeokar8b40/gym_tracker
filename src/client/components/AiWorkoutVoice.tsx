import { useRef, useState } from 'react'
import { Check, Loader2, Mic, Sparkles, X } from 'lucide-react'
import type { Exercise } from '../../shared/types'
import {
  EXERCISE_ID_RE,
  aiParseWorkoutVoice,
  startSpeechRecognition,
  type AiWorkoutVoiceResponse,
  type SpeechHandle,
} from '../ai'
import { searchExercises } from '../exerciseSearch'
import { useCatalog } from '../catalog'

export type MatchedVoiceWorkout = {
  exercise: Exercise
  sets: AiWorkoutVoiceResponse['sets']
}

export function AiWorkoutVoice({
  onConfirm,
}: {
  onConfirm: (match: MatchedVoiceWorkout) => Promise<void>
}) {
  const catalog = useCatalog()
  const recRef = useRef<SpeechHandle | null>(null)
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [match, setMatch] = useState<MatchedVoiceWorkout | null>(null)

  async function parseInput(raw: string) {
    const clean = raw.trim()
    if (clean.length < 2 || busy) return
    setBusy(true)
    setError('')
    setMatch(null)
    try {
      const parsed = await aiParseWorkoutVoice({ transcript: clean })
      const all = catalog ? [...catalog.values()] : []
      if (!all.length) {
        setError('Exercise catalog is still loading. Try again in a second.')
        return
      }
      const found = searchExercises(all, parsed.exerciseQuery).items[0]
      if (!found || !EXERCISE_ID_RE.test(found.id)) {
        setError(`Could not match "${parsed.exerciseQuery}" to a catalog exercise.`)
        return
      }
      setMatch({ exercise: found, sets: parsed.sets })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not parse workout set.')
    } finally {
      setBusy(false)
    }
  }

  function toggleMic() {
    if (listening) {
      recRef.current?.stop()
      setListening(false)
      return
    }
    setError('')
    const handle = startSpeechRecognition({
      onResult: (said) => {
        setText(said)
        void parseInput(said)
      },
      onError: setError,
      onEnd: () => setListening(false),
    })
    if (handle) {
      recRef.current = handle
      setListening(true)
    } else {
      setError('Voice input is not supported here. Type your set below.')
    }
  }

  async function save() {
    if (!match || saving) return
    setSaving(true)
    setError('')
    try {
      await onConfirm(match)
      setMatch(null)
      setText('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save sets.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      style={{
        display: 'grid',
        gap: 8,
        padding: 12,
        border: '1px solid var(--line-strong)',
        borderRadius: 'var(--radius)',
        background: 'var(--panel)',
        marginBottom: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <Sparkles size={14} strokeWidth={1.7} aria-hidden="true" />
        <strong style={{ fontSize: 13 }}>Voice workout log</strong>
        <span className="muted small">English · Hindi · Marathi · Hinglish</span>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn ghost small${listening ? ' is-listening' : ''}`}
          disabled={busy}
          onClick={toggleMic}
        >
          {busy ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <Mic size={14} aria-hidden="true" />}
          {listening ? 'Listening…' : 'Speak'}
        </button>
        <input
          type="text"
          className="input"
          style={{ flex: 1, minWidth: 160, minHeight: 36, fontSize: 13 }}
          placeholder='e.g. "Incline dumbbell press 25 kg 3 sets of 10"'
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void parseInput(text)
            }
          }}
        />
        <button
          type="button"
          className="btn small"
          disabled={busy || text.trim().length < 2}
          onClick={() => void parseInput(text)}
        >
          Parse
        </button>
      </div>

      {error && <p className="error small">{error}</p>}

      {match && (
        <div
          style={{
            display: 'grid',
            gap: 8,
            padding: '10px 12px',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius)',
            background: 'var(--panel-2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>{match.exercise.name}</strong>
            <button
              type="button"
              className="icon-btn"
              aria-label="Cancel voice workout"
              onClick={() => setMatch(null)}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {match.sets.map((s, i) => (
              <span key={i} className="chip">
                Set {i + 1}: {s.weightKg} kg × {s.reps}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="btn small"
            disabled={saving}
            onClick={() => void save()}
          >
            <Check size={14} aria-hidden="true" />
            {saving ? 'Saving…' : `Log ${match.sets.length} ${match.sets.length === 1 ? 'set' : 'sets'}`}
          </button>
        </div>
      )}
    </div>
  )
}
