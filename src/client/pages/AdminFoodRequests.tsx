import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { api, send } from '../core'

type FoodRequestRow = {
  id: string
  query: string
  normalizedName: string
  requestedBy: string
  createdAt: number
}

export function AdminFoodRequests() {
  const [requests, setRequests] = useState<FoodRequestRow[]>([])
  const [active, setActive] = useState<FoodRequestRow | null>(null)
  const [form, setForm] = useState({ name: '', calories: '', protein: '', carbs: '', fat: '', fiber: '0' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const res = await api<{ requests: FoodRequestRow[] }>('/api/admin/food-requests')
      setRequests(res.requests)
    } catch {
      // Quietly degrade if unavailable.
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function dismiss(id: string) {
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/admin/food-requests/${encodeURIComponent(id)}`, 'DELETE')
      setRequests((prev) => prev.filter((r) => r.id !== id))
      setFlash('Request removed.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete request.')
    } finally {
      setBusy(false)
    }
  }

  async function resolve(e: FormEvent) {
    e.preventDefault()
    if (!active) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/admin/food-requests/${encodeURIComponent(active.id)}/resolve`, 'POST', {
        name: form.name.trim(),
        calories: Number(form.calories),
        protein: Number(form.protein || 0),
        carbs: Number(form.carbs || 0),
        fat: Number(form.fat || 0),
        fiber: Number(form.fiber || 0),
      })
      setRequests((prev) => prev.filter((r) => r.id !== active.id))
      setFlash(`Added "${form.name.trim()}" to database and cleared request.`)
      setActive(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save food.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="section-head tight">
        <div>
          <h2>Missing Food Requests</h2>
          <span className="muted small">
            Only pending items not found online. Completed or dismissed items are deleted automatically.
          </span>
        </div>
        <button className="btn ghost small" onClick={() => void load()} disabled={busy}>
          <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
          Refresh
        </button>
      </div>
      {flash && <p className="notice small">{flash}</p>}
      {error && <p className="error small">{error}</p>}
      {requests.length === 0 ? (
        <p className="empty">No pending missing food requests.</p>
      ) : (
        <ul className="inside-list">
          {requests.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.query}</strong>
                <span className="muted small block">Requested by {r.requestedBy || 'Member'}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn small"
                  disabled={busy}
                  onClick={() => {
                    setActive(r)
                    setForm({ name: r.query, calories: '', protein: '', carbs: '', fat: '', fiber: '0' })
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  Add to DB
                </button>
                <button
                  type="button"
                  className="btn ghost small icon danger"
                  disabled={busy}
                  onClick={() => void dismiss(r.id)}
                  aria-label={`Delete request for ${r.query}`}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {active && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Add missing food"
          onClick={() => !busy && setActive(null)}
        >
          <form className="picker form" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void resolve(e)}>
            <header className="picker-head">
              <div>
                <span className="eyebrow">Per 100g</span>
                <h2>Add to Database</h2>
              </div>
              <button type="button" className="btn ghost small icon" onClick={() => setActive(null)}>
                <X size={14} aria-hidden="true" />
              </button>
            </header>
            <label className="field">
              <span>Food name</span>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
            <div className="form-two">
              <label className="field">
                <span>Calories</span>
                <input type="number" className="input" value={form.calories} onChange={(e) => setForm({ ...form, calories: e.target.value })} required min={1} />
              </label>
              <label className="field">
                <span>Protein (g)</span>
                <input type="number" step="0.1" className="input" value={form.protein} onChange={(e) => setForm({ ...form, protein: e.target.value })} />
              </label>
              <label className="field">
                <span>Carbs (g)</span>
                <input type="number" step="0.1" className="input" value={form.carbs} onChange={(e) => setForm({ ...form, carbs: e.target.value })} />
              </label>
              <label className="field">
                <span>Fat (g)</span>
                <input type="number" step="0.1" className="input" value={form.fat} onChange={(e) => setForm({ ...form, fat: e.target.value })} />
              </label>
            </div>
            <button type="submit" className="btn" disabled={busy}>
              Save &amp; Clear Request
            </button>
          </form>
        </div>
      )}
    </section>
  )
}
