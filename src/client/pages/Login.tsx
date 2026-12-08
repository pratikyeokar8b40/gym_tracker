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
import { GYM } from '../../shared/config'
import { Link, navigate, useApp } from '../core'
import { authRedirect, isNative, openExternal } from '../native'
import {
  signInWithGoogle,
  supabase,
  supabaseConfigured,
  syncProfile,
} from '../supabase'

type Mode = 'signin' | 'signup'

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

export function LoginPage() {
  const { session, reload } = useApp()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'google' | 'email' | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  // The local preview identity signs in automatically, but the login screen
  // still shows its real form so the design and email fallback stay visible.
  const signedIn = Boolean(session?.user && session.mode !== 'local')

  async function finish() {
    await reload()
    navigate('/')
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
      setError(e instanceof Error ? e.message : 'Google sign-in could not start.')
      setBusy(null)
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setNote('')
  }

  async function emailAuth(event: FormEvent) {
    event.preventDefault()
    if (busy) return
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
      const result =
        mode === 'signin'
          ? await client.auth.signInWithPassword({
              email: address,
              password,
            })
          : await client.auth.signUp({
              email: address,
              password,
              options: { emailRedirectTo: authRedirect() },
            })
      if (result.error) throw result.error
      if (result.data.session) {
        void syncProfile(result.data.session).catch(() => undefined)
        // A brand new account finishes its member details before the floor.
        if (mode === 'signup') {
          await reload()
          navigate('/signup')
          return
        }
        await finish()
        return
      }
      setNote(
        'Check your email for the confirmation link, then sign in here.',
      )
      setMode('signin')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.')
    } finally {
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
          <span className="eyebrow">Members &amp; staff</span>
          <h1 className="display">
            Train on
            <br />
            <span>record.</span>
          </h1>
          <p className="lede">{GYM.blurb}</p>
          <ul className="login-points">
            <li>
              <Check size={15} strokeWidth={2} aria-hidden="true" />
              Live floor count, the active roster and 876 movements.
            </li>
            <li>
              <Check size={15} strokeWidth={2} aria-hidden="true" />
              Log sets, track estimated 1RM and keep your best on record.
            </li>
            <li>
              <Check size={15} strokeWidth={2} aria-hidden="true" />
              Diet targets, protein days and the board standings.
            </li>
          </ul>
        </div>
        <figure className="login-shot">
          <img
            src="/images/grip.jpg"
            alt="Chalked hands gripping a knurled barbell"
          />
          <figcaption>{GYM.city} · {GYM.openHours}</figcaption>
        </figure>
      </aside>

      <main className="login-panel">
        <section className="login-card">
          <Link href="/" className="login-back">
            <ArrowLeft size={13} strokeWidth={1.5} aria-hidden="true" />
            Back to the floor
          </Link>

          {signedIn ? (
            <div className="login-signed">
              <span className="eyebrow">Already signed in</span>
              <h2>You&rsquo;re on the floor.</h2>
              <p className="muted small">
                Continue to your log, the live count and the roster.
              </p>
              <div className="actions">
                <button className="btn" onClick={() => void finish()}>
                  Continue
                  <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <span className="eyebrow">Account</span>
              <h2>Sign in</h2>
              <p className="lede">
                One account for the floor, the library, your log and nutrition.
              </p>
              <span className="login-tagline">Members &amp; front desk</span>

              {!supabaseConfigured && session?.mode !== 'local' && (
                <p className="login-error">
                  Google sign-in is not configured for this build. Set{' '}
                  <code>VITE_SUPABASE_URL</code> and{' '}
                  <code>VITE_SUPABASE_ANON_KEY</code> (or the{' '}
                  <code>NEXT_PUBLIC_</code> names) for the web build, and{' '}
                  <code>SUPABASE_URL</code> / <code>SUPABASE_ANON_KEY</code> on
                  the Worker.
                </p>
              )}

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

              {session?.mode === 'local' && (
                <p className="login-note">
                  Local preview signs you in automatically. Google and email
                  sign-in take over on the deployed build with Supabase.
                </p>
              )}

              <div className="login-divider">or use email</div>

              <div className="login-tabs" role="tablist" aria-label="Email">
                {/* Creating an account continues on the details form. */}
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  className={mode === 'signin' ? 'on' : ''}
                  onClick={() => switchMode('signin')}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  className={mode === 'signup' ? 'on' : ''}
                  onClick={() => switchMode('signup')}
                >
                  Create account
                </button>
              </div>

              <form className="form" onSubmit={emailAuth}>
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
                      autoComplete={
                        mode === 'signin' ? 'current-password' : 'new-password'
                      }
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      disabled={!supabaseConfigured || busy !== null}
                      required
                    />
                  </div>
                </label>
                {error && <p className="login-error">{error}</p>}
                {note && <p className="login-note">{note}</p>}
                <button
                  className="btn"
                  disabled={!supabaseConfigured || busy !== null}
                >
                  {busy === 'email' ? (
                    <Loader2
                      size={16}
                      strokeWidth={1.5}
                      className="spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                  )}
                  {mode === 'signin' ? 'Sign in' : 'Create account'}
                </button>
              </form>

              <p className="login-foot">
                The first account on a fresh gym becomes the owner. Later
                accounts wait for front-desk approval at {GYM.email}. By
                continuing you agree to keep the floor a good place to train.
              </p>
            </>
          )}
        </section>
      </main>
    </div>
  )
}
