import { createContext, useContext, useEffect, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import type { AppVersionInfo } from '../shared/appVersion'
import type { Me, ProgressEntry, Session } from '../shared/types'
import { nativeVersionHeaders, triggerForcedUpdate } from './appUpdate'
import { apiUrl } from './native'
import { authHeaders } from './supabase'

const inflightGets = new Map<string, Promise<unknown>>()

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase()
  const isDedupable = method === 'GET' && !init?.signal
  if (isDedupable) {
    const existing = inflightGets.get(url)
    if (existing) return existing as Promise<T>
  }

  const run = async (): Promise<T> => {
    const headers = new Headers(init?.headers)
    try {
      for (const [name, value] of Object.entries(await authHeaders()))
        headers.set(name, value)
    } catch {
      // Sign-in is optional; the server answers 401 when a session is required.
    }
    try {
      for (const [name, value] of Object.entries(await nativeVersionHeaders()))
        headers.set(name, value)
    } catch {
      // Non-native builds omit Android build headers.
    }
    // A phone network can leave a request open for minutes. Cap every call so the
    // screen never waits without end and always shows a clear message.
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 20_000)
    if (init?.signal) {
      if (init.signal.aborted) controller.abort()
      else init.signal.addEventListener('abort', () => controller.abort(), { once: true })
    }
    let response: Response
    try {
      response = await fetch(apiUrl(url), {
        ...init,
        headers,
        signal: controller.signal,
      })
    } catch (error) {
      if (controller.signal.aborted)
        throw new Error('The server took too long to answer. Check your connection and try again.')
      throw error
    } finally {
      window.clearTimeout(timer)
    }
    const body = (await response.json().catch(() => {
      throw new Error('Could not reach the server. Please try again.')
    })) as T & Partial<AppVersionInfo> & { error?: string; code?: string }
    if (response.status === 426 || body.code === 'UPDATE_REQUIRED') {
      if (body.downloadUrl && body.latestVersion && typeof body.minBuild === 'number') {
        triggerForcedUpdate({
          platform: 'android',
          minBuild: body.minBuild,
          latestBuild: body.latestBuild ?? body.minBuild,
          latestVersion: body.latestVersion,
          downloadUrl: body.downloadUrl,
          forceUpdate: true,
          updateRequired: true,
        })
      }
    }
    if (!response.ok)
      throw new Error(body.error || 'The request failed. Please try again.')
    return body
  }

  if (!isDedupable) return run()
  const task = run()
  inflightGets.set(url, task)
  const cleanup = () => {
    if (inflightGets.get(url) === task) inflightGets.delete(url)
  }
  task.then(cleanup, cleanup)
  return task
}

export function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  return api<T>(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

export type AppState = {
  session: Session | null
  me: Me | null
  progress: ProgressEntry[]
  reload: () => Promise<void>
  patchMe?: (updater: (prev: Me | null) => Me | null) => void
}

export const AppContext = createContext<AppState>({
  session: null,
  me: null,
  progress: [],
  reload: async () => {},
})

export const useApp = () => useContext(AppContext)

const CACHE_PREFIX = 'ih:v1:'
const memoryCache = new Map<string, { value: unknown; savedAt: number }>()
const KEEPALIVE_PATHS = new Set([
  '/',
  '/library',
  '/leaderboard',
  '/diet',
  '/me',
  '/profile',
])
const scrollMemory = new Map<string, number>()

// Clear any legacy persistent profile/role caches on startup so user data and
// roles never remain in localStorage or sessionStorage.
try {
  if (typeof window !== 'undefined') {
    for (const store of [window.localStorage, window.sessionStorage]) {
      for (let i = store.length - 1; i >= 0; i -= 1) {
        const k = store.key(i)
        if (k && k.startsWith(CACHE_PREFIX)) store.removeItem(k)
      }
    }
  }
} catch {
  // Ignore storage restrictions.
}

/** Reads cached JSON synchronously from private in-memory session cache (0ms SPA navigation, zero localStorage PII). */
export function readCached<T>(key: string, maxAgeMs = 24 * 60 * 60 * 1000): T | null {
  const mem = memoryCache.get(key)
  if (mem && Date.now() - mem.savedAt <= maxAgeMs) return mem.value as T
  return null
}

export function writeCached<T>(key: string, value: T): void {
  memoryCache.set(key, { value, savedAt: Date.now() })
}

export function invalidateCached(prefix: string): void {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) memoryCache.delete(key)
  }
}

export function clearCached(): void {
  memoryCache.clear()
  scrollMemory.clear()
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const k = window.localStorage.key(i)
      if (k && (k.startsWith(CACHE_PREFIX) || k === 'ih:offline-queue-v1')) {
        window.localStorage.removeItem(k)
      }
    }
    window.sessionStorage.removeItem('ih:rest-timer-v1')
  } catch {
    // Ignore storage cleanup errors.
  }
}

export function navigate(to: string) {
  const from = window.location.pathname
  if (to === from) return
  if (KEEPALIVE_PATHS.has(from)) {
    scrollMemory.set(from, window.scrollY)
  }
  const commit = () => {
    window.history.pushState(null, '', to)
    window.dispatchEvent(new PopStateEvent('popstate'))
    if (KEEPALIVE_PATHS.has(to)) {
      const saved = scrollMemory.get(to) ?? 0
      window.requestAnimationFrame(() =>
        window.scrollTo({ top: saved, behavior: 'instant' as ScrollBehavior }),
      )
    } else {
      window.scrollTo({ top: 0 })
    }
  }
  // A move between two tabs that are both kept alive is a cheap swap of
  // already-built pages. A cross-fade snapshots the whole (long) document,
  // which is what made a phone pause for a moment on every tab tap, so the
  // swap is instant. Other pages still get the fade.
  const bothTabs = KEEPALIVE_PATHS.has(from) && KEEPALIVE_PATHS.has(to)
  const isTouchDevice =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  const reduceMotion =
    bothTabs ||
    isTouchDevice ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const transition = (
    document as Document & {
      startViewTransition?: (update: () => Promise<void> | void) => unknown
    }
  ).startViewTransition
  if (transition && !reduceMotion && document.visibilityState !== 'hidden') {
    try {
      const result = transition.call(document, () => {
        commit()
        return new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      }) as { finished?: Promise<void> } | undefined
      // A skipped or failed transition must never freeze the old frame.
      result?.finished?.catch(() => undefined)
      return
    } catch {
      // Fall through to the plain swap.
    }
  }
  commit()
}

export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const update = () => setPath(window.location.pathname)
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  return path
}

export function Link({
  href,
  className,
  onPrefetch,
  children,
}: {
  href: string
  className?: string
  onPrefetch?: () => void
  children: ReactNode
}) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    navigate(href)
  }
  return (
    <a
      href={href}
      className={className}
      onClick={onClick}
      onMouseEnter={onPrefetch}
      onPointerDown={onPrefetch}
      onTouchStart={onPrefetch}
    >
      {children}
    </a>
  )
}

export function timeAgo(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.round(hours / 24)} d ago`
}

export function elapsed(at: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60000))
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}
