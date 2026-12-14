import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Megaphone, Send } from 'lucide-react'
import type { Suggestion, SuggestionCategory } from '../../shared/types'
import { api, send, timeAgo, useApp } from '../core'

const CATEGORIES: { id: SuggestionCategory; label: string }[] = [
  { id: 'app', label: 'App problem' },
  { id: 'feature', label: 'New feature' },
  { id: 'gym', label: 'Gym or training' },
  { id: 'other', label: 'Other' },
]

const CATEGORY_LABEL: Record<SuggestionCategory, string> = {
  app: 'App problem',
  feature: 'New feature',
  gym: 'Gym or training',
  other: 'Other',
}

/**
 * The suggestion box on the Me page. A member writes what is wrong with the app
 * or what they want next; the staff reads it and replies on the same note.
 */
export function SuggestionBox() {
  const { me } = useApp()
  const [list, setList] = useState<Suggestion[]>([])
  const [category, setCategory] = useState<SuggestionCategory>('app')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  const load = useCallback(async () => {
    if (!me) return
    try {
      const data = await api<{ suggestions: Suggestion[] }>('/api/me/suggestions')
      setList(data.suggestions)
    } catch {
      // The form still works when the list cannot load.
    }
  }, [me?.id])

  // Keep the list fresh so a staff reply appears without a page refresh.
  useEffect(() => {
    void load()
    const sync = () => {
      if (document.visibilityState === 'visible') void load()
    }
    const timer = window.setInterval(sync, 20_000)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [load])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    setSaved('')
    if (message.trim().length < 5) {
      setError('Write at least 5 characters.')
      return
    }
    setBusy(true)
    try {
      await send('/api/me/suggestions', 'POST', { category, message: message.trim() })
      setMessage('')
      setSaved('Sent. The staff will see it and can reply here.')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your suggestion.')
    } finally {
      setBusy(false)
    }
  }

  if (!me) return null

  return (
    <section className="panel" aria-label="Suggestion box" id="suggestions">
      <div className="me-rank-head">
        <Megaphone size={16} strokeWidth={1.6} aria-hidden="true" />
        <span className="eyebrow">Suggestions</span>
      </div>
      <p className="muted small">
        Tell us what is wrong in the app, or what you want next. It can be about
        the app or about the gym. The staff sees your name and replies here.
      </p>
      {error && <p className="error">{error}</p>}
      {saved && <p className="notice">{saved}</p>}
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Topic</span>
          <select
            className="input"
            value={category}
            onChange={(event) => setCategory(event.target.value as SuggestionCategory)}
            disabled={busy}
          >
            {CATEGORIES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Your suggestion</span>
          <textarea
            className="input"
            rows={4}
            maxLength={1000}
            placeholder="Example: the rest timer stops when the screen locks. Please keep it running."
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            disabled={busy}
          />
        </label>
        <button className="btn" type="submit" disabled={busy}>
          <Send size={15} strokeWidth={1.6} aria-hidden="true" />
          {busy ? 'Sending…' : 'Send suggestion'}
        </button>
      </form>

      {list.length > 0 && (
        <>
          <h3 className="suggestion-head">Your suggestions</h3>
          <ul className="suggestion-list">
            {list.map((item) => (
              <li key={item.id} className="suggestion-item">
                <div>
                  <strong>{CATEGORY_LABEL[item.category]}</strong>
                  <span className={`tag${item.status === 'open' ? '' : ' on'}`}>
                    {item.status}
                  </span>
                </div>
                <p>{item.message}</p>
                <span className="muted small">{timeAgo(item.createdAt)}</span>
                {item.reply && (
                  <div className="suggestion-reply">
                    <span>Staff reply</span>
                    <p>{item.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
