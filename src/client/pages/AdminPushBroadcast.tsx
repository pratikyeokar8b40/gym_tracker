import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Mail, Send } from 'lucide-react'
import { api, send } from '../core'

type BroadcastChannel = 'push' | 'both' | 'email'
type MemberOption = { id: string; name: string; email: string; active: boolean }

export function AdminPushBroadcast() {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [channel, setChannel] = useState<BroadcastChannel>('push')
  const [memberId, setMemberId] = useState('')
  const [members, setMembers] = useState<MemberOption[]>([])
  const [busy, setBusy] = useState(false)
  const [testBusy, setTestBusy] = useState(false)
  const [welcomeBusy, setWelcomeBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  useEffect(() => {
    api<{ members: MemberOption[] }>('/api/admin/members')
      .then((res) => setMembers(res.members))
      .catch(() => undefined)
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{
        sent: number
        failed: number
        removed: number
        total: number
        email?: { sent: number; skipped: number; failed: number }
      }>('/api/admin/push/broadcast', 'POST', {
        title: title.trim(),
        body: body.trim(),
        channel,
        ...(memberId ? { recipientId: memberId } : {}),
      })
      const parts: string[] = []
      if (channel !== 'email') {
        parts.push(`Push: ${res.sent}/${res.total} sent (${res.failed} failed, ${res.removed} removed)`)
      }
      if (channel !== 'push' && res.email) {
        parts.push(`Email: ${res.email.sent} sent, ${res.email.skipped} skipped, ${res.email.failed} failed`)
      }
      setFlash(parts.join(' · '))
      setTitle('')
      setBody('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not broadcast.')
    } finally {
      setBusy(false)
    }
  }

  async function sendTestEmail() {
    setTestBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{ ok: boolean; id?: string; to?: string; error?: string; reason?: string }>(
        '/api/admin/test-email',
        'POST',
      )
      setFlash(`Test email sent to ${res.to ?? 'your inbox'} (id: ${res.id ?? 'ok'}).`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Test email failed.')
    } finally {
      setTestBusy(false)
    }
  }

  async function sendWelcomeBackfill() {
    setWelcomeBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{ total: number; sent: number; skipped: number; failed: number }>(
        '/api/admin/send-welcome-backfill',
        'POST',
      )
      setFlash(
        `Welcome email backfill: ${res.sent}/${res.total} sent (${res.skipped} skipped, ${res.failed} failed).`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Welcome backfill failed.')
    } finally {
      setWelcomeBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="section-head tight">
        <h2>Broadcast &amp; Email</h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void sendWelcomeBackfill()}
            disabled={welcomeBusy || testBusy || busy}
          >
            <Mail size={14} strokeWidth={1.6} aria-hidden="true" />
            {welcomeBusy ? 'Sending…' : 'Welcome Existing'}
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void sendTestEmail()}
            disabled={testBusy || welcomeBusy || busy}
          >
            <Mail size={14} strokeWidth={1.6} aria-hidden="true" />
            {testBusy ? 'Sending…' : 'Send Test Email'}
          </button>
        </div>
      </div>
      <form className="form" onSubmit={submit}>
        <div className="admin-filter-pills" role="group" aria-label="Broadcast channel">
          {([
            ['push', 'Push only'],
            ['both', 'Push + Email'],
            ['email', 'Email only'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={channel === key ? 'chip-btn on' : 'chip-btn'}
              onClick={() => setChannel(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Recipient</span>
          <select
            className="input"
            value={memberId}
            onChange={(e) => setMemberId(e.target.value)}
            aria-label="Broadcast recipient"
          >
            <option value="">All active members</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}{m.email ? ` — ${m.email}` : ' (no email)'}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Title</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} />
        </label>
        <label className="field">
          <span>Message</span>
          <textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} maxLength={240} rows={3} />
        </label>
        <button type="submit" className="btn" disabled={busy || testBusy}>
          <Send size={14} strokeWidth={1.6} aria-hidden="true" />
          {channel === 'email' ? 'Send email' : channel === 'both' ? 'Send push + email' : 'Send push'}
        </button>
      </form>
      {flash && <p className="notice">{flash}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  )
}
