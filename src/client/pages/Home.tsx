import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ClipboardList,
  LogIn,
  LogOut,
  ScanLine,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react'
import { GYM } from '../../shared/config'
import type { PublicSummary } from '../../shared/types'
import { Link, api, readCached, send, useApp, writeCached } from '../core'
import { PopularTimesChart } from '../components/PopularTimesChart'

export function HomePage() {
  const { me, session, reload, patchMe } = useApp()
  const [summary, setSummary] = useState<PublicSummary | null>(() =>
    readCached<PublicSummary>('public-summary-v1'),
  )
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const visitInFlightRef = useRef(false)
  const [visitError, setVisitError] = useState('')
  const [brief, setBrief] = useState<{ id: string; weekKey: string; bullets: string[] } | null>(null)

  useEffect(() => {
    if (!me?.active) return
    api<{ brief: { id: string; weekKey: string; bullets: string[] } | null }>('/api/me/brief')
      .then((res) => setBrief(res.brief))
      .catch(() => undefined)
  }, [me?.active])

  async function dismissBrief() {
    if (!brief) return
    const id = brief.id
    setBrief(null)
    await send(`/api/me/brief/${encodeURIComponent(id)}/dismiss`, 'POST').catch(() => undefined)
  }

  const load = useCallback(
    () =>
      api<PublicSummary>('/api/public/summary')
        .then((data) => {
          setSummary(data)
          writeCached('public-summary-v1', data)
          setFailed(false)
        })
        .catch(() => setFailed(true)),
    [],
  )

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 45000)
    return () => window.clearInterval(timer)
  }, [load])

  async function toggleVisit() {
    if (!me?.active || visitInFlightRef.current) return
    visitInFlightRef.current = true
    setBusy(true)
    setVisitError('')
    const wasInside = me.inside
    const nextInside = !wasInside
    const delta = nextInside ? 1 : -1
    const prevSummary = summary
    patchMe?.((prev) =>
      prev ? { ...prev, inside: nextInside, since: nextInside ? Date.now() : null } : prev,
    )
    setSummary((prev) => {
      if (!prev) return prev
      const next = { ...prev, occupancy: Math.max(0, prev.occupancy + delta) }
      writeCached('public-summary-v1', next)
      return next
    })
    try {
      await send(wasInside ? '/api/me/checkout' : '/api/me/checkin', 'POST')
      void Promise.all([reload(), load()])
    } catch (e) {
      patchMe?.((prev) => (prev ? { ...prev, inside: wasInside, since: me.since } : prev))
      if (prevSummary) {
        setSummary(prevSummary)
        writeCached('public-summary-v1', prevSummary)
      }
      setVisitError(e instanceof Error ? e.message : 'Could not update your visit.')
    } finally {
      visitInFlightRef.current = false
      setBusy(false)
    }
  }

  const inside = summary?.occupancy ?? 0
  const fill = Math.min(100, Math.round((inside / GYM.capacity) * 100))
  const crowd =
    inside >= GYM.capacity * 0.85
      ? { key: 'peak', label: 'Peak hours' }
      : inside >= GYM.capacity * 0.45
        ? { key: 'moderate', label: 'Moderate' }
        : { key: 'calm', label: 'Not crowded' }

  return (
    <main>
      <section className="wrap hero">
        <div className="hero-copy">
          <span className="eyebrow">
            {GYM.city} · Open {GYM.openHours}
          </span>
          <h1 className="display">
            Home.
            <br />
            <span className="accent">1RM progression.</span>
          </h1>
          <p className="lede">{GYM.blurb}</p>
          <div className="actions">
            {me?.active && (
              <button
                type="button"
                className={me.inside ? 'btn ghost' : 'btn'}
                onClick={() => void toggleVisit()}
                disabled={busy}
              >
                {me.inside ? (
                  <LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <LogIn size={16} strokeWidth={1.5} aria-hidden="true" />
                )}
                {busy ? 'Working…' : me.inside ? 'Check out' : 'Check in'}
              </button>
            )}
            <Link href="/library" className={me?.active ? 'btn ghost' : 'btn'}>
              Exercise Library
              <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </Link>
            <Link href={me ? '/me' : '/leaderboard'} className="btn ghost">
              {me ? 'Workout Plan' : 'Ranking'}
              <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
          {visitError && <p className="error small">{visitError}</p>}
          {session?.mode === 'local' && (
            <p className="notice">
              Local preview: signed in as the demo owner, so the member desk is
              open.
            </p>
          )}
        </div>

        <aside className="hero-shot">
          <img
            src="/images/floor.jpg"
            alt="Loaded barbell with iron plates on the gym floor"
          />
          <div className="hero-overlay">
            <span className="eyebrow">
              <span className="live-pill-dot" aria-hidden="true" />
              Floor occupancy
            </span>
            <div className="live-number">
              {failed ? '–' : inside}
              <span>/{GYM.capacity}</span>
            </div>
            <span className={`crowd-badge ${crowd.key}`}>
              {failed ? 'Live count unavailable' : crowd.label}
            </span>
            <div className="bar" aria-hidden="true">
              <span style={{ width: `${failed ? 0 : fill}%` }} />
            </div>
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
                <dt>Movements</dt>
                <dd>1,325</dd>
              </div>
            </dl>
          </div>
        </aside>
      </section>

      <section className="wrap" style={{ marginTop: -8, marginBottom: 16 }}>
        <PopularTimesChart />
      </section>

      <section className="wrap section">
        {brief && brief.bullets.length > 0 && (
          <article className="panel" style={{ marginBottom: 16 }}>
            <div className="section-head tight">
              <span className="eyebrow">
                <Sparkles size={13} strokeWidth={1.7} aria-hidden="true" style={{ verticalAlign: -2, marginRight: 6 }} />
                Weekly AI Brief · {brief.weekKey}
              </span>
              <button
                type="button"
                className="btn ghost small icon"
                onClick={() => void dismissBrief()}
                aria-label="Dismiss weekly brief"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {brief.bullets.map((line, i) => (
                <li key={i} className="small" style={{ marginBottom: 4 }}>
                  {line}
                </li>
              ))}
            </ul>
          </article>
        )}
        <div className="glance-grid">
          <Link href="/me" className="glance-card">
            <div className="glance-head">
              <span className="eyebrow">Today&apos;s workout</span>
              <ArrowUpRight size={15} strokeWidth={1.6} className="muted" aria-hidden="true" />
            </div>
            <div className="glance-value">
              {me?.inside ? 'Session live' : 'Ready to train'}
            </div>
            <p className="muted small">
              {me?.active
                ? 'Resume your planned lifts, timers & voice logging.'
                : 'Open your workout plan to log sets and track 1RM.'}
            </p>
            <span className="small" style={{ color: 'var(--accent)', fontWeight: 600 }}>
              Resume →
            </span>
          </Link>

          <Link href="/diet" className="glance-card">
            <div className="glance-head">
              <span className="eyebrow">Today&apos;s nutrition</span>
              <ArrowUpRight size={15} strokeWidth={1.6} className="muted" aria-hidden="true" />
            </div>
            <div className="glance-value">
              {me?.goal ? `${me.goal.charAt(0).toUpperCase()}${me.goal.slice(1)} goal` : 'Track macros'}
            </div>
            <div className="glance-bar" aria-hidden="true">
              <span style={{ width: '100%', opacity: 0.25 }} />
            </div>
            <p className="muted small">
              Snap a plate, speak Hinglish, or scan a barcode in one tap.
            </p>
          </Link>
        </div>
      </section>

      <section className="wrap section">
        <div className="section-head">
          <h2>Ranking</h2>
          <Link href="/leaderboard" className="link">
            Ranking
            <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" />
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
            No sessions logged yet this month. Check in at the door to open the
            roster.
          </p>
        )}
      </section>

      <section className="wrap section">
        <div className="iron-band">
          <img
            src="/images/grip.jpg"
            alt="Chalked hands gripping a knurled barbell"
          />
          <div className="iron-band-copy">
            <span className="eyebrow">Every set on record</span>
            <h2>
              Log the set.
              <br />
              Keep the record.
            </h2>
            <p>
              Weight, reps and estimated 1RM for every movement. Your best set
              stays on the exercise page and a new record flags gold.
            </p>
            <Link href="/library" className="btn ghost">
              Open Exercise Library
              <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className="wrap section">
        <div className="section-head">
          <h2>How the floor runs</h2>
        </div>
        <div className="steps">
          <article className="card">
            <span className="step-icon">
              <ScanLine size={18} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="step-num">01</span>
            <h3>Scan in</h3>
            <p>
              The tablet at the door records the check-in, so the live count is
              measured rather than guessed.
            </p>
          </article>
          <article className="card">
            <span className="step-icon">
              <ClipboardList size={18} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="step-num">02</span>
            <h3>Log the work</h3>
            <p>
              Add bodyweight, the session you ran and a note. Every entry feeds
              your monthly points.
            </p>
          </article>
          <article className="card">
            <span className="step-icon">
              <TrendingUp size={18} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="step-num">03</span>
            <h3>Track 1RM</h3>
            <p>
              Best set and estimated max per movement. New records are flagged
              gold on your log.
            </p>
          </article>
        </div>
      </section>
    </main>
  )
}
