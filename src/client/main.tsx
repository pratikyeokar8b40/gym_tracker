import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Me, ProgressEntry, Session } from '../shared/types'
import { GYM, THEMES, type Theme } from '../shared/config'
import {
  AppContext,
  Link,
  api,
  usePath,
  useTheme,
  type AppState,
} from './core'
import { HomePage } from './pages/Home'
import { LibraryPage } from './pages/Library'
import { ExercisePage } from './pages/Exercise'
import { LeaderboardPage } from './pages/Leaderboard'
import { MePage } from './pages/Me'
import { AdminPage } from './pages/Admin'
import { DietPage } from './pages/Diet'
import './style.css'

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/library', label: 'Exercises' },
  { href: '/leaderboard', label: 'Board' },
  { href: '/diet', label: 'Diet' },
  { href: '/me', label: 'My gym' },
]

function ThemeSwitch({
  theme,
  setTheme,
}: {
  theme: Theme
  setTheme: (theme: Theme) => void
}) {
  return (
    <div className="theme-switch" role="group" aria-label="Theme">
      {THEMES.map((name) => (
        <button
          key={name}
          type="button"
          className={name === theme ? 'swatch on' : 'swatch'}
          data-swatch={name}
          aria-pressed={name === theme}
          onClick={() => setTheme(name)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

function App() {
  const [theme, setTheme] = useTheme()
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [progress, setProgress] = useState<ProgressEntry[]>([])
  const [ready, setReady] = useState(false)
  const path = usePath()

  async function reload() {
    try {
      const current = await api<Session>('/api/session')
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
  }

  useEffect(() => {
    void reload()
  }, [])

  const state: AppState = { session, me, progress, reload }
  const isAdmin = me?.role === 'admin'

  let page = <HomePage />
  if (path === '/library') page = <LibraryPage />
  else if (path.startsWith('/library/'))
    page = <ExercisePage id={decodeURIComponent(path.slice('/library/'.length))} />
  else if (path === '/leaderboard') page = <LeaderboardPage />
  else if (path === '/diet') page = <DietPage />
  else if (path === '/me') page = <MePage />
  else if (path === '/admin')
    page = isAdmin ? <AdminPage /> : <MePage />
  else if (path !== '/') page = <HomePage />

  return (
    <AppContext.Provider value={state}>
      <header className="nav">
        <Link href="/" className="wordmark">
          {GYM.name}
          <span className="dot" />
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
          {session?.mode === 'local' ? (
            <span className="badge">Local preview</span>
          ) : session?.user ? (
            <>
              <span className="who">{me?.nickname ?? 'Signed in'}</span>
              <form method="post" action="/auth/freebuff/signout">
                <button className="btn ghost small">Sign out</button>
              </form>
            </>
          ) : session?.mode === 'freebuff' ? (
            <a className="btn small" href="/auth/freebuff/signin?returnTo=%2F">
              Sign in
            </a>
          ) : null}
        </div>
      </header>

      {!ready ? <p className="wrap loading">Loading the floor…</p> : page}

      <footer className="footer">
        <div className="wrap footer-inner">
          <div>
            <strong>{GYM.name}</strong>
            <p className="muted">
              {GYM.city} · Open {GYM.openHours}
            </p>
          </div>
          <ThemeSwitch theme={theme} setTheme={setTheme} />
        </div>
      </footer>
    </AppContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
