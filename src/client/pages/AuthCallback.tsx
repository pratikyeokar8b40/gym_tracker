import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  RotateCcw,
} from 'lucide-react'
import type { Me, Session } from '../../shared/types'
import { Link, api, navigate, useApp } from '../core'
import { detailsFromMetadata, saveDetails } from '../profile'
import {
  completeSignIn,
  supabaseConfigured,
  syncProfile,
  type AuthStep,
} from '../supabase'

type Stage = 'working' | 'done' | 'error'

/**
 * Finishes the Google (or email-link) return. Every step is listed on screen,
 * so a failure says which stage broke and what the provider answered.
 */
export function AuthCallbackPage() {
  const { reload } = useApp()
  const [stage, setStage] = useState<Stage>('working')
  const [message, setMessage] = useState('Finishing the sign-in…')
  const [steps, setSteps] = useState<AuthStep[]>([])
  const [copied, setCopied] = useState(false)
  const running = useRef(false)

  const finish = useCallback(async () => {
    if (running.current) return
    running.current = true
    setStage('working')
    setMessage('Finishing the sign-in…')
    setSteps([])
    setCopied(false)
    const trace: AuthStep[] = []
    const report = (next: AuthStep[]) => setSteps(next)
    try {
      if (!supabaseConfigured)
        throw new Error('Supabase is not configured for this build.')
      const session = await completeSignIn(window.location.href, trace, report)
      if (window.location.search || window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname)
      }
      // The name/avatar mirror is cosmetic; it must not hold up the redirect.
      void syncProfile(session).catch(() => undefined)

      // The gym API proves the same token every other request uses, so this is
      // the step that tells whether the account was actually recognised.
      let checked: Session | null = null
      try {
        checked = await api<Session>('/api/session')
      } catch (error) {
        trace.push({
          id: 'api',
          label: 'Gym account',
          status: 'failed',
          detail:
            error instanceof Error
              ? error.message
              : 'The /api/session request failed.',
        })
        report([...trace])
        throw error
      }
      if (!checked.user) {
        trace.push({
          id: 'api',
          label: 'Gym account',
          status: 'failed',
          detail: `The API answered mode=${checked.mode} with no user, so it did not accept this token.${
            checked.authCheck ? ` Reason: ${checked.authCheck}` : ''
          }`,
        })
        report([...trace])
        throw new Error(
          'You signed in, but the gym server did not accept the session.',
        )
      }
      trace.push({
        id: 'api',
        label: 'Gym account',
        status: 'ok',
        detail: `${checked.user.email ?? checked.user.sub} · mode ${checked.mode}`,
      })
      report([...trace])

      await reload()

      // Details from the sign-up form live on the account metadata, so they
      // are written onto the member record even after an email confirmation.
      const details = detailsFromMetadata(
        session.user.user_metadata as Record<string, unknown>,
      )
      const mine = await api<{ me: Me }>('/api/me').catch(() => null)
      if (details && mine && !mine.me.profileComplete) {
        const saved = await saveDetails(details).catch(() => null)
        if (saved) await reload()
      }

      setStage('done')
      setMessage('Signed in. Opening the floor…')
      window.setTimeout(() => navigate('/'), 400)
    } catch (error) {
      if (!trace.length) {
        trace.push({
          id: 'start',
          label: 'Start',
          status: 'failed',
          detail:
            error instanceof Error ? error.message : 'The sign-in did not start.',
        })
        report([...trace])
      }
      setStage('error')
      setMessage(
        error instanceof Error
          ? error.message
          : 'The sign-in could not be completed.',
      )
    } finally {
      running.current = false
    }
  }, [reload])

  useEffect(() => {
    void finish()
  }, [finish])

  // A stalled network call must not leave this screen on a spinner forever.
  useEffect(() => {
    if (stage !== 'working') return
    const timer = window.setTimeout(() => {
      if (!running.current) return
      setStage('error')
      setMessage('The sign-in took too long. Check your connection, then try again.')
    }, 25_000)
    return () => window.clearTimeout(timer)
  }, [stage])

  // Built without the callback query string: the code is a one-time secret.
  const diagnostics = [
    'IRONHOUSE sign-in report',
    `time: ${new Date().toISOString()}`,
    `page: ${window.location.origin}${window.location.pathname}`,
    `stage: ${stage}`,
    `message: ${message}`,
    `agent: ${navigator.userAgent}`,
    '',
    ...steps.map(
      (step) => `${step.status.toUpperCase()} ${step.label}: ${step.detail ?? ''}`,
    ),
  ].join('\n')

  async function copy() {
    try {
      await navigator.clipboard.writeText(diagnostics)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopied(false)
    }
  }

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
            {stage === 'error'
              ? 'Sign-in did not finish'
              : 'Checking your account'}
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

          {steps.length > 0 && (
            <ol className="login-steps">
              {steps.map((step) => (
                <li key={step.id} className={`login-step ${step.status}`}>
                  {step.status === 'ok' ? (
                    <Check size={13} strokeWidth={2} aria-hidden="true" />
                  ) : step.status === 'failed' ? (
                    <AlertTriangle
                      size={13}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  ) : (
                    <Loader2
                      size={13}
                      strokeWidth={2}
                      className="spin"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <span className="step-label">{step.label}</span>
                    {step.detail && (
                      <p className="step-detail">{step.detail}</p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {stage === 'error' && (
            <>
              <div className="actions">
                <button className="btn" onClick={() => void finish()}>
                  <RotateCcw size={15} strokeWidth={1.5} aria-hidden="true" />
                  Try again
                </button>
                <button className="btn ghost" onClick={() => void copy()}>
                  <Copy size={15} strokeWidth={1.5} aria-hidden="true" />
                  {copied ? 'Copied' : 'Copy details'}
                </button>
                <Link href="/login" className="btn ghost">
                  Back to sign in
                </Link>
              </div>
              <textarea
                className="login-debug"
                readOnly
                rows={8}
                value={diagnostics}
                aria-label="Sign-in details"
                onFocus={(event) => event.currentTarget.select()}
              />
            </>
          )}
        </section>
      </main>
    </div>
  )
}
