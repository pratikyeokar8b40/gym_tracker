import { useCallback, useEffect, useState } from 'react'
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
import { AppContext, Link, api, navigate, usePath, type AppState } from './core'
import { HomePage } from './pages/Home'
import { LibraryPage } from './pages/Library'
import { ExercisePage } from './pages/Exercise'
import { LeaderboardPage } from './pages/Leaderboard'
import { MePage } from './pages/Me'
import { AdminPage } from './pages/Admin'
import { DietPage } from './pages/Diet'
import { LoginPage } from './pages/Login'
import { SignupPage } from './pages/Signup'
import { WelcomePage } from './pages/Welcome'
import { AuthCallbackPage } from './pages/AuthCallback'
import { ForceUpdateModal } from './components/ForceUpdateModal'
import { InstallButton } from './components/InstallButton'
import {
  forceRefreshSession,
  signOutNow,
  startNativeAuth,
  watchAuth,
} from './supabase'
import './style.css'
import './mobile.css'
import './workout.css'

const NAV = [
  { href: '/', label: 'Floor', icon: Home },
  { href: '/library', label: 'Movements', icon: Dumbbell },
  { href: '/leaderboard', label: 'Roster', icon: Trophy },
  { href: '/diet', label: 'Nutrition', icon: Apple },
  { href: '/me', label: 'My log', icon: UserRound },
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
          Nothing lives at <code>{path}</code>. Head back to the floor or browse the movement library.
        </p>
      </header>
      <div className="actions">
        <Link href="/" className="btn">
          Floor status
        </Link>
        <Link href="/library" className="btn ghost">
          Movement library
        </Link>
      </div>
    </main>
  )
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [progress, setProgress] = useState<ProgressEntry[]>([])
  const [ready, setReady] = useState(false)
  const [forcedUpdate, setForcedUpdate] = useState<AppVersionInfo | null>(null)
  const path = usePath()

  // Stable identity: the account screens run effects that must not restart
  // every time this shell reloads the session.
  const reload = useCallback(async () => {
    try {
      let current = await api<Session>('/api/session')
      if (!current.user && current.mode === 'supabase') {
        const refreshed = await forceRefreshSession()
        if (refreshed) {
          current = await api<Session>('/api/session')
        }
      }
      setSession(current)
      if (current.user && current.database) {
        const mine = await api<{ me: Me; progress: ProgressEntry[] }>('/api/me')
        setMe(mine.me)
        setProgress(mine.progress)
      } else {
        setMe(null)
        setProgress([])
      }
    } catch {
      // The page renders its own empty states; a failed session is not fatal.
    } finally {
      setReady(true)
    }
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
        {ready ? screen : <p className="wrap loading">Loading the floor…</p>}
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
            >
              {item.label}
            </Link>
          ))}
          {isAdmin && (
            <Link href="/admin" className={path === '/admin' ? 'on' : ''}>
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

      {!ready ? <p className="wrap loading">Loading the floor…</p> : page}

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
            <Link href="/library">
              <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
              Movement library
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
