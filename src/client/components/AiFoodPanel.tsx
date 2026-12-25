import { useRef, useState } from 'react'
import { Camera, Check, Loader2, Mic, ScanBarcode, X } from 'lucide-react'
import {
  aiAnalyzeFoodPhotoFile,
  aiParseFoodVoice,
  startSpeechRecognition,
  type AiFoodItem,
  type SpeechHandle,
} from '../ai'

export function AiFoodPanel({
  mealLabel,
  onAddItems,
  onOpenBarcode,
}: {
  mealLabel: string
  onAddItems: (items: AiFoodItem[]) => Promise<void>
  onOpenBarcode: () => void
}) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const recRef = useRef<SpeechHandle | null>(null)
  const [busy, setBusy] = useState<'photo' | 'voice' | null>(null)
  const [listening, setListening] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [voiceText, setVoiceText] = useState('')
  const [error, setError] = useState('')
  const [items, setItems] = useState<AiFoodItem[]>([])
  const [saving, setSaving] = useState(false)

  async function onPickPhoto(file: File | undefined) {
    if (!file || busy) return
    setBusy('photo')
    setError('')
    setItems([])
    try {
      const res = await aiAnalyzeFoodPhotoFile(file)
      setItems(res.items)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not analyze food photo.')
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function parseVoice(text: string) {
    const clean = text.trim()
    if (clean.length < 2 || busy) return
    setBusy('voice')
    setError('')
    setItems([])
    try {
      const res = await aiParseFoodVoice({ transcript: clean })
      setItems(res.items)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not parse meal log.')
    } finally {
      setBusy(null)
    }
  }

  function toggleVoice() {
    setVoiceOpen(true)
    if (listening) {
      recRef.current?.stop()
      setListening(false)
      return
    }
    setError('')
    const handle = startSpeechRecognition({
      onResult: (said) => {
        setVoiceText(said)
        void parseVoice(said)
      },
      onError: setError,
      onEnd: () => setListening(false),
    })
    if (handle) {
      recRef.current = handle
      setListening(true)
    }
  }

  function updateGrams(index: number, nextGrams: number) {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item
        const safeOld = Math.max(1, item.grams)
        const safeNew = Math.max(1, Math.min(2000, Math.round(nextGrams)))
        const ratio = safeNew / safeOld
        return {
          ...item,
          grams: safeNew,
          calories: Math.round(item.calories * ratio),
          protein: Math.round(item.protein * ratio * 10) / 10,
          carbs: Math.round(item.carbs * ratio * 10) / 10,
          fat: Math.round(item.fat * ratio * 10) / 10,
          fiber: Math.round(item.fiber * ratio * 10) / 10,
        }
      }),
    )
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  async function confirmLog() {
    if (!items.length || saving) return
    setSaving(true)
    setError('')
    try {
      await onAddItems(items)
      setItems([])
      setVoiceText('')
      setVoiceOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log these items.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ai-action-wrap">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => void onPickPhoto(e.target.files?.[0])}
      />

      <div className="ai-action-grid" role="group" aria-label="Quick add meal options">
        <button
          type="button"
          className="ai-action-cell"
          onClick={onOpenBarcode}
          aria-label="Barcode Scan"
        >
          <span className="ai-action-tile barcode">
            <ScanBarcode size={26} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="ai-action-label">Barcode Scan</span>
        </button>

        <button
          type="button"
          className="ai-action-cell"
          disabled={busy !== null}
          onClick={() => fileRef.current?.click()}
          aria-label="Take Photo"
        >
          <span className="ai-action-tile photo">
            {busy === 'photo' ? (
              <Loader2 size={26} className="spin" aria-hidden="true" />
            ) : (
              <Camera size={26} strokeWidth={1.9} aria-hidden="true" />
            )}
          </span>
          <span className="ai-action-label">
            {busy === 'photo' ? 'Analyzing…' : 'Take Photo'}
          </span>
        </button>

        <button
          type="button"
          className="ai-action-cell"
          disabled={busy === 'photo'}
          onClick={toggleVoice}
          aria-pressed={listening || voiceOpen}
          aria-label="Voice AI"
        >
          <span className={`ai-action-tile voice${listening ? ' listening' : ''}`}>
            {busy === 'voice' ? (
              <Loader2 size={26} className="spin" aria-hidden="true" />
            ) : (
              <Mic size={26} strokeWidth={1.9} aria-hidden="true" />
            )}
          </span>
          <span className="ai-action-label voice">
            {listening ? 'Listening…' : busy === 'voice' ? 'Parsing…' : 'Voice AI'}
          </span>
        </button>
      </div>

      {voiceOpen && (
        <div className="ai-voice-drawer">
          <div className="ai-voice-row">
            <input
              type="text"
              className="input"
              placeholder='Speak or type: "2 roti, 1 bowl dal, 150g paneer"'
              value={voiceText}
              onChange={(e) => setVoiceText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void parseVoice(voiceText)
                }
              }}
            />
            <button
              type="button"
              className="btn small"
              disabled={busy !== null || voiceText.trim().length < 2}
              onClick={() => void parseVoice(voiceText)}
            >
              Parse
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close voice input"
              onClick={() => {
                recRef.current?.stop()
                setListening(false)
                setVoiceOpen(false)
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {error && <p className="error small">{error}</p>}

      {items.length > 0 && (
        <div className="ai-confirm-list">
          {items.map((item, idx) => (
            <div key={`${item.name}-${idx}`} className="ai-confirm-item">
              <div className="ai-confirm-copy">
                <strong>{item.name}</strong>
                <span className="muted small">
                  {item.calories} kcal · P {item.protein}g · C {item.carbs}g · F {item.fat}g
                </span>
              </div>
              <input
                type="number"
                className="input ai-confirm-grams"
                aria-label={`${item.name} grams`}
                value={item.grams}
                min={5}
                max={2000}
                onChange={(e) => updateGrams(idx, Number(e.target.value) || item.grams)}
              />
              <span className="muted small">g</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${item.name}`}
                onClick={() => removeItem(idx)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn"
            disabled={saving}
            onClick={() => void confirmLog()}
          >
            <Check size={15} aria-hidden="true" />
            {saving
              ? 'Logging…'
              : `Log ${items.length} ${items.length === 1 ? 'item' : 'items'} to ${mealLabel}`}
          </button>
        </div>
      )}
    </div>
  )
}
