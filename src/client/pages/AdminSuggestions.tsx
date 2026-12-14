import { useCallback, useEffect, useState } from 'react'
import { Check, MessageSquareReply, RefreshCw, Trash2 } from 'lucide-react'
import type { AdminSuggestion, SuggestionStatus } from '../../shared/types'
import { api, send, timeAgo } from '../core'

const CATEGORY_LABEL: Record<string, string> = {
  app: 'App problem',
  feature: 'New feature',
  gym: 'Gym or training',
  other: 'Other',
}

const FILTERS: { id: 'all' | SuggestionStatus; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'replied', label: 'Replied' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'all', label: 'All' },
]

/**
 * Staff view of the suggestion box. Each note shows the member who raised it,
 * the topic and the text, plus a reply box and a status control.
 */
export function AdminSuggestions() {
  const [filter, setFilter] = useState<'all' | SuggestionStatus>('open')
  const [rows, setRows] = useState<AdminSuggestion[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  const load = useCallback(async (status: 'all' | SuggestionStatus) => {
    try {
      setError('')
      const query = status === 'all' ? '' : `?status=${status}`
      const data = await api<{ suggestions: AdminSuggestion[] }>(
        `/api/admin/suggestions${query}`,
      )
      setRows(data.suggestions)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load suggestions.')
    }
  }, [])

  // New suggestions arrive without a manual refresh.
  useEffect(() => {
    void load(filter)
    const sync = () => {
      if (document.visibilityState === 'visible') void load(filter)
    }
    const timer = window.setInterval(sync, 20_000)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [filter, load])

  async function run(task: () => Promise<unknown>, message: string) {
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await task()
      await load(filter)
      setFlash(message)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That action failed.')
    } finally {
      setBusy(false)
    }
  }

  const openCount = rows.filter((row) => row.status === 'open').length

  return (
    <section className="panel">
      <div className="section-head tight">
        <div>
          <span className="eyebrow">Staff view</span>
          <h2>Suggestions</h2>
        </div>
        <div className="date-nav">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`btn ghost small${filter === item.id ? ' on' : ''}`}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
          <button
            className="btn ghost small"
            onClick={() => void load(filter)}
            disabled={busy}
          >
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>
      <p className="muted small">
        Members report app flaws and ask for features here. Reply on the note and
        the member sees your answer on their Me page.
        {filter === 'open' && rows.length > 0 && ` ${openCount} open.`}
      </p>

      {error && <p className="error">{error}</p>}
      {flash && <p className="notice">{flash}</p>}

      {rows.length === 0 ? (
        <p className="empty">No suggestions here yet.</p>
      ) : (
        <ul className="suggestion-list">
          {rows.map((row) => (
            <li key={row.id} className="suggestion-item">
              <div>
                <strong>
                  {row.member.name}
                  <span className="muted small">
                    {' '}
                    · {row.member.nickname || 'no nickname'} ·{' '}
                    {CATEGORY_LABEL[row.category] ?? row.category}
                  </span>
                </strong>
                <span className={`tag${row.status === 'open' ? '' : ' on'}`}>{row.status}</span>
              </div>
              <span className="muted small">
                {row.member.phone || 'no phone'} · {row.member.email || 'no email'} ·{' '}
                {row.member.plan || 'no plan'} · {timeAgo(row.createdAt)}
              </span>
              <p>{row.message}</p>
              {row.reply && (
                <div className="suggestion-reply">
                  <span>Your reply</span>
                  <p>{row.reply}</p>
                </div>
              )}
              <form
                className="form inline"
                onSubmit={(event) => {
                  event.preventDefault()
                  const reply = (drafts[row.id] ?? '').trim()
                  if (reply.length < 2) {
                    setError('Write a reply first.')
                    return
                  }
                  void run(
                    () => send(`/api/admin/suggestions/${row.id}/reply`, 'POST', { reply }),
                    `Replied to ${row.member.name}.`,
                  ).then(() => setDrafts((all) => ({ ...all, [row.id]: '' })))
                }}
              >
                <label className="field">
                  <span>Reply to {row.member.name}</span>
                  <input
                    className="input"
                    maxLength={1000}
                    placeholder={row.reply || 'Write your answer…'}
                    value={drafts[row.id] ?? ''}
                    onChange={(event) =>
                      setDrafts((all) => ({ ...all, [row.id]: event.target.value }))
                    }
                    disabled={busy}
                  />
                </label>
                <div className="admin-add-actions">
                  <button className="btn" disabled={busy}>
                    <MessageSquareReply size={15} strokeWidth={1.5} aria-hidden="true" />
                    Send reply
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={busy || row.status === 'resolved'}
                    onClick={() =>
                      void run(
                        () =>
                          send(`/api/admin/suggestions/${row.id}`, 'PATCH', {
                            status: 'resolved',
                          }),
                        'Marked resolved.',
                      )
                    }
                  >
                    <Check size={15} strokeWidth={1.5} aria-hidden="true" />
                    Resolve
                  </button>
                  <button
                    type="button"
                    className="btn ghost small icon danger"
                    disabled={busy}
                    title="Delete suggestion"
                    aria-label={`Delete suggestion from ${row.member.name}`}
                    onClick={() =>
                      void run(
                        () => send(`/api/admin/suggestions/${row.id}`, 'DELETE'),
                        'Suggestion deleted.',
                      )
                    }
                  >
                    <Trash2 size={15} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
