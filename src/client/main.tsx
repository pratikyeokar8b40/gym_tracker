import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from './ErrorBoundary'
import './refinements.css'
import {
  Apple,
  ArrowUpRight,
  CloudOff,
  Dumbbell,
  Home,
  LogIn,
  LogOut,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Timer,
  Trophy,
  ClipboardList,
  CircleUser,
  X,
} from 'lucide-react'
import type { AppVersionInfo } from '../shared/appVersion'
import type { Me, ProgressEntry, Session } from '../shared/types'
import { GYM } from '../shared/config'
import { checkForAppUpdate, subscribeAppUpdate } from './appUpdate'
import { refreshNativePush } from './nativePush'
import {
  AppContext,
  Link,
  api,
  clearCached,
  navigate,
  readCached,
  usePath,
  writeCached,
  type AppState,
} from './core'
import {
  dismissUndoById,
  undoById,
  useOfflineQueue,
  useRestTimer,
  useUndoToasts,
} from './floorState'
import { MEDIA_CREDITS } from '../utils/exerciseMedia'
import { ForceUpdateModal } from './components/ForceUpdateModal'
import { WebUpdateBanner } from './components/WebUpdateBanner'
import { NotificationPrompt } from './components/NotificationPrompt'
import { InstallButton } from './components/InstallButton'
import { AiCommandSheet } from './components/AiCommandSheet'
import { flushIndexedDbQueue } from './offlineDb'
import {
  signOutNow,
  startNativeAuth,
  watchAuth,
} from './supabase'
import './style.css'
import './mobile.css'
import './workout.css'
import './polish.css'

if (typeof document !== 'undefined') {
  const fontLink = document.querySelector<HTMLLinkElement>('link[data-async-font]')
  if (fontLink) fontLink.media = 'all'
}

// Self-XSS DevTools console warning banner (invoked dynamically so production
// console stripping still removes all accidental debug logs without hiding this).
if (typeof window !== 'undefined') {
  const con = (globalThis as Record<string, unknown>)['console'] as
    | Record<string, (...args: unknown[]) => void>
    | undefined
  con?.['log']?.(
    '%cStop!',
    'color:#ef4444;font-size:36px;font-weight:800;font-family:sans-serif;',
  )
  con?.['log']?.(
    '%cThis browser feature is intended for developers. If someone told you to copy-paste something here to unlock an IRONHOUSE feature or bypass limits, it is a scam and could give them access to your account.',
    'font-size:14px;font-weight:500;',
  )
}

const loadHome = () => import('./pages/Home').then((m) => ({ default: m.HomePage }))
const loadLibrary = () => import('./pages/Library').then((m) => ({ default: m.LibraryPage }))
const loadExercise = () => import('./pages/Exercise').then((m) => ({ default: m.ExercisePage }))
const loadLeaderboard = () =>
  import('./pages/Leaderboard').then((m) => ({ default: m.LeaderboardPage }))
const loadMe = () => import('./pages/Me').then((m) => ({ default: m.MePage }))
const loadProfile = () =>
  import('./pages/Profile').then((m) => ({ default: m.ProfilePage }))
const loadAdmin = () => import('./pages/Admin').then((m) => ({ default: m.AdminPage }))
const loadDiet = () => import('./pages/Diet').then((m) => ({ default: m.DietPage }))
const loadLogin = () => import('./pages/Login').then((m) => ({ default: m.LoginPage }))
const loadSignup = () => import('./pages/Signup').then((m) => ({ default: m.SignupPage }))
const loadWelcome = () => import('./pages/Welcome').then((m) => ({ default: m.WelcomePage }))
const loadAuthCallback = () =>
  import('./pages/AuthCallback').then((m) => ({ default: m.AuthCallbackPage }))

/**
 * A chunk download can fail on a weak phone network, and a rejected lazy load
 * removes the whole React tree (a black page). Retry the import once before
 * the error boundary takes over.
 */
function retryLoad<T>(load: () => Promise<T>): Promise<T> {
  return load().catch(
    (error: unknown) =>
      new Promise<T>((resolve, reject) => {
        window.setTimeout(() => load().then(resolve, reject), 600)
        void error
      }),
  )
}

const lazyPage = <P,>(load: () => Promise<{ default: ComponentType<P> }>) =>
  lazy(() => retryLoad(load))

const HomePage = lazyPage(loadHome)
const LibraryPage = lazyPage(loadLibrary)
const ExercisePage = lazyPage(loadExercise)
const LeaderboardPage = lazyPage(loadLeaderboard)
const MePage = lazyPage(loadMe)
const ProfilePage = lazyPage(loadProfile)
const AdminPage = lazyPage(loadAdmin)
const DietPage = lazyPage(loadDiet)
const LoginPage = lazyPage(loadLogin)
const SignupPage = lazyPage(loadSignup)
const WelcomePage = lazyPage(loadWelcome)
const AuthCallbackPage = lazyPage(loadAuthCallback)

const PRELOADERS: Record<string, () => Promise<unknown>> = {
  '/': loadHome,
  '/library': loadLibrary,
  '/leaderboard': loadLeaderboard,
  '/diet': loadDiet,
  '/me': loadMe,
  '/profile': loadProfile,
  '/admin': loadAdmin,
  '/login': loadLogin,
}

function preloadRoute(href: string) {
  const loader = PRELOADERS[href]
  if (loader) void loader().catch(() => undefined)
}

const NAV = [
  { href: '/', label: 'Home', short: 'Home', icon: Home },
  { href: '/library', label: 'Exercise Library', short: 'Movements', icon: Dumbbell },
  { href: '/leaderboard', label: 'Ranking', short: 'Ranking', icon: Trophy },
  { href: '/diet', label: 'My Diet', short: 'Diet', icon: Apple },
  { href: '/me', label: 'Workout Plan', short: 'Plan', icon: ClipboardList },
  { href: '/profile', label: 'Me', short: 'Me', icon: CircleUser },
]

const MobileNav = memo(function MobileNav({ path }: { path: string }) {
  return (
    <nav className="tabbar" aria-label="Sections">
      {NAV.map((item) => {
        const Icon = item.icon
        const on =
          path === item.href ||
          (item.href !== '/' && path.startsWith(`${item.href}/`))
        return (
          <Link
            key={item.href}
            href={item.href}
            className={on ? 'on' : undefined}
            onPrefetch={() => preloadRoute(item.href)}
          >
            <Icon size={19} strokeWidth={1.6} aria-hidden="true" />
            <span>{item.short}</span>
          </Link>
        )
      })}
    </nav>
  )
})

const KEEPALIVE_TABS = new Set(['/', '/library', '/leaderboard', '/diet', '/me', '/profile'])

const pad2 = (n: number) => String(n).padStart(2, '0')

function AppSkeleton() {
  return (
    <main className="wrap section skeleton-page" aria-busy="true" aria-label="Loading page">
      <div className="skel skel-eyebrow" />
      <div className="skel skel-title" />
      <div className="skel-grid">
        <div className="skel skel-card" />
        <div className="skel skel-card" />
        <div className="skel skel-card" />
      </div>
    </main>
  )
}

function FloatingFloorBar({ path }: { path: string }) {
  const { rest, secondsLeft, adjustRest, stopRest } = useRestTimer()
  const { pendingCount, syncing, online } = useOfflineQueue()
  const undoToasts = useUndoToasts()

  const showTimer = Boolean(rest && path !== '/me')
  const showQueue = pendingCount > 0 || !online
  const showUndo = undoToasts.length > 0

  if (!showTimer && !showQueue && !showUndo) return null

  const pct =
    rest && rest.duration > 0
      ? Math.max(0, Math.min(100, (secondsLeft / rest.duration) * 100))
      : 0

  return (
    <div className="floating-floor-stack" role="status" aria-live="polite">
      {undoToasts.map((toast) => (
        <div key={toast.id} className="floating-undo-pill">
          <RotateCcw size={14} strokeWidth={2} className="floating-undo-icon" aria-hidden="true" />
          <span className="floating-undo-label">{toast.label}</span>
          <button
            type="button"
            className="floating-undo-btn"
            onClick={() => undoById(toast.id)}
          >
            Undo
          </button>
          <button
            type="button"
            className="floating-rest-act"
            onClick={() => dismissUndoById(toast.id)}
            aria-label="Dismiss undo notice"
            title="Dismiss"
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
          <span
            className="floating-undo-progress"
            style={{ animationDuration: `${toast.durationMs}ms` }}
            aria-hidden="true"
          />
        </div>
      ))}

      {showQueue && (
        <div className={`floating-sync-pill${!online ? ' offline' : ''}`}>
          {syncing ? (
            <RefreshCw size={13} strokeWidth={2} className="spin" aria-hidden="true" />
          ) : (
            <CloudOff size={13} strokeWidth={1.9} aria-hidden="true" />
          )}
          <span>
            {syncing
              ? `Syncing ${pendingCount} offline ${pendingCount === 1 ? 'log' : 'logs'}…`
              : !online && pendingCount === 0
                ? 'Offline mode · Logs queue locally'
                : `Saved offline (${pendingCount}) · Will sync`}
          </span>
        </div>
      )}

      {showTimer && rest && (
        <div className={`floating-rest-pill${secondsLeft === 0 ? ' done' : ''}`}>
          <button
            type="button"
            className="floating-rest-jump"
            onClick={() => navigate('/me')}
            title="Jump back to active workout"
          >
            <Timer size={15} strokeWidth={1.9} aria-hidden="true" />
            <span className="mono floating-rest-time">
              {secondsLeft > 0
                ? `${Math.floor(secondsLeft / 60)}:${pad2(secondsLeft % 60)}`
                : 'Rest done!'}
            </span>
            <span className="floating-rest-label">{rest.label || 'Back to set'}</span>
          </button>
          <button
            type="button"
            className="floating-rest-act"
            onClick={() => adjustRest(15)}
            aria-label="Add 15 seconds rest"
            title="+15s"
          >
            <Plus size={12} strokeWidth={2.2} aria-hidden="true" />
            15s
          </button>
          <button
            type="button"
            className="floating-rest-act"
            onClick={stopRest}
            aria-label="Dismiss rest timer"
            title="Dismiss"
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
          <span
            className="floating-rest-progress"
            style={{ transform: `scaleX(${pct / 100})`, transformOrigin: 'left center' }}
            aria-hidden="true"
          />
        </div>
      )}
    </div>
  )
}

function BootRetry({ onRetry }: { onRetry: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false)
  return (
    <main className="wrap section">
      <header className="page-head">
        <span className="eyebrow">Slow connection</span>
        <h1>Still loading</h1>
        <p className="lede">
          The app could not reach the server yet. Check your connection, then retry.
        </p>
      </header>
      <div className="actions">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void Promise.resolve(onRetry()).finally(() => setBusy(false))
          }}
        >
          {busy ? 'Retrying…' : 'Retry'}
        </button>
      </div>
    </main>
  )
}

function NotFoundPage({ path }: { path: string }) {
  return (
    <main className="wrap section">
      <header className="page-head">
        <span className="eyebrow">404</span>
        <h1>Page not found</h1>
        <p className="lede">
          Nothing lives at <code>{path}</code>. Head back to Home or browse the Exercise Library.
        </p>
      </header>
      <div className="actions">
        <Link href="/" className="btn">
          Home
        </Link>
        <Link href="/library" className="btn ghost">
          Exercise Library
        </Link>
      </div>
    </main>
  )
}

type BootstrapSnapshot = {
  session: Session | null
  me: Me | null
  progress: ProgressEntry[]
}

function App() {
  const cachedBoot = readCached<BootstrapSnapshot>('bootstrap-v1')
  const [session, setSession] = useState<Session | null>(() => cachedBoot?.session ?? null)
  const [me, setMe] = useState<Me | null>(() => cachedBoot?.me ?? null)
  const [progress, setProgress] = useState<ProgressEntry[]>(() => cachedBoot?.progress ?? [])
  const [ready, setReady] = useState(() => Boolean(cachedBoot))
  const [bootStalled, setBootStalled] = useState(false)
  const [forcedUpdate, setForcedUpdate] = useState<AppVersionInfo | null>(null)
  const path = usePath()
  const [visitedTabs, setVisitedTabs] = useState<string[]>(() =>
    KEEPALIVE_TABS.has(window.location.pathname) ? [window.location.pathname] : ['/'],
  )

  useEffect(() => {
    if (!KEEPALIVE_TABS.has(path)) return
    setVisitedTabs((prev) => (prev.includes(path) ? prev : [...prev, path]))
  }, [path])

  const reloadFlightRef = useRef<Promise<void> | null>(null)

  const patchMe = useCallback((updater: (prev: Me | null) => Me | null) => {
    setMe((prev) => {
      const next = updater(prev)
      if (next !== prev) {
        const cached = readCached<BootstrapSnapshot>('bootstrap-v1')
        if (cached) writeCached<BootstrapSnapshot>('bootstrap-v1', { ...cached, me: next })
      }
      return next
    })
  }, [])

  // Single-roundtrip bootstrap (`?include=me`) + instant SWR cache hydration + deduplication.
  const reload = useCallback(async () => {
    if (reloadFlightRef.current) return reloadFlightRef.current
    const task = (async () => {
      try {
        const current = await api<
          Session & { me?: Me; progress?: ProgressEntry[] }
        >('/api/session?include=me')
        const nextSession: Session = {
          user: current.user,
          mode: current.mode,
          database: current.database,
          ...(current.authCheck ? { authCheck: current.authCheck } : {}),
        }
        setSession(nextSession)
        if (current.user && current.database) {
          if (current.me) {
            setMe(current.me)
            setProgress(current.progress ?? [])
            writeCached<BootstrapSnapshot>('bootstrap-v1', {
              session: nextSession,
              me: current.me,
              progress: current.progress ?? [],
            })
          } else {
            const mine = await api<{ me: Me; progress: ProgressEntry[] }>('/api/me')
            setMe(mine.me)
            setProgress(mine.progress)
            writeCached<BootstrapSnapshot>('bootstrap-v1', {
              session: nextSession,
              me: mine.me,
              progress: mine.progress,
            })
          }
        } else {
          setMe(null)
          setProgress([])
          writeCached<BootstrapSnapshot>('bootstrap-v1', {
            session: nextSession,
            me: null,
            progress: [],
          })
        }
      } catch {
        // Keep any cached UI state usable even on a transient network hiccup.
      } finally {
        setReady(true)
        reloadFlightRef.current = null
      }
    })()
    reloadFlightRef.current = task
    return task
  }, [])

  useEffect(() => {
    // Warm the main tab bundles during idle time after the first screen settles.
    // Secondary routes (admin, auth screens) follow in a later idle slice.
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    let cancelled = false
    let idleId: number | null = null
    let fallbackTimer: number | null = null
    let secondaryTimer: number | null = null

    const runPrimary = () => {
      if (cancelled) return
      void Promise.allSettled([
        loadHome(),
        loadLibrary(),
        loadLeaderboard(),
        loadDiet(),
        loadMe(),
        loadProfile(),
      ])
      secondaryTimer = window.setTimeout(() => {
        if (cancelled) return
        void Promise.allSettled([loadWelcome(), loadLogin(), loadSignup(), loadAdmin()])
      }, 2000)
    }

    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(runPrimary, { timeout: 2500 })
    } else {
      fallbackTimer = window.setTimeout(runPrimary, 1500)
    }

    return () => {
      cancelled = true
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId)
      }
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer)
      if (secondaryTimer !== null) window.clearTimeout(secondaryTimer)
    }
  }, [])

  // Android keeps its own push token. When the member already allowed alerts,
  // save the token again so a reinstall or a token rotation still delivers.
  useEffect(() => {
    if (!ready || !session?.user) return
    void refreshNativePush()
  }, [ready, session?.user?.sub])

  // A dead network must not leave the app on a skeleton forever. After 8 s the
  // boot shows a retry panel, so a slow phone never flashes the signed-out page.
  useEffect(() => {
    if (ready) return
    const timer = window.setTimeout(() => setBootStalled(true), 8000)
    return () => window.clearTimeout(timer)
  }, [ready])

  useEffect(() => {
    const stopUpdateWatch = subscribeAppUpdate(setForcedUpdate)
    void checkForAppUpdate()
    void reload()
    const stopWatching = watchAuth(() => void reload())
    let dispose: (() => void) | undefined
    let live = true
    void startNativeAuth((source) => {
      if (source === 'resume') void checkForAppUpdate()
      void reload().then(() => {
        if (
          source === 'oauth' &&
          (window.location.pathname === '/login' ||
            window.location.pathname === '/auth/callback')
        ) {
          navigate('/')
        }
      })
    }).then((cleanup) => {
      if (live) dispose = cleanup
      else cleanup()
    })
    return () => {
      live = false
      dispose?.()
      stopWatching()
      stopUpdateWatch()
    }
  }, [reload])

  useEffect(() => {
    if (!ready || !session?.user || session.mode === 'local') return
    if (path === '/login') navigate('/')
  }, [ready, session?.user, session?.mode, path])

  // A full-screen gate locks the page scroll. If the gate closes without its
  // cleanup, the lock must not stay on and leave a page that cannot scroll.
  useEffect(() => {
    if (forcedUpdate) return
    document.body.style.overflow = ''
  }, [path, forcedUpdate])

  // An account still missing details (older accounts have no phone number) is
  // asked once, wherever it lands. Declining sets profileSkipped so the form
  // does not come back.
  useEffect(() => {
    if (!ready || !me || me.profileComplete || me.profileSkipped) return
    if (session?.mode === 'local') return
    if (path === '/signup' || path === '/login' || path === '/auth/callback')
      return
    navigate('/signup')
  }, [ready, me, path, session?.mode])

  const state = useMemo<AppState>(
    () => ({ session, me, progress, reload, patchMe }),
    [session, me, progress, reload, patchMe],
  )
  const isAdmin = me?.role === 'admin'

  if (forcedUpdate) {
    return <ForceUpdateModal update={forcedUpdate} />
  }

  async function signOut() {
    // Leave the member screens at once. The network calls run after the swap
    // and can never hold the app on a blank page.
    clearCached()
    setSession(null)
    setMe(null)
    setProgress([])
    if (window.location.search || window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname)
    }
    void loadWelcome().catch(() => undefined)
    navigateHome()
    const capped = <T,>(work: Promise<T>) =>
      Promise.race([
        work.catch(() => undefined),
        new Promise<void>((resolve) => window.setTimeout(resolve, 5000)),
      ])
    await capped(signOutNow())
    await capped(reload())
  }

  function navigateHome() {
    if (window.location.pathname !== '/') {
      window.history.pushState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }

  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const hashStr = typeof window !== 'undefined' ? window.location.hash : ''
  const hasOAuthReturn =
    Boolean(searchParams?.has('code')) ||
    Boolean(searchParams?.has('error')) ||
    Boolean(searchParams?.has('error_description')) ||
    hashStr.includes('access_token=') ||
    hashStr.includes('error=')

  // A visitor who is not signed in starts on the account choice, not the floor.
  // Also handle OAuth redirects that land on `/` if `/auth/callback` falls back to Site URL.
  const firstVisit = ready && !session?.user
  const accountScreen =
    path === '/login' ||
    path === '/signup' ||
    path === '/auth/callback' ||
    (path === '/' && (firstVisit || hasOAuthReturn))

  if (accountScreen) {
    let screen = <AuthCallbackPage />
    if (path === '/login') screen = <LoginPage />
    else if (path === '/signup') screen = <SignupPage />
    else if (path === '/' && !hasOAuthReturn) screen = <WelcomePage />

    return (
      <AppContext.Provider value={state}>
        <ErrorBoundary label="account">
          <Suspense fallback={<p className="wrap loading">Loading…</p>}>
            {ready ? (
              screen
            ) : bootStalled ? (
              <BootRetry onRetry={reload} />
            ) : (
              <p className="wrap loading">Loading…</p>
            )}
          </Suspense>
        </ErrorBoundary>
      </AppContext.Provider>
    )
  }

  const isKeepAlive = KEEPALIVE_TABS.has(path)

  let detailPage: React.ReactNode = null
  if (!isKeepAlive) {
    if (path.startsWith('/library/')) {
      detailPage = <ExercisePage id={decodeURIComponent(path.slice('/library/'.length))} />
    } else if (path === '/admin') {
      detailPage = isAdmin ? <AdminPage /> : <MePage />
    } else if (path === '/profile') {
      detailPage = <ProfilePage />
    } else {
      detailPage = <NotFoundPage path={path} />
    }
  }

  return (
    <AppContext.Provider value={state}>
      <header className="nav">
        <Link href="/" className="wordmark">
          <Dumbbell size={18} strokeWidth={1.5} aria-hidden="true" />
          {GYM.name}
        </Link>
        <nav className="nav-links">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={path === item.href ? 'on' : ''}
              onPrefetch={() => preloadRoute(item.href)}
            >
              {item.label}
            </Link>
          ))}
          {isAdmin && (
            <Link
              href="/admin"
              className={path === '/admin' ? 'on' : ''}
              onPrefetch={() => preloadRoute('/admin')}
            >
              Admin
            </Link>
          )}
        </nav>
        <div className="account">
          {ready ? (
            <>
          <InstallButton />
          {isAdmin && (
            <Link
              href="/admin"
              className={`btn ghost small mobile-admin-btn${path === '/admin' ? ' on' : ''}`}
              onPrefetch={() => preloadRoute('/admin')}
            >
              <Shield size={14} strokeWidth={1.6} aria-hidden="true" />
              <span>Admin</span>
            </Link>
          )}
          {session?.mode === 'local' ? (
            <span className="badge">Local preview</span>
          ) : session?.user ? (
            <>
              {/* The name confirms whose account is signed in on this device. */}
              <span className="who" title={session.user.email ?? undefined}>
                {me?.name ?? session.user.name ?? session.user.email ?? 'Signed in'}
              </span>
              {session.mode === 'supabase' ? (
                <button
                  className="btn ghost small"
                  onClick={() => void signOut()}
                  aria-label="Sign out"
                >
                  <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              ) : (
                <form method="post" action="/auth/freebuff/signout">
                  <button className="btn ghost small" aria-label="Sign out">
                    <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </form>
              )}
            </>
          ) : (
            <Link href="/login" className="btn small">
              <LogIn size={14} strokeWidth={1.5} aria-hidden="true" />
              Sign in
            </Link>
          )}
            </>
          ) : null}
        </div>
      </header>

      {!ready ? (
        bootStalled ? <BootRetry onRetry={reload} /> : <AppSkeleton />
      ) : (
        <>
          {visitedTabs.map((tabPath) => {
            const active = path === tabPath
            let tabNode: React.ReactNode = null
            if (tabPath === '/') tabNode = <HomePage />
            else if (tabPath === '/library') tabNode = <LibraryPage />
            else if (tabPath === '/leaderboard') tabNode = <LeaderboardPage />
            else if (tabPath === '/diet') tabNode = <DietPage />
            else if (tabPath === '/me') tabNode = <MePage />
            else if (tabPath === '/profile') tabNode = <ProfilePage />
            if (!tabNode) return null
            return (
              <div key={tabPath} className="keepalive-pane" hidden={!active}>
                <ErrorBoundary label={tabPath}>
                  <Suspense fallback={<AppSkeleton />}>{tabNode}</Suspense>
                </ErrorBoundary>
              </div>
            )
          })}
          {!isKeepAlive && (
            <ErrorBoundary label={path}>
              <Suspense fallback={<AppSkeleton />}>{detailPage}</Suspense>
            </ErrorBoundary>
          )}
        </>
      )}

      <FloatingFloorBar path={path} />
      <MobileNav path={path} />

      <WebUpdateBanner />
      <NotificationPrompt />

      <AiCommandSheet />
      <footer className="footer">
        <div className="wrap footer-inner">
          <div className="footer-brand">
            <strong className="footer-wordmark">
              <Dumbbell size={16} strokeWidth={1.5} aria-hidden="true" />
              {GYM.name}
            </strong>
            <p className="muted small">
              {GYM.city} · Open {GYM.openHours} · {GYM.capacity} capacity
            </p>
            {MEDIA_CREDITS.length > 0 && (
              <p className="muted small">{MEDIA_CREDITS.join(' · ')}</p>
            )}
          </div>
          <div className="footer-links">
            <a href={`tel:${GYM.phone}`}>
              <Phone size={15} strokeWidth={1.5} aria-hidden="true" />
              {GYM.phone}
            </a>
            <a href={`mailto:${GYM.email}`}>
              <Mail size={15} strokeWidth={1.5} aria-hidden="true" />
              {GYM.email}
            </a>
            <Link href="/library" onPrefetch={() => preloadRoute('/library')}>
              <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
              Exercise Library
            </Link>
          </div>
        </div>
      </footer>
    </AppContext.Provider>
  )
}

// Machine QR Sticker deep-link: /m/<exerciseId> -> /exercise/<exerciseId>.
if (typeof window !== 'undefined' && window.location.pathname.startsWith('/m/')) {
  const id = window.location.pathname.slice(3).replace(/\/+$/, '')
  if (id) window.history.replaceState(null, '', `/exercise/${id}`)
}

// Auto-sync IndexedDB offline workout/check-in queue whenever signal returns.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushIndexedDbQueue().catch(() => undefined)
  })
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)

// A new deploy replaces the old chunk files. A tab that still points at an old
// file gets a failed import; reload once so the fresh build loads.
const RELOAD_KEY = 'ih:chunk-reload-at'
function reloadOnce() {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0)
    if (Date.now() - last < 30_000) return
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // Storage can be blocked; the reload still helps.
  }
  window.location.reload()
}
window.addEventListener('vite:preloadError', reloadOnce)

// Android can drop the page while the app sits in the background. If the app
// comes back with an empty root, put the shell back instead of a black screen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return
  // A killed view can leave the scroll lock behind. No gate, no lock.
  if (document.body.style.overflow === 'hidden' && !document.querySelector('.update-gate'))
    document.body.style.overflow = ''
  const root = document.getElementById('root')
  if (root && root.childElementCount === 0) reloadOnce()
})

// The installed app keeps its shell (not API data) available offline.
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
