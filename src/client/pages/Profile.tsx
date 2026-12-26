import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Activity, ArrowRight, Flame, Mail, Phone, Scale, Trophy, UserRound } from 'lucide-react'
import type { DietGoal, Gender, MemberOverview } from '../../shared/types'
import { GOALS, GYM } from '../../shared/config'
import { Link, api, readCached, useApp, writeCached } from '../core'
import { GENDERS, isGoalId, saveDetails } from '../profile'
import { NotificationsToggle } from '../components/NotificationsToggle'
import { InstallAppCard } from '../components/InstallAppCard'
import { SuggestionBox } from '../components/SuggestionBox'
import { readProfile } from '../../shared/profile'
import {
  calculateBodyTargets,
  cmToFeetInches,
  feetInchesToCm,
} from '../../shared/nutritionCalc'

type HeightMode = 'cm' | 'ft'

/**
 * "Me": the member's own card. It shows the registered details, the body data,
 * the maintenance and goal targets, the gym rank, and a 30-day picture of
 * check-ins, diet days and workouts with the streaks.
 */
export function ProfilePage() {
  const { me, session, reload } = useApp()
  const [overview, setOverview] = useState<MemberOverview | null>(() =>
    me ? readCached<MemberOverview>(`overview:${me.id}`, 5 * 60 * 1000) : null,
  )
  const [name, setName] = useState(me?.name ?? '')
  const [gender, setGender] = useState<Gender | ''>(
    me && me.gender !== 'unspecified' ? me.gender : '',
  )
  const [age, setAge] = useState(me?.age ? String(me.age) : '')
  const [phone, setPhone] = useState(me?.phone ?? '')
  const [goal, setGoal] = useState<DietGoal>(me?.goal ?? 'maintain')
  const [heightMode, setHeightMode] = useState<HeightMode>('cm')
  const [weightKg, setWeightKg] = useState(me?.weightKg ? String(me.weightKg) : '')
  const [heightCm, setHeightCm] = useState(me?.heightCm ? String(me.heightCm) : '')
  const [feet, setFeet] = useState('')
  const [inches, setInches] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  // Feet and inches are a view of the same stored centimetres.
  useEffect(() => {
    if (heightMode !== 'ft') return
    const value = Number(heightCm)
    if (!Number.isFinite(value) || value <= 0) return
    const parts = cmToFeetInches(value)
    setFeet(String(parts.feet))
    setInches(String(parts.inches))
  }, [heightMode, heightCm])

  useEffect(() => {
    if (!me) return
    let live = true
    api<MemberOverview>('/api/me/overview')
      .then((data) => {
        if (!live) return
        setOverview(data)
        writeCached(`overview:${me.id}`, data)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [me?.id])

  if (!me) {
    return (
      <main className="wrap section">
        <header className="section-head">
          <span className="eyebrow">Me</span>
          <h1>YOUR CARD.</h1>
        </header>
        <section className="panel">
          <h2>Sign in to see your card</h2>
          <p className="muted">
            Your details, targets, rank and streaks live on your member record.
          </p>
          <Link href="/login" className="btn">
            Sign in
            <ArrowRight size={15} strokeWidth={1.6} aria-hidden="true" />
          </Link>
        </section>
      </main>
    )
  }

  const current = me
  const targets = overview?.targets
  const body = calculateBodyTargets({
    weightKg: current.weightKg ?? 0,
    heightCm: current.heightCm ?? 0,
    age: current.age,
    gender: current.gender,
    goal: current.goal,
  })
  const hasBody = Boolean(current.weightKg && current.heightCm)
  const days = overview?.days ?? []
  const email = me.email || session?.user?.email || ''

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const cm =
      heightMode === 'ft'
        ? feet.trim() || inches.trim()
          ? feetInchesToCm(Number(feet) || 0, Number(inches) || 0)
          : null
        : heightCm.trim()
          ? Number(heightCm)
          : null
    const checked = readProfile({
      name,
      gender: gender || undefined,
      age: age.trim() ? Number(age) : Number.NaN,
      phone,
      goal,
      weightKg: weightKg.trim() ? Number(weightKg) : null,
      heightCm: cm,
    })
    if (!checked.ok) {
      setError(checked.error)
      setSaved('')
      return
    }
    setBusy(true)
    setError('')
    setSaved('')
    try {
      const { me: updated, targets: recalculated } = await saveDetails(
        checked.details,
      )
      // The maintenance numbers read from this record, so show the saved
      // values at once instead of waiting for the next page load. The goal
      // targets come back with the reply when the body data changed.
      setOverview((previous) =>
        previous
          ? {
              ...previous,
              me: updated,
              targets: recalculated ?? previous.targets,
            }
          : previous,
      )
      await reload()
      setSaved('Saved. Your targets below use the new numbers.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your details.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="wrap section me-page">
      <header className="section-head">
        <span className="eyebrow">Me</span>
        <h1>{current.name.toUpperCase()}</h1>
        <p className="muted">
          @{current.nickname} · {current.plan} plan ·{' '}
          {current.role === 'admin' ? 'staff' : 'member'}
        </p>
      </header>

      <div className="me-grid">
        <section className="panel" aria-label="Registered details">
          <div className="me-rank-head">
            <UserRound size={16} strokeWidth={1.6} aria-hidden="true" />
            <span className="eyebrow">Registered</span>
          </div>
          <dl className="me-list">
            <div>
              <dt>Name</dt>
              <dd>{current.name}</dd>
            </div>
            <div>
              <dt>
                <Phone size={12} strokeWidth={1.6} aria-hidden="true" /> Phone
              </dt>
              <dd>{current.phone || '—'}</dd>
            </div>
            <div>
              <dt>
                <Mail size={12} strokeWidth={1.6} aria-hidden="true" /> Email
              </dt>
              <dd className="me-email">{email || '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="panel" aria-label="Body and goal">
          <div className="me-rank-head">
            <Scale size={16} strokeWidth={1.6} aria-hidden="true" />
            <span className="eyebrow">Body and target</span>
          </div>
          <dl className="me-list">
            <div>
              <dt>Age</dt>
              <dd>{current.age ?? '—'}</dd>
            </div>
            <div>
              <dt>Weight</dt>
              <dd>{current.weightKg ? `${current.weightKg} kg` : '—'}</dd>
            </div>
            <div>
              <dt>Height</dt>
              <dd>
                {current.heightCm
                  ? `${current.heightCm} cm · ${cmToFeetInches(current.heightCm).feet}′${cmToFeetInches(current.heightCm).inches}″`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Goal</dt>
              <dd className="me-goal">{GOALS[current.goal].label}</dd>
            </div>
          </dl>
        </section>
      </div>

      <NotificationsToggle />

      <section className="panel" aria-label="Your activity">
        <div className="me-rank-head">
          <Activity size={16} strokeWidth={1.6} aria-hidden="true" />
          <span className="eyebrow">Your activity</span>
        </div>
        <dl className="me-stats">
          <div>
            <dt>Points</dt>
            <dd>{current.points}</dd>
          </div>
          <div>
            <dt>Visits / 30d</dt>
            <dd>{current.visits30}</dd>
          </div>
          <div>
            <dt>Day streak</dt>
            <dd>{overview?.streaks.checkIn.current ?? current.streak}</dd>
          </div>
          <div>
            <dt>Sessions / 30d</dt>
            <dd>{current.logs30}</dd>
          </div>
        </dl>
      </section>

      <section className="panel" aria-label="Calories and protein">
        <div className="me-rank-head">
          <Flame size={16} strokeWidth={1.6} aria-hidden="true" />
          <span className="eyebrow">Calories and protein</span>
        </div>
        {hasBody ? (
          <div className="me-targets">
            <div>
              <span className="muted small">Maintenance</span>
              <strong>
                {body.maintenanceCalories}
                <em> kcal</em>
              </strong>
              <small>{body.maintenanceProtein} g protein to hold your weight</small>
            </div>
            <div>
              <span className="muted small">
                {GOALS[targets?.goal ?? current.goal].label} target
              </span>
              <strong>
                {targets?.calories ?? body.target.calories}
                <em> kcal</em>
              </strong>
              <small>
                {targets?.protein ?? body.target.protein} g protein ·{' '}
                {targets?.carbs ?? body.target.carbs} g carbs ·{' '}
                {targets?.fat ?? body.target.fat} g fat
              </small>
            </div>
            <div>
              <span className="muted small">Gym rank</span>
              <strong>
                {current.gymRank ? `#${current.gymRank}` : '—'}
                <em>
                  {current.gymRank ? ` / ${current.totalRankedMembers}` : ' unranked'}
                </em>
              </strong>
              <small>{current.points} points in 30 days</small>
            </div>
          </div>
        ) : (
          <p className="muted">
            Add your weight and height below, then your maintenance calories and
            protein appear here.
          </p>
        )}
        <p className="muted small">
          Maintenance uses the Mifflin-St Jeor formula at a moderate gym load.
          Your goal target comes from your saved nutrition targets.
        </p>
      </section>

      <section className="panel" aria-label="Progress">
        <div className="me-rank-head">
          <Activity size={16} strokeWidth={1.6} aria-hidden="true" />
          <span className="eyebrow">Last 30 days</span>
        </div>
        <div className="me-chart" role="img" aria-label="Daily check-in and diet chart">
          {days.length === 0 && <p className="muted small">Loading your days…</p>}
          {days.map((day, index) => (
            <div
              key={day.date}
              className="me-chart-day"
              title={`${day.date} · ${day.checkedIn ? 'checked in' : 'no visit'} · ${
                day.dietCompleted ? 'diet done' : 'diet not complete'
              }`}
            >
              <span
                className={`me-bar${day.checkedIn ? ' on' : ''}`}
                style={{ height: `${day.checkedIn ? 100 : 8}%` }}
              />
              <span
                className={`me-bar diet${day.dietCompleted ? ' on' : ''}`}
                style={{ height: `${day.dietCompleted ? 70 : 8}%` }}
              />
              {index === days.length - 1 && <em>today</em>}
            </div>
          ))}
        </div>
        <p className="me-legend muted small">
          <span className="dot" /> Check-in <span className="dot diet" /> Diet target met
        </p>
        <div className="me-streaks">
          {[
            ['Check-in streak', overview?.streaks.checkIn],
            ['Diet streak', overview?.streaks.diet],
            ['Workout streak', overview?.streaks.workout],
          ].map(([label, streak]) => (
            <div key={label as string} className="me-streak">
              <span className="muted small">{label as string}</span>
              <strong>
                {(streak as { current: number } | undefined)?.current ?? 0}
                <em> days</em>
              </strong>
              <small>
                best {(streak as { longest: number } | undefined)?.longest ?? 0} ·{' '}
                {(streak as { total30: number } | undefined)?.total30 ?? 0} days this month
              </small>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Your details</h2>
        <p className="muted small">
          Fix a name, phone number, weight, height or goal here. The front desk
          sees the same record.
        </p>
        {error && <p className="error">{error}</p>}
        {saved && <p className="notice">{saved}</p>}
        <form className="form" onSubmit={save}>
          <label className="field">
            <span>Full name</span>
            <input
              className="input"
              type="text"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
            />
          </label>

          <div className="form-two">
            <label className="field">
              <span>Gender</span>
              <select
                className="input"
                value={gender}
                onChange={(event) => setGender(event.target.value as Gender | '')}
                disabled={busy}
              >
                <option value="">Select</option>
                {GENDERS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Age</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={13}
                max={100}
                value={age}
                onChange={(event) => setAge(event.target.value)}
                disabled={busy}
              />
            </label>
          </div>

          <div className="form-two">
            <label className="field">
              <span>Weight (kg)</span>
              <input
                className="input"
                type="number"
                inputMode="decimal"
                min={25}
                max={300}
                step="0.1"
                placeholder="72"
                value={weightKg}
                onChange={(event) => setWeightKg(event.target.value)}
                disabled={busy}
              />
            </label>
            <div className="field">
              <span className="field-label">Height</span>
              <div className="unit-toggle" role="group" aria-label="Height unit">
                <button
                  type="button"
                  className={heightMode === 'cm' ? 'on' : undefined}
                  onClick={() => setHeightMode('cm')}
                  aria-pressed={heightMode === 'cm'}
                >
                  cm
                </button>
                <button
                  type="button"
                  className={heightMode === 'ft' ? 'on' : undefined}
                  onClick={() => setHeightMode('ft')}
                  aria-pressed={heightMode === 'ft'}
                >
                  ft / in
                </button>
              </div>
              {heightMode === 'cm' ? (
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={100}
                  max={250}
                  placeholder="175"
                  value={heightCm}
                  onChange={(event) => setHeightCm(event.target.value)}
                  disabled={busy}
                />
              ) : (
                <div className="form-two">
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={3}
                    max={8}
                    placeholder="5 ft"
                    aria-label="Height in feet"
                    value={feet}
                    onChange={(event) => {
                      setFeet(event.target.value)
                      setHeightCm(
                        String(
                          feetInchesToCm(
                            Number(event.target.value) || 0,
                            Number(inches) || 0,
                          ),
                        ),
                      )
                    }}
                    disabled={busy}
                  />
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={11}
                    placeholder="9 in"
                    aria-label="Height in inches"
                    value={inches}
                    onChange={(event) => {
                      setInches(event.target.value)
                      setHeightCm(
                        String(
                          feetInchesToCm(
                            Number(feet) || 0,
                            Number(event.target.value) || 0,
                          ),
                        ),
                      )
                    }}
                    disabled={busy}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="form-two">
            <label className="field">
              <span>Phone number</span>
              <input
                className="input"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                maxLength={20}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                disabled={busy}
              />
            </label>
            <label className="field">
              <span>Goal</span>
              <select
                className="input"
                value={goal}
                onChange={(event) =>
                  setGoal(isGoalId(event.target.value) ? event.target.value : 'maintain')
                }
                disabled={busy}
              >
                {Object.entries(GOALS).map(([id, item]) => (
                  <option key={id} value={id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save details'}
          </button>
        </form>
      </section>

      <InstallAppCard />

      <SuggestionBox />

      <p className="muted small me-foot">
        <Trophy size={12} strokeWidth={1.6} aria-hidden="true" /> Rank and points
        come from the same 30-day board as {GYM.name}’s roster.
      </p>
    </main>
  )
}
