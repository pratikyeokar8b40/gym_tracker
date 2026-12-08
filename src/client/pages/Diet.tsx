import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Barcode, Check, ChevronLeft, ChevronRight, LogIn, Plus, Trash2, X } from 'lucide-react'
import { GYM, GOALS, MEALS, PROTEIN_TARGET_RATIO } from '../../shared/config'
import type { CustomFood, DietDay, DietLog, DietTargets, Food, Meal } from '../../shared/types'
import { Link, api, send, useApp } from '../core'
import { localDay, shiftDay } from '../logApi'

const kcal = (value: number) => Math.round(value).toLocaleString('en-IN')

type RingProps = {
  label: string
  value: number
  target: number
  unit: string
  tone: 'calories' | 'protein' | 'carbs' | 'fat'
}

function Ring({ label, value, target, unit, tone }: RingProps) {
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const ratio = target > 0 ? Math.min(1, value / target) : 0
  return (
    <div className={`ring-card ${tone}`}>
      <div className="ring-stack">
        <svg viewBox="0 0 84 84" className="ring" role="img" aria-label={`${label}: ${value} of ${target} ${unit}`}>
          <circle className="ring-track" cx="42" cy="42" r={radius} />
          <circle
            className="ring-value"
            cx="42"
            cy="42"
            r={radius}
            strokeDasharray={`${circumference * ratio} ${circumference}`}
            transform="rotate(-90 42 42)"
          />
        </svg>
        <div className="ring-text">
          <strong>{Math.round(value)}</strong>
          <span>
            /{target} {unit}
          </span>
        </div>
      </div>
      <span className="ring-label">
        {label} · {Math.round(ratio * 100)}%
      </span>
    </div>
  )
}

type Selected = {
  kind: 'food' | 'custom'
  id: string
  name: string
  unit: string
  grams: number
  calories: number
}

export function DietPage() {
  const { session, me } = useApp()
  const [date, setDate] = useState(localDay())
  const [day, setDay] = useState<DietDay | null>(null)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [busy, setBusy] = useState(false)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Food[]>([])
  const [searching, setSearching] = useState(false)
  const [similar, setSimilar] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [external, setExternal] = useState<Food[]>([])
  const [barcode, setBarcode] = useState('')
  const [barcodeMatch, setBarcodeMatch] = useState<Food | null>(null)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [meal, setMeal] = useState<Meal>('breakfast')
  const [quantity, setQuantity] = useState('100')
  const [unit, setUnit] = useState('g')

  const [form, setForm] = useState({
    goal: 'maintain' as DietTargets['goal'],
    calories: '2300',
    protein: '150',
    carbs: '250',
    fat: '75',
  })
  const [custom, setCustom] = useState({
    name: '',
    servingUnit: 'katori',
    servingGrams: '150',
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
  })

  const load = useCallback(async (dayString: string) => {
    try {
      setError('')
      const data = await api<DietDay>(`/api/diet?date=${encodeURIComponent(dayString)}`)
      setDay(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your diet log.')
    }
  }, [])

  useEffect(() => {
    if (session?.user && me?.active) void load(date)
  }, [date, load, session, me?.active])

  useEffect(() => {
    if (day) {
      setForm({
        goal: day.targets.goal,
        calories: String(day.targets.calories),
        protein: String(day.targets.protein),
        carbs: String(day.targets.carbs),
        fat: String(day.targets.fat),
      })
    }
  }, [day])

  useEffect(() => {
    const term = query.trim()
    if (term.length < 2) {
      setResults([])
      setSearching(false)
      setSimilar(false)
      setFallback(false)
      setSuggestions([])
      setExternal([])
      return
    }
    let live = true
    setSearching(true)
    const timer = window.setTimeout(() => {
      api<{
        foods: Food[]
        exact?: boolean
        fallback?: boolean
        suggestions?: string[]
        external?: Food[]
      }>(`/api/nutrition/search?q=${encodeURIComponent(term)}`)
        .then((data) => {
          if (!live) return
          setResults(data.foods)
          setSimilar(data.exact === false)
          setFallback(Boolean(data.fallback))
          setSuggestions(data.suggestions ?? [])
          setExternal(data.external ?? [])
        })
        .catch(() => {
          if (!live) return
          setResults([])
          setSimilar(false)
          setFallback(false)
          setSuggestions([])
          setExternal([])
        })
        .finally(() => {
          if (live) setSearching(false)
        })
    }, 400)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [query])

  async function saveTargets(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send('/api/diet/targets', 'PUT', {
        goal: form.goal,
        calories: Number(form.calories),
        protein: Number(form.protein),
        carbs: Number(form.carbs),
        fat: Number(form.fat),
      })
      setFlash('Targets saved.')
      await load(date)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your targets.')
    } finally {
      setBusy(false)
    }
  }

  function pick(food: Selected) {
    setSelected(food)
    setUnit(food.unit === 'g' ? 'g' : food.unit)
    setQuantity(food.unit === 'g' ? '100' : '1')
  }

  async function addFood() {
    if (!selected || busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const data = await send<{ day: DietDay; awarded: boolean }>(
        '/api/diet/logs',
        'POST',
        {
          date,
          meal,
          quantity: Number(quantity),
          unit,
          ...(selected.kind === 'food'
            ? { foodId: selected.id }
            : { customFoodId: selected.id }),
        },
      )
      setDay(data.day)
      setSelected(null)
      setQuery('')
      setFlash(
        data.awarded
          ? `Logged. Protein target hit — +10 ranking points for ${date}.`
          : 'Logged.',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log that food.')
    } finally {
      setBusy(false)
    }
  }

  async function lookupBarcode(event: FormEvent) {
    event.preventDefault()
    const clean = barcode.replace(/\D/g, '')
    if (clean.length < 6 || clean.length > 14) {
      setError('Enter a 6 to 14 digit barcode.')
      return
    }
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    setBarcodeMatch(null)
    try {
      const data = await api<{ food: Food }>(`/api/nutrition/barcode/${encodeURIComponent(clean)}`)
      setBarcodeMatch(data.food)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Barcode lookup failed.')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Packaged food from Open Food Facts becomes one of the member's own dishes,
   * so it logs with the existing quantity/meal flow and stays cached in D1.
   */
  async function importExternal(food: Food) {
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const data = await send<{ customFood: CustomFood }>(
        '/api/nutrition/import',
        'POST',
        { code: food.id.replace(/^off:/, '') },
      )
      await load(date)
      pick({
        kind: 'custom',
        id: data.customFood.id,
        name: data.customFood.name,
        unit: data.customFood.servingUnit,
        grams: data.customFood.servingGrams,
        calories: data.customFood.calories,
      })
      setBarcodeMatch(null)
      setBarcode('')
      setFlash(`${data.customFood.name} imported. Choose a meal and quantity.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import that food.')
    } finally {
      setBusy(false)
    }
  }

  async function removeLog(log: DietLog) {
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/diet/logs/${log.id}`, 'DELETE')
      await load(date)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that entry.')
    } finally {
      setBusy(false)
    }
  }

  async function removeCustomFood(food: CustomFood) {
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/diet/custom-foods/${food.id}`, 'DELETE')
      if (selected?.kind === 'custom' && selected.id === food.id) setSelected(null)
      await load(date)
      setFlash(`Removed “${food.name}”.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that dish.')
    } finally {
      setBusy(false)
    }
  }

  async function saveCustom(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const data = await send<{ customFood: CustomFood }>(
        '/api/diet/custom-foods',
        'POST',
        {
          name: custom.name,
          servingUnit: custom.servingUnit,
          servingGrams: Number(custom.servingGrams),
          calories: Number(custom.calories || 0),
          protein: Number(custom.protein || 0),
          carbs: Number(custom.carbs || 0),
          fat: Number(custom.fat || 0),
          fiber: Number(custom.fiber || 0),
        },
      )
      setCustom({
        name: '',
        servingUnit: 'katori',
        servingGrams: '150',
        calories: '',
        protein: '',
        carbs: '',
        fat: '',
        fiber: '',
      })
      await load(date)
      pick({
        kind: 'custom',
        id: data.customFood.id,
        name: data.customFood.name,
        unit: data.customFood.servingUnit,
        grams: data.customFood.servingGrams,
        calories: data.customFood.calories,
      })
      setFlash('Custom dish saved. Add it to a meal below.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that dish.')
    } finally {
      setBusy(false)
    }
  }

  if (!session?.user)
    return (
      <main className="wrap section">
        <header className="page-head">
          <span className="eyebrow">Members</span>
          <h1>Diet &amp; macros</h1>
          <p className="lede">
            Sign in to set your daily targets, log meals and track protein against
            your goal.
          </p>
        </header>
        <div className="actions">
          <Link href="/login" className="btn">
            <LogIn size={16} strokeWidth={1.5} aria-hidden="true" />
            Sign in
          </Link>
          {session?.mode === 'freebuff' && (
            <a className="btn ghost" href="/auth/freebuff/signin?returnTo=%2Fdiet">
              Sign in with Freebuff
            </a>
          )}
        </div>
      </main>
    )

  if (!me)
    return (
      <main className="wrap section">
        <p className="muted">Loading your membership…</p>
      </main>
    )

  if (!me.active)
    return (
      <main className="wrap section">
        <header className="page-head">
          <span className="eyebrow">Pending</span>
          <h1>Diet tracking unlocks with your membership.</h1>
          <p className="lede">
            Ask the front desk to activate your membership at {GYM.email}. Food
            logging, targets and the protein leaderboard bonus come with it.
          </p>
        </header>
        <Link href="/library" className="btn ghost">
          Browse exercises meanwhile
        </Link>
      </main>
    )

  const targets = day?.targets ?? GOALS[form.goal]
  const totals = day?.totals ?? { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  const proteinDone = day ? day.proteinPct >= PROTEIN_TARGET_RATIO * 100 : false
  const unitOptions = selected
    ? ['g', ...(selected.unit !== 'g' ? [selected.unit] : [])]
    : ['g']
  const today = localDay()
  const canLogOnDate = date >= localDay(-6) && date <= today

  return (
    <main className="wrap section diet-page">
      <header className="page-head split">
        <div>
          <span className="eyebrow">Nutrition · {date}</span>
          <h1>Macro log</h1>
          <p className="lede">
            Daily targets, meals by katori or gram, and the protein bonus that
            moves you up the roster.
          </p>
        </div>
        <div className="date-nav">
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setDate((value) => shiftDay(value, -1))}
            title="Previous day"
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
            aria-label="Log date"
          />
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setDate((value) => shiftDay(value, 1))}
            disabled={date >= today}
            title="Next day"
            aria-label="Next day"
          >
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {date !== today && (
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setDate(today)}
            >
              Today
            </button>
          )}
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {flash && <p className="notice">{flash}</p>}

      <div className="ring-row">
        <Ring label="Calories" value={totals.calories} target={targets.calories} unit="kcal" tone="calories" />
        <Ring label="Protein" value={totals.protein} target={targets.protein} unit="g" tone="protein" />
        <Ring label="Carbs" value={totals.carbs} target={targets.carbs} unit="g" tone="carbs" />
        <Ring label="Fats" value={totals.fat} target={targets.fat} unit="g" tone="fat" />
      </div>

      <div className="diet-status">
        <div>
          <span className={`tag ${proteinDone ? 'on' : 'off'}`}>
            {proteinDone ? 'protein target met' : 'protein pending'}
          </span>
          <span className="muted small">
            {' '}
            {day?.proteinPct ?? 0}% of {targets.protein} g · 90% earns the daily bonus
          </span>
        </div>
        <div>
          {day?.bonus ? (
            <span className="tag on">+10 ranking points today</span>
          ) : (
            <span className="tag">bonus not earned yet</span>
          )}
          {day?.plan && (
            <span className="muted small"> · Plan from staff: {day.plan.notes || day.plan.goal}</span>
          )}
        </div>
      </div>

      <div className="diet-grid">
        <section className="panel">
          <div className="section-head tight">
            <h2>Daily targets</h2>
            <span className="muted small">goal-driven, editable</span>
          </div>
          <div className="goal-chips" role="group" aria-label="Diet goal">
            {(Object.keys(GOALS) as (keyof typeof GOALS)[]).map((goal) => (
              <button
                key={goal}
                type="button"
                className={form.goal === goal ? 'chip-btn on' : 'chip-btn'}
                onClick={() =>
                  setForm({
                    goal,
                    calories: String(GOALS[goal].calories),
                    protein: String(GOALS[goal].protein),
                    carbs: String(GOALS[goal].carbs),
                    fat: String(GOALS[goal].fat),
                  })
                }
              >
                {GOALS[goal].label}
              </button>
            ))}
          </div>
          <form className="form targets-form" onSubmit={saveTargets}>
            <label className="field">
              <span>Calories (kcal)</span>
              <input
                className="input"
                inputMode="numeric"
                value={form.calories}
                onChange={(event) => setForm({ ...form, calories: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Protein (g)</span>
              <input
                className="input"
                inputMode="decimal"
                value={form.protein}
                onChange={(event) => setForm({ ...form, protein: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Carbs (g)</span>
              <input
                className="input"
                inputMode="decimal"
                value={form.carbs}
                onChange={(event) => setForm({ ...form, carbs: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Fats (g)</span>
              <input
                className="input"
                inputMode="decimal"
                value={form.fat}
                onChange={(event) => setForm({ ...form, fat: event.target.value })}
              />
            </label>
            <button className="btn" disabled={busy}>
              <Check size={16} strokeWidth={1.5} aria-hidden="true" />
              {busy ? 'Saving…' : 'Save targets'}
            </button>
          </form>
        </section>

        <section className="panel">
          <div className="section-head tight">
            <h2>Add a food</h2>
            <span className="muted small">5,400+ Indian staples · Open Food Facts · USDA</span>
          </div>
          {!canLogOnDate && (
            <p className="notice small">
              Viewing history for {date}. Meal entries can only be added for the last 7 days.
            </p>
          )}
          <label className="field">
            <span>Search the food database</span>
            <input
              className="input"
              type="search"
              placeholder="Dal, paneer, oats, roti, katori…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {searching && <p className="muted small">Searching…</p>}
          {!searching && similar && results.length > 0 && (
            <div className="search-fallback">
              <p className="notice">
                {fallback
                  ? `No close match for “${query.trim()}”. Showing common foods instead.`
                  : `Showing similar matches for “${query.trim()}”.`}
              </p>
              {suggestions.length > 0 && (
                <div className="search-chips">
                  {suggestions.map((word) => (
                    <button
                      key={word}
                      type="button"
                      className="chip-btn"
                      onClick={() => setQuery(word)}
                    >
                      {word}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {!searching && query.trim().length >= 2 && !results.length && (
            <p className="muted small">
              Nothing close matched. Try a shorter word or save it as a custom
              dish below.
            </p>
          )}
          {results.length > 0 && (
            <ul className="food-results">
              {results.map((food) => (
                <li key={food.id}>
                  <button
                    type="button"
                    className={
                      selected?.kind === 'food' && selected.id === food.id
                        ? 'food-pick on'
                        : 'food-pick'
                    }
                    onClick={() =>
                      pick({
                        kind: 'food',
                        id: food.id,
                        name: food.name,
                        unit: food.servingUnit,
                        grams: food.servingGrams,
                        calories: food.calories,
                      })
                    }
                  >
                    <span className="food-name">
                      {food.name}
                      {food.localName && <em className="muted"> · {food.localName}</em>}
                    </span>
                    <span className="food-meta">
                      {kcal(food.calories)} kcal · {food.protein}P / {food.carbs}C / {food.fat}F
                      {food.servingUnit !== 'g' && ` · 1 ${food.servingUnit} ${food.servingGrams} g`}
                      <em className="food-source">{food.source}</em>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {external.length > 0 && (
            <>
              <p className="label">Packaged foods · Open Food Facts</p>
              <ul className="food-results">
                {external.map((food) => (
                  <li key={food.id}>
                    <button
                      type="button"
                      className="food-pick"
                      disabled={busy}
                      onClick={() => void importExternal(food)}
                    >
                      <span className="food-name">{food.name}</span>
                      <span className="food-meta">
                        {kcal(food.calories)} kcal per 100 g · {food.protein}P /{' '}
                        {food.carbs}C / {food.fat}F
                        <em className="food-source">
                          {food.localName || 'packaged'}
                        </em>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <form className="barcode-row" onSubmit={lookupBarcode}>
            <label className="field">
              <span>Barcode lookup (EAN / UPC)</span>
              <input
                className="input"
                inputMode="numeric"
                placeholder="8901234567890"
                maxLength={14}
                value={barcode}
                onChange={(event) => setBarcode(event.target.value)}
              />
            </label>
            <button type="submit" className="btn ghost small" disabled={busy}>
              <Barcode size={14} strokeWidth={1.5} aria-hidden="true" />
              Lookup
            </button>
          </form>
          {barcodeMatch && (
            <ul className="food-results">
              <li>
                <button
                  type="button"
                  className="food-pick"
                  disabled={busy}
                  onClick={() => void importExternal(barcodeMatch)}
                >
                  <span className="food-name">
                    {barcodeMatch.name}
                    {barcodeMatch.localName && (
                      <em className="muted"> · {barcodeMatch.localName}</em>
                    )}
                  </span>
                  <span className="food-meta">
                    {kcal(barcodeMatch.calories)} kcal / 100 g · {barcodeMatch.protein}P /{' '}
                    {barcodeMatch.carbs}C / {barcodeMatch.fat}F
                    <em className="food-source">Click to import</em>
                  </span>
                </button>
              </li>
            </ul>
          )}

          {!!day?.customFoods.length && (
            <>
              <p className="label">Your saved dishes</p>
              <div className="chips">
                {day.customFoods.map((food) => (
                  <span className="chip-group" key={food.id}>
                    <button
                      type="button"
                      className={
                        selected?.kind === 'custom' && selected.id === food.id
                          ? 'chip-btn on'
                          : 'chip-btn'
                      }
                      onClick={() =>
                        pick({
                          kind: 'custom',
                          id: food.id,
                          name: food.name,
                          unit: food.servingUnit,
                          grams: food.servingGrams,
                          calories: food.calories,
                        })
                      }
                    >
                      {food.name}
                    </button>
                    <button
                      type="button"
                      className="chip-del"
                      disabled={busy}
                      onClick={() => void removeCustomFood(food)}
                      aria-label={`Delete ${food.name}`}
                      title={`Delete ${food.name}`}
                    >
                      <X size={12} strokeWidth={1.7} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            </>
          )}

          {selected && (
            <div className="add-food">
              <p className="small">
                <strong>{selected.name}</strong>{' '}
                <span className="muted">
                  · {kcal(selected.calories)} kcal per 100 g
                  {selected.unit !== 'g' && ` · 1 ${selected.unit} = ${selected.grams} g`}
                </span>
              </p>
              <div className="add-food-row">
                <label className="field">
                  <span>Meal</span>
                  <select
                    className="input"
                    value={meal}
                    onChange={(event) => setMeal(event.target.value as Meal)}
                  >
                    {MEALS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Quantity</span>
                  <input
                    className="input"
                    inputMode="decimal"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Unit</span>
                  <select
                    className="input"
                    value={unit}
                    onChange={(event) => setUnit(event.target.value)}
                  >
                    {unitOptions.map((option) => (
                      <option key={option} value={option}>
                        {option === 'g' ? 'grams' : option}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn" onClick={() => void addFood()} disabled={busy || !canLogOnDate}>
                  <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="meal-grid">
        {MEALS.map((item) => {
          const logs = day?.logs.filter((log) => log.meal === item.id) ?? []
          const mealKcal = logs.reduce((sum, log) => sum + log.calories, 0)
          const mealProtein = logs.reduce((sum, log) => sum + log.protein, 0)
          return (
            <section className="panel meal-panel" key={item.id}>
              <div className="section-head tight">
                <h2>{item.label}</h2>
                <span className="muted small">
                  {kcal(mealKcal)} kcal · {Math.round(mealProtein)} g protein
                </span>
              </div>
              {logs.length ? (
                <ul className="diet-log">
                  {logs.map((log) => (
                    <li key={log.id}>
                      <div>
                        <strong>{log.name}</strong>
                        <span className="muted small">
                          {log.quantity} {log.unit === 'g' ? 'g' : log.unit} ({log.grams} g) ·{' '}
                          {kcal(log.calories)} kcal · {log.protein} g protein
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn ghost small danger"
                        aria-label={`Remove ${log.name}`}
                        disabled={busy}
                        onClick={() => void removeLog(log)}
                      >
                        <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty small">Nothing logged yet.</p>
              )}
            </section>
          )
        })}
      </div>

      <details className="panel custom-panel">
        <summary>
          <strong>Save a custom dish</strong>
          <span className="muted small"> — for anything not in the database</span>
        </summary>
        <p className="muted small">
          Enter macros per 100 g. The serving size is how much one katori, piece or
          serving weighs, so you can log “1 katori” later.
        </p>
        <form className="form custom-form" onSubmit={saveCustom}>
          <label className="field wide">
            <span>Dish name</span>
            <input
              className="input"
              maxLength={80}
              placeholder="Mum's rajma"
              value={custom.name}
              onChange={(event) => setCustom({ ...custom, name: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Serving unit</span>
            <select
              className="input"
              value={custom.servingUnit}
              onChange={(event) => setCustom({ ...custom, servingUnit: event.target.value })}
            >
              <option value="katori">katori</option>
              <option value="piece">piece</option>
              <option value="serving">serving</option>
              <option value="g">g</option>
            </select>
          </label>
          <label className="field">
            <span>Serving grams</span>
            <input
              className="input"
              inputMode="decimal"
              value={custom.servingGrams}
              onChange={(event) => setCustom({ ...custom, servingGrams: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Calories / 100 g</span>
            <input
              className="input"
              inputMode="decimal"
              value={custom.calories}
              onChange={(event) => setCustom({ ...custom, calories: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Protein / 100 g</span>
            <input
              className="input"
              inputMode="decimal"
              value={custom.protein}
              onChange={(event) => setCustom({ ...custom, protein: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Carbs / 100 g</span>
            <input
              className="input"
              inputMode="decimal"
              value={custom.carbs}
              onChange={(event) => setCustom({ ...custom, carbs: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Fat / 100 g</span>
            <input
              className="input"
              inputMode="decimal"
              value={custom.fat}
              onChange={(event) => setCustom({ ...custom, fat: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Fiber / 100 g</span>
            <input
              className="input"
              inputMode="decimal"
              value={custom.fiber}
              onChange={(event) => setCustom({ ...custom, fiber: event.target.value })}
            />
          </label>
          <button className="btn" disabled={busy}>
            <Check size={16} strokeWidth={1.5} aria-hidden="true" />
            Save dish
          </button>
        </form>
      </details>
    </main>
  )
}
