import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Scale, Trophy } from 'lucide-react'
import type { DietGoal, Gender } from '../../shared/types'
import { GOALS, GYM } from '../../shared/config'
import { Link, useApp } from '../core'
import { GENDERS, isGoalId, saveDetails } from '../profile'

/**
 * "Me": the member's own card. It shows the rank and the 30-day numbers, and
 * lets the member correct their details, weight and height at any time.
 */
export function ProfilePage() {
  const { me, session, reload } = useApp()
  const [name, setName] = useState(me?.name ?? '')
  const [gender, setGender] = useState<Gender | ''>(
    me && me.gender !== 'unspecified' ? me.gender : '',
  )
  const [age, setAge] = useState(me?.age ? String(me.age) : '')
  const [phone, setPhone] = useState(me?.phone ?? '')
  const [goal, setGoal] = useState<DietGoal>(me?.goal ?? 'maintain')
  const [weightKg, setWeightKg] = useState(me?.weightKg ? String(me.weightKg) : '')
  const [heightCm, setHeightCm] = useState(me?.heightCm ? String(me.heightCm) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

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
            Your details, weight, height and gym rank live on your member record.
          </p>
          <Link href="/login" className="btn">
            Sign in
            <ArrowRight size={15} strokeWidth={1.6} aria-hidden="true" />
          </Link>
        </section>
      </main>
    )
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const cleanName = name.trim().replace(/\s+/g, ' ')
    if (cleanName.length < 2) return setError('Enter your full name.')
    if (!gender) return setError('Choose a gender.')
    const years = Number(age)
    if (!Number.isInteger(years) || years < 13 || years > 100)
      return setError('Enter an age between 13 and 100.')
    const cleanPhone = phone.trim()
    if (!/^[+0-9][0-9\s-]{5,19}$/.test(cleanPhone))
      return setError('Enter a phone number with 6 to 20 digits.')
    const kg = weightKg.trim() ? Number(weightKg) : null
    if (kg !== null && (!Number.isFinite(kg) || kg < 25 || kg > 300))
      return setError('Enter a weight between 25 and 300 kg, or leave it blank.')
    const cm = heightCm.trim() ? Number(heightCm) : null
    if (cm !== null && (!Number.isFinite(cm) || cm < 100 || cm > 250))
      return setError('Enter a height between 100 and 250 cm, or leave it blank.')
    setBusy(true)
    setError('')
    setSaved('')
    try {
      await saveDetails({
        name: cleanName,
        gender: gender as Gender,
        age: years,
        phone: cleanPhone,
        goal,
        weightKg: kg,
        heightCm: cm,
      })
      await reload()
      setSaved('Saved.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your details.')
    } finally {
      setBusy(false)
    }
  }

  const rank = me.gymRank
  return (
    <main className="wrap section">
      <header className="section-head">
        <span className="eyebrow">Me</span>
        <h1>{me.name.toUpperCase()}</h1>
        <p className="muted">
          @{me.nickname} · {me.plan} plan ·{' '}
          {me.role === 'admin' ? 'staff' : 'member'}
          {session?.user?.email ? ` · ${session.user.email}` : ''}
        </p>
      </header>

      <div className="me-grid">
        <section className="panel me-rank" aria-label="Gym rank">
          <div className="me-rank-head">
            <Trophy size={16} strokeWidth={1.6} aria-hidden="true" />
            <span className="eyebrow">Gym rank</span>
          </div>
          <p className="me-rank-value">
            {rank ? `#${rank}` : '—'}
            <span className="muted">
              {rank
                ? `of ${me.totalRankedMembers} on the board`
                : 'Log a visit or a meal to join the board'}
            </span>
          </p>
          <dl className="me-stats">
            <div>
              <dt>Points</dt>
              <dd>{me.points}</dd>
            </div>
            <div>
              <dt>Visit streak</dt>
              <dd>{me.streak} d</dd>
            </div>
            <div>
              <dt>Visits / 30d</dt>
              <dd>{me.visits30}</dd>
            </div>
            <div>
              <dt>Sessions / 30d</dt>
              <dd>{me.logs30}</dd>
            </div>
          </dl>
        </section>

        <section className="panel me-body" aria-label="Body data">
          <div className="me-rank-head">
            <Scale size={16} strokeWidth={1.6} aria-hidden="true" />
            <span className="eyebrow">Body</span>
          </div>
          <dl className="me-stats">
            <div>
              <dt>Weight</dt>
              <dd>{me.weightKg ? `${me.weightKg} kg` : '—'}</dd>
            </div>
            <div>
              <dt>Height</dt>
              <dd>{me.heightCm ? `${me.heightCm} cm` : '—'}</dd>
            </div>
            <div>
              <dt>Age</dt>
              <dd>{me.age ?? '—'}</dd>
            </div>
            <div>
              <dt>Goal</dt>
              <dd>{me.goal}</dd>
            </div>
          </dl>
          <p className="muted small">
            Weight and height feed the calorie targets in {GYM.name}.
          </p>
        </section>
      </div>

      <section className="panel">
        <h2>Your details</h2>
        <p className="muted small">
          Fix a name, phone number, weight or height here. The front desk sees
          the same record.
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
            <label className="field">
              <span>Height (cm)</span>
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
            </label>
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
    </main>
  )
}
