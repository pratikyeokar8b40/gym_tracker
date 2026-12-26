import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowUpLeft,
  BarChart2,
  Barcode,
  BookmarkPlus,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Droplets,
  Flame,
  Globe,
  Info,
  List,
  Loader2,
  LogIn,
  Moon,
  Pencil,
  PieChart,
  Plus,
  ScanBarcode,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import { GYM, GOALS, MEALS, PROTEIN_TARGET_RATIO } from '../../shared/config'
import type {
  CustomFood,
  DietDay,
  DietLog,
  DietTargets,
  Food,
  FoodPortion,
  Meal,
  SavedMeal,
} from '../../shared/types'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { AiFoodPanel } from '../components/AiFoodPanel'
import type { AiFoodItem } from '../ai'
import { Link, api, navigate, readCached, send, useApp, writeCached } from '../core'
import { localDay, shiftDay } from '../logApi'
import {
  enqueueOfflineWrite,
  haptic,
  isNetworkError,
  scheduleUndoableDelete,
  useOfflineQueue,
} from '../floorState'

const kcal = (value: number) => Math.round(value).toLocaleString('en-IN')
const round1 = (value: number) => Math.round(value * 10) / 10

function withDietLogs(day: DietDay, logs: DietLog[]): DietDay {
  const totals = logs.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: round1(acc.protein + item.protein),
      carbs: round1(acc.carbs + item.carbs),
      fat: round1(acc.fat + item.fat),
      fiber: round1(acc.fiber + item.fiber),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
  )
  const proteinPct =
    day.targets.protein > 0 ? Math.round((totals.protein / day.targets.protein) * 100) : 0
  return {
    ...day,
    logs,
    totals,
    proteinPct,
  }
}

const weekdayLetter = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 1)

type Selected = {
  kind: 'food' | 'custom'
  id: string
  name: string
  brand?: string
  unit: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  portions?: FoodPortion[]
  editLogId?: string
}

const MEAL_ORDER: { id: Meal; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'pre_post', label: 'Snacks' },
]

/** One row in the from-scratch "new meal" builder. Macros are per 100 g. */
type BuilderItem = {
  key: string
  kind: 'food' | 'custom'
  id: string
  name: string
  unit: string
  unitGrams: number
  quantity: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

function MealIcon({ meal }: { meal: Meal }) {
  if (meal === 'breakfast')
    return <Sunrise size={20} strokeWidth={1.8} className="fs-icon-breakfast" aria-hidden="true" />
  if (meal === 'lunch')
    return <Sun size={20} strokeWidth={1.8} className="fs-icon-lunch" aria-hidden="true" />
  if (meal === 'dinner')
    return <Sunset size={20} strokeWidth={1.8} className="fs-icon-dinner" aria-hidden="true" />
  return <Moon size={20} strokeWidth={1.8} className="fs-icon-snack" aria-hidden="true" />
}

const CalorieWaffleGrid = memo(function CalorieWaffleGrid({ pct, over }: { pct: number; over: boolean }) {
  const filled = Math.max(0, Math.min(100, Math.round(pct)))
  return (
    <div className="fs-waffle" aria-hidden="true">
      {Array.from({ length: 100 }, (_, i) => {
        const isOn = i < filled
        return (
          <span
            key={i}
            className={`fs-waffle-cell${isOn ? (over ? ' over' : ' on') : ''}`}
          />
        )
      })}
    </div>
  )
})

const DiaryWeekStrip = memo(function DiaryWeekStrip({
  date,
  today,
  loggedDays,
  onPick,
}: {
  date: string
  today: string
  loggedDays: string[]
  onPick: (day: string) => void
}) {
  const days = useMemo(() => {
    const at = new Date(`${date}T00:00:00`)
    const offset = (at.getDay() + 6) % 7
    const monday = shiftDay(date, -offset)
    return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i))
  }, [date])

  const loggedSet = useMemo(() => new Set(loggedDays), [loggedDays])

  return (
    <div className="fs-week-circles" role="group" aria-label="Diary week">
      {days.map((day) => {
        const future = day > today
        const active = day === date
        const pastOrLogged = day < today || loggedSet.has(day)
        return (
          <button
            key={day}
            type="button"
            disabled={future}
            className="fs-circle-day"
            onClick={() => onPick(day)}
            aria-pressed={active}
            aria-label={day}
          >
            <span
              className={`fs-circle${active ? ' active' : pastOrLogged ? ' past' : ''}${
                loggedSet.has(day) && !active ? ' logged' : ''
              }`}
            />
            <span className="fs-circle-lbl">{weekdayLetter(day)}</span>
          </button>
        )
      })}
    </div>
  )
})

export function DietPage() {
  const { session, me } = useApp()
  const [date, setDate] = useState(localDay())
  const [day, setDay] = useState<DietDay | null>(() =>
    readCached<DietDay>(`diet:${localDay()}`),
  )
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [busy, setBusy] = useState(false)

  const [finderOpen, setFinderOpen] = useState(false)
  const [finderTab, setFinderTab] = useState<'search' | 'saved' | 'barcode'>('search')
  const [targetsOpen, setTargetsOpen] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [macroOpen, setMacroOpen] = useState(false)
  const [expandedMeals, setExpandedMeals] = useState<Record<string, boolean>>({})

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Food[]>([])
  const [searching, setSearching] = useState(false)
  const [fetchingWeb, setFetchingWeb] = useState(false)
  const [webNote, setWebNote] = useState('')
  const [similar, setSimilar] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [external, setExternal] = useState<Food[]>([])
  const [barcode, setBarcode] = useState('')
  const [barcodeMatch, setBarcodeMatch] = useState<Food | null>(null)
  const [barcodeNotFound, setBarcodeNotFound] = useState<string | null>(null)
  const [barcodeAutoScan, setBarcodeAutoScan] = useState(false)
  const [barcodeDraft, setBarcodeDraft] = useState({
    name: '',
    brand: '',
    servingUnit: 'serving',
    servingGrams: '100',
    basis: 'perServing' as 'perServing' | 'per100',
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
  })
  const [selected, setSelected] = useState<Selected | null>(null)
  const [meal, setMeal] = useState<Meal>('breakfast')
  const [quantity, setQuantity] = useState('100')
  const [unit, setUnit] = useState('g')
  const [portionKey, setPortionKey] = useState('__g__')
  const [editingLogId, setEditingLogId] = useState<string | null>(null)
  const [editingQty, setEditingQty] = useState('')

  const [savedBusy, setSavedBusy] = useState(false)
  const [saveMealFor, setSaveMealFor] = useState<Meal | null>(null)
  const [saveMealName, setSaveMealName] = useState('')
  const [builderOpen, setBuilderOpen] = useState(false)
  const [builderName, setBuilderName] = useState('')
  const [builderQuery, setBuilderQuery] = useState('')
  const [builderResults, setBuilderResults] = useState<Food[]>([])
  const [builderItems, setBuilderItems] = useState<BuilderItem[]>([])

  const [form, setForm] = useState({
    goal: 'maintain' as DietTargets['goal'],
    calories: '2300',
    protein: '150',
    carbs: '250',
    fat: '75',
  })

  const load = useCallback(async (dayString: string) => {
    const cachedDay = readCached<DietDay>(`diet:${dayString}`)
    if (cachedDay) setDay(cachedDay)
    try {
      setError('')
      const data = await api<DietDay>(`/api/diet?date=${encodeURIComponent(dayString)}`)
      setDay(data)
      writeCached(`diet:${dayString}`, data)
    } catch (e) {
      if (!cachedDay) setError(e instanceof Error ? e.message : 'Could not load your diet log.')
    }
  }, [])

  useEffect(() => {
    if (session?.user && me?.active) void load(date)
  }, [date, load, session, me?.active])

  useOfflineQueue(
    useCallback(
      (kinds: Set<'workout-set' | 'diet-log'>) => {
        if (kinds.has('diet-log') && session?.user && me?.active) {
          setFlash('Offline food logs synced to cloud.')
          void load(date)
        }
      },
      [date, load, me?.active, session?.user],
    ),
  )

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
    setWebNote('')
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
    }, 150)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [query])

  useEffect(() => {
    if (!builderOpen) return
    const term = builderQuery.trim()
    if (term.length < 2) {
      setBuilderResults([])
      return
    }
    let live = true
    const timer = window.setTimeout(() => {
      api<{ foods: Food[] }>(`/api/nutrition/search?q=${encodeURIComponent(term)}`)
        .then((data) => {
          if (live) setBuilderResults(data.foods.slice(0, 12))
        })
        .catch(() => {
          if (live) setBuilderResults([])
        })
    }, 150)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [builderQuery, builderOpen])

  async function searchAiFood() {
    const term = query.trim()
    if (term.length < 2 || searching || fetchingWeb) return
    setFetchingWeb(true)
    setError('')
    setWebNote('Checking nutrition data...')
    try {
      const res = await send<{
        status: 'found' | 'added' | 'queued'
        message?: string
        food?: Food
        matches?: Food[]
      }>('/api/foods/discover', 'POST', { query: term })
      if (res.status === 'queued') {
        setWebNote(res.message || "We couldn't find verified nutrition details right now. Our team will add it soon!")
        return
      }
      if (res.food) {
        setResults(res.matches?.length ? res.matches : [res.food])
        setSimilar(false)
        setFallback(false)
        setSuggestions([])
        setExternal([])
        setWebNote(
          res.status === 'found'
            ? `Found "${res.food.name}" in the database.`
            : 'Added to IRONHOUSE database!',
        )
      }
    } catch (e) {
      setWebNote('')
      setError(e instanceof Error ? e.message : 'Could not verify that food item.')
    } finally {
      setFetchingWeb(false)
    }
  }

  async function logAiItems(aiItems: AiFoodItem[]) {
    if (!aiItems.length) return
    setError('')
    setFlash('')
    let latestDay: DietDay | null = null
    for (const item of aiItems) {
      const safeGrams = Math.max(1, item.grams)
      const scale = 100 / safeGrams
      const created = await send<{ customFood: CustomFood }>(
        '/api/diet/custom-foods',
        'POST',
        {
          name: item.name,
          servingUnit: 'g',
          servingGrams: safeGrams,
          calories: Math.min(950, Math.round(item.calories * scale)),
          protein: Math.min(100, Math.round(item.protein * scale * 10) / 10),
          carbs: Math.min(100, Math.round(item.carbs * scale * 10) / 10),
          fat: Math.min(100, Math.round(item.fat * scale * 10) / 10),
          fiber: Math.min(100, Math.round(item.fiber * scale * 10) / 10),
        },
      )
      const logged = await send<{ day: DietDay }>('/api/diet/logs', 'POST', {
        date,
        meal,
        quantity: safeGrams,
        unit: 'g',
        customFoodId: created.customFood.id,
      })
      latestDay = logged.day
    }
    if (latestDay) {
      setDay(latestDay)
      writeCached(`diet:${date}`, latestDay)
    }
    haptic(25)
    setFinderOpen(false)
    setExpandedMeals((prev) => ({ ...prev, [meal]: true }))
    const targetMealLabel = MEAL_ORDER.find((m) => m.id === meal)?.label ?? meal
    setFlash(`Logged ${aiItems.length} AI ${aiItems.length === 1 ? 'item' : 'items'} to ${targetMealLabel}.`)
  }

  async function searchGlobal() {
    const term = query.trim()
    if (term.length < 2) {
      setWebNote('Type a food name first, then tap Add to fetch it from the internet.')
      return
    }
    if (searching || fetchingWeb) return
    setFetchingWeb(true)
    setError('')
    setWebNote('')
    try {
      const data = await send<{
        foods: Food[]
        addedCount: number
        fetchedCount: number
      }>('/api/nutrition/auto-fetch', 'POST', { query: term })
      setResults(data.foods)
      setSimilar(false)
      setFallback(false)
      setSuggestions([])
      setExternal([])
      if (data.foods.length > 0) {
        setWebNote(
          data.addedCount > 0
            ? `Added ${data.addedCount} item${data.addedCount === 1 ? '' : 's'} from the internet to the database.`
            : `Found ${data.foods.length} matching item${data.foods.length === 1 ? '' : 's'} and updated the database.`,
        )
      } else {
        setFinderTab('saved')
        setWebNote(`No online nutrition match found for "${term}". Add its quick macros below to save & share it immediately.`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not fetch from the internet right now.')
    } finally {
      setFetchingWeb(false)
    }
  }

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
      setFlash('Daily targets saved.')
      await load(date)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your targets.')
    } finally {
      setBusy(false)
    }
  }

  async function openMealFinder(targetMeal: Meal, tab: 'search' | 'saved' | 'barcode' = 'search') {
    setMeal(targetMeal)
    setFinderTab(tab)
    setBarcodeAutoScan(tab === 'barcode')
    setBarcodeNotFound(null)
    setBarcodeMatch(null)
    setSelected(null)
    setFinderOpen(true)
    setError('')
  }

  function openLogInDetail(log: DietLog) {
    const safeGrams = Math.max(0.1, log.grams || 100)
    const per100 = 100 / safeGrams
    const gramPerUnit = log.quantity > 0 ? safeGrams / log.quantity : 1
    setMeal(log.meal)
    setError('')
    setSelected({
      kind: 'food',
      id: log.foodId || log.id,
      name: log.name,
      unit: log.unit,
      grams: gramPerUnit,
      calories: Math.round(log.calories * per100 * 10) / 10,
      protein: Math.round(log.protein * per100 * 10) / 10,
      carbs: Math.round(log.carbs * per100 * 10) / 10,
      fat: Math.round(log.fat * per100 * 10) / 10,
      fiber: Math.round(log.fiber * per100 * 10) / 10,
      editLogId: log.id,
    })
    setPortionKey(log.unit === 'ml' ? '__ml__' : log.unit === 'g' ? '__g__' : log.unit)
    setUnit(log.unit)
    setQuantity(String(log.quantity))
    setFinderOpen(true)
  }

  function pick(food: Selected) {
    setSelected(food)
    if (food.kind === 'food' && food.portions && food.portions.length > 0) {
      const def = food.portions.find((p) => p.isDefault) ?? food.portions[0]!
      if (def.label === '100 g') {
        setPortionKey('__g__')
        setUnit('g')
        setQuantity('100')
      } else if (def.label === '100 ml') {
        setPortionKey('__ml__')
        setUnit('ml')
        setQuantity('100')
      } else {
        setPortionKey(def.id)
        setUnit(def.label)
        setQuantity('1')
      }
      return
    }
    setPortionKey(food.unit === 'ml' ? '__ml__' : food.unit === 'g' ? '__g__' : food.unit)
    setUnit(food.unit)
    setQuantity(food.unit === 'g' || food.unit === 'ml' ? '100' : '1')
  }

  async function addFood() {
    if (!selected || busy) return
    setError('')
    setFlash('')
    if (selected.editLogId) {
      setBusy(true)
      try {
        const data = await send<{ day: DietDay; awarded: boolean }>(
          `/api/diet/logs/${encodeURIComponent(selected.editLogId)}`,
          'PATCH',
          { quantity: Number(quantity) },
        )
        haptic(25)
        setDay(data.day)
        writeCached(`diet:${date}`, data.day)
        setSelected(null)
        setFinderOpen(false)
        setFlash(`Updated ${selected.name} to ${quantity} ${unit}.`)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not update that entry.')
      } finally {
        setBusy(false)
      }
      return
    }

    const qty = Number(quantity)
    const isBaseMetric = portionKey === '__g__' || portionKey === '__ml__'
    const finalUnit = isBaseMetric ? (portionKey === '__ml__' ? 'ml' : 'g') : unit
    const payloadPortion =
      selected.kind === 'food' && selected.portions?.some((p) => p.id === portionKey)
        ? { portionId: portionKey }
        : {}
    const payload = {
      date,
      meal,
      quantity: qty,
      unit: finalUnit,
      ...payloadPortion,
      ...(selected.kind === 'food' ? { foodId: selected.id } : { customFoodId: selected.id }),
    }

    const estGrams = Math.round(Math.max(1, previewGrams || qty) * 10) / 10
    const factor = estGrams / 100
    const addCal = Math.round(selected.calories * factor)
    const addPro = round1(selected.protein * factor)
    const addCarb = round1(selected.carbs * factor)
    const addFat = round1(selected.fat * factor)
    const addFib = round1(selected.fiber * factor)
    const optimisticLog: DietLog = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      day: date,
      meal,
      foodId: selected.id,
      name: selected.name,
      quantity: qty,
      unit: finalUnit,
      grams: estGrams,
      calories: addCal,
      protein: addPro,
      carbs: addCarb,
      fat: addFat,
      fiber: addFib,
      createdAt: Date.now(),
    }

    const targetMealLabel = MEAL_ORDER.find((m) => m.id === meal)?.label ?? meal
    let snapshot: DietDay | null = null
    setDay((prev) => {
      snapshot = prev
      if (!prev) return prev
      const nextTotals = {
        calories: prev.totals.calories + addCal,
        protein: round1(prev.totals.protein + addPro),
        carbs: round1(prev.totals.carbs + addCarb),
        fat: round1(prev.totals.fat + addFat),
        fiber: round1(prev.totals.fiber + addFib),
      }
      const proteinPct =
        prev.targets.protein > 0
          ? Math.round((nextTotals.protein / prev.targets.protein) * 100)
          : 0
      const nextDay: DietDay = {
        ...prev,
        logs: [...prev.logs, optimisticLog],
        totals: nextTotals,
        proteinPct,
      }
      writeCached(`diet:${date}`, nextDay)
      return nextDay
    })

    haptic(25)
    setSelected(null)
    setQuery('')
    setFinderOpen(false)
    setExpandedMeals((prev) => ({ ...prev, [meal]: true }))
    setFlash(`Added to ${targetMealLabel}.`)

    try {
      const data = await send<{ day: DietDay; awarded: boolean }>('/api/diet/logs', 'POST', payload)
      setDay(data.day)
      writeCached(`diet:${date}`, data.day)
      if (data.awarded) {
        haptic([35, 35, 70])
        setFlash('Logged. Protein target hit — +10 ranking points today.')
      }
    } catch (e) {
      if (isNetworkError(e)) {
        enqueueOfflineWrite({
          kind: 'diet-log',
          url: '/api/diet/logs',
          method: 'POST',
          body: payload,
        })
        setFlash('Saved offline · Will sync when connection returns.')
      } else {
        if (snapshot) setDay(snapshot)
        setError(e instanceof Error ? e.message : 'Could not log that food.')
      }
    }
  }

  async function copyYesterdayMeal(targetMeal: Meal) {
    if (busy || !canLogOnDate) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const data = await send<{ copied: number; fromDay: string; day: DietDay; awarded: boolean }>(
        '/api/diet/copy-yesterday',
        'POST',
        { date, meal: targetMeal },
      )
      haptic(25)
      setDay(data.day)
      writeCached(`diet:${date}`, data.day)
      setExpandedMeals((prev) => ({ ...prev, [targetMeal]: true }))
      const label = MEAL_ORDER.find((m) => m.id === targetMeal)?.label ?? targetMeal
      setFlash(`Copied ${data.copied} ${data.copied === 1 ? 'item' : 'items'} to ${label} (${data.fromDay}).`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No previous meal found to copy.')
    } finally {
      setBusy(false)
    }
  }

  function withSavedMeal(day: DietDay, savedMeal: SavedMeal): DietDay {
    const rest = (day.savedMeals ?? []).filter((item) => item.id !== savedMeal.id)
    return { ...day, savedMeals: [savedMeal, ...rest] }
  }

  async function saveMealFromLog(targetMeal: Meal, name: string) {
    const clean = name.trim()
    if (clean.length < 2) {
      setError('Give this meal a name.')
      return
    }
    if (busy || savedBusy) return
    setSavedBusy(true)
    setError('')
    setFlash('')
    try {
      const data = await send<{ savedMeal: SavedMeal }>('/api/diet/saved-meals', 'POST', {
        name: clean,
        date,
        meal: targetMeal,
      })
      setDay((prev) => {
        if (!prev) return prev
        const nextDay = withSavedMeal(prev, data.savedMeal)
        writeCached(`diet:${date}`, nextDay)
        return nextDay
      })
      setSaveMealFor(null)
      setSaveMealName('')
      haptic(25)
      setFlash(
        `Saved “${data.savedMeal.name}” · ${data.savedMeal.itemCount} item${
          data.savedMeal.itemCount === 1 ? '' : 's'
        }. Add it in one tap from Saved Meals.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that meal.')
    } finally {
      setSavedBusy(false)
    }
  }

  async function logSavedMeal(saved: SavedMeal) {
    if (busy || savedBusy || !canLogOnDate) return
    setSavedBusy(true)
    setError('')
    setFlash('')
    try {
      const data = await send<{ added: number; day: DietDay; awarded: boolean }>(
        `/api/diet/saved-meals/${encodeURIComponent(saved.id)}/log`,
        'POST',
        { date, meal },
      )
      haptic(25)
      setDay(data.day)
      writeCached(`diet:${date}`, data.day)
      setExpandedMeals((prev) => ({ ...prev, [meal]: true }))
      setFinderOpen(false)
      const label = MEAL_ORDER.find((m) => m.id === meal)?.label ?? meal
      setFlash(
        data.awarded
          ? `Added ${data.added} items to ${label}. Protein target hit — +10 ranking points today.`
          : `Added ${data.added} ${data.added === 1 ? 'item' : 'items'} to ${label}.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that saved meal.')
    } finally {
      setSavedBusy(false)
    }
  }

  function removeSavedMeal(saved: SavedMeal) {
    setError('')
    setFlash('')
    setDay((prev) => {
      if (!prev) return prev
      const nextDay = { ...prev, savedMeals: (prev.savedMeals ?? []).filter((item) => item.id !== saved.id) }
      writeCached(`diet:${date}`, nextDay)
      return nextDay
    })
    void send(`/api/diet/saved-meals/${saved.id}`, 'DELETE')
      .then(() => setFlash(`Deleted “${saved.name}”.`))
      .catch(() => {
        setError('Could not delete that saved meal.')
        void load(date)
      })
  }

  function openBuilder() {
    setBuilderOpen(true)
    setBuilderName('')
    setBuilderQuery('')
    setBuilderResults([])
    setBuilderItems([])
    setError('')
  }

  function addBuilderItem(food: Food) {
    setBuilderItems((prev) => [
      ...prev,
      {
        key: `${food.id}-${Date.now()}-${prev.length}`,
        kind: 'food',
        id: food.id,
        name: food.name,
        unit: food.servingUnit || 'g',
        unitGrams: food.servingGrams || 100,
        quantity: 1,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        fiber: food.fiber,
      },
    ])
    setBuilderQuery('')
    setBuilderResults([])
  }

  async function saveBuiltMeal() {
    const clean = builderName.trim()
    if (clean.length < 2) {
      setError('Give this meal a name.')
      return
    }
    if (!builderItems.length) {
      setError('Add at least one item to this meal.')
      return
    }
    if (busy || savedBusy) return
    setSavedBusy(true)
    setError('')
    setFlash('')
    try {
      const items = builderItems.map((item) => {
        const grams = Math.max(0.1, Math.round(item.quantity * item.unitGrams * 10) / 10)
        const factor = grams / 100
        return {
          foodId: item.kind === 'food' ? item.id : null,
          customFoodId: item.kind === 'custom' ? item.id : null,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          grams,
          calories: Math.round(item.calories * factor),
          protein: round1(item.protein * factor),
          carbs: round1(item.carbs * factor),
          fat: round1(item.fat * factor),
          fiber: round1(item.fiber * factor),
        }
      })
      const data = await send<{ savedMeal: SavedMeal }>('/api/diet/saved-meals', 'POST', {
        name: clean,
        items,
      })
      setDay((prev) => {
        if (!prev) return prev
        const nextDay = withSavedMeal(prev, data.savedMeal)
        writeCached(`diet:${date}`, nextDay)
        return nextDay
      })
      haptic(25)
      setBuilderOpen(false)
      setFlash(
        `Saved “${data.savedMeal.name}” · ${data.savedMeal.itemCount} item${
          data.savedMeal.itemCount === 1 ? '' : 's'
        }.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that meal.')
    } finally {
      setSavedBusy(false)
    }
  }

  async function saveLogQuantity(log: DietLog) {
    const nextQty = Number(editingQty)
    if (!Number.isFinite(nextQty) || nextQty < 0.1 || nextQty > 5000) {
      setError('Enter a quantity between 0.1 and 5000.')
      return
    }
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const data = await send<{ day: DietDay; awarded: boolean }>(
        `/api/diet/logs/${encodeURIComponent(log.id)}`,
        'PATCH',
        { quantity: nextQty },
      )
      setDay(data.day)
      setEditingLogId(null)
      setEditingQty('')
      setFlash(`Updated ${log.name} quantity to ${nextQty} ${log.unit}.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update quantity.')
    } finally {
      setBusy(false)
    }
  }

  const [waterEditOpen, setWaterEditOpen] = useState(false)
  const [waterDraftMl, setWaterDraftMl] = useState('')
  const [waterDraftTarget, setWaterDraftTarget] = useState('')

  async function saveWater(nextMl: number, nextTarget?: number) {
    if (busy) return
    const cleanMl = Math.max(0, Math.min(10000, Math.round(nextMl)))
    const cleanTarget =
      typeof nextTarget === 'number' && Number.isFinite(nextTarget)
        ? Math.max(500, Math.min(10000, Math.round(nextTarget)))
        : undefined
    setBusy(true)
    setError('')
    try {
      const data = await send<{ day: DietDay }>('/api/diet/water', 'PUT', {
        date,
        ml: cleanMl,
        ...(cleanTarget !== undefined ? { targetMl: cleanTarget } : {}),
      })
      setDay(data.day)
      setWaterEditOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update water intake.')
    } finally {
      setBusy(false)
    }
  }

  async function updateWater(deltaMl: number) {
    await saveWater((day?.waterMl ?? 0) + deltaMl)
  }

  function exportCsv() {
    const rows = [
      ['Date', 'Meal', 'Food', 'Quantity', 'Unit', 'Grams', 'Calories', 'Protein_g', 'Carbs_g', 'Fat_g', 'Fiber_g'],
      ...(day?.logs ?? []).map((log) => [
        log.day,
        log.meal,
        `"${log.name.replace(/"/g, '""')}"`,
        String(log.quantity),
        log.unit,
        String(log.grams),
        String(log.calories),
        String(log.protein),
        String(log.carbs),
        String(log.fat),
        String(log.fiber),
      ]),
    ]
    const csv = rows.map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `ironhouse-diary-${date}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setFlash(`Exported ${day?.logs.length ?? 0} entries for ${date}.`)
  }

  function selectBarcodeFood(food: Food) {
    setBarcodeMatch(food)
    setBarcodeNotFound(null)
    setBarcode('')
    pick({
      kind: 'food',
      id: food.id,
      name: food.name,
      brand: food.brand || food.localName || 'Packaged food',
      unit: food.servingUnit || 'g',
      grams: food.servingGrams || 100,
      calories: food.calories,
      protein: food.protein,
      carbs: food.carbs,
      fat: food.fat,
      fiber: food.fiber,
      portions: food.portions,
    })
  }

  const resolveBarcode = useCallback(
    async (rawCode: string) => {
      const clean = rawCode.replace(/\D/g, '')
      setBarcode(clean)
      if (clean.length < 6 || clean.length > 14) {
        setError('Enter a 6 to 14 digit barcode.')
        return
      }
      if (busy) return
      setBusy(true)
      setError('')
      setFlash('')
      setBarcodeMatch(null)
      setBarcodeNotFound(null)
      try {
        const data = await api<{ food: Food }>(`/api/nutrition/barcode/${encodeURIComponent(clean)}`)
        selectBarcodeFood(data.food)
      } catch {
        setBarcodeNotFound(clean)
      } finally {
        setBusy(false)
      }
    },
    [busy],
  )

  async function lookupBarcode(event: FormEvent) {
    event.preventDefault()
    await resolveBarcode(barcode)
  }

  async function saveMissingBarcodeProduct(event: FormEvent) {
    event.preventDefault()
    if (!barcodeNotFound || busy) return
    const servingGrams = Number(barcodeDraft.servingGrams)
    const calories = Number(barcodeDraft.calories || 0)
    const protein = Number(barcodeDraft.protein || 0)
    const carbs = Number(barcodeDraft.carbs || 0)
    const fat = Number(barcodeDraft.fat || 0)
    const fiber = Number(barcodeDraft.fiber || 0)
    if (!barcodeDraft.name.trim() || !Number.isFinite(servingGrams) || servingGrams <= 0) {
      setError('Enter product name and serving size.')
      return
    }
    setBusy(true)
    setError('')
    setFlash('')
    try {
      const data = await send<{ food: Food }>('/api/nutrition/barcode', 'POST', {
        code: barcodeNotFound,
        name: barcodeDraft.name.trim(),
        brand: barcodeDraft.brand.trim(),
        servingUnit: barcodeDraft.servingUnit,
        servingGrams,
        basis: barcodeDraft.basis,
        calories,
        protein,
        carbs,
        fat,
        fiber,
      })
      setBarcodeDraft({
        name: '',
        brand: '',
        servingUnit: 'serving',
        servingGrams: '100',
        basis: 'perServing',
        calories: '',
        protein: '',
        carbs: '',
        fat: '',
        fiber: '',
      })
      selectBarcodeFood(data.food)
      setFlash(`${data.food.name} saved for barcode ${barcodeNotFound}. Pick quantity and tap SAVE.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save barcode product.')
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

  function removeLog(log: DietLog) {
    setError('')
    setFlash('')
    let deletedIndex = -1
    setDay((prev) => {
      if (!prev) return prev
      const idx = prev.logs.findIndex((item) => item.id === log.id)
      if (idx >= 0) deletedIndex = idx
      const nextDay = withDietLogs(
        prev,
        prev.logs.filter((item) => item.id !== log.id),
      )
      writeCached(`diet:${log.day}`, nextDay)
      return nextDay
    })

    const restore = () => {
      setDay((prev) => {
        if (!prev || prev.logs.some((item) => item.id === log.id)) return prev
        const nextLogs = [...prev.logs]
        const at =
          deletedIndex >= 0 ? Math.min(deletedIndex, nextLogs.length) : nextLogs.length
        nextLogs.splice(at, 0, log)
        const nextDay = withDietLogs(prev, nextLogs)
        writeCached(`diet:${log.day}`, nextDay)
        return nextDay
      })
    }

    scheduleUndoableDelete({
      label: `Removed ${log.name}`,
      durationMs: 4000,
      onRestore: () => {
        restore()
        setFlash(`Restored “${log.name}”.`)
      },
      onCommit: async () => {
        if (log.id.startsWith('local-')) return
        try {
          await send(`/api/diet/logs/${log.id}`, 'DELETE')
          void load(log.day)
        } catch (err) {
          if (isNetworkError(err)) {
            enqueueOfflineWrite({
              kind: 'diet-log',
              url: `/api/diet/logs/${log.id}`,
              method: 'DELETE',
              body: undefined,
            })
            return
          }
          throw err
        }
      },
      onCommitError: (err) => {
        restore()
        setError(err instanceof Error ? err.message : 'Could not remove that entry.')
      },
    })
  }

  function removeCustomFood(food: CustomFood) {
    setError('')
    setFlash('')
    const prevSelected =
      selected?.kind === 'custom' && selected.id === food.id ? selected : null
    if (prevSelected) setSelected(null)
    let deletedIndex = -1
    setDay((prev) => {
      if (!prev) return prev
      const idx = prev.customFoods.findIndex((item) => item.id === food.id)
      if (idx >= 0) deletedIndex = idx
      const nextDay: DietDay = {
        ...prev,
        customFoods: prev.customFoods.filter((item) => item.id !== food.id),
      }
      writeCached(`diet:${date}`, nextDay)
      return nextDay
    })

    const restore = () => {
      if (prevSelected) setSelected(prevSelected)
      setDay((prev) => {
        if (!prev || prev.customFoods.some((item) => item.id === food.id)) return prev
        const nextCustom = [...prev.customFoods]
        const at =
          deletedIndex >= 0 ? Math.min(deletedIndex, nextCustom.length) : nextCustom.length
        nextCustom.splice(at, 0, food)
        const nextDay: DietDay = { ...prev, customFoods: nextCustom }
        writeCached(`diet:${date}`, nextDay)
        return nextDay
      })
    }

    scheduleUndoableDelete({
      label: `Deleted “${food.name}”`,
      durationMs: 4000,
      onRestore: () => {
        restore()
        setFlash(`Restored “${food.name}”.`)
      },
      onCommit: async () => {
        await send(`/api/diet/custom-foods/${food.id}`, 'DELETE')
        void load(date)
      },
      onCommitError: (err) => {
        restore()
        setError(err instanceof Error ? err.message : 'Could not remove that dish.')
      },
    })
  }


  if (!session?.user)
    return (
      <main className="wrap section">
        <header className="page-head">
          <span className="eyebrow">Members</span>
          <h1>Food Diary &amp; Macros</h1>
          <p className="lede">
            Sign in to track daily calories, meals, hydration, and macros against your goal.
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
  const portionChoices = useMemo(() => {
    if (!selected) return [{ key: '__g__', label: 'g', unit: 'g', gramWeight: 1 }]
    if (selected.editLogId) {
      const lbl = selected.unit === 'g' ? 'g' : selected.unit === 'ml' ? 'ml' : selected.unit
      const key = selected.unit === 'ml' ? '__ml__' : selected.unit === 'g' ? '__g__' : selected.unit
      return [{ key, label: lbl, unit: selected.unit, gramWeight: selected.grams || 1 }]
    }
    if (selected.kind === 'food' && selected.portions && selected.portions.length > 0) {
      const list = selected.portions
        .filter((p) => {
          const norm = p.label.trim().toLowerCase()
          return norm !== '100 g' && norm !== '100 ml'
        })
        .map((p) => ({
          key: p.id,
          label: p.label,
          unit: p.label,
          gramWeight: p.gramWeight,
        }))
      if (selected.unit === 'ml') {
        list.push({ key: '__ml__', label: 'ml', unit: 'ml', gramWeight: 1 })
      }
      list.push({ key: '__g__', label: 'g', unit: 'g', gramWeight: 1 })
      return list
    }
    if (selected.unit === 'ml') {
      return [
        { key: '__ml__', label: 'ml', unit: 'ml', gramWeight: 1 },
        { key: '__g__', label: 'g', unit: 'g', gramWeight: 1 },
      ]
    }
    if (selected.unit === 'g') {
      return [{ key: '__g__', label: 'g', unit: 'g', gramWeight: 1 }]
    }
    return [
      { key: selected.unit, label: selected.unit, unit: selected.unit, gramWeight: selected.grams || 100 },
      { key: '__g__', label: 'g', unit: 'g', gramWeight: 1 },
    ]
  }, [selected])
  const activePortion =
    portionChoices.find((choice) => choice.key === portionKey) ?? portionChoices[0]!
  const today = localDay()
  const canLogOnDate = date >= localDay(-6) && date <= today

  const remainingKcal = Math.round(targets.calories - totals.calories)
  const overBudget = remainingKcal < 0
  const calPct = targets.calories > 0 ? Math.round((totals.calories / targets.calories) * 100) : 0
  const loggedDays = day?.weekDaysLogged ?? []
  const waterMl = day?.waterMl ?? 0
  const waterTargetMl = day?.waterTargetMl ?? 2500

  const macroKcal = totals.protein * 4 + totals.carbs * 4 + totals.fat * 9
  const splitBase =
    macroKcal > 0
      ? { p: totals.protein * 4, c: totals.carbs * 4, f: totals.fat * 9, total: macroKcal }
      : {
          p: targets.protein * 4,
          c: targets.carbs * 4,
          f: targets.fat * 9,
          total: Math.max(1, targets.protein * 4 + targets.carbs * 4 + targets.fat * 9),
        }
  const splitPct = {
    protein: Math.round((splitBase.p / splitBase.total) * 100),
    carbs: Math.round((splitBase.c / splitBase.total) * 100),
    fat: Math.max(
      0,
      100 -
        Math.round((splitBase.p / splitBase.total) * 100) -
        Math.round((splitBase.c / splitBase.total) * 100),
    ),
  }

  const parsedQty = Number(quantity)
  const previewGrams =
    selected && Number.isFinite(parsedQty) && parsedQty > 0
      ? parsedQty * activePortion.gramWeight
      : 0
  const previewFactor = previewGrams / 100

  const dayLabel =
    date === today
      ? 'Today'
      : date === shiftDay(today, -1)
        ? 'Yesterday'
        : new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          })

  return (
    <main className="wrap section diet-page fs-diary-shell">
      {/* FatSecret Top Diary Bar */}
      <header className="fs-top-bar">
        <div className="fs-top-title">
          <h1>{dayLabel}</h1>
          <span className={`tag ${proteinDone ? 'on' : ''}`}>
            {day?.bonus ? '+10 pts earned' : `${day?.proteinPct ?? 0}% protein`}
          </span>
        </div>
        <div className="fs-top-actions">
          <button
            type="button"
            className="fs-round-btn"
            disabled={!canLogOnDate}
            onClick={() => openMealFinder('breakfast', 'search')}
            aria-label="Search food database"
            title="Search food"
          >
            <Search size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`fs-round-btn${calendarOpen ? ' on' : ''}`}
            onClick={() => setCalendarOpen((v) => !v)}
            aria-label="Pick date"
            title="Change date"
          >
            <Calendar size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </header>

      {calendarOpen && (
        <div className="fs-date-bar">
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
            aria-label="Log date"
          />
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setDate((value) => shiftDay(value, 1))}
            disabled={date >= today}
            aria-label="Next day"
          >
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {date !== today && (
            <button type="button" className="btn ghost small" onClick={() => setDate(today)}>
              Today
            </button>
          )}
        </div>
      )}

      {/* FatSecret 7 Circular Day Pills + Weekly Flame Streak */}
      <DiaryWeekStrip date={date} today={today} loggedDays={loggedDays} onPick={setDate} />

      <div className="fs-streak-strip">
        <div className="fs-streak-left">
          <span className="fs-flame-pill">
            <strong>{loggedDays.length}</strong>
            <Flame size={13} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="muted small">
            {loggedDays.length >= 3
              ? `${loggedDays.length} days logged this week`
              : `Log food 3 days this week (${loggedDays.length}/3)`}
          </span>
        </div>
        <button
          type="button"
          className="fs-explore-link"
          onClick={() => setTargetsOpen((v) => !v)}
          aria-expanded={targetsOpen}
        >
          <span>EXPLORE MEAL PLANS</span>
          <ChevronDown
            size={14}
            strokeWidth={1.8}
            className={targetsOpen ? 'rotated' : undefined}
            aria-hidden="true"
          />
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      {flash && <p className="notice">{flash}</p>}

      {/* Collapsible Meal Plans & Daily Targets Drawer */}
      {targetsOpen && (
        <section className="panel fs-targets-drawer" aria-label="Meal plans and daily targets">
          <div className="section-head tight">
            <h2>Meal plans &amp; calorie targets</h2>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setTargetsOpen(false)}
            >
              <X size={14} strokeWidth={1.5} aria-hidden="true" />
              Close
            </button>
          </div>
          {day?.plan && (
            <p className="notice small">
              Assigned plan from staff: <strong>{day.plan.goal.toUpperCase()}</strong> ({day.plan.calories} kcal ·{' '}
              {day.plan.protein}g Protein / {day.plan.carbs}g Carbs / {day.plan.fat}g Fats)
              {day.plan.notes ? ` — ${day.plan.notes}` : ''}
            </p>
          )}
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
                {GOALS[goal].label} ({GOALS[goal].calories} kcal)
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

      {/* Unified Daily Nutrition Hero Card (replaces duplicate top/bottom waffle cards) */}
      <section className="diet-hero-card" aria-label="Calorie budget and macro summary">
        <div className="diet-hero-top">
          <CalorieWaffleGrid pct={calPct} over={overBudget} />
          <div className="diet-hero-stats">
            <div>
              <div className="fs-sum-line">
                <span className="muted">
                  {overBudget ? 'Calories Over Goal' : 'Calories Remaining'}
                </span>
                <strong className={`mono${overBudget ? ' hot' : ''}`} style={{ fontSize: 20 }}>
                  {kcal(Math.abs(remainingKcal))}
                </strong>
              </div>
              <div className="fs-sum-foot">
                <span className="muted small">
                  {kcal(totals.calories)} eaten · {calPct}% of {kcal(targets.calories)}
                </span>
              </div>
            </div>
            <div className="diet-macro-bars">
              <div className="diet-macro-line">
                <div className="diet-macro-label">
                  <span>Protein</span>
                  <span>
                    {round1(totals.protein)}g / {targets.protein}g
                  </span>
                </div>
                <div className="diet-macro-track protein">
                  <span
                    style={{
                      width: `${Math.min(100, targets.protein > 0 ? Math.round((totals.protein / targets.protein) * 100) : 0)}%`,
                    }}
                  />
                </div>
              </div>
              <div className="diet-macro-line">
                <div className="diet-macro-label">
                  <span>Carbs</span>
                  <span>
                    {round1(totals.carbs)}g / {targets.carbs}g
                  </span>
                </div>
                <div className="diet-macro-track carbs">
                  <span
                    style={{
                      width: `${Math.min(100, targets.carbs > 0 ? Math.round((totals.carbs / targets.carbs) * 100) : 0)}%`,
                    }}
                  />
                </div>
              </div>
              <div className="diet-macro-line">
                <div className="diet-macro-label">
                  <span>Fat</span>
                  <span>
                    {round1(totals.fat)}g / {targets.fat}g
                  </span>
                </div>
                <div className="diet-macro-track fat">
                  <span
                    style={{
                      width: `${Math.min(100, targets.fat > 0 ? Math.round((totals.fat / targets.fat) * 100) : 0)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="diet-hero-pills">
          <button
            type="button"
            className="diet-hero-pill"
            onClick={() => void openMealFinder(meal, 'search')}
          >
            <Utensils size={14} strokeWidth={1.7} aria-hidden="true" />
            Snap / AI
          </button>
          <button
            type="button"
            className="diet-hero-pill amber"
            onClick={() => void openMealFinder(meal, 'search')}
          >
            <Search size={14} strokeWidth={1.7} aria-hidden="true" />
            Speak Meal
          </button>
          <button
            type="button"
            className="diet-hero-pill"
            onClick={() => void openMealFinder(meal, 'barcode')}
          >
            <ScanBarcode size={14} strokeWidth={1.7} aria-hidden="true" />
            Barcode
          </button>
        </div>
      </section>

      {!canLogOnDate && (
        <p className="notice small">
          Viewing history for {date}. Meal entries can be added within the last 7 days.
        </p>
      )}

      {/* FatSecret Stacked Meal Cards (Breakfast, Lunch, Dinner, Pre/Post) */}
      <div className="fs-meals-stack">
        {MEAL_ORDER.map((item) => {
          const logs = day?.logs.filter((log) => log.meal === item.id) ?? []
          const mealKcal = logs.reduce((sum, log) => sum + log.calories, 0)
          const mealProtein = logs.reduce((sum, log) => sum + log.protein, 0)
          const mealCarbs = logs.reduce((sum, log) => sum + log.carbs, 0)
          const mealFat = logs.reduce((sum, log) => sum + log.fat, 0)
          const isOpen = expandedMeals[item.id] === true

          return (
            <section className="fs-meal-card" key={item.id}>
              <div className="fs-meal-row">
                <button
                  type="button"
                  className="fs-meal-tap"
                  onClick={() =>
                    setExpandedMeals((prev) => ({ ...prev, [item.id]: !isOpen }))
                  }
                  aria-expanded={isOpen}
                >
                  <MealIcon meal={item.id} />
                  <div className="fs-meal-info">
                    <strong>{item.label}</strong>
                    {logs.length > 0 && (
                      <span className="muted small mono">
                        {kcal(mealKcal)} kcal · Protein {round1(mealProtein)}g · Carbs {round1(mealCarbs)}g · Fats{' '}
                        {round1(mealFat)}g
                      </span>
                    )}
                  </div>
                </button>
                {logs.length === 0 && canLogOnDate && (
                  <button
                    type="button"
                    className="btn ghost small fs-copy-meal-btn"
                    disabled={busy}
                    onClick={() => void copyYesterdayMeal(item.id)}
                    aria-label={`Copy yesterday's ${item.label}`}
                    title={`Copy recent ${item.label} items`}
                  >
                    <Copy size={13} strokeWidth={1.7} aria-hidden="true" />
                    <span>Copy yesterday</span>
                  </button>
                )}
                {logs.length > 0 && canLogOnDate && (
                  <button
                    type="button"
                    className="btn ghost small fs-save-meal-btn"
                    disabled={busy || savedBusy}
                    onClick={() => {
                      setSaveMealFor((prev) => (prev === item.id ? null : item.id))
                      setSaveMealName('')
                      setError('')
                    }}
                    aria-label={`Save ${item.label} as a reusable meal`}
                    title="Save this meal for one-tap reuse"
                  >
                    <BookmarkPlus size={13} strokeWidth={1.7} aria-hidden="true" />
                    <span>Save meal</span>
                  </button>
                )}
                <button
                  type="button"
                  className="fs-plus-btn"
                  disabled={!canLogOnDate}
                  onClick={() => openMealFinder(item.id, 'search')}
                  aria-label={`Add food to ${item.label}`}
                  title={`Add to ${item.label}`}
                >
                  <Plus size={20} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </div>

              {saveMealFor === item.id && (
                <form
                  className="fs-save-meal-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void saveMealFromLog(item.id, saveMealName)
                  }}
                >
                  <input
                    className="input"
                    placeholder={`Name this ${item.label.toLowerCase()} meal`}
                    autoFocus
                    maxLength={60}
                    value={saveMealName}
                    onChange={(event) => setSaveMealName(event.target.value)}
                  />
                  <button type="submit" className="btn small" disabled={busy || savedBusy}>
                    {savedBusy ? (
                      <Loader2 size={14} strokeWidth={2} className="spin" aria-hidden="true" />
                    ) : (
                      <Check size={14} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => {
                      setSaveMealFor(null)
                      setSaveMealName('')
                    }}
                    aria-label="Cancel saving meal"
                  >
                    <X size={14} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                </form>
              )}

              {logs.length > 0 && (
                <button
                  type="button"
                  className="fs-meal-dropbar"
                  onClick={() =>
                    setExpandedMeals((prev) => ({ ...prev, [item.id]: !isOpen }))
                  }
                  aria-expanded={isOpen}
                >
                  <span>
                    {logs.length} {logs.length === 1 ? 'item' : 'items'}
                  </span>
                  {isOpen ? (
                    <ChevronUp size={16} strokeWidth={1.7} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} strokeWidth={1.7} aria-hidden="true" />
                  )}
                </button>
              )}

              {isOpen && logs.length > 0 && (
                <ul className="diet-log fs-meal-logs">
                  {logs.map((log) => (
                    <li key={log.id}>
                      <button
                        type="button"
                        className="food-pick"
                        style={{ padding: 0, width: 'auto', flex: 1 }}
                        onClick={() => openLogInDetail(log)}
                        disabled={!canLogOnDate}
                      >
                        <strong>{log.name}</strong>
                        <span className="muted small mono">
                          {log.quantity} {log.unit}
                          {log.unit !== 'g' && log.unit !== 'ml' ? ` (${log.grams} g)` : ''} ·{' '}
                          {kcal(log.calories)} kcal · Protein {log.protein}g · Carbs {log.carbs}g · Fats{' '}
                          {log.fat}g
                        </span>
                      </button>
                      <div className="fs-log-actions">
                        {canLogOnDate && editingLogId === log.id ? (
                          <form
                            className="fs-inline-qty"
                            onSubmit={(e) => {
                              e.preventDefault()
                              void saveLogQuantity(log)
                            }}
                          >
                            <input
                              className="input"
                              type="number"
                              step="any"
                              min="0.1"
                              max="5000"
                              autoFocus
                              value={editingQty}
                              onChange={(e) => setEditingQty(e.target.value)}
                              aria-label={`Quantity for ${log.name}`}
                            />
                            <button
                              type="submit"
                              className="btn ghost small"
                              disabled={busy}
                              title="Save quantity"
                              aria-label={`Save quantity for ${log.name}`}
                            >
                              <Check size={14} strokeWidth={1.8} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="btn ghost small"
                              onClick={() => {
                                setEditingLogId(null)
                                setEditingQty('')
                              }}
                              aria-label="Cancel edit"
                            >
                              <X size={14} strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          </form>
                        ) : (
                          canLogOnDate && (
                            <button
                              type="button"
                              className="btn ghost small"
                              aria-label={`Edit quantity for ${log.name}`}
                              title="Change quantity"
                              disabled={busy}
                              onClick={() => {
                                setEditingLogId(log.id)
                                setEditingQty(String(log.quantity))
                              }}
                            >
                              <Pencil size={13} strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          className="btn ghost small danger"
                          aria-label={`Remove ${log.name}`}
                          disabled={busy}
                          onClick={() => void removeLog(log)}
                        >
                          <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      {/* FatSecret Action Cards: Custom Meals, Water Tracker, Add Exercise */}
      <div className="fs-extras-stack">
        <button
          type="button"
          className="fs-extra-card"
          onClick={() => openMealFinder('breakfast', 'saved')}
        >
          <span className="fs-extra-icon custom">
            <Utensils size={20} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="fs-extra-copy">
            <div className="fs-extra-title">
              <strong>Custom Meals</strong>
              <span className="badge mono">
                {(day?.customFoods.length ?? 0) + (day?.savedMeals.length ?? 0)}
              </span>
            </div>
            <span className="muted small">
              {day?.savedMeals.length
                ? `${day.savedMeals.length} saved meal${day.savedMeals.length === 1 ? '' : 's'} · tap to add in one go`
                : 'Create dishes or pick saved meals'}
            </span>
          </div>
          <ChevronRight size={16} strokeWidth={1.6} className="muted" aria-hidden="true" />
        </button>

        <section className="fs-extra-card fs-water-card" aria-label="Water tracker">
          <span className="fs-extra-icon water">
            <Droplets size={20} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="fs-extra-copy">
            <div className="fs-extra-title">
              <strong>Water Tracker</strong>
              <button
                type="button"
                className="mono small"
                onClick={() => {
                  setWaterDraftMl(String(waterMl))
                  setWaterDraftTarget(String(waterTargetMl))
                  setWaterEditOpen((prev) => !prev)
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  textDecorationColor: 'rgba(158, 240, 26, 0.5)',
                }}
                aria-label="Adjust water intake and daily goal"
              >
                {waterMl} / {waterTargetMl} ml
              </button>
            </div>
            <div className="fs-macro-track">
              <span
                className="water-fill"
                style={{ width: `${Math.min(100, Math.round((waterMl / Math.max(1, waterTargetMl)) * 100))}%` }}
              />
            </div>
            {waterEditOpen && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  marginTop: 8,
                  alignItems: 'center',
                }}
              >
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={10000}
                  step={50}
                  value={waterDraftMl}
                  onChange={(e) => setWaterDraftMl(e.target.value)}
                  aria-label="Current water intake in ml"
                  placeholder="Intake (ml)"
                  style={{ flex: '1 1 88px', minWidth: 0, padding: '6px 8px', fontSize: 12 }}
                />
                <input
                  type="number"
                  className="input"
                  min={500}
                  max={10000}
                  step={250}
                  value={waterDraftTarget}
                  onChange={(e) => setWaterDraftTarget(e.target.value)}
                  aria-label="Daily water goal in ml"
                  placeholder="Goal (ml)"
                  style={{ flex: '1 1 88px', minWidth: 0, padding: '6px 8px', fontSize: 12 }}
                />
                <button
                  type="button"
                  className="btn small"
                  disabled={busy}
                  onClick={() =>
                    void saveWater(
                      Number(waterDraftMl || waterMl),
                      Number(waterDraftTarget || waterTargetMl),
                    )
                  }
                >
                  Save
                </button>
              </div>
            )}
          </div>
          <div className="fs-water-btns" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn ghost small"
              disabled={busy || waterMl <= 0}
              onClick={() => void updateWater(-250)}
              aria-label="Subtract 250 ml water"
            >
              −250
            </button>
            <button
              type="button"
              className="btn small"
              disabled={busy}
              onClick={() => void updateWater(250)}
              aria-label="Add 250 ml water"
            >
              +250 ml
            </button>
            <button
              type="button"
              className="btn ghost small"
              disabled={busy}
              onClick={() => void updateWater(500)}
              aria-label="Add 500 ml water"
            >
              +500 ml
            </button>
          </div>
        </section>

        <button
          type="button"
          className="fs-extra-card"
          onClick={() => navigate('/me')}
        >
          <span className="fs-extra-icon exercise">
            <Activity size={20} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="fs-extra-copy">
            <strong>Workout Plan</strong>
            <span className="muted small">Open your workout log &amp; sets</span>
          </div>
          <ChevronRight size={16} strokeWidth={1.6} className="muted" aria-hidden="true" />
        </button>
      </div>

      {/* Macro Breakdown Sheet (inline when toggled or open) */}
      {macroOpen && (
        <section className="panel fs-macros-drawer" aria-label="Macro breakdown">
          <div className="fs-split-head">
            <div>
              <span className="eyebrow">
                {macroKcal > 0 ? 'Macro breakdown (RDI)' : 'Target macro split'}
              </span>
              <h2>Nutrition facts today</h2>
            </div>
            <span className="muted small mono">
              Carbs {splitPct.carbs}% · Protein {splitPct.protein}% · Fats {splitPct.fat}%
            </span>
          </div>
          <div className="fs-split-bar" aria-hidden="true">
            <span className="split-carbs" style={{ width: `${splitPct.carbs}%` }} />
            <span className="split-protein" style={{ width: `${splitPct.protein}%` }} />
            <span className="split-fat" style={{ width: `${splitPct.fat}%` }} />
          </div>
          <div className="fs-macro-rows">
            {[
              { label: 'Protein', tone: 'protein', val: totals.protein, target: targets.protein },
              { label: 'Carbs', tone: 'carbs', val: totals.carbs, target: targets.carbs },
              { label: 'Fats', tone: 'fat', val: totals.fat, target: targets.fat },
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
              <span>Dietary Fiber</span>
              <span>{round1(totals.fiber)} g</span>
            </div>
          </div>
        </section>
      )}

      {/* FatSecret Bottom Quick Actions Grid (Today, Macros, Meal Plans, Export, Options) */}
      <div className="fs-quick-grid" role="group" aria-label="Diary tools">
        <button
          type="button"
          className="fs-quick-item"
          onClick={() => setDate(today)}
        >
          <BarChart2 size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Today</span>
        </button>
        <button
          type="button"
          className={`fs-quick-item${macroOpen ? ' active' : ''}`}
          onClick={() => setMacroOpen((v) => !v)}
        >
          <PieChart size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Macros</span>
        </button>
        <button
          type="button"
          className={`fs-quick-item${targetsOpen ? ' active' : ''}`}
          onClick={() => setTargetsOpen((v) => !v)}
        >
          <Info size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Meal Plans</span>
        </button>
        <button
          type="button"
          className="fs-quick-item"
          onClick={exportCsv}
        >
          <Download size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Export</span>
        </button>
        <button
          type="button"
          className="fs-quick-item"
          onClick={() => openMealFinder('breakfast', 'barcode')}
        >
          <ScanBarcode size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Barcode</span>
        </button>
      </div>

      {/* Macro Split Donut Summary (deduplicated from top hero card) */}
      <section className="panel fs-bottom-summary" aria-label="Macro split graph">
        <div className="fs-donut-row">
          <div className="fs-donut-legend">
            <span className="fs-legend-item">
              <span className="fs-dot" style={{ background: '#60a5fa' }} />
              <span>Carbs: {splitPct.carbs}%</span>
            </span>
            <span className="fs-legend-item">
              <span className="fs-dot" style={{ background: '#fbbf24' }} />
              <span>Fat: {splitPct.fat}%</span>
            </span>
            <span className="fs-legend-item">
              <span className="fs-dot" style={{ background: '#f87171' }} />
              <span>Protein: {splitPct.protein}%</span>
            </span>
          </div>

          {(() => {
            const radius = 32
            const circ = 2 * Math.PI * radius
            const cLen = (splitPct.carbs / 100) * circ
            const fLen = (splitPct.fat / 100) * circ
            const pLen = Math.max(0, circ - cLen - fLen)
            return (
              <svg
                width="86"
                height="86"
                viewBox="0 0 86 86"
                role="img"
                aria-label={`Macro split: Carbs ${splitPct.carbs}%, Fat ${splitPct.fat}%, Protein ${splitPct.protein}%`}
              >
                <g transform="rotate(-90 43 43)">
                  <circle
                    cx="43"
                    cy="43"
                    r={radius}
                    fill="none"
                    stroke="#60a5fa"
                    strokeWidth="14"
                    strokeDasharray={`${cLen} ${circ}`}
                    strokeDashoffset="0"
                  />
                  <circle
                    cx="43"
                    cy="43"
                    r={radius}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="14"
                    strokeDasharray={`${fLen} ${circ}`}
                    strokeDashoffset={-cLen}
                  />
                  <circle
                    cx="43"
                    cy="43"
                    r={radius}
                    fill="none"
                    stroke="#f87171"
                    strokeWidth="14"
                    strokeDasharray={`${pLen} ${circ}`}
                    strokeDashoffset={-(cLen + fLen)}
                  />
                </g>
              </svg>
            )
          })()}
        </div>

        <div className="fs-macro-table">
          <div className="fs-summary-line">
            <span>Total Fat</span>
            <span className="mono">{round1(totals.fat)}g</span>
          </div>
          <div className="fs-summary-line">
            <span>Total Carbohydrate</span>
            <span className="mono">{round1(totals.carbs)}g</span>
          </div>
          <div className="fs-summary-line">
            <span>Dietary Fiber</span>
            <span className="mono">{round1(totals.fiber)}g</span>
          </div>
          <div className="fs-summary-line">
            <span>Protein</span>
            <span className="mono">{round1(totals.protein)}g</span>
          </div>
        </div>
      </section>

      {/* FatSecret Food Finder Sheet (Search + Saved/Custom + Barcode + Live Serving Calc) */}
      {finderOpen && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Add food to diary"
        >
          <div className="picker diet-finder">
            {selected ? (
              /* ---------- Step 3: Dedicated Food Detail & Quantity Screen ---------- */
              <div className="fs-detail-view">
                <div className="fs-modal-bar">
                  <button
                    type="button"
                    className="fs-icon-btn"
                    onClick={() => setSelected(null)}
                    aria-label="Back to food search"
                  >
                    <ArrowLeft size={17} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                  <select
                    className="fs-meal-select"
                    value={meal}
                    disabled={Boolean(selected.editLogId)}
                    onChange={(event) => setMeal(event.target.value as Meal)}
                    aria-label="Meal slot"
                  >
                    {MEAL_ORDER.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="fs-icon-btn"
                    onClick={() => {
                      setSelected(null)
                      setFinderOpen(false)
                    }}
                    aria-label="Close food finder"
                  >
                    <X size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>

                <div>
                  {(selected.brand || selected.kind === 'custom') && (
                    <p className="fs-detail-brand">
                      {selected.brand || 'Custom dish'}
                    </p>
                  )}
                  <h2 className="fs-detail-title">{selected.name}</h2>
                </div>

                <div className="fs-detail-inputs">
                  <span className="muted small">
                    {selected.editLogId ? 'Edit Logged Quantity' : 'Add to My Food Diary'}
                  </span>
                  <div className="fs-input-row">
                    <span className="fs-input-icon" aria-hidden="true">+/-</span>
                    <input
                      className="input"
                      type="number"
                      step="any"
                      min="0.1"
                      max="5000"
                      inputMode="decimal"
                      autoFocus
                      value={quantity}
                      onChange={(event) => setQuantity(event.target.value)}
                      aria-label="Quantity"
                    />
                  </div>
                  <div className="fs-input-row">
                    <span className="fs-input-icon" aria-hidden="true">
                      <List size={17} strokeWidth={1.7} />
                    </span>
                    <select
                      className="input"
                      value={activePortion.key}
                      disabled={Boolean(selected.editLogId)}
                      onChange={(event) => {
                        const nextKey = event.target.value
                        const nextChoice = portionChoices.find((c) => c.key === nextKey)
                        setPortionKey(nextKey)
                        if (nextChoice) {
                          setUnit(nextChoice.unit)
                          setQuantity(
                            nextKey === '__g__' || nextKey === '__ml__' ? '100' : '1',
                          )
                        }
                      }}
                      aria-label="Serving unit"
                    >
                      {portionChoices.map((choice) => (
                        <option key={choice.key} value={choice.key}>
                          {choice.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="fs-qty-chips">
                    {(activePortion.key === '__g__' || activePortion.key === '__ml__'
                      ? ['50', '100', '150', '200', '250']
                      : ['0.5', '1', '1.5', '2', '3']
                    ).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={quantity === preset ? 'chip-btn on' : 'chip-btn'}
                        onClick={() => setQuantity(preset)}
                      >
                        {preset}
                        {activePortion.key === '__g__'
                          ? 'g'
                          : activePortion.key === '__ml__'
                            ? 'ml'
                            : '×'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn fs-save-btn"
                    onClick={() => void addFood()}
                    disabled={busy || !canLogOnDate || !Number.isFinite(parsedQty) || parsedQty <= 0}
                  >
                    SAVE
                  </button>
                </div>

                {(() => {
                  const previewKcal = selected.calories * previewFactor
                  const dailyCalPct =
                    targets.calories > 0 ? Math.round((previewKcal / targets.calories) * 100) : 0
                  const unitSuffix = unit === 'ml' || activePortion.label.includes('ml') ? 'ml' : 'g'
                  return (
                    <>
                      <div className="fs-macro-cards">
                        <div className="fs-macro-cell">
                          <span>Calories</span>
                          <strong>
                            {kcal(previewKcal)} ({dailyCalPct}%)
                          </strong>
                        </div>
                        <div className="fs-macro-cell">
                          <span>Total Fat</span>
                          <strong>{round1(selected.fat * previewFactor)}g</strong>
                        </div>
                        <div className="fs-macro-cell">
                          <span>Total Carb</span>
                          <strong>{round1(selected.carbs * previewFactor)}g</strong>
                        </div>
                        <div className="fs-macro-cell">
                          <span>Protein</span>
                          <strong>{round1(selected.protein * previewFactor)}g</strong>
                        </div>
                      </div>

                      <div className="fs-nutrition-box">
                        <strong>Nutritional Information</strong>
                        <div className="fs-nutrition-row">
                          <span>Serving Size</span>
                          <strong className="mono">
                            {Math.round(previewGrams)} {unitSuffix}
                          </strong>
                        </div>
                        <div className="fs-nutrition-bar">
                          <span style={{ width: `${Math.min(100, dailyCalPct)}%` }} />
                        </div>
                        <div className="fs-nutrition-row muted small">
                          <span>Energy</span>
                          <span className="mono">
                            {Math.round(previewKcal * 4.184)} kJ · {kcal(previewKcal)} kcal
                          </span>
                        </div>
                        <div className="fs-nutrition-row muted small">
                          <span>Dietary Fiber</span>
                          <span className="mono">{round1(selected.fiber * previewFactor)} g</span>
                        </div>
                      </div>
                    </>
                  )
                })()}
              </div>
            ) : (
              /* ---------- Step 1 & 2: Search Input + Results Screen ---------- */
              <>
                <div className="fs-modal-bar">
                  <button
                    type="button"
                    className="fs-icon-btn"
                    onClick={() => setFinderOpen(false)}
                    aria-label="Close"
                  >
                    <X size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                  <select
                    className="fs-meal-select"
                    value={meal}
                    onChange={(event) => setMeal(event.target.value as Meal)}
                    aria-label="Target meal slot"
                  >
                    {MEAL_ORDER.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ▾
                      </option>
                    ))}
                  </select>
                  <span style={{ width: 34 }} aria-hidden="true" />
                </div>

                {finderTab === 'search' && (
                  <>
                    <div className="fs-search-row">
                      <label className="fs-search-pill">
                        <Search size={17} strokeWidth={1.8} aria-hidden="true" />
                        <input
                          type="text"
                          autoFocus
                          placeholder="Search for a single food"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          aria-label="Search foods"
                        />
                        {query && (
                          <button
                            type="button"
                            className="fs-clear-btn"
                            onClick={() => setQuery('')}
                            aria-label="Clear search"
                          >
                            <X size={13} strokeWidth={2} aria-hidden="true" />
                          </button>
                        )}
                      </label>
                      <button
                        type="button"
                        className="fs-scan-icon-btn"
                        onClick={() => {
                          setBarcodeAutoScan(true)
                          setFinderTab('barcode')
                        }}
                        title="Scan product barcode with camera"
                        aria-label="Scan barcode"
                      >
                        <ScanBarcode size={17} strokeWidth={1.9} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="fs-search-add-btn"
                        disabled={fetchingWeb || busy}
                        onClick={() => void searchGlobal()}
                        title="Fetch this food from the internet and add it directly to the database"
                      >
                        {fetchingWeb ? (
                          <Loader2 size={15} strokeWidth={2} className="spin" aria-hidden="true" />
                        ) : (
                          <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                        )}
                        <span>{fetchingWeb ? 'Adding…' : 'Add'}</span>
                      </button>
                    </div>
                    {webNote && <p className="fs-web-note">{webNote}</p>}
                  </>
                )}

                <div className="wl-tabs" role="tablist" aria-label="Food finder modes">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={finderTab === 'search'}
                    className={finderTab === 'search' ? 'on' : undefined}
                    onClick={() => {
                      setBarcodeAutoScan(false)
                      setFinderTab('search')
                    }}
                  >
                    Food Search
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={finderTab === 'saved'}
                    className={finderTab === 'saved' ? 'on' : undefined}
                    onClick={() => {
                      setBarcodeAutoScan(false)
                      setFinderTab('saved')
                    }}
                  >
                    Saved ({(day?.customFoods.length ?? 0) + (day?.savedMeals.length ?? 0)})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={finderTab === 'barcode'}
                    className={finderTab === 'barcode' ? 'on' : undefined}
                    onClick={() => {
                      setBarcodeAutoScan(true)
                      setFinderTab('barcode')
                    }}
                  >
                    Barcode
                  </button>
                </div>

                {finderTab === 'search' && (
                  <div className="fs-finder-pane">
                    <AiFoodPanel
                      mealLabel={MEAL_ORDER.find((m) => m.id === meal)?.label ?? meal}
                      onAddItems={logAiItems}
                      onOpenBarcode={() => {
                        setBarcodeAutoScan(true)
                        setBarcodeNotFound(null)
                        setBarcodeMatch(null)
                        setFinderTab('barcode')
                      }}
                    />
                    {query.trim().length < 2 && (
                      <>
                        {Boolean(day?.recentFoods?.length) && (
                          <div className="fs-recent-picks">
                            <span className="eyebrow">Frequent &amp; Recent</span>
                            <ul className="fs-quick-list">
                              {day!.recentFoods!.slice(0, 8).map((food) => (
                                <li key={food.id}>
                                  <button
                                    type="button"
                                    className="fs-result-pick"
                                    onClick={() =>
                                      pick({
                                        kind: 'food',
                                        id: food.id,
                                        name: food.name,
                                        brand: food.brand || food.localName,
                                        unit: food.servingUnit,
                                        grams: food.servingGrams,
                                        calories: food.calories,
                                        protein: food.protein,
                                        carbs: food.carbs,
                                        fat: food.fat,
                                        fiber: food.fiber,
                                        portions: food.portions,
                                      })
                                    }
                                  >
                                    <div>
                                      <strong>{food.name}</strong>
                                      <span className="fs-result-sub">
                                        {food.servingGrams} {food.servingUnit === 'ml' ? 'ml' : 'g'} ·{' '}
                                        {kcal(food.calories)} kcal
                                      </span>
                                    </div>
                                    <ChevronRight size={17} strokeWidth={1.7} className="muted" />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <ul className="fs-quick-list">
                          {[
                            'yogabar oats',
                            'chapati',
                            'paneer',
                            'chai',
                            'dal tadka',
                            'chicken breast',
                            'banana',
                          ].map((quick) => (
                            <li key={quick}>
                              <button
                                type="button"
                                className="fs-quick-row"
                                onClick={() => setQuery(quick)}
                              >
                                <span className="fs-quick-left">
                                  <Search size={16} strokeWidth={1.6} className="muted" />
                                  <span>{quick}</span>
                                </span>
                                <ArrowUpLeft size={16} strokeWidth={1.6} className="muted" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}

                    {searching && (
                      <p className="muted small">Searching Indian &amp; global foods…</p>
                    )}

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
                      <>
                        <div className="fs-quick-left muted small">
                          <Globe size={15} strokeWidth={1.6} aria-hidden="true" />
                          <span>Results</span>
                        </div>
                        <ul className="food-results">
                          {results.map((food) => {
                            const calPctPer100 =
                              targets.calories > 0
                                ? Math.round((food.calories / targets.calories) * 100)
                                : 0
                            return (
                              <li key={food.id}>
                                <button
                                  type="button"
                                  className="fs-result-pick"
                                  onClick={() =>
                                    pick({
                                      kind: 'food',
                                      id: food.id,
                                      name: food.name,
                                      brand: food.brand || food.localName,
                                      unit: food.servingUnit,
                                      grams: food.servingGrams,
                                      calories: food.calories,
                                      protein: food.protein,
                                      carbs: food.carbs,
                                      fat: food.fat,
                                      fiber: food.fiber,
                                      portions: food.portions,
                                    })
                                  }
                                >
                                  <div>
                                    <strong>
                                      {food.name}
                                      {food.brand ? ` (${food.brand})` : ''}
                                    </strong>
                                    <span className="fs-result-sub">
                                      100{food.servingUnit === 'ml' ? 'ml' : 'g'} ·{' '}
                                      {kcal(food.calories)} kcal ({calPctPer100}%)
                                    </span>
                                  </div>
                                  <ChevronRight size={18} strokeWidth={1.7} className="muted" />
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      </>
                    )}

                    {!searching && !fetchingWeb && query.trim().length >= 2 && results.length === 0 && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => void searchAiFood()}
                        >
                          + Search Web &amp; Add "{query.trim()}"
                        </button>
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={() => void searchGlobal()}
                        >
                          Fetch from web DB
                        </button>
                      </div>
                    )}

                    {external.length > 0 && (
                      <>
                        <p className="label">Packaged foods · Open Food Facts</p>
                        <ul className="food-results">
                          {external.map((food) => (
                            <li key={food.id}>
                              <button
                                type="button"
                                className="fs-result-pick"
                                disabled={busy}
                                onClick={() => void importExternal(food)}
                              >
                                <div>
                                  <strong>{food.name}</strong>
                                  <span className="fs-result-sub">
                                    100 g · {kcal(food.calories)} kcal · Protein {food.protein}g · Carbs{' '}
                                    {food.carbs}g · Fats {food.fat}g
                                  </span>
                                </div>
                                <ChevronRight size={18} strokeWidth={1.7} className="muted" />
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
                    <div className="fs-saved-meals">
                      <div className="fs-saved-meals-head">
                        <span className="eyebrow">Saved Meals</span>
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={openBuilder}
                          title="Build a reusable meal from scratch"
                        >
                          <BookmarkPlus size={14} strokeWidth={1.7} aria-hidden="true" />
                          <span>Build a meal</span>
                        </button>
                      </div>

                      {day?.savedMeals.length ? (
                        <>
                          <p className="muted small">
                            Tap to add every item to{' '}
                            <strong>{MEAL_ORDER.find((m) => m.id === meal)?.label ?? meal}</strong> in one go.
                          </p>
                          <ul className="fs-saved-list">
                            {day.savedMeals.map((saved) => (
                              <li key={saved.id}>
                                <button
                                  type="button"
                                  className="fs-saved-row"
                                  disabled={savedBusy || !canLogOnDate}
                                  onClick={() => void logSavedMeal(saved)}
                                >
                                  <span className="fs-saved-icon">
                                    <Utensils size={16} strokeWidth={1.8} aria-hidden="true" />
                                  </span>
                                  <span className="fs-saved-copy">
                                    <strong>{saved.name}</strong>
                                    <span className="muted small mono">
                                      {saved.itemCount} {saved.itemCount === 1 ? 'item' : 'items'} ·{' '}
                                      {kcal(saved.calories)} kcal · Protein {round1(saved.protein)}g
                                    </span>
                                  </span>
                                  <span className="fs-saved-add">
                                    <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  className="chip-del"
                                  disabled={busy || savedBusy}
                                  onClick={() => removeSavedMeal(saved)}
                                  aria-label={`Delete ${saved.name}`}
                                  title={`Delete ${saved.name}`}
                                >
                                  <X size={12} strokeWidth={1.7} aria-hidden="true" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : (
                        <p className="muted small">
                          No saved meals yet. Save a diary meal from its card, or tap “Build a meal” to
                          create one from scratch.
                        </p>
                      )}
                    </div>

                    <div className="fs-saved-dishes">
                      <span className="eyebrow">Saved Dishes</span>
                      {day?.customFoods.length ? (
                        <div className="chips">
                          {day.customFoods.map((food) => (
                            <span className="chip-group" key={food.id}>
                              <button
                                type="button"
                                className="chip-btn"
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
                    </div>

                    {webNote && finderTab === 'saved' && <p className="fs-web-note">{webNote}</p>}
                    <p className="muted small">
                      Dish creation is managed by gym staff. Search the verified catalog above.
                    </p>
                  </div>
                )}

                {finderTab === 'barcode' && (
                  <div className="fs-finder-pane">
                    <BarcodeScanner
                      autoStart={barcodeAutoScan}
                      onDetected={(code) => void resolveBarcode(code)}
                    />
                    <form className="barcode-row" onSubmit={lookupBarcode}>
                      <label className="field">
                        <span>Or type barcode digits (EAN / UPC)</span>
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
                    {barcodeNotFound && (
                      <form className="barcode-add-form" onSubmit={saveMissingBarcodeProduct}>
                        <div className="barcode-add-head">
                          <strong>Product not found for {barcodeNotFound}</strong>
                          <span className="muted small">Add it once so anyone can scan &amp; set quantity</span>
                        </div>
                        <div className="custom-grid">
                          <label className="field">
                            <span>Product name</span>
                            <input
                              className="input"
                              placeholder="e.g. Amul Protein Lassi"
                              required
                              maxLength={90}
                              value={barcodeDraft.name}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, name: event.target.value })}
                            />
                          </label>
                          <label className="field">
                            <span>Brand (optional)</span>
                            <input
                              className="input"
                              placeholder="e.g. Amul"
                              maxLength={60}
                              value={barcodeDraft.brand}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, brand: event.target.value })}
                            />
                          </label>
                          <label className="field">
                            <span>Serving size ({barcodeDraft.servingUnit === 'ml' ? 'ml' : 'g'})</span>
                            <input
                              className="input"
                              type="number"
                              step="any"
                              min="1"
                              max="2000"
                              required
                              value={barcodeDraft.servingGrams}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, servingGrams: event.target.value })}
                            />
                          </label>
                          <label className="field">
                            <span>Serving unit</span>
                            <select
                              className="input"
                              value={barcodeDraft.servingUnit}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, servingUnit: event.target.value })}
                            >
                              <option value="serving">serving</option>
                              <option value="pack">pack</option>
                              <option value="piece">piece</option>
                              <option value="scoop">scoop</option>
                              <option value="g">g</option>
                              <option value="ml">ml</option>
                            </select>
                          </label>
                        </div>
                        <div className="fs-qty-chips" style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className={barcodeDraft.basis === 'perServing' ? 'chip-btn on' : 'chip-btn'}
                            onClick={() => setBarcodeDraft({ ...barcodeDraft, basis: 'perServing' })}
                          >
                            Label values: Per 1 serving
                          </button>
                          <button
                            type="button"
                            className={barcodeDraft.basis === 'per100' ? 'chip-btn on' : 'chip-btn'}
                            onClick={() => setBarcodeDraft({ ...barcodeDraft, basis: 'per100' })}
                          >
                            Per 100 {barcodeDraft.servingUnit === 'ml' ? 'ml' : 'g'}
                          </button>
                        </div>
                        <div className="custom-grid" style={{ marginTop: 8 }}>
                          <label className="field">
                            <span>Calories</span>
                            <input
                              className="input"
                              type="number"
                              step="any"
                              min="0"
                              max="5000"
                              required
                              placeholder="150"
                              value={barcodeDraft.calories}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, calories: event.target.value })}
                            />
                          </label>
                          <label className="field">
                            <span>Protein (g)</span>
                            <input
                              className="input"
                              type="number"
                              step="any"
                              min="0"
                              max="500"
                              required
                              placeholder="15"
                              value={barcodeDraft.protein}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, protein: event.target.value })}
                            />
                          </label>
                          <label className="field">
                            <span>Carbs (g)</span>
                            <input
                              className="input"
                              type="number"
                              step="any"
                              min="0"
                              max="500"
                              required
                              placeholder="10"
                              value={barcodeDraft.carbs}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, carbs: event.target.value })}
                            />
                          </label>
                          <label className="field">
                            <span>Fat (g)</span>
                            <input
                              className="input"
                              type="number"
                              step="any"
                              min="0"
                              max="500"
                              required
                              placeholder="4"
                              value={barcodeDraft.fat}
                              onChange={(event) => setBarcodeDraft({ ...barcodeDraft, fat: event.target.value })}
                            />
                          </label>
                        </div>
                        <button type="submit" className="btn fs-save-btn" disabled={busy}>
                          <Check size={16} strokeWidth={1.8} aria-hidden="true" />
                          Save Product &amp; Set Quantity
                        </button>
                      </form>
                    )}
                    {barcodeMatch && (
                      <ul className="food-results">
                        <li>
                          <button
                            type="button"
                            className="fs-result-pick"
                            disabled={busy}
                            onClick={() => selectBarcodeFood(barcodeMatch)}
                          >
                            <div>
                              <strong>
                                {barcodeMatch.name}
                                {barcodeMatch.localName ? ` · ${barcodeMatch.localName}` : ''}
                              </strong>
                              <span className="fs-result-sub">
                                {barcodeMatch.servingGrams || 100} {barcodeMatch.servingUnit === 'ml' ? 'ml' : 'g'} · {kcal(barcodeMatch.calories)} kcal / 100 · Set quantity
                              </span>
                            </div>
                            <ChevronRight size={18} strokeWidth={1.7} className="muted" />
                          </button>
                        </li>
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Build-a-meal sheet: assemble a reusable multi-item meal from scratch */}
      {builderOpen && (
        <div
          className="picker-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Build a saved meal"
          onClick={() => {
            if (!savedBusy) setBuilderOpen(false)
          }}
        >
          <div className="picker fs-meal-builder" onClick={(event) => event.stopPropagation()}>
            <div className="fs-modal-bar">
              <button
                type="button"
                className="fs-icon-btn"
                onClick={() => setBuilderOpen(false)}
                aria-label="Close meal builder"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
              <strong className="fs-builder-title">Build a meal</strong>
              <span style={{ width: 34 }} aria-hidden="true" />
            </div>

            <label className="field">
              <span>Meal name</span>
              <input
                className="input"
                placeholder="e.g. Everyday breakfast"
                maxLength={60}
                value={builderName}
                onChange={(event) => setBuilderName(event.target.value)}
              />
            </label>

            <label className="fs-search-pill fs-builder-search">
              <Search size={17} strokeWidth={1.8} aria-hidden="true" />
              <input
                type="text"
                placeholder="Add an item — search foods"
                value={builderQuery}
                onChange={(event) => setBuilderQuery(event.target.value)}
                aria-label="Search foods to add to this meal"
              />
              {builderQuery && (
                <button
                  type="button"
                  className="fs-clear-btn"
                  onClick={() => setBuilderQuery('')}
                  aria-label="Clear search"
                >
                  <X size={13} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </label>

            {builderResults.length > 0 && (
              <ul className="food-results fs-builder-results">
                {builderResults.map((food) => (
                  <li key={food.id}>
                    <button
                      type="button"
                      className="fs-result-pick"
                      onClick={() => addBuilderItem(food)}
                    >
                      <div>
                        <strong>{food.name}</strong>
                        <span className="fs-result-sub">
                          {food.servingGrams} {food.servingUnit === 'ml' ? 'ml' : 'g'} ·{' '}
                          {kcal(food.calories)} kcal
                        </span>
                      </div>
                      <Plus size={16} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="fs-builder-items">
              <span className="eyebrow">Items ({builderItems.length})</span>
              {builderItems.length ? (
                <ul className="fs-builder-list">
                  {builderItems.map((item) => {
                    const grams = item.quantity * item.unitGrams
                    return (
                      <li key={item.key}>
                        <div className="fs-builder-row">
                          <div className="fs-builder-copy">
                            <strong>{item.name}</strong>
                            <span className="muted small mono">
                              {round1(grams)} g · {kcal((item.calories * grams) / 100)} kcal
                            </span>
                          </div>
                          <div className="fs-builder-qty">
                            <input
                              className="input"
                              type="number"
                              step="any"
                              min="0.1"
                              max="100"
                              value={item.quantity}
                              onChange={(event) => {
                                const next = Number(event.target.value)
                                setBuilderItems((prev) =>
                                  prev.map((row) =>
                                    row.key === item.key
                                      ? {
                                          ...row,
                                          quantity: Number.isFinite(next) && next > 0 ? next : 0.1,
                                        }
                                      : row,
                                  ),
                                )
                              }}
                              aria-label={`Quantity for ${item.name}`}
                            />
                            <span className="muted small">{item.unit}</span>
                          </div>
                          <button
                            type="button"
                            className="chip-del"
                            onClick={() =>
                              setBuilderItems((prev) => prev.filter((row) => row.key !== item.key))
                            }
                            aria-label={`Remove ${item.name}`}
                          >
                            <X size={12} strokeWidth={1.7} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="muted small">Search above and tap a result to add it here.</p>
              )}
            </div>

            <button
              type="button"
              className="btn fs-save-btn"
              disabled={savedBusy || !builderItems.length || builderName.trim().length < 2}
              onClick={() => void saveBuiltMeal()}
            >
              {savedBusy ? (
                <Loader2 size={15} strokeWidth={2} className="spin" aria-hidden="true" />
              ) : (
                <BookmarkPlus size={15} strokeWidth={1.8} aria-hidden="true" />
              )}
              <span>Save this meal</span>
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
