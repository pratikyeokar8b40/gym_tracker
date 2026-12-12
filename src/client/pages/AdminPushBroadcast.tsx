import { useState } from 'react'
import type { FormEvent } from 'react'
import { Send } from 'lucide-react'
import { api, send } from '../core'

export function AdminPushBroadcast() {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{ sent: number; failed: number; removed: number; total: number }>(
        '/api/admin/push/broadcast',
        'POST',
        { title: title.trim(), body: body.trim() },
      )
      setFlash(`Sent to ${res.sent} of ${res.total} subscribers (${res.failed} failed, ${res.removed} removed).`)
      setTitle('')
      setBody('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not broadcast.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="section-head tight">
        <h2>Push broadcast</h2>
      </div>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Title</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} />
        </label>
        <label className="field">
          <span>Message</span>
          <textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} maxLength={240} rows={3} />
        </label>
        <button type="submit" className="btn" disabled={busy}>
          <Send size={14} strokeWidth={1.6} aria-hidden="true" /> Send push
        </button>
      </form>
      {flash && <p className="notice">{flash}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  )
}