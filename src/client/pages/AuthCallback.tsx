import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, Loader2 } from 'lucide-react'
import type { Me } from '../../shared/types'
import { Link, api, navigate, useApp } from '../core'
import { detailsFromMetadata, saveDetails } from '../profile'
import { completeSignIn, supabaseConfigured, syncProfile } from '../supabase'

type Stage = 'working' | 'done' | 'error'

export function AuthCallbackPage() {
  const { reload } = useApp()
  const [stage, setStage] = useState<Stage>('working')
  const [message, setMessage] = useState('Finishing the sign-in…')
  // The exchange must happen once per callback URL: a second run would race
  // the first and the screen would never leave "checking".
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    let live = true
    const finish = async () => {
      try {
        if (!supabaseConfigured)
          throw new Error('Supabase is not configured for this build.')
        const session = await completeSignIn(window.location.href)
        // The name/avatar mirror is cosmetic; it must not hold up the redirect.
        void syncProfile(session).catch(() => undefined)
        await reload()
        // Details from the sign-up form live on the account metadata, so they
        // are written onto the member record even after an email confirmation.
        // The app asks for whatever is still missing once this redirect lands.
        const details = detailsFromMetadata(
          session.user.user_metadata as Record<string, unknown>,
        )
        const mine = await api<{ me: Me }>('/api/me').catch(() => null)
        if (details && mine && !mine.me.profileComplete) {
          const saved = await saveDetails(details).catch(() => null)
          if (saved) await reload()
        }
        if (!live) return
        setStage('done')
        setMessage('Signed in. Opening the floor…')
        window.setTimeout(() => navigate('/'), 300)
      } catch (error) {
        if (!live) return
        setStage('error')
        setMessage(
          error instanceof Error
            ? error.message
            : 'The sign-in could not be completed.',
        )
      }
    }
    void finish()
    return () => {
      live = false
    }
  }, [reload])

  return (
    <div className="login">
      <main className="login-panel">
        <section className="login-card">
          <Link href="/login" className="login-back">
            <ArrowLeft size={13} strokeWidth={1.5} aria-hidden="true" />
            Back to sign in
          </Link>
          <span className="eyebrow">Google sign-in</span>
          <h2>
            {stage === 'error' ? 'Sign-in did not finish' : 'Checking your account'}
          </h2>
          <div className={`login-status ${stage}`} role="status" aria-live="polite">
            {stage === 'working' && (
              <Loader2
                size={22}
                strokeWidth={1.5}
                className="spin"
                aria-hidden="true"
              />
            )}
            {stage === 'done' && (
              <Check size={22} strokeWidth={1.5} aria-hidden="true" />
            )}
            {stage === 'error' && (
              <AlertTriangle size={22} strokeWidth={1.5} aria-hidden="true" />
            )}
            <p>{message}</p>
          </div>
          {stage === 'error' && (
            <div className="actions">
              <Link href="/login" className="btn">
                Try again
              </Link>
              <Link href="/" className="btn ghost">
                Back to the floor
              </Link>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
