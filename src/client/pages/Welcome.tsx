import { ArrowRight, LogIn, UserPlus } from 'lucide-react'
import { GYM } from '../../shared/config'
import { Link } from '../core'
import { AuthBrand } from '../components/AuthBrand'

/**
 * The first screen for anyone who is not signed in: make an account, or sign
 * in as an existing customer. The movement library stays open for browsing.
 */
export function WelcomePage() {
  return (
    <div className="login">
      <AuthBrand
        eyebrow="First visit"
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
          <span className="eyebrow">Get started</span>
          <h2>Start training</h2>
          <p className="lede">
            New to {GYM.name}? Make an account in a minute. Already train here?
            Sign in to your own record.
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
