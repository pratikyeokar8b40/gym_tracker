import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Barcode,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogIn,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { GYM, GOALS, MEALS, PROTEIN_TARGET_RATIO } from '../../shared/config'
import type {
  CustomFood,
  DietDay,
  DietLog,
  DietTargets,
  Food,
  Meal,
} from '../../shared/types'
import { Link, api, send, useApp } from '../core'
import { localDay, shiftDay } from '../logApi'

const kcal = (value: number) => Math.round(value).toLocaleString('en-IN')
const round1 = (value: number) => Math.round(value * 10) / 10

const weekdayShort = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' })

type Selected = {
  kind: 'food' | 'custom'
  id: string
  name: string
  unit: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

function DiaryWeekStrip({
  date,
  today,
  onPick,
}: {
  date: string
  today: string
  onPick: (day: string) => void
}) {
  const days = useMemo(() => {
    const at = new Date(`${date}T00:00:00`)
    const offset = (at.getDay() + 6) % 7
    const monday = shiftDay(date, -offset)
    return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i))
  }, [date])

  return (
    <div className="diary-week" role="group" aria-label="Diary week">
      {days.map((day) => {
        const future = day > today
        const active = day === date
        return (
          <button
            key={day}
            type="button"
            disabled={future}
            className={`diary-day${active ? ' on' : ''}${day === today ? ' today' : ''}`}
            onClick={() => onPick(day)}
            aria-pressed={active}
          >
            <span className="diary-dow">{weekdayShort(day)}</span>
            <span className="diary-num">{Number(day.slice(8))}</span>
          </button>
        )
      })}
    </div>
  )
}

export function DietPage() {
  const { session, me } = useApp()
  const [date, setDate] = useState(localDay())
  const [day, setDay] = useState<DietDay | null>(null)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [busy, setBusy] = useState(false)

  const [finderOpen, setFinderOpen] = useState(false)
  const [finderTab, setFinderTab] = useState<'search' | 'saved' | 'barcode'>('search')
  const [targetsOpen, setTargetsOpen] = useState(false)
  const [collapsedMeals, setCollapsedMeals] = useState<Record<string, boolean>>({})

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
    if (!finderOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFinderOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finderOpen])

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
      setTargetsOpen(false)
      setFlash('Daily targets updated.')
      await load(date)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your targets.')
    } finally {
      setBusy(false)
    }
  }

  function openMealFinder(targetMeal: Meal) {
    setMeal(targetMeal)
    setFinderTab('search')
    setFinderOpen(true)
    setError('')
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
      setFinderOpen(false)
      setCollapsedMeals((prev) => ({ ...prev, [meal]: false }))
      setFlash(
        data.awarded
          ? `Logged to ${MEALS.find((m) => m.id === meal)?.label ?? meal}. Protein goal hit — +10 pts.`
          : `Added to ${MEALS.find((m) => m.id === meal)?.label ?? meal}.`,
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
        protein: data.customFood.protein,
        carbs: data.customFood.carbs,
        fat: data.customFood.fat,
        fiber: data.customFood.fiber,
      })
      setBarcodeMatch(null)
      setBarcode('')
      setFlash(`${data.customFood.name} imported. Adjust portion and tap Add.`)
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
        protein: data.customFood.protein,
        carbs: data.customFood.carbs,
        fat: data.customFood.fat,
        fiber: data.customFood.fiber,
      })
      setFlash('Custom dish saved. Add it to your meal below.')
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
          <h1>Food Diary &amp; Macros</h1>
          <p className="lede">
            Sign in to track daily calories, meals, and macros against your goal.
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
        <p className="muted">Loading your food diary…</p>
      </main>
    )

  if (!me.active)
    return (
      <main className="wrap section">
        <header className="page-head">
          <span className="eyebrow">Pending</span>
          <h1>Nutrition unlocks with your membership.</h1>
          <p className="lede">
            Ask the front desk to activate your membership at {GYM.email}. Meal
            logging, calorie targets, and macro breakdowns come with it.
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

  const remainingKcal = Math.round(targets.calories - totals.calories)
  const overBudget = remainingKcal < 0
  const calPct = targets.calories > 0 ? Math.min(100, (totals.calories / targets.calories) * 100) : 0

  // FatSecret-style proportional macro calorie split (C×4, P×4, F×9)
  const macroKcal = totals.protein * 4 + totals.carbs * 4 + totals.fat * 9
  const splitSource =
    macroKcal > 0
      ? { p: totals.protein * 4, c: totals.carbs * 4, f: totals.fat * 9, total: macroKcal }
      : {
          p: targets.protein * 4,
          c: targets.carbs * 4,
          f: targets.fat * 9,
          total: Math.max(1, targets.protein * 4 + targets.carbs * 4 + targets.fat * 9),
        }
  const splitPct = {
    protein: Math.round((splitSource.p / splitSource.total) * 100),
    carbs: Math.round((splitSource.c / splitSource.total) * 100),
    fat: Math.max(
      0,
      100 -
        Math.round((splitSource.p / splitSource.total) * 100) -
        Math.round((splitSource.c / splitSource.total) * 100),
    ),
  }

  // Live portion calculator preview for the selected food
  const parsedQty = Number(quantity)
  const previewGrams =
    selected && Number.isFinite(parsedQty) && parsedQty > 0
      ? unit === 'g'
        ? parsedQty
        : parsedQty * selected.grams
      : 0
  const previewFactor = previewGrams / 100

  return (
    <main className="wrap section diet-page">
      <header className="page-head split">
        <div>
          <span className="eyebrow">Food Diary · {date === today ? 'Today' : date}</span>
          <h1>Nutrition</h1>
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

      <DiaryWeekStrip date={date} today={today} onPick={setDate} />

      {error && <p className="error">{error}</p>}
      {flash && <p className="notice">{flash}</p>}

      {/* FatSecret-style Calories Remaining & Macro Breakdown Diary Hero */}
      <section className="fs-summary panel" aria-label="Daily calorie and macro summary">
        <div className="fs-cal-block">
          <div className="fs-cal-top">
            <div>
              <span className="eyebrow">
                {overBudget ? 'Over calorie goal' : 'Calories remaining'}
              </span>
              <div className={`fs-cal-hero${overBudget ? ' over' : ''}`}>
                <strong>{kcal(Math.abs(remainingKcal))}</strong>
                <span>kcal</span>
              </div>
              <p className="muted small mono">
                Goal {kcal(targets.calories)} − Food {kcal(totals.calories)}
              </p>
            </div>
            <div className="fs-hero-actions">
              <button
                type="button"
                className="btn small"
                disabled={!canLogOnDate}
                onClick={() => openMealFinder('breakfast')}
              >
                <Plus size={15} strokeWidth={1.7} aria-hidden="true" />
                Add food
              </button>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setTargetsOpen((open) => !open)}
              >
                <SlidersHorizontal size={14} strokeWidth={1.5} aria-hidden="true" />
                Targets
              </button>
            </div>
          </div>

          <div className="fs-cal-bar" role="progressbar" aria-valuenow={Math.round(calPct)} aria-valuemin={0} aria-valuemax={100}>
            <span
              className={overBudget ? 'over' : undefined}
              style={{ width: `${calPct}%` }}
            />
          </div>

          <div className="fs-status-row">
            <span className={`tag ${proteinDone ? 'on' : 'off'}`}>
              {proteinDone ? 'protein goal met' : 'protein pending'} · {day?.proteinPct ?? 0}%
            </span>
            {day?.bonus ? (
              <span className="tag on">+10 ranking points today</span>
            ) : (
              <span className="muted small">90% protein earns +10 pts</span>
            )}
            {day?.plan && (
              <span className="muted small">· Plan: {day.plan.notes || day.plan.goal}</span>
            )}
          </div>
        </div>

        <div className="fs-macros-block">
          <div className="fs-split-head">
            <span className="eyebrow">
              {macroKcal > 0 ? 'Macro breakdown (RDI)' : 'Target macro split'}
            </span>
            <span className="muted small mono">
              C {splitPct.carbs}% · P {splitPct.protein}% · F {splitPct.fat}%
            </span>
          </div>
          <div className="fs-split-bar" aria-hidden="true">
            <span className="split-carbs" style={{ width: `${splitPct.carbs}%` }} />
            <span className="split-protein" style={{ width: `${splitPct.protein}%` }} />
            <span className="split-fat" style={{ width: `${splitPct.fat}%` }} />
          </div>

          <div className="fs-macro-rows">
            {[
              {
                label: 'Protein',
                tone: 'protein',
                val: totals.protein,
                target: targets.protein,
              },
              {
                label: 'Carbs',
                tone: 'carbs',
                val: totals.carbs,
                target: targets.carbs,
              },
              {
                label: 'Fats',
                tone: 'fat',
                val: totals.fat,
                target: targets.fat,
              },
            ].map((macro) => {
              const pct = macro.target > 0 ? Math.min(100, (macro.val / macro.target) * 100) : 0
              return (
                <div className={`fs-macro-row ${macro.tone}`} key={macro.label}>
                  <div className="fs-macro-labels">
                    <span>{macro.label}</span>
                    <span className="mono">
                      <strong>{round1(macro.val)}</strong> / {macro.target} g
                    </span>
                  </div>
                  <div className="fs-macro-track">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
            <div className="fs-fiber-line muted small mono">
              <span>Fiber logged today</span>
              <span>{round1(totals.fiber)} g</span>
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Daily Targets Drawer */}
      {targetsOpen && (
        <section className="panel fs-targets-drawer" aria-label="Edit daily targets">
          <div className="section-head tight">
            <h2>Daily calorie &amp; macro targets</h2>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setTargetsOpen(false)}
            >
              <X size={14} strokeWidth={1.5} aria-hidden="true" />
              Close
            </button>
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
      )}

      {!canLogOnDate && (
        <p className="notice small">
          Viewing diary history for {date}. Meals can only be added for the last 7 days.
        </p>
      )}

      {/* FatSecret Meal Diary Cards */}
      <div className="fs-diary-list">
        {MEALS.map((item) => {
          const logs = day?.logs.filter((log) => log.meal === item.id) ?? []
          const mealKcal = logs.reduce((sum, log) => sum + log.calories, 0)
          const mealProtein = logs.reduce((sum, log) => sum + log.protein, 0)
          const mealCarbs = logs.reduce((sum, log) => sum + log.carbs, 0)
          const mealFat = logs.reduce((sum, log) => sum + log.fat, 0)
          const collapsed = Boolean(collapsedMeals[item.id])

          return (
            <section className="panel fs-meal-card" key={item.id}>
              <div className="fs-meal-head">
                <button
                  type="button"
                  className="fs-meal-toggle"
                  aria-expanded={!collapsed}
                  onClick={() =>
                    setCollapsedMeals((prev) => ({ ...prev, [item.id]: !collapsed }))
                  }
                >
                  <ChevronDown
                    size={16}
                    strokeWidth={1.7}
                    className={collapsed ? 'rotated' : undefined}
                    aria-hidden="true"
                  />
                  <div>
                    <h2>{item.label}</h2>
                    <span className="muted small mono">
                      {logs.length > 0
                        ? `${kcal(mealKcal)} kcal · P ${round1(mealProtein)}g · C ${round1(mealCarbs)}g · F ${round1(mealFat)}g`
                        : 'No foods logged'}
                    </span>
                  </div>
                </button>
                <div className="fs-meal-right">
                  <strong className="mono fs-meal-kcal">{kcal(mealKcal)} kcal</strong>
                  <button
                    type="button"
                    className="btn small fs-meal-add"
                    disabled={!canLogOnDate}
                    onClick={() => openMealFinder(item.id)}
                  >
                    <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
                    Add
                  </button>
                </div>
              </div>

              {!collapsed &&
                (logs.length > 0 ? (
                  <ul className="diet-log">
                    {logs.map((log) => (
                      <li key={log.id}>
                        <div>
                          <strong>{log.name}</strong>
                          <span className="muted small mono">
                            {log.quantity} {log.unit === 'g' ? 'g' : log.unit} ({log.grams} g) ·{' '}
                            {kcal(log.calories)} kcal · P {log.protein}g / C {log.carbs}g / F{' '}
                            {log.fat}g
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
                  <div className="fs-meal-empty">
                    <span className="muted small">Tap + Add to log food to {item.label}.</span>
                  </div>
                ))}
            </section>
          )
        })}
      </div>

      {/* FatSecret Food Finder Sheet (Search + Saved/Custom + Barcode + Live Serving Calc) */}
      {finderOpen && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Add food to diary"
        >
          <div className="picker diet-finder">
            <header className="picker-head">
              <div>
                <span className="eyebrow">FatSecret Food Finder</span>
                <h2>Add to {MEALS.find((m) => m.id === meal)?.label ?? meal}</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setFinderOpen(false)}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>

            <div className="chip-row" role="group" aria-label="Target meal slot">
              {MEALS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={meal === m.id ? 'chip-btn on' : 'chip-btn'}
                  onClick={() => setMeal(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="wl-tabs" role="tablist" aria-label="Food finder modes">
              <button
                type="button"
                role="tab"
                aria-selected={finderTab === 'search'}
                className={finderTab === 'search' ? 'on' : undefined}
                onClick={() => setFinderTab('search')}
              >
                Search database
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={finderTab === 'saved'}
                className={finderTab === 'saved' ? 'on' : undefined}
                onClick={() => setFinderTab('saved')}
              >
                Saved &amp; custom ({day?.customFoods.length ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={finderTab === 'barcode'}
                className={finderTab === 'barcode' ? 'on' : undefined}
                onClick={() => setFinderTab('barcode')}
              >
                Barcode
              </button>
            </div>

            {finderTab === 'search' && (
              <div className="fs-finder-pane">
                <label className="search-field picker-search">
                  <Search size={16} strokeWidth={1.5} aria-hidden="true" />
                  <input
                    type="search"
                    autoFocus
                    placeholder="Search dal, paneer, yogabar, roti, oats…"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label="Search foods"
                  />
                </label>

                {query.trim().length < 2 && (
                  <div className="chip-row">
                    {['Dal', 'Roti', 'Chicken', 'Paneer', 'Rice', 'Oats', 'Yogabar'].map(
                      (quick) => (
                        <button
                          key={quick}
                          type="button"
                          className="chip-btn"
                          onClick={() => setQuery(quick)}
                        >
                          {quick}
                        </button>
                      ),
                    )}
                  </div>
                )}

                {searching && <p className="muted small">Searching Indian &amp; global foods…</p>}

                {!searching && similar && results.length > 0 && (
                  <div className="search-fallback">
                    <p className="notice small">
                      {fallback
                        ? `No exact match for “${query.trim()}”. Showing popular foods.`
                        : `Showing close matches for “${query.trim()}”.`}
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
                    Nothing close matched. Try a shorter name or add a custom food in the Saved tab.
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
                              protein: food.protein,
                              carbs: food.carbs,
                              fat: food.fat,
                              fiber: food.fiber,
                            })
                          }
                        >
                          <span className="food-name">
                            {food.name}
                            {food.localName && <em className="muted"> · {food.localName}</em>}
                          </span>
                          <span className="food-meta">
                            {kcal(food.calories)} kcal · {food.protein}P / {food.carbs}C /{' '}
                            {food.fat}F
                            {food.servingUnit !== 'g' &&
                              ` · 1 ${food.servingUnit} ${food.servingGrams} g`}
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
                              {kcal(food.calories)} kcal / 100 g · {food.protein}P / {food.carbs}C
                              / {food.fat}F
                              <em className="food-source">{food.localName || 'packaged'}</em>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {finderTab === 'saved' && (
              <div className="fs-finder-pane">
                {day?.customFoods.length ? (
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
                              protein: food.protein,
                              carbs: food.carbs,
                              fat: food.fat,
                              fiber: food.fiber,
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
                ) : (
                  <p className="muted small">No saved dishes yet. Create one below.</p>
                )}

                <form className="form custom-form" onSubmit={saveCustom}>
                  <label className="field wide">
                    <span>Create custom food (per 100 g)</span>
                    <input
                      className="input"
                      maxLength={80}
                      placeholder="Mum's rajma, homemade shake…"
                      value={custom.name}
                      onChange={(event) => setCustom({ ...custom, name: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Serving unit</span>
                    <select
                      className="input"
                      value={custom.servingUnit}
                      onChange={(event) =>
                        setCustom({ ...custom, servingUnit: event.target.value })
                      }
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
                      onChange={(event) =>
                        setCustom({ ...custom, servingGrams: event.target.value })
                      }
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
              </div>
            )}

            {finderTab === 'barcode' && (
              <div className="fs-finder-pane">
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
                  <button type="submit" className="btn" disabled={busy}>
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
                          <em className="food-source">Tap to import</em>
                        </span>
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}

            {/* Live FatSecret Serving Macro Calculator */}
            {selected && (
              <div className="add-food">
                <div className="fs-serving-head">
                  <strong>{selected.name}</strong>
                  <span className="muted small mono">
                    {Math.round(previewGrams)} g · {kcal(selected.calories * previewFactor)} kcal
                  </span>
                </div>
                <div className="fs-serving-macros mono">
                  <span>P {round1(selected.protein * previewFactor)}g</span>
                  <span>C {round1(selected.carbs * previewFactor)}g</span>
                  <span>F {round1(selected.fat * previewFactor)}g</span>
                  <span>Fiber {round1(selected.fiber * previewFactor)}g</span>
                </div>
                <div className="add-food-row">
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
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void addFood()}
                    disabled={busy || !canLogOnDate}
                  >
                    <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                    Add to {MEALS.find((m) => m.id === meal)?.label ?? meal}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
