import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Loader2, LockKeyhole, Mail } from 'lucide-react'
import type { DietGoal, Gender } from '../../shared/types'
import { GOALS, GYM } from '../../shared/config'
import { AuthBrand } from '../components/AuthBrand'
import { GoogleMark } from '../components/GoogleMark'
import { Link, navigate, useApp } from '../core'
import { authRedirect, isNative, openExternal } from '../native'
import { GENDERS, isGoalId, saveDetails, skipDetails } from '../profile'
import {
  signInWithGoogle,
  supabase,
  supabaseConfigured,
  syncProfile,
} from '../supabase'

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
  const [weightKg, setWeightKg] = useState(me?.weightKg ? String(me.weightKg) : '')
  const [heightCm, setHeightCm] = useState(me?.heightCm ? String(me.heightCm) : '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (busy !== 'google') return
    const resetIfReturned = () => {
      if (document.visibilityState === 'visible') {
        setBusy((current) => (current === 'google' ? null : current))
      }
    }
    document.addEventListener('visibilitychange', resetIfReturned)
    window.addEventListener('focus', resetIfReturned)
    return () => {
      document.removeEventListener('visibilitychange', resetIfReturned)
      window.removeEventListener('focus', resetIfReturned)
    }
  }, [busy])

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
    if (!cleanPhone) {
      setError('Enter your phone number.')
      return null
    }
    if (!/^[+0-9][0-9\s-]{5,19}$/.test(cleanPhone)) {
      setError('Enter a phone number with 6 to 20 digits.')
      return null
    }
    // Body data is optional. A number that is typed must be in range.
    const kg = weightKg.trim() ? Number(weightKg) : null
    if (kg !== null && (!Number.isFinite(kg) || kg < 25 || kg > 300)) {
      setError('Enter a weight between 25 and 300 kg, or leave it blank.')
      return null
    }
    const cm = heightCm.trim() ? Number(heightCm) : null
    if (cm !== null && (!Number.isFinite(cm) || cm < 100 || cm > 250)) {
      setError('Enter a height between 100 and 250 cm, or leave it blank.')
      return null
    }
    return {
      name: cleanName,
      gender,
      age: years,
      phone: cleanPhone,
      goal,
      weightKg: kg === null ? null : Math.round(kg * 10) / 10,
      heightCm: cm === null ? null : Math.round(cm * 10) / 10,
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
            weight_kg: details.weightKg,
            height_cm: details.heightCm,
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

  async function skip() {
    if (busy) return
    setBusy('details')
    setError('')
    try {
      await skipDetails()
      await reload()
      navigate('/')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that choice.')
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
      <AuthBrand
        eyebrow={signedIn ? 'One more step' : 'New member'}
        title={
          signedIn ? (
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
          )
        }
        lede={
          signedIn
            ? 'These details sit on your member record, so the front desk and your own log always show the right person.'
            : 'Your name, age and phone number go on your member record. Your goal sets the starting point for the nutrition targets.'
        }
        points={[
          'Your name is shown at the top of every page once you are in.',
          'One account for the floor, the library, your log and nutrition.',
          `The front desk activates a new membership at ${GYM.email}.`,
        ]}
      />

      <main className="login-panel">
        <section className="login-card">
          <Link href={signedIn ? '/' : '/login'} className="login-back">
            <ArrowLeft size={13} strokeWidth={1.5} aria-hidden="true" />
            {signedIn ? 'Back to the floor' : 'Back to sign in'}
          </Link>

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
                  required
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

            {/* Used for maintenance calories and the gym rank on your page. */}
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
                  disabled={busy !== null}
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
                  disabled={busy !== null}
                />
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
            </>
          )}

          <p className="login-foot">
            {signedIn ? (
              <button
                type="button"
                className="link"
                onClick={() => void skip()}
                disabled={busy !== null}
              >
                Not now — back to the floor
              </button>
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
