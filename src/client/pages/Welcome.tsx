import { ArrowRight, Check, Dumbbell, LogIn, UserPlus } from 'lucide-react'
import { GYM } from '../../shared/config'
import { Link } from '../core'

/**
 * The first screen for anyone who is not signed in: make an account, or sign
 * in as an existing customer. The movement library stays open for browsing.
 */
export function WelcomePage() {
  return (
    <div className="login">
      <aside className="login-brand">
        <Link href="/" className="wordmark">
          <Dumbbell size={18} strokeWidth={1.5} aria-hidden="true" />
          {GYM.name}
        </Link>
        <div className="login-brand-copy">
          <span className="eyebrow">First visit</span>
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
          <figcaption>
            {GYM.city} · {GYM.openHours}
          </figcaption>
        </figure>
      </aside>

      <main className="login-panel">
        <section className="login-card">
          <span className="eyebrow">Get started</span>
          <h2>Create your account</h2>
          <p className="lede">
            New to {GYM.name}? Set up your member account in a minute. Already
            train here? Sign in to your own record.
          </p>

          <div className="welcome-choices">
            <Link href="/signup" className="welcome-choice primary">
              <UserPlus size={18} strokeWidth={1.6} aria-hidden="true" />
              <div>
                <strong>Create a new account</strong>
                <span>Your name, age, phone number and training goal.</span>
              </div>
              <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </Link>
            <Link href="/login" className="welcome-choice">
              <LogIn size={18} strokeWidth={1.6} aria-hidden="true" />
              <div>
                <strong>I&rsquo;m already a customer</strong>
                <span>Sign in with Google or the email on your record.</span>
              </div>
              <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>

          <p className="login-foot">
            Already on the member list but never signed in? Use Sign in with the
            email the front desk has on file and your record is linked
            automatically.
          </p>
          <p className="login-foot">
            <Link href="/library" className="link">
              Just browsing? The movement library is open.
            </Link>
          </p>
        </section>
      </main>
    </div>
  )
}
