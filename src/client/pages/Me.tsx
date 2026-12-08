import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, LogIn, LogOut, Save, X } from 'lucide-react'
import { GOALS, GYM } from '../../shared/config'
import { Link, elapsed, send, timeAgo, useApp } from '../core'
import { WorkoutLog } from './WorkoutLog'

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const points = values
    .map(
      (value, index) =>
        `${(index / (values.length - 1)) * 100},${
          40 - ((value - min) / span) * 32
        }`,
    )
    .join(' ')
  return (
    <svg className="spark" viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function MePage() {
  const { session, me, progress, reload } = useApp()
  const [weight, setWeight] = useState('')
  const [workout, setWorkout] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [, setTick] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 30000)
    return () => window.clearInterval(timer)
  }, [])

  async function toggle() {
    if (!me || busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(me.inside ? '/api/me/checkout' : '/api/me/checkin', 'POST')
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update your visit.')
    } finally {
      setBusy(false)
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const bodyweightKg = weight.trim() ? Number(weight) : null
    if (bodyweightKg !== null && (!Number.isFinite(bodyweightKg) || bodyweightKg < 20))
      return setError('Enter a bodyweight in kg, or leave it blank.')
    if (bodyweightKg === null && !workout.trim() && !note.trim())
      return setError('Add a bodyweight, a workout or a note.')
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send('/api/me/progress', 'POST', {
        bodyweightKg,
        workout: workout.trim(),
        note: note.trim(),
      })
      setWeight('')
      setWorkout('')
      setNote('')
      await reload()
      setFlash('Saved.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that entry.')
    } finally {
      setBusy(false)
    }
  }

  async function removeProgress(id: string) {
    if (busy) return
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await send(`/api/me/progress/${id}`, 'DELETE')
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that entry.')
    } finally {
      setBusy(false)
    }
  }

  if (!session?.user)
    return (
      <main className="wrap section">
        <header className="page-head">
          <span className="eyebrow">Members</span>
          <h1>My gym</h1>
          <p className="lede">
            Sign in to check in, log sessions and see your standing on the board.
          </p>
        </header>
        <div className="actions">
          <Link href="/login" className="btn">
            <LogIn size={16} strokeWidth={1.5} aria-hidden="true" />
            Sign in
          </Link>
          {session?.mode === 'freebuff' && (
            <a className="btn ghost" href="/auth/freebuff/signin?returnTo=%2Fme">
              Sign in with Freebuff
            </a>
          )}
        </div>
      </main>
    )

  if (!me)
    return (
      <main className="wrap section">
        <p className="muted">Loading membership…</p>
      </main>
    )

  if (!me.active)
    return (
      <main className="wrap section">
        <header className="page-head">
          <span className="eyebrow">Pending</span>
          <h1>Membership pending</h1>
          <p className="lede">
            Your account is waiting for the front desk to activate your
            membership. Ask staff to approve you at {GYM.email}.
          </p>
        </header>
        <Link href="/library" className="btn ghost">
          Browse exercises meanwhile
        </Link>
      </main>
    )

  const weights = progress
    .filter((entry) => entry.bodyweightKg !== null)
    .map((entry) => entry.bodyweightKg as number)
    .reverse()

  return (
    <main className="wrap section">
      <header className="page-head split">
        <div>
          <span className="eyebrow">
            {me.role === 'admin' ? 'Owner account' : `${me.plan} member`}
          </span>
          <h1>{me.name || me.nickname}</h1>
          <p className="lede">
            {me.inside
              ? `You are checked in${me.since ? ` · ${elapsed(me.since)} on the floor` : ''}.`
              : 'You are not checked in right now.'}
          </p>
          <p className="profile-facts">
            {[
              me.gender === 'unspecified'
                ? ''
                : me.gender.charAt(0).toUpperCase() + me.gender.slice(1),
              me.age ? `${me.age} yrs` : '',
              me.phone,
              `${GOALS[me.goal].label} goal`,
            ]
              .filter(Boolean)
              .join(' · ')}
            {' · '}
            <Link href="/signup" className="link">
              Edit details
            </Link>
          </p>
        </div>
        <button
          className={me.inside ? 'btn ghost' : 'btn'}
          onClick={() => void toggle()}
          disabled={busy}
        >
          {me.inside ? (
            <LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <LogIn size={16} strokeWidth={1.5} aria-hidden="true" />
          )}
          {busy ? 'Working…' : me.inside ? 'Check out' : 'Check in'}
        </button>
      </header>

      {me.role === 'admin' && (
        <p className="notice">
          You are the admin.{' '}
          <Link href="/admin" className="link">
            Open the member desk
            <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </p>
      )}
      {flash && <p className="notice">{flash}</p>}
      {error && <p className="error">{error}</p>}

      <div className="stat-row">
        <div className="stat">
          <span>Points</span>
          <strong>{me.points}</strong>
        </div>
        <div className="stat">
          <span>Visits / 30d</span>
          <strong>{me.visits30}</strong>
        </div>
        <div className="stat">
          <span>Day streak</span>
          <strong>{me.streak}</strong>
        </div>
        <div className="stat">
          <span>Logged sessions</span>
          <strong>{me.logs30}</strong>
        </div>
      </div>

      <WorkoutLog />

      <div className="two-col">
        <section className="panel">
          <h2>Log a session</h2>
          <form className="form" onSubmit={save}>
            <label className="field">
              <span>Bodyweight (kg)</span>
              <input
                className="input"
                inputMode="decimal"
                placeholder="72.5"
                value={weight}
                onChange={(event) => setWeight(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Session</span>
              <input
                className="input"
                placeholder="Push day, legs, conditioning…"
                maxLength={120}
                value={workout}
                onChange={(event) => setWorkout(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Note</span>
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                placeholder="How did it feel?"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <button className="btn" disabled={busy}>
              <Save size={16} strokeWidth={1.5} aria-hidden="true" />
              {busy ? 'Saving…' : 'Save entry'}
            </button>
          </form>
        </section>

        <section className="panel">
          <h2>Bodyweight</h2>
          {weights.length > 1 ? (
            <>
              <Spark values={weights} />
              <p className="muted small">
                {weights.length} entries · latest {weights[weights.length - 1]} kg
              </p>
            </>
          ) : (
            <p className="muted small">
              Log a bodyweight a few times and the trend appears here.
            </p>
          )}
          <h2 className="mt">Recent log</h2>
          {progress.length ? (
            <ul className="log-list">
              {progress.slice(0, 8).map((entry) => (
                <li key={entry.id} className="log-entry-row">
                  <div>
                    <strong>{entry.workout || 'Bodyweight check'}</strong>
                    <span className="muted small">
                      {timeAgo(entry.loggedAt)}
                      {entry.bodyweightKg !== null && ` · ${entry.bodyweightKg} kg`}
                    </span>
                    {entry.note && <p className="muted small">{entry.note}</p>}
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={busy}
                    onClick={() => void removeProgress(entry.id)}
                    aria-label="Remove entry"
                    title="Remove entry"
                  >
                    <X size={13} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Nothing logged yet.</p>
          )}
        </section>
      </div>
    </main>
  )
}
