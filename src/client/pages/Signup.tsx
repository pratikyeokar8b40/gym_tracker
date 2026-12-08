import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Dumbbell,
  Loader2,
  LockKeyhole,
  Mail,
} from 'lucide-react'
import type { DietGoal, Gender } from '../../shared/types'
import { GOALS, GYM } from '../../shared/config'
import { Link, navigate, useApp } from '../core'
import { authRedirect, isNative, openExternal } from '../native'
import { GENDERS, isGoalId, saveDetails } from '../profile'
import {
  signInWithGoogle,
  supabase,
  supabaseConfigured,
  syncProfile,
} from '../supabase'

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.56 2.7-3.87 2.7-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.58-5.05-3.71H.98v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.95 10.71A5.4 5.4 0 0 1 3.66 9c0-.59.1-1.17.29-1.71V4.96H.98A9 9 0 0 0 0 9c0 1.45.35 2.83.98 4.04l2.97-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.47.89 11.43 0 9 0A9 9 0 0 0 .98 4.96l2.97 2.33C4.66 5.16 6.65 3.58 9 3.58Z"
      />
    </svg>
  )
}

type Busy = 'google' | 'email' | 'details' | null

/**
 * Creating an account asks for the details the front desk needs, then signs the
 * person up with Supabase. A member who signs in with Google (or opened an
 * email confirmation link) lands back here to fill in the same details, which
 * are saved onto their member record.
 */
export function SignupPage() {
  const { session, me, reload } = useApp()
  const signedIn = Boolean(session?.user && session.mode !== 'local')

  const [name, setName] = useState(me?.name ?? session?.user?.name ?? '')
  const [gender, setGender] = useState<Gender | ''>(
    me && me.gender !== 'unspecified' ? me.gender : '',
  )
  const [age, setAge] = useState(me?.age ? String(me.age) : '')
  const [phone, setPhone] = useState(me?.phone ?? '')
  const [goal, setGoal] = useState<DietGoal>(me?.goal ?? 'maintain')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  function readDetails() {
    const cleanName = name.trim().replace(/\s+/g, ' ')
    if (cleanName.length < 2) {
      setError('Enter your full name.')
      return null
    }
    if (!gender) {
      setError('Choose a gender.')
      return null
    }
    const years = Number(age)
    if (!Number.isInteger(years) || years < 13 || years > 100) {
      setError('Enter an age between 13 and 100.')
      return null
    }
    const cleanPhone = phone.trim()
    if (cleanPhone && !/^[+0-9][0-9\s-]{5,19}$/.test(cleanPhone)) {
      setError('Enter a phone number with 6 to 20 digits.')
      return null
    }
    return {
      name: cleanName,
      gender,
      age: years,
      phone: cleanPhone,
      goal,
    }
  }

  async function finish() {
    await reload()
    navigate('/')
  }

  async function createAccount(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const details = readDetails()
    if (!details) return
    const client = supabase()
    if (!client) return setError('Supabase is not configured for this build.')
    const address = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address))
      return setError('Enter a valid email address.')
    if (password.length < 6)
      return setError('Use at least 6 characters for the password.')
    setBusy('email')
    setError('')
    setNote('')
    try {
      const result = await client.auth.signUp({
        email: address,
        password,
        options: {
          emailRedirectTo: authRedirect(),
          // Kept on the account, so the confirmation link still has the details.
          data: {
            full_name: details.name,
            gender: details.gender,
            age: details.age,
            phone: details.phone,
            goal: details.goal,
          },
        },
      })
      if (result.error) throw result.error
      if (result.data.session) {
        void syncProfile(result.data.session).catch(() => undefined)
        await saveDetails(details).catch(() => undefined)
        await finish()
        return
      }
      setNote(
        'Account created. Check your email for the confirmation link, then sign in — your details are already saved with the account.',
      )
      setPassword('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const details = readDetails()
    if (!details) return
    setBusy('details')
    setError('')
    try {
      await saveDetails(details)
      await finish()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not save your details.',
      )
    } finally {
      setBusy(null)
    }
  }

  async function google() {
    if (busy) return
    setBusy('google')
    setError('')
    setNote('')
    try {
      const url = await signInWithGoogle()
      setNote(
        isNative()
          ? 'Opening Google in your browser… come back when you finish.'
          : 'Taking you to Google…',
      )
      openExternal(url)
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Google sign-in could not start.',
      )
      setBusy(null)
    }
  }

  return (
    <div className="login">
      <aside className="login-brand">
        <Link href="/" className="wordmark">
          <Dumbbell size={18} strokeWidth={1.5} aria-hidden="true" />
          {GYM.name}
        </Link>
        <div className="login-brand-copy">
          <span className="eyebrow">{signedIn ? 'One more step' : 'New member'}</span>
          <h1 className="display">
            {signedIn ? (
              <>
                Your
                <br />
                <span>details.</span>
              </>
            ) : (
              <>
                Start
                <br />
                <span>here.</span>
              </>
            )}
          </h1>
          <p className="lede">
            {signedIn
              ? 'These details sit on your member record, so the front desk and your own log always show the right person.'
              : 'Your name, age and phone number go on your member record. Your goal sets the starting point for the nutrition targets.'}
          </p>
          <ul className="login-points">
            <li>
              <Check size={15} strokeWidth={2} aria-hidden="true" />
              Your name is shown at the top of every page once you are in.
            </li>
            <li>
              <Check size={15} strokeWidth={2} aria-hidden="true" />
              One account for the floor, the library, your log and nutrition.
            </li>
            <li>
              <Check size={15} strokeWidth={2} aria-hidden="true" />
              The front desk activates a new membership at {GYM.email}.
            </li>
          </ul>
        </div>
        <figure className="login-shot">
          <img
            src="/images/grip.jpg"
            alt="Chalked hands gripping a knurled barbell"
          />
          <figcaption>
            {GYM.city} · {GYM.openHours}
          </figcaption>
        </figure>
      </aside>

      <main className="login-panel">
        <section className="login-card">
          <Link href={signedIn ? '/' : '/login'} className="login-back">
            <ArrowLeft size={13} strokeWidth={1.5} aria-hidden="true" />
            {signedIn ? 'Back to the floor' : 'Back to sign in'}
          </Link>

          <span className="eyebrow">
            {signedIn ? 'Member details' : 'Create account'}
          </span>
          <h2>{signedIn ? 'Tell us who you are' : 'Create your account'}</h2>
          <p className="lede">
            {signedIn
              ? 'Fill this in once and it stays on your member record.'
              : 'Your details, then an email and password to sign in with.'}
          </p>

          {!supabaseConfigured && !signedIn && (
            <p className="login-error">
              Sign-up is not configured for this build. Set{' '}
              <code>VITE_SUPABASE_URL</code> and{' '}
              <code>VITE_SUPABASE_ANON_KEY</code> for the web build.
            </p>
          )}

          <form className="form" onSubmit={signedIn ? saveProfile : createAccount}>
            <label className="field">
              <span>Full name</span>
              <input
                className="input"
                type="text"
                autoComplete="name"
                placeholder="Pratik Yeokar"
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={busy !== null}
                required
              />
            </label>

            <div className="form-two">
              <label className="field">
                <span>Gender</span>
                <select
                  className="input"
                  value={gender}
                  onChange={(event) =>
                    setGender(event.target.value as Gender | '')
                  }
                  disabled={busy !== null}
                  required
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
                  placeholder="24"
                  value={age}
                  onChange={(event) => setAge(event.target.value)}
                  disabled={busy !== null}
                  required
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
                  placeholder="+91 90000 00000"
                  maxLength={20}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  disabled={busy !== null}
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
                  disabled={busy !== null}
                >
                  {Object.entries(GOALS).map(([id, item]) => (
                    <option key={id} value={id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {!signedIn && (
              <>
                <label className="field">
                  <span>Email</span>
                  <div className="login-field">
                    <Mail size={15} strokeWidth={1.5} aria-hidden="true" />
                    <input
                      className="input"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={!supabaseConfigured || busy !== null}
                      required
                    />
                  </div>
                </label>
                <label className="field">
                  <span>Password</span>
                  <div className="login-field">
                    <LockKeyhole size={15} strokeWidth={1.5} aria-hidden="true" />
                    <input
                      className="input"
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      disabled={!supabaseConfigured || busy !== null}
                      required
                    />
                  </div>
                </label>
              </>
            )}

            {error && <p className="login-error">{error}</p>}
            {note && <p className="login-note">{note}</p>}

            <button className="btn" disabled={busy !== null}>
              {busy === 'email' || busy === 'details' ? (
                <Loader2
                  size={16}
                  strokeWidth={1.5}
                  className="spin"
                  aria-hidden="true"
                />
              ) : (
                <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
              )}
              {signedIn ? 'Save my details' : 'Create account'}
            </button>
          </form>

          {!signedIn && (
            <>
              <div className="login-divider">or create it with Google</div>
              <button
                type="button"
                className="google-btn"
                onClick={() => void google()}
                disabled={!supabaseConfigured || busy !== null}
              >
                {busy === 'google' ? (
                  <Loader2
                    size={18}
                    strokeWidth={1.5}
                    className="spin"
                    aria-hidden="true"
                  />
                ) : (
                  <GoogleMark />
                )}
                Continue with Google
              </button>
              <p className="login-note">
                With Google you finish these details on the next screen.
              </p>
            </>
          )}

          <p className="login-foot">
            {signedIn ? (
              <Link href="/" className="link">
                Skip for now and go to the floor
              </Link>
            ) : (
              <>
                Already have an account?{' '}
                <Link href="/login" className="link">
                  Sign in
                </Link>
                . The first account on a fresh gym becomes the owner; later
                accounts wait for front-desk approval at {GYM.email}.
              </>
            )}
          </p>
        </section>
      </main>
    </div>
  )
}
