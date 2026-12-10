import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Apple,
  ArrowUpRight,
  Dumbbell,
  Home,
  LogIn,
  LogOut,
  Mail,
  Phone,
  Trophy,
  UserRound,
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
  '/admin': loadAdmin,
  '/login': loadLogin,
}

function preloadRoute(href: string) {
  const loader = PRELOADERS[href]
  if (loader) void loader().catch(() => undefined)
}

const NAV = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/library', label: 'Exercise Library', icon: Dumbbell },
  { href: '/leaderboard', label: 'Ranking', icon: Trophy },
  { href: '/diet', label: 'My Diet', icon: Apple },
  { href: '/me', label: 'Workout Plan', icon: UserRound },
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
            <span>{item.label}</span>
          </Link>
        )
      })}
    </nav>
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
    const timer = window.setTimeout(() => {
      void Promise.allSettled([
        loadHome(),
        loadLibrary(),
        loadLeaderboard(),
        loadDiet(),
        loadMe(),
        fetch('/exercises.json').catch(() => undefined),
      ])
    }, 250)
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

  // A visitor who is not signed in starts on the account choice, not the floor.
  // These screens are standalone: they bring their own brand panel, no nav.
  const firstVisit = ready && !session?.user
  const accountScreen =
    path === '/login' ||
    path === '/signup' ||
    path === '/auth/callback' ||
    (path === '/' && firstVisit)

  if (accountScreen) {
    let screen = <AuthCallbackPage />
    if (path === '/login') screen = <LoginPage />
    else if (path === '/signup') screen = <SignupPage />
    else if (path === '/') screen = <WelcomePage />

    return (
      <AppContext.Provider value={state}>
        <Suspense fallback={<p className="wrap loading">Loading…</p>}>
          {ready ? screen : <p className="wrap loading">Loading…</p>}
        </Suspense>
      </AppContext.Provider>
    )
  }

  let page = <NotFoundPage path={path} />
  if (path === '/') page = <HomePage />
  else if (path === '/library') page = <LibraryPage />
  else if (path.startsWith('/library/'))
    page = <ExercisePage id={decodeURIComponent(path.slice('/library/'.length))} />
  else if (path === '/leaderboard') page = <LeaderboardPage />
  else if (path === '/diet') page = <DietPage />
  else if (path === '/me') page = <MePage />
  else if (path === '/admin')
    page = isAdmin ? <AdminPage /> : <MePage />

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

      <Suspense fallback={<p className="wrap loading">Loading…</p>}>
        {!ready ? <p className="wrap loading">Loading…</p> : page}
      </Suspense>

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
