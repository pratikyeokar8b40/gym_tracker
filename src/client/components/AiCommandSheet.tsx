import { useRef, useState } from 'react'
import { Camera, Check, Mic, Send, Sparkles, Square, X } from 'lucide-react'
import {
  EXERCISE_ID_RE,
  compressImageToJpeg,
  startSpeechRecognition,
  type SpeechHandle,
} from '../ai'
import { useCatalog } from '../catalog'
import { send, useApp } from '../core'
import { searchExercises } from '../exerciseSearch'
import type { Meal } from '../../shared/types'

type AgentFoodItem = {
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  foodId: string | null
  matchedFromD1: boolean
}

type AgentAtRisk = {
  id: string
  name: string
  nickname: string
  phone: string
  plan: string
  daysSinceVisit: number | null
  daysUntilExpiry: number | null
}

type AgentResult =
  | {
      tool: 'log_food_items'
      requiresConfirmation: true
      meal: Meal
      items: AgentFoodItem[]
    }
  | {
      tool: 'log_workout_sets'
      requiresConfirmation: true
      exerciseQuery: string
      sets: Array<{ weightKg: number; reps: number; setType: 'warmup' | 'working' | 'drop' | 'failure' }>
      overloadSuggestion: string
    }
  | {
      tool: 'identify_machine'
      requiresConfirmation: false
      machineName: string
      targetMuscles: string[]
      keywords: string[]
    }
  | {
      tool: 'fill_remaining_macros'
      requiresConfirmation: true
      remaining: { calories: number; protein: number }
      dietPref: string
      combos: Array<{
        title: string
        calories: number
        protein: number
        items: Array<{ foodId: string; name: string; grams: number; calories: number; protein: number }>
      }>
    }
  | {
      tool: 'query_expiring_members'
      requiresConfirmation: false
      days: number
      members: AgentAtRisk[]
    }
  | {
      tool: 'draft_broadcast'
      requiresConfirmation: true
      draft: { title: string; body: string; url: string; audience: 'all' | 'members' | 'admins' }
    }
  | {
      tool: 'sponsor_report'
      requiresConfirmation: false
      summary: {
        totalImpressions: number
        totalClicks: number
        totalCouponClaims?: number
        ctrPct: number
        sponsors: Array<{ name: string; impressions: number; clicks: number; couponClaims?: number; ctrPct: number }>
      }
    }

function whatsappHref(phone: string, name: string, daysLeft: number | null) {
  const digits = phone.replace(/\D/g, '').slice(-10)
  if (digits.length < 10) return null
  const when = daysLeft !== null && daysLeft <= 0 ? 'has expired' : `expires in ${daysLeft ?? 3} days`
  const msg = `Hi ${name}, your IRONHOUSE membership ${when}. Renew at the desk or via UPI to keep your streak going!`
  return `https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`
}

export function AiCommandSheet() {
  const { me } = useApp()
  const catalog = useCatalog()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [result, setResult] = useState<AgentResult | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftBody, setDraftBody] = useState('')
  const speechRef = useRef<SpeechHandle | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  if (!me?.active) return null
  const isAdmin = me.role === 'admin'

  async function runAgent(payload: Record<string, unknown>) {
    setBusy(true)
    setError('')
    setNotice('')
    setResult(null)
    try {
      const res = await send<AgentResult>('/api/agent', 'POST', payload)
      setResult(res)
      if (res.tool === 'draft_broadcast') {
        setDraftTitle(res.draft.title)
        setDraftBody(res.draft.body)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant could not process that request.')
    } finally {
      setBusy(false)
    }
  }

  function toggleVoice() {
    if (listening) {
      speechRef.current?.stop()
      setListening(false)
      return
    }
    setError('')
    const handle = startSpeechRecognition({
      lang: 'en-IN',
      onResult: (said) => {
        setText(said)
        void runAgent({ text: said })
      },
      onError: (msg) => setError(msg),
      onEnd: () => setListening(false),
    })
    if (!handle) {
      setError('Voice recognition is unavailable on this browser. Type your command instead.')
      return
    }
    speechRef.current = handle
    setListening(true)
  }

  async function onPickPhoto(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const { imageBase64, mimeType } = await compressImageToJpeg(file, 720, 0.7)
      await runAgent({
        text: text.trim() || undefined,
        imageBase64,
        imageMimeType: mimeType,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that photo.')
      setBusy(false)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function confirmFood(items: AgentFoodItem[], meal: Meal) {
    setBusy(true)
    setError('')
    try {
      const matched = items.filter((item) => item.foodId)
      for (const item of matched) {
        await send('/api/diet/logs', 'POST', {
          meal,
          foodId: item.foodId,
          quantity: item.grams,
          unit: 'g',
        })
      }
      const skipped = items.length - matched.length
      setNotice(
        matched.length > 0
          ? `Logged ${matched.length} item${matched.length > 1 ? 's' : ''} to ${meal}.${skipped ? ` (${skipped} unmatched item${skipped > 1 ? 's' : ''} skipped.)` : ''}`
          : 'No exact catalog match found. Please add unmatched foods from Diet.',
      )
      setResult(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save food items.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmWorkout(
    exerciseQuery: string,
    sets: Array<{ weightKg: number; reps: number; setType: 'warmup' | 'working' | 'drop' | 'failure' }>,
  ) {
    const all = catalog ? Array.from(catalog.values()) : []
    const hits = searchExercises(all, exerciseQuery).items
    const match = hits[0]
    if (!match || !EXERCISE_ID_RE.test(match.id)) {
      setError(`Could not match "${exerciseQuery}" to an exercise in the catalog.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const opened = await send<{ sessionId: string }>('/api/logs/sessions', 'POST', {})
      for (const s of sets) {
        await send('/api/logs/sets', 'POST', {
          sessionId: opened.sessionId,
          exerciseId: match.id,
          weightKg: s.weightKg,
          reps: s.reps,
          setType: s.setType === 'drop' ? 'dropset' : s.setType,
        })
      }
      setNotice(`Logged ${sets.length} set${sets.length > 1 ? 's' : ''} of ${match.name}.`)
      setResult(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save workout sets.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmBroadcast() {
    setBusy(true)
    setError('')
    try {
      await send('/api/admin/push/broadcast', 'POST', {
        title: draftTitle.trim(),
        body: draftBody.trim(),
        url: '/',
      })
      setNotice('Broadcast sent.')
      setResult(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send broadcast.')
    } finally {
      setBusy(false)
    }
  }

  const machineMatches =
    result?.tool === 'identify_machine' && catalog
      ? searchExercises(
          Array.from(catalog.values()),
          [result.machineName, ...result.keywords].join(' '),
        ).items.slice(0, 4)
      : []

  return (
    <>
      <button
        type="button"
        className="btn"
        aria-label="Open AI Assistant"
        onClick={() => setOpen(true)}
        style={{
          position: 'fixed',
          right: 16,
          bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))',
          zIndex: 60,
          borderRadius: 999,
          boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
          paddingInline: 14,
        }}
      >
        <Sparkles size={15} strokeWidth={1.8} aria-hidden="true" />
        AI Assistant
      </button>

      {open && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="IRONHOUSE AI Assistant"
          onClick={() => !busy && setOpen(false)}
        >
          <div
            className="picker"
            onClick={(e) => e.stopPropagation()}
            style={{ maxHeight: '85vh', overflowY: 'auto' }}
          >
            <header className="picker-head">
              <div>
                <span className="eyebrow">Command Agent · Preview first</span>
                <h2>⚡ AI Assistant</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                <X size={14} aria-hidden="true" />
                Close
              </button>
            </header>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              <button type="button" className="chip-btn" onClick={() => void runAgent({ tool: 'fill_remaining_macros', dietPref: 'veg' })} disabled={busy}>
                Fill macros (Veg)
              </button>
              <button type="button" className="chip-btn" onClick={() => void runAgent({ tool: 'fill_remaining_macros', dietPref: 'egg' })} disabled={busy}>
                Egg macros
              </button>
              <button type="button" className="chip-btn" onClick={() => setText('2 roti, 1 bowl dal tadka')} disabled={busy}>
                Log meal
              </button>
              <button type="button" className="chip-btn" onClick={() => setText('Bench press 60kg 3 sets of 10')} disabled={busy}>
                Log set
              </button>
              {isAdmin && (
                <>
                  <button type="button" className="chip-btn" onClick={() => void runAgent({ tool: 'query_expiring_members', days: 7 })} disabled={busy}>
                    Expiring (7d)
                  </button>
                  <button type="button" className="chip-btn" onClick={() => void runAgent({ tool: 'sponsor_report' })} disabled={busy}>
                    Sponsor report
                  </button>
                </>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (text.trim()) void runAgent({ text: text.trim() })
              }}
              style={{ display: 'flex', gap: 8, marginBottom: 12 }}
            >
              <input
                className="input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder='e.g. "2 eggs & toast" or "Bench 60kg 3x10"'
                aria-label="AI command input"
              />
              <button
                type="button"
                className={`btn ghost small icon${listening ? ' danger' : ''}`}
                onClick={toggleVoice}
                aria-label={listening ? 'Stop listening' : 'Speak command'}
              >
                {listening ? <Square size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="btn ghost small icon"
                onClick={() => fileRef.current?.click()}
                aria-label="Attach meal or machine photo"
                disabled={busy}
              >
                <Camera size={15} aria-hidden="true" />
              </button>
              <button type="submit" className="btn small icon" disabled={busy || !text.trim()} aria-label="Send command">
                <Send size={15} aria-hidden="true" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => void onPickPhoto(e.target.files?.[0])}
              />
            </form>

            {busy && <p className="muted small">Thinking…</p>}
            {error && <p className="error small">{error}</p>}
            {notice && <p className="notice small">{notice}</p>}

            {result?.tool === 'log_food_items' && (
              <div className="panel" style={{ marginTop: 8 }}>
                <span className="eyebrow">Confirm meal ({result.meal})</span>
                <ul className="inside-list">
                  {result.items.map((item, idx) => (
                    <li key={`${item.name}-${idx}`}>
                      <div>
                        <strong>{item.name}</strong>
                        <span className="muted small block">
                          {item.grams}g · {item.calories} kcal · {item.protein}g P
                          {!item.matchedFromD1 && ' · custom'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void confirmFood(result.items, result.meal)}
                >
                  <Check size={14} aria-hidden="true" />
                  Confirm &amp; Save
                </button>
              </div>
            )}

            {result?.tool === 'log_workout_sets' && (
              <div className="panel" style={{ marginTop: 8 }}>
                <span className="eyebrow">Confirm workout sets</span>
                <p><strong>{result.exerciseQuery}</strong></p>
                <ul className="inside-list">
                  {result.sets.map((s, idx) => (
                    <li key={idx}>
                      <span>Set {idx + 1}: {s.weightKg} kg × {s.reps} reps ({s.setType})</span>
                    </li>
                  ))}
                </ul>
                <p className="muted small">{result.overloadSuggestion}</p>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void confirmWorkout(result.exerciseQuery, result.sets)}
                >
                  <Check size={14} aria-hidden="true" />
                  Confirm &amp; Save
                </button>
              </div>
            )}

            {result?.tool === 'fill_remaining_macros' && (
              <div className="panel" style={{ marginTop: 8 }}>
                <span className="eyebrow">
                  Remaining: {result.remaining.calories} kcal · {result.remaining.protein}g protein
                </span>
                <ul className="inside-list">
                  {result.combos.map((combo, idx) => (
                    <li key={idx}>
                      <div>
                        <strong>{combo.title}</strong>
                        <span className="muted small block">
                          {combo.calories} kcal · {combo.protein}g P
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn ghost small"
                        disabled={busy || !combo.items[0]}
                        onClick={() =>
                          combo.items[0] &&
                          void confirmFood(
                            [
                              {
                                name: combo.items[0].name,
                                grams: combo.items[0].grams,
                                calories: combo.items[0].calories,
                                protein: combo.items[0].protein,
                                carbs: 0,
                                fat: 0,
                                fiber: 0,
                                foodId: combo.items[0].foodId,
                                matchedFromD1: true,
                              },
                            ],
                            'dinner',
                          )
                        }
                      >
                        Log Combo
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result?.tool === 'identify_machine' && (
              <div className="panel" style={{ marginTop: 8 }}>
                <span className="eyebrow">Equipment identified</span>
                <h3>{result.machineName}</h3>
                <p className="muted small">Muscles: {result.targetMuscles.join(', ') || 'Full body'}</p>
                {machineMatches.length > 0 && (
                  <ul className="inside-list">
                    {machineMatches.map((ex) => (
                      <li key={ex.id}>
                        <strong>{ex.name}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {result?.tool === 'query_expiring_members' && (
              <div className="panel" style={{ marginTop: 8 }}>
                <span className="eyebrow">Expiring within {result.days} days</span>
                {result.members.length === 0 ? (
                  <p className="muted small">No memberships expiring in this window.</p>
                ) : (
                  <ul className="inside-list">
                    {result.members.map((m) => {
                      const wa = whatsappHref(m.phone, m.name, m.daysUntilExpiry)
                      return (
                        <li key={m.id}>
                          <div>
                            <strong>{m.name}</strong>
                            <span className="muted small block">
                              {m.plan} · {m.daysUntilExpiry !== null ? `${m.daysUntilExpiry}d left` : 'expiring'}
                            </span>
                          </div>
                          {wa && (
                            <a href={wa} target="_blank" rel="noreferrer" className="btn ghost small">
                              WhatsApp
                            </a>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}

            {result?.tool === 'draft_broadcast' && (
              <div className="panel" style={{ marginTop: 8 }}>
                <span className="eyebrow">Preview broadcast (not sent yet)</span>
                <label className="field">
                  <span>Title</span>
                  <input className="input" value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} />
                </label>
                <label className="field">
                  <span>Body</span>
                  <input className="input" value={draftBody} onChange={(e) => setDraftBody(e.target.value)} />
                </label>
                <button type="button" className="btn" disabled={busy || !draftTitle.trim() || !draftBody.trim()} onClick={() => void confirmBroadcast()}>
                  <Check size={14} aria-hidden="true" />
                  Confirm &amp; Send
                </button>
              </div>
            )}

            {result?.tool === 'sponsor_report' && (
              <div className="panel" style={{ marginTop: 8 }}>
                <span className="eyebrow">Sponsor report</span>
                <p>
                  <strong>{result.summary.totalImpressions}</strong> views ·{' '}
                  <strong>{result.summary.totalClicks}</strong> taps ·{' '}
                  <strong>{result.summary.totalCouponClaims ?? 0}</strong> claims ·{' '}
                  <strong>{result.summary.ctrPct}%</strong> CTR
                </p>
                {result.summary.sponsors.length > 0 && (
                  <ul className="inside-list">
                    {result.summary.sponsors.map((sp) => (
                      <li key={sp.name}>
                        <span>{sp.name}</span>
                        <span className="muted small">
                          {sp.impressions} views · {sp.clicks} clicks ({sp.ctrPct}%)
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
