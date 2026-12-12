import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Download, Pencil, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react'
import type {
  AdminFoodItem,
  AdminFoodReviewResponse,
  Food,
} from '../../shared/types'
import { api, elapsed, send } from '../core'

type ManualFoodForm = {
  name: string
  localName: string
  aliases: string
  category: string
  servingUnit: string
  servingGrams: string
  portionLabel: string
  calories: string
  protein: string
  carbs: string
  fat: string
  fiber: string
}

const emptyManualForm = (prefillName = ''): ManualFoodForm => ({
  name: prefillName,
  localName: '',
  aliases: prefillName.toLowerCase(),
  category: 'Indian Staples',
  servingUnit: 'g',
  servingGrams: '100',
  portionLabel: '',
  calories: '',
  protein: '',
  carbs: '',
  fat: '',
  fiber: '0',
})

export function AdminFoodReview() {
  const [data, setData] = useState<AdminFoodReviewResponse | null>(null)
  const [fetchQuery, setFetchQuery] = useState('')
  const [fetchedPreview, setFetchedPreview] = useState<Food[]>([])
  const [showManual, setShowManual] = useState(false)
  const [deleteFoodTarget, setDeleteFoodTarget] = useState<AdminFoodItem | null>(null)
  const [editingFood, setEditingFood] = useState<AdminFoodItem | null>(null)
  const [editForm, setEditForm] = useState<ManualFoodForm>(() => emptyManualForm())
  const [manual, setManual] = useState<ManualFoodForm>(() => emptyManualForm())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  const load = useCallback(async () => {
    try {
      setError('')
      const res = await api<AdminFoodReviewResponse>('/api/admin/food-review')
      setData(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load food search review.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function fetchOne(query: string) {
    const clean = query.trim()
    if (clean.length < 2 || busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{ query: string; addedCount: number; foods: Food[] }>(
        '/api/admin/foods/fetch',
        'POST',
        { q: clean },
      )
      setFetchedPreview(res.foods ?? [])
      await load()
      setFlash(
        res.foods.length
          ? `Fetched ${res.foods.length} result(s) for "${res.query}" (${res.addedCount} newly saved to database).`
          : `No global Open Food Facts / USDA matches found for "${res.query}". Add it manually below.`,
      )
      if (!res.foods.length) {
        setManual(emptyManualForm(clean))
        setShowManual(true)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Global fetch failed.')
    } finally {
      setBusy(false)
    }
  }

  async function autoFetchAllMissing() {
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{
        processed: number
        addedCount: number
        details: Array<{ query: string; fetched: number; added: number }>
      }>('/api/admin/foods/fetch', 'POST', { autoResolveMissing: true })
      await load()
      setFlash(
        `Processed ${res.processed} missing search query(s); automatically added ${res.addedCount} new food item(s) into D1.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Batch auto-fetch failed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitManualFood(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const res = await send<{ food: AdminFoodItem }>('/api/admin/foods', 'POST', {
        name: manual.name,
        localName: manual.localName,
        aliases: manual.aliases,
        category: manual.category,
        servingUnit: manual.servingUnit,
        servingGrams: Number(manual.servingGrams || 100),
        portionLabel: manual.portionLabel,
        calories: Number(manual.calories || 0),
        protein: Number(manual.protein || 0),
        carbs: Number(manual.carbs || 0),
        fat: Number(manual.fat || 0),
        fiber: Number(manual.fiber || 0),
      })
      setShowManual(false)
      setManual(emptyManualForm())
      await load()
      setFlash(`Added "${res.food.name}" to the shared food database and FTS5 index.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that food.')
    } finally {
      setBusy(false)
    }
  }

  async function dismissMissing(query: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await send(`/api/admin/food-review/${encodeURIComponent(query)}`, 'DELETE')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not dismiss query.')
    } finally {
      setBusy(false)
    }
  }

  async function removeCatalogFood(food: AdminFoodItem) {
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/admin/foods/${encodeURIComponent(food.id)}`, 'DELETE')
      await load()
      setFlash(`Removed "${food.name}" from D1.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that food.')
    } finally {
      setBusy(false)
    }
  }

  function startEditFood(food: AdminFoodItem) {
    setEditingFood(food)
    setEditForm({
      name: food.name,
      localName: food.localName,
      aliases: food.name.toLowerCase(),
      category: food.category,
      servingUnit: food.servingUnit,
      servingGrams: String(food.servingGrams),
      portionLabel: '',
      calories: String(food.calories),
      protein: String(food.protein),
      carbs: String(food.carbs),
      fat: String(food.fat),
      fiber: String(food.fiber),
    })
    setError('')
    setFlash('')
  }

  async function submitEditFood(event: FormEvent) {
    if (!editingFood || busy) return
    event.preventDefault()
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/admin/foods/${encodeURIComponent(editingFood.id)}`, 'PUT', {
        name: editForm.name,
        localName: editForm.localName,
        aliases: editForm.aliases,
        category: editForm.category,
        servingUnit: editForm.servingUnit,
        servingGrams: Number(editForm.servingGrams || 100),
        portionLabel: editForm.portionLabel,
        calories: Number(editForm.calories || 0),
        protein: Number(editForm.protein || 0),
        carbs: Number(editForm.carbs || 0),
        fat: Number(editForm.fat || 0),
        fiber: Number(editForm.fiber || 0),
      })
      const name = editForm.name
      setEditingFood(null)
      await load()
      setFlash(`Updated "${name}".`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update that food.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="section-head tight">
        <div>
          <span className="eyebrow">Auto-ingestion · food curation</span>
          <h2>Food search review &amp; global fetch</h2>
        </div>
        <div className="date-nav">
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void autoFetchAllMissing()}
            disabled={busy || !data?.missing.length}
          >
            <Sparkles size={14} strokeWidth={1.5} aria-hidden="true" />
            Auto-fetch missing
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              setShowManual((open) => !open)
              if (!showManual) setManual(emptyManualForm(fetchQuery))
            }}
            disabled={busy}
          >
            <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
            Add food
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void load()}
            disabled={busy}
          >
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      <p className="muted small">
        Member searches with fewer than 6 local matches automatically pull &amp; save from Open
        Food Facts + USDA, and member-created dishes auto-share into D1. Use this desk to review
        missing queries, trigger instant API fetches, or add custom Indian foods.
      </p>

      {data && (
        <p className="muted small" style={{ marginTop: 6 }}>
          <strong>{data.stats.totalFoods}</strong> total foods ·{' '}
          <strong>{data.stats.seedFoods}</strong> curated seed ·{' '}
          <strong>{data.stats.autoCachedFoods}</strong> auto-fetched (OFF/USDA) ·{' '}
          <strong>{data.stats.communityFoods}</strong> community/admin ·{' '}
          <strong>{data.stats.pendingMissingQueries}</strong> pending review
        </p>
      )}

      {error && <p className="error">{error}</p>}
      {flash && <p className="notice">{flash}</p>}

      <form
        className="form inline"
        style={{ marginTop: 12 }}
        onSubmit={(event) => {
          event.preventDefault()
          void fetchOne(fetchQuery)
        }}
      >
        <label className="field" style={{ flex: 1 }}>
          <span>Fetch food name or barcode from Open Food Facts + USDA</span>
          <input
            className="input"
            type="search"
            placeholder="e.g. rasmalai, amul lassi, or barcode 890143..."
            value={fetchQuery}
            onChange={(event) => setFetchQuery(event.target.value)}
            aria-label="Fetch food globally"
          />
        </label>
        <button className="btn" type="submit" disabled={busy || fetchQuery.trim().length < 2}>
          <Download size={15} strokeWidth={1.5} aria-hidden="true" />
          Fetch &amp; save to DB
        </button>
      </form>

      {fetchedPreview.length > 0 && (
        <div className="notice" style={{ marginTop: 10 }}>
          <strong>Latest fetched items ({fetchedPreview.length}):</strong>{' '}
          {fetchedPreview
            .slice(0, 5)
            .map((f) => `${f.name} (${Math.round(f.calories)} kcal, ${f.source})`)
            .join(' · ')}
        </div>
      )}

      {showManual && (
        <form
          className="form inline"
          style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}
          onSubmit={(event) => void submitManualFood(event)}
        >
          <label className="field">
            <span>Food name</span>
            <input
              className="input"
              required
              value={manual.name}
              onChange={(e) => setManual({ ...manual, name: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Local / Hindi name</span>
            <input
              className="input"
              placeholder="e.g. Dal Chawal"
              value={manual.localName}
              onChange={(e) => setManual({ ...manual, localName: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Search aliases</span>
            <input
              className="input"
              placeholder="comma-separated synonyms"
              value={manual.aliases}
              onChange={(e) => setManual({ ...manual, aliases: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Unit</span>
            <select
              className="input"
              value={manual.servingUnit}
              onChange={(e) => setManual({ ...manual, servingUnit: e.target.value })}
            >
              <option value="g">g (solid/dry)</option>
              <option value="ml">ml (liquid)</option>
              <option value="serving">serving (dish)</option>
              <option value="piece">piece</option>
              <option value="katori">katori</option>
              <option value="plate">plate</option>
              <option value="bowl">bowl</option>
              <option value="cup">cup</option>
            </select>
          </label>
          <label className="field">
            <span>Default portion (g/ml)</span>
            <input
              className="input"
              inputMode="decimal"
              value={manual.servingGrams}
              onChange={(e) => setManual({ ...manual, servingGrams: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Portion label</span>
            <input
              className="input"
              placeholder="e.g. 1 katori (150 g)"
              value={manual.portionLabel}
              onChange={(e) => setManual({ ...manual, portionLabel: e.target.value })}
            />
          </label>
          <label className="field">
            <span>kcal / 100g</span>
            <input
              className="input"
              required
              inputMode="decimal"
              value={manual.calories}
              onChange={(e) => setManual({ ...manual, calories: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Protein / 100g</span>
            <input
              className="input"
              inputMode="decimal"
              value={manual.protein}
              onChange={(e) => setManual({ ...manual, protein: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Carbs / 100g</span>
            <input
              className="input"
              inputMode="decimal"
              value={manual.carbs}
              onChange={(e) => setManual({ ...manual, carbs: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Fat / 100g</span>
            <input
              className="input"
              inputMode="decimal"
              value={manual.fat}
              onChange={(e) => setManual({ ...manual, fat: e.target.value })}
            />
          </label>
          <button className="btn" type="submit" disabled={busy}>
            <Plus size={15} strokeWidth={1.5} aria-hidden="true" />
            Save to shared DB
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setShowManual(false)}
          >
            Cancel
          </button>
        </form>
      )}

      <h3 style={{ marginTop: 18, marginBottom: 8 }}>Member searches needing review</h3>
      <div className="table-wrap flat">
        <table className="table">
          <thead>
            <tr>
              <th>Searched item</th>
              <th>Status</th>
              <th>Member</th>
              <th className="right">Count</th>
              <th>When</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(data?.missing ?? []).map((row) => (
              <tr key={row.query}>
                <td>
                  <strong>{row.displayQuery}</strong>
                  {row.topFoodName && (
                    <span className="muted small block">Top match: {row.topFoodName}</span>
                  )}
                </td>
                <td>
                  <span className={row.status === 'missing' ? 'tag off' : 'tag'}>
                    {row.status === 'missing' ? 'missing' : 'low hits'}
                  </span>
                </td>
                <td>{row.lastMemberName}</td>
                <td className="right">{row.searches}</td>
                <td className="muted small">{elapsed(row.lastSearchedAt)}</td>
                <td className="actions">
                  <button
                    type="button"
                    className="btn ghost small"
                    disabled={busy}
                    onClick={() => void fetchOne(row.displayQuery)}
                    title="Auto-fetch from Open Food Facts & USDA"
                  >
                    <Download size={14} strokeWidth={1.5} aria-hidden="true" />
                    Fetch
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    disabled={busy}
                    onClick={() => {
                      setManual(emptyManualForm(row.displayQuery))
                      setShowManual(true)
                    }}
                    title="Add manually to shared DB"
                  >
                    <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
                    Add
                  </button>
                  <button
                    type="button"
                    className="btn ghost small icon"
                    disabled={busy}
                    onClick={() => void dismissMissing(row.query)}
                    title="Dismiss search request"
                    aria-label={`Dismiss ${row.displayQuery}`}
                  >
                    <X size={14} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.missing.length && (
          <p className="empty">No missing food searches waiting for review.</p>
        )}
      </div>

      <h3 style={{ marginTop: 18, marginBottom: 8 }}>
        Recently auto-added &amp; community foods
      </h3>
      <div className="table-wrap flat">
        <table className="table">
          <thead>
            <tr>
              <th>Food</th>
              <th>Source</th>
              <th className="right">kcal / 100g</th>
              <th className="right">Protein / Carbs / Fats</th>
              <th>Portions</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(data?.recentAdditions ?? []).map((food) => (
              <tr key={food.id}>
                <td>
                  <strong>{food.name}</strong>
                  {(food.brand || food.localName) && (
                    <span className="muted small block">{food.brand || food.localName}</span>
                  )}
                </td>
                <td>
                  <span className="tag on">{food.source}</span>
                </td>
                <td className="right points">{Math.round(food.calories)}</td>
                <td className="right small">
                  {food.protein} / {food.carbs} / {food.fat} g
                </td>
                <td className="small muted">
                  {(food.portions || []).map((p) => p.label).join(', ') || `${food.servingGrams} ${food.servingUnit}`}
                </td>
                <td className="actions">
                  <button
                    type="button"
                    className="btn ghost small icon"
                    disabled={busy}
                    onClick={() => startEditFood(food)}
                    title="Edit food"
                    aria-label={`Edit ${food.name}`}
                  >
                    <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn ghost small icon danger"
                    disabled={busy}
                    onClick={() => setDeleteFoodTarget(food)}
                    title="Remove from shared database"
                    aria-label={`Remove ${food.name}`}
                  >
                    <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.recentAdditions.length && (
          <p className="empty">No auto-added or community foods yet.</p>
        )}
      </div>

      {deleteFoodTarget && (
        <div
          className="picker-scrim confirm-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete food"
          onClick={() => {
            if (!busy) setDeleteFoodTarget(null)
          }}
        >
          <div className="picker confirm-sheet" onClick={(e) => e.stopPropagation()}>
            <header className="picker-head">
              <div>
                <span className="eyebrow">Database</span>
                <h2>Remove food</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                onClick={() => setDeleteFoodTarget(null)}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>
            <p className="muted">
              Remove <strong>{deleteFoodTarget.name}</strong> from the shared food database?
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => setDeleteFoodTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn confirm-danger-btn"
                disabled={busy}
                onClick={() => {
                  const target = deleteFoodTarget
                  setDeleteFoodTarget(null)
                  void removeCatalogFood(target)
                }}
              >
                <Trash2 size={15} strokeWidth={1.7} aria-hidden="true" />
                Remove food
              </button>
            </div>
          </div>
        </div>
      )}

      {editingFood && (
        <div
          className="picker-scrim confirm-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Edit food"
          onClick={() => {
            if (!busy) setEditingFood(null)
          }}
        >
          <div className="picker confirm-sheet" onClick={(e) => e.stopPropagation()}>
            <header className="picker-head">
              <div>
                <span className="eyebrow">Database</span>
                <h2>Edit food</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                onClick={() => setEditingFood(null)}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>
            <form className="form inline" onSubmit={(event) => void submitEditFood(event)}>
              <label className="field">
                <span>Food name</span>
                <input
                  className="input"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Local / Hindi name</span>
                <input
                  className="input"
                  value={editForm.localName}
                  onChange={(e) => setEditForm({ ...editForm, localName: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Search aliases</span>
                <input
                  className="input"
                  value={editForm.aliases}
                  onChange={(e) => setEditForm({ ...editForm, aliases: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Category</span>
                <input
                  className="input"
                  value={editForm.category}
                  onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Unit</span>
                <select
                  className="input"
                  value={editForm.servingUnit}
                  onChange={(e) => setEditForm({ ...editForm, servingUnit: e.target.value })}
                >
                  <option value="g">g (solid/dry)</option>
                  <option value="ml">ml (liquid)</option>
                  <option value="serving">serving (dish)</option>
                  <option value="piece">piece</option>
                  <option value="katori">katori</option>
                  <option value="plate">plate</option>
                  <option value="bowl">bowl</option>
                  <option value="cup">cup</option>
                </select>
              </label>
              <label className="field">
                <span>Default portion (g/ml)</span>
                <input
                  className="input"
                  inputMode="decimal"
                  value={editForm.servingGrams}
                  onChange={(e) => setEditForm({ ...editForm, servingGrams: e.target.value })}
                />
              </label>
              <label className="field">
                <span>kcal / 100g</span>
                <input
                  className="input"
                  required
                  inputMode="decimal"
                  value={editForm.calories}
                  onChange={(e) => setEditForm({ ...editForm, calories: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Protein / 100g</span>
                <input
                  className="input"
                  inputMode="decimal"
                  value={editForm.protein}
                  onChange={(e) => setEditForm({ ...editForm, protein: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Carbs / 100g</span>
                <input
                  className="input"
                  inputMode="decimal"
                  value={editForm.carbs}
                  onChange={(e) => setEditForm({ ...editForm, carbs: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Fat / 100g</span>
                <input
                  className="input"
                  inputMode="decimal"
                  value={editForm.fat}
                  onChange={(e) => setEditForm({ ...editForm, fat: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Fiber / 100g</span>
                <input
                  className="input"
                  inputMode="decimal"
                  value={editForm.fiber}
                  onChange={(e) => setEditForm({ ...editForm, fiber: e.target.value })}
                />
              </label>
              <button className="btn" type="submit" disabled={busy}>
                <Pencil size={15} strokeWidth={1.5} aria-hidden="true" />
                Save changes
              </button>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setEditingFood(null)}
              >
                Cancel
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
