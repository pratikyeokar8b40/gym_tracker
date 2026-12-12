import { useEffect, useState } from 'react'
import { send } from './core'
import { isNative } from './native'

export const OFFLINE_QUEUE_KEY = 'ih:offline-queue-v1'
export const REST_TIMER_KEY = 'ih:rest-timer-v1'

export function haptic(pattern: number | number[] = 25): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // Haptic vibration is optional across browsers.
  }
}

export function chimeRestDone(): void {
  try {
    haptic([120, 60, 120])
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, ctx.currentTime)
    gain.gain.setValueAtTime(0.08, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.36)
  } catch {
    // Audio playback is optional.
  }
}

export function showRestDoneNotification(): void {
  try {
    if (isNative()) {
      const plugins = (window as unknown as { Capacitor?: { Plugins?: { LocalNotifications?: any } } }).Capacitor?.Plugins
      const ln = plugins?.LocalNotifications
      if (ln) {
        void ln.schedule({
          notifications: [
            {
              id: 1001,
              title: 'Rest done',
              body: 'Your rest timer finished.',
              schedule: { at: new Date() },
            },
          ],
        }).catch(() => undefined)
      }
      return
    }
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('Rest done', {
        body: 'Your rest timer finished.',
        icon: '/icons/icon-192.png',
      })
    }
  } catch {
    // Notifications are optional.
  }
}

export async function cancelRestNotification(): Promise<void> {
  try {
    if (isNative()) {
      const plugins = (window as unknown as { Capacitor?: { Plugins?: { LocalNotifications?: any } } }).Capacitor?.Plugins
      const ln = plugins?.LocalNotifications
      if (ln) await ln.cancel({ notifications: [{ id: 1001 }] }).catch(() => undefined)
    }
  } catch {
    // Ignore.
  }
}

function scheduleRestNotification(endsAt: number): void {
  try {
    if (isNative()) {
      const plugins = (window as unknown as { Capacitor?: { Plugins?: { LocalNotifications?: any } } }).Capacitor?.Plugins
      const ln = plugins?.LocalNotifications
      if (ln) {
        void ln.schedule({
          notifications: [
            {
              id: 1001,
              title: 'Rest done',
              body: 'Your rest timer finished.',
              schedule: { at: new Date(endsAt) },
            },
          ],
        }).catch(() => undefined)
      }
      return
    }
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      const delay = Math.max(0, endsAt - Date.now())
      window.setTimeout(() => {
        if (currentRest && currentRest.endsAt <= Date.now() + 1000) {
          showRestDoneNotification()
        }
      }, delay)
    }
  } catch {
    // Ignore.
  }
}

/* -------------------- Global Persistent Rest Timer -------------------- */

export type RestTimerState = {
  endsAt: number
  duration: number
  label: string
} | null

type TimerListener = () => void
const timerListeners = new Set<TimerListener>()
let currentRest: RestTimerState = readInitialTimer()
let chimedEndsAt = 0
let tickerId: number | null = null

function readInitialTimer(): RestTimerState {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.sessionStorage.getItem(REST_TIMER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as RestTimerState
    if (!parsed || typeof parsed.endsAt !== 'number' || parsed.endsAt <= Date.now() - 15000) {
      window.sessionStorage.removeItem(REST_TIMER_KEY)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function persistTimer(next: RestTimerState) {
  try {
    if (typeof window === 'undefined') return
    if (next) window.sessionStorage.setItem(REST_TIMER_KEY, JSON.stringify(next))
    else window.sessionStorage.removeItem(REST_TIMER_KEY)
  } catch {
    // Ignore storage limits.
  }
}

function notifyTimer() {
  for (const listener of timerListeners) listener()
}

function ensureTicker() {
  if (typeof window === 'undefined') return
  if (currentRest && tickerId === null) {
    tickerId = window.setInterval(() => {
      if (!currentRest) {
        if (tickerId !== null) {
          window.clearInterval(tickerId)
          tickerId = null
        }
        return
      }
      const left = Math.max(0, Math.ceil((currentRest.endsAt - Date.now()) / 1000))
      if (left === 0 && chimedEndsAt !== currentRest.endsAt) {
        chimedEndsAt = currentRest.endsAt
        chimeRestDone()
        showRestDoneNotification()
      }
      // Auto-dismiss "Rest done" banner 12s after finishing so UI stays tidy.
      if (Date.now() - currentRest.endsAt > 12000) {
        currentRest = null
        persistTimer(null)
        if (tickerId !== null) {
          window.clearInterval(tickerId)
          tickerId = null
        }
      }
      notifyTimer()
    }, 250)
  } else if (!currentRest && tickerId !== null) {
    window.clearInterval(tickerId)
    tickerId = null
  }
}

export function startRestTimer(seconds: number, label = 'Rest timer'): void {
  const clean = Math.max(5, Math.round(seconds))
  currentRest = {
    endsAt: Date.now() + clean * 1000,
    duration: clean,
    label,
  }
  persistTimer(currentRest)
  ensureTicker()
  notifyTimer()
  scheduleRestNotification(currentRest.endsAt)
}

export function adjustRestTimer(deltaSeconds: number): void {
  if (!currentRest) return
  const nextEnds = Math.max(Date.now(), currentRest.endsAt + deltaSeconds * 1000)
  currentRest = {
    ...currentRest,
    endsAt: nextEnds,
    duration: Math.max(currentRest.duration, Math.ceil((nextEnds - Date.now()) / 1000)),
  }
  persistTimer(currentRest)
  ensureTicker()
  notifyTimer()
}

export function stopRestTimer(): void {
  currentRest = null
  persistTimer(null)
  ensureTicker()
  notifyTimer()
  void cancelRestNotification()
}

export function useRestTimer() {
  const [state, setState] = useState<RestTimerState>(() => currentRest)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    ensureTicker()
    const onTick = () => {
      setState(currentRest)
      setNow(Date.now())
    }
    timerListeners.add(onTick)
    onTick()
    return () => {
      timerListeners.delete(onTick)
    }
  }, [])

  const secondsLeft = state ? Math.max(0, Math.ceil((state.endsAt - now) / 1000)) : 0
  return {
    rest: state,
    secondsLeft,
    startRest: startRestTimer,
    adjustRest: adjustRestTimer,
    stopRest: stopRestTimer,
  }
}

/* --------------------- Offline Write Queue (Resilience) --------------------- */

export type QueuedWrite = {
  id: string
  kind: 'workout-set' | 'diet-log'
  url: string
  method: string
  body: unknown
  createdAt: number
}

const queueListeners = new Set<() => void>()
let syncingQueue = false
let queueHooksInstalled = false

function readQueue(): QueuedWrite[] {
  try {
    if (typeof window === 'undefined') return []
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as QueuedWrite[]) : []
  } catch {
    return []
  }
}

function writeQueue(items: QueuedWrite[]) {
  try {
    if (typeof window === 'undefined') return
    if (items.length === 0) window.localStorage.removeItem(OFFLINE_QUEUE_KEY)
    else window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage restrictions.
  }
  for (const listener of queueListeners) listener()
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  if (error instanceof TypeError) return true
  if (error instanceof Error) {
    return /failed to fetch|load failed|network|could not reach the server/i.test(error.message)
  }
  return false
}

export function enqueueOfflineWrite(item: Omit<QueuedWrite, 'id' | 'createdAt'>): void {
  const current = readQueue()
  current.push({
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  })
  writeQueue(current)
}

export async function flushOfflineQueue(onSynced?: (syncedKinds: Set<'workout-set' | 'diet-log'>) => void): Promise<number> {
  if (syncingQueue || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0
  const pending = readQueue()
  if (!pending.length) return 0
  syncingQueue = true
  for (const listener of queueListeners) listener()

  let syncedCount = 0
  const syncedKinds = new Set<'workout-set' | 'diet-log'>()
  const remaining: QueuedWrite[] = []
  try {
    for (let i = 0; i < pending.length; i++) {
      const item = pending[i]!
      try {
        await send(item.url, item.method, item.body)
        syncedCount += 1
        syncedKinds.add(item.kind)
      } catch (err) {
        if (isNetworkError(err)) {
          remaining.push(...pending.slice(i))
          break
        }
        // Drop permanent validation 4xx errors instead of wedging the queue forever.
      }
    }
    writeQueue(remaining)
    if (syncedCount > 0) onSynced?.(syncedKinds)
    return syncedCount
  } finally {
    syncingQueue = false
    for (const listener of queueListeners) listener()
  }
}

export function useOfflineQueue(onSynced?: (kinds: Set<'workout-set' | 'diet-log'>) => void) {
  const [count, setCount] = useState(() => readQueue().length)
  const [syncing, setSyncing] = useState(() => syncingQueue)
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  )

  useEffect(() => {
    const refresh = () => {
      setCount(readQueue().length)
      setSyncing(syncingQueue)
    }
    queueListeners.add(refresh)
    const onOnline = () => {
      setOnline(true)
      void flushOfflineQueue(onSynced)
    }
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    if (!queueHooksInstalled) {
      queueHooksInstalled = true
      if (readQueue().length > 0 && navigator.onLine !== false) {
        void flushOfflineQueue(onSynced)
      }
    }

    return () => {
      queueListeners.delete(refresh)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [onSynced])

  return { pendingCount: count, syncing, online, flush: () => flushOfflineQueue(onSynced) }
}

/* ------------------ Global 4-Second Undo Delete Toasts ------------------ */

export type UndoToast = {
  id: string
  label: string
  durationMs: number
  expiresAt: number
}

type UndoEntry = UndoToast & {
  timerId: number | null
  onRestore: () => void
  onCommit: () => Promise<void>
  onCommitError?: (err: unknown) => void
}

const undoListeners = new Set<() => void>()
let undoEntries: UndoEntry[] = []
let pagehideHooked = false

function notifyUndo() {
  for (const listener of undoListeners) listener()
}

function flushEntryCommit(entry: UndoEntry) {
  if (entry.timerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(entry.timerId)
  }
  undoEntries = undoEntries.filter((item) => item.id !== entry.id)
  notifyUndo()
  void entry.onCommit().catch((err) => {
    entry.onRestore()
    entry.onCommitError?.(err)
  })
}

export function flushPendingDeletes(): void {
  if (!undoEntries.length) return
  const snapshot = [...undoEntries]
  for (const entry of snapshot) {
    if (entry.timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(entry.timerId)
    }
    undoEntries = undoEntries.filter((item) => item.id !== entry.id)
    void entry.onCommit().catch(() => undefined)
  }
  notifyUndo()
}

export function scheduleUndoableDelete({
  label,
  durationMs = 4000,
  onRestore,
  onCommit,
  onCommitError,
}: {
  label: string
  durationMs?: number
  onRestore: () => void
  onCommit: () => Promise<void>
  onCommitError?: (err: unknown) => void
}): string {
  if (typeof window !== 'undefined' && !pagehideHooked) {
    pagehideHooked = true
    window.addEventListener('pagehide', flushPendingDeletes)
  }
  const id = `undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const entry: UndoEntry = {
    id,
    label,
    durationMs,
    expiresAt: Date.now() + durationMs,
    timerId: null,
    onRestore,
    onCommit,
    onCommitError,
  }
  if (typeof window !== 'undefined') {
    entry.timerId = window.setTimeout(() => flushEntryCommit(entry), durationMs)
  }
  undoEntries = [...undoEntries.slice(-2), entry]
  haptic(15)
  notifyUndo()
  return id
}

export function undoById(id: string): void {
  const entry = undoEntries.find((item) => item.id === id)
  if (!entry) return
  if (entry.timerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(entry.timerId)
  }
  undoEntries = undoEntries.filter((item) => item.id !== id)
  haptic(25)
  notifyUndo()
  entry.onRestore()
}

export function dismissUndoById(id: string): void {
  const entry = undoEntries.find((item) => item.id === id)
  if (!entry) return
  flushEntryCommit(entry)
}

export function useUndoToasts(): UndoToast[] {
  const [items, setItems] = useState<UndoToast[]>(() =>
    undoEntries.map(({ id, label, durationMs, expiresAt }) => ({
      id,
      label,
      durationMs,
      expiresAt,
    })),
  )

  useEffect(() => {
    const sync = () => {
      setItems(
        undoEntries.map(({ id, label, durationMs, expiresAt }) => ({
          id,
          label,
          durationMs,
          expiresAt,
        })),
      )
    }
    undoListeners.add(sync)
    sync()
    return () => {
      undoListeners.delete(sync)
    }
  }, [])

  return items
}
