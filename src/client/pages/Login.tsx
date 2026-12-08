import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Loader2, LockKeyhole, Mail } from 'lucide-react'
import { GYM } from '../../shared/config'
import { AuthBrand } from '../components/AuthBrand'
import { GoogleMark } from '../components/GoogleMark'
import { Link, navigate, useApp } from '../core'
import { authRedirect, isNative, openExternal } from '../native'
import {
  signInWithGoogle,
  supabase,
  supabaseConfigured,
  syncProfile,
} from '../supabase'

type Mode = 'signin' | 'signup'

export function LoginPage() {
  const { session, reload } = useApp()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'google' | 'email' | null>(null)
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
      <AuthBrand
        eyebrow="Members & staff"
        title={
          <>
            Train on
            <br />
            <span>record.</span>
          </>
        }
        lede={GYM.blurb}
      />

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
