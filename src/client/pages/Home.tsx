import { useEffect, useState } from 'react'
import { GYM } from '../../shared/config'
import type { PublicSummary } from '../../shared/types'
import { Link, api, useApp } from '../core'

export function HomePage() {
  const { me, session } = useApp()
  const [summary, setSummary] = useState<PublicSummary | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    const load = () =>
      api<PublicSummary>('/api/public/summary')
        .then((data) => {
          if (live) {
            setSummary(data)
            setFailed(false)
          }
        })
        .catch(() => {
          if (live) setFailed(true)
        })
    load()
    const timer = window.setInterval(load, 20000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [])

  const inside = summary?.occupancy ?? 0
  const fill = Math.min(100, Math.round((inside / GYM.capacity) * 100))

  return (
    <main>
      <section className="wrap hero">
        <div className="hero-copy">
          <span className="eyebrow">
            {GYM.city} · Members gym · {GYM.openHours}
          </span>
          <h1 className="display">
            Train.
            <br />
            Track.
            <br />
            <span className="accent">Rank.</span>
          </h1>
          <p className="lede">{GYM.blurb}</p>
          <div className="actions">
            <Link href="/library" className="btn">
              Browse 876 exercises
            </Link>
            <Link href={me ? '/me' : '/leaderboard'} className="btn ghost">
              {me ? 'My gym' : 'See the board'}
            </Link>
          </div>
          {session?.mode === 'local' && (
            <p className="notice">
              Local preview: you are signed in as the demo owner, so the admin
              area is open.
            </p>
          )}
        </div>

        <aside className="live-card">
          <span className="eyebrow">On the floor now</span>
          <div className="live-number">
            {failed ? '–' : inside}
            <span>/{GYM.capacity}</span>
          </div>
          <div className="bar" aria-hidden="true">
            <span style={{ width: `${failed ? 0 : fill}%` }} />
          </div>
          <p className="muted small">
            Live from door check-ins. Updates every 20 seconds.
          </p>
          <dl className="mini-stats">
            <div>
              <dt>Members</dt>
              <dd>{summary?.members ?? '–'}</dd>
            </div>
            <div>
              <dt>Sessions / week</dt>
              <dd>{summary?.sessionsWeek ?? '–'}</dd>
            </div>
            <div>
              <dt>Exercises</dt>
              <dd>876</dd>
            </div>
          </dl>
        </aside>
      </section>

      <section className="wrap section">
        <div className="section-head">
          <h2>This month's board</h2>
          <Link href="/leaderboard" className="link">
            Full leaderboard →
          </Link>
        </div>
        {summary?.leaderboard.length ? (
          <ol className="board">
            {summary.leaderboard.slice(0, 5).map((row) => (
              <li key={row.nickname}>
                <span className="board-rank">{row.rank}</span>
                <span className="board-name">
                  {row.nickname}
                  {row.inside && <span className="live-dot" title="Inside now" />}
                </span>
                <span className="board-meta">
                  {row.visits} visits · {row.logs} logs
                </span>
                <span className="board-points">{row.points}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="empty">
            No sessions logged yet this month. Check in at the door to start the
            board.
          </p>
        )}
      </section>

      <section className="wrap section">
        <div className="section-head">
          <h2>How the floor works</h2>
        </div>
        <div className="steps">
          <article className="card">
            <span className="step-num">01</span>
            <h3>Scan in</h3>
            <p>
              The tablet at the door records your check-in, so the live count is
              real rather than guessed.
            </p>
          </article>
          <article className="card">
            <span className="step-num">02</span>
            <h3>Log the work</h3>
            <p>
              Add bodyweight, the session you ran and a note. Every entry feeds
              your monthly points.
            </p>
          </article>
          <article className="card">
            <span className="step-num">03</span>
            <h3>Climb</h3>
            <p>
              Visits and logs score the board. Nothing else about you is public:
              only your nickname and points.
            </p>
          </article>
        </div>
      </section>
    </main>
  )
}
