import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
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
  UserRound,
  CircleUser,
  X,
} from 'lucide-react'
import type { AppVersionInfo } from '../shared/appVersion'
import type { Me, ProgressEntry, Session } from '../shared/types'
import { GYM } from '../shared/config'
import { checkForAppUpdate, subscribeAppUpdate } from './appUpdate'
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
import { InstallButton } from './components/InstallButton'
import {
  signOutNow,
  startNativeAuth,
  watchAuth,
} from './supabase'
import './style.css'
import './mobile.css'
import './workout.css'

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

const HomePage = lazy(loadHome)
const LibraryPage = lazy(loadLibrary)
const ExercisePage = lazy(loadExercise)
const LeaderboardPage = lazy(loadLeaderboard)
const MePage = lazy(loadMe)
const ProfilePage = lazy(loadProfile)
const AdminPage = lazy(loadAdmin)
const DietPage = lazy(loadDiet)
const LoginPage = lazy(loadLogin)
const SignupPage = lazy(loadSignup)
const WelcomePage = lazy(loadWelcome)
const AuthCallbackPage = lazy(loadAuthCallback)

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
  { href: '/me', label: 'Workout Plan', short: 'Plan', icon: UserRound },
  { href: '/profile', label: 'Me', short: 'Me', icon: CircleUser },
]

function MobileNav({ path }: { path: string }) {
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
}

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
            style={{ width: `${pct}%` }}
            aria-hidden="true"
          />
        </div>
      )}
    </div>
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
  const [forcedUpdate, setForcedUpdate] = useState<AppVersionInfo | null>(null)
  const path = usePath()
  const [visitedTabs, setVisitedTabs] = useState<string[]>(() =>
    KEEPALIVE_TABS.has(window.location.pathname) ? [window.location.pathname] : ['/'],
  )

  useEffect(() => {
    if (!KEEPALIVE_TABS.has(path)) return
    setVisitedTabs((prev) => (prev.includes(path) ? prev : [...prev, path]))
  }, [path])

  // Single-roundtrip bootstrap (`?include=me`) + instant SWR cache hydration.
  const reload = useCallback(async () => {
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
    }
  }, [])

  useEffect(() => {
    // Warm the other tab bundles after the first screen has settled. Doing
    // this at 250 ms competed with the session call on a phone. The 1.3 MB
    // exercise catalog is left to the library page, which caches it itself.
    const timer = window.setTimeout(() => {
      void Promise.allSettled([
        loadHome(),
        loadLibrary(),
        loadLeaderboard(),
        loadDiet(),
        loadMe(),
        loadProfile(),
      ])
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [])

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

  const state: AppState = { session, me, progress, reload }
  const isAdmin = me?.role === 'admin'

  if (forcedUpdate) {
    return <ForceUpdateModal update={forcedUpdate} />
  }

  async function signOut() {
    clearCached()
    await signOutNow().catch(() => undefined)
    await reload()
    navigateHome()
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
        <Suspense fallback={<p className="wrap loading">Loading…</p>}>
          {ready ? screen : <p className="wrap loading">Loading…</p>}
        </Suspense>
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
        </div>
      </header>

      {!ready ? (
        <AppSkeleton />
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
                <Suspense fallback={<AppSkeleton />}>{tabNode}</Suspense>
              </div>
            )
          })}
          {!isKeepAlive && (
            <Suspense fallback={<AppSkeleton />}>{detailPage}</Suspense>
          )}
        </>
      )}

      <FloatingFloorBar path={path} />
      <MobileNav path={path} />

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

createRoot(document.getElementById('root')!).render(<App />)

// The installed app keeps its shell (not API data) available offline.
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
