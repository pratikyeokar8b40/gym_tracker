import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { GOALS } from '../../shared/config'
import type { AdminDietDay, AdminDietRow, DietGoal } from '../../shared/types'
import { api, send } from '../core'
import { localDay, shiftDay } from '../logApi'

const emptyPlan = {
  goal: 'maintain' as DietGoal,
  calories: String(GOALS.maintain.calories),
  protein: String(GOALS.maintain.protein),
  carbs: String(GOALS.maintain.carbs),
  fat: String(GOALS.maintain.fat),
  notes: '',
}

export function AdminDiet() {
  const today = localDay()
  const [date, setDate] = useState(today)
  const [rows, setRows] = useState<AdminDietRow[]>([])
  const [detail, setDetail] = useState<AdminDietDay | null>(null)
  const [plan, setPlan] = useState(emptyPlan)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  const load = useCallback(async (day: string) => {
    try {
      setError('')
      const data = await api<{ date: string; members: AdminDietRow[] }>(
        `/api/admin/diet?date=${encodeURIComponent(day)}`,
      )
      setRows(data.members)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load diet logs.')
    }
  }, [])

  useEffect(() => {
    void load(date)
  }, [date, load])

  async function open(memberId: string) {
    try {
      setError('')
      setFlash('')
      const data = await api<AdminDietDay>(
        `/api/admin/members/${memberId}/diet?date=${encodeURIComponent(date)}`,
      )
      setDetail(data)
      setPlan({
        goal: data.day.targets.goal,
        calories: String(data.day.targets.calories),
        protein: String(data.day.targets.protein),
        carbs: String(data.day.targets.carbs),
        fat: String(data.day.targets.fat),
        notes: data.day.plan?.notes ?? '',
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open that member.')
    }
  }

  async function assign(event: FormEvent) {
    event.preventDefault()
    if (!detail || busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/admin/members/${detail.member.id}/diet-plan`, 'POST', {
        goal: plan.goal,
        calories: Number(plan.calories),
        protein: Number(plan.protein),
        carbs: Number(plan.carbs),
        fat: Number(plan.fat),
        notes: plan.notes,
      })
      await load(date)
      await open(detail.member.id)
      setFlash(`Plan assigned to ${detail.member.name}.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not assign the plan.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="section-head tight">
        <div>
          <span className="eyebrow">Staff view</span>
          <h2>Nutrition logs</h2>
        </div>
        <div className="date-nav">
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setDate((value) => shiftDay(value, -1))}
            aria-label="Previous day"
          >
            <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <input
            className="input date-input"
            type="date"
            value={date}
            max={today}
            onChange={(event) => {
              if (event.target.value) setDate(event.target.value)
            }}
            aria-label="Diet log date"
          />
          <button
            type="button"
            className="btn ghost small"
            disabled={date >= today}
            onClick={() => setDate((value) => shiftDay(value, 1))}
            aria-label="Next day"
          >
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button className="btn ghost small" onClick={() => void load(date)} disabled={busy}>
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>
      <p className="muted small">
        Members can only read and edit their own logs. Staff can review any member's
        day and assign targets; the member keeps editing their own meals.
      </p>

      {error && <p className="error">{error}</p>}
      {flash && <p className="notice">{flash}</p>}

      <div className="table-wrap flat">
        <table className="table">
          <thead>
            <tr>
              <th>Member</th>
              <th>Goal</th>
              <th className="right">Calories</th>
              <th className="right">Protein</th>
              <th>Items</th>
              <th>Bonus</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const proteinPct =
                row.targetProtein > 0 ? Math.round((row.protein / row.targetProtein) * 100) : 0
              return (
                <tr key={row.id}>
                  <td>
                    <strong>{row.name}</strong>
                    <span className="muted small block">
                      {row.nickname}
                      {!row.active && ' · inactive'}
                    </span>
                  </td>
                  <td>{GOALS[row.goal]?.label ?? row.goal}</td>
                  <td className="right points">
                    {Math.round(row.calories)} / {Math.round(row.targetCalories)}
                  </td>
                  <td className="right">
                    {row.protein} / {Math.round(row.targetProtein)} g
                    <span className="muted small block">{proteinPct}%</span>
                  </td>
                  <td>{row.items}</td>
                  <td>
                    {row.bonus ? <span className="tag on">+10</span> : <span className="tag">—</span>}
                  </td>
                  <td className="actions">
                    <button
                      className="btn ghost small"
                      onClick={() => void open(row.id)}
                      disabled={busy}
                    >
                      <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
                      Open
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <p className="empty">No members yet.</p>}
      </div>

      {detail && (
        <div className="admin-diet-detail">
          <div className="section-head tight">
            <h2>{detail.member.name} · {detail.day.date}</h2>
            <span className="muted small">
              {Math.round(detail.day.totals.calories)} kcal · {detail.day.totals.protein} g protein
              {detail.day.bonus && ' · bonus earned'}
            </span>
          </div>
          {detail.day.plan && (
            <p className="notice">
              Latest assigned plan: {GOALS[detail.day.plan.goal]?.label ?? detail.day.plan.goal} ·{' '}
              {detail.day.plan.calories} kcal, {detail.day.plan.protein} g protein.
              {detail.day.plan.notes && ` ${detail.day.plan.notes}`}
            </p>
          )}
          {detail.day.logs.length ? (
            <ul className="diet-log compact">
              {detail.day.logs.map((log) => (
                <li key={log.id}>
                  <div>
                    <strong>{log.name}</strong>
                    <span className="muted small">
                      {log.meal.replace('_', '/')} · {log.quantity} {log.unit} ({log.grams} g) ·{' '}
                      {Math.round(log.calories)} kcal · {log.protein} g protein
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty small">No meals logged on this day.</p>
          )}

          <form className="form inline plan-form" onSubmit={assign}>
            <label className="field">
              <span>Goal</span>
              <select
                className="input"
                value={plan.goal}
                onChange={(event) => {
                  const goal = event.target.value as DietGoal
                  setPlan({
                    ...plan,
                    goal,
                    calories: String(GOALS[goal].calories),
                    protein: String(GOALS[goal].protein),
                    carbs: String(GOALS[goal].carbs),
                    fat: String(GOALS[goal].fat),
                  })
                }}
              >
                {(Object.keys(GOALS) as DietGoal[]).map((goal) => (
                  <option key={goal} value={goal}>
                    {GOALS[goal].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Calories</span>
              <input
                className="input"
                inputMode="numeric"
                value={plan.calories}
                onChange={(event) => setPlan({ ...plan, calories: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Protein (g)</span>
              <input
                className="input"
                inputMode="decimal"
                value={plan.protein}
                onChange={(event) => setPlan({ ...plan, protein: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Carbs (g)</span>
              <input
                className="input"
                inputMode="decimal"
                value={plan.carbs}
                onChange={(event) => setPlan({ ...plan, carbs: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Fats (g)</span>
              <input
                className="input"
                inputMode="decimal"
                value={plan.fat}
                onChange={(event) => setPlan({ ...plan, fat: event.target.value })}
              />
            </label>
            <button className="btn" disabled={busy}>
              <Check size={16} strokeWidth={1.5} aria-hidden="true" />
              Assign plan
            </button>
          </form>
          <label className="field">
            <span>Plan note for the member</span>
            <input
              className="input"
              maxLength={500}
              placeholder="High protein, rice at lunch only…"
              value={plan.notes}
              onChange={(event) => setPlan({ ...plan, notes: event.target.value })}
            />
          </label>
        </div>
      )}
    </section>
  )
}
