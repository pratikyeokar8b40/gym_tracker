import type { ReactNode } from 'react'
import { Check, Dumbbell } from 'lucide-react'
import { GYM } from '../../shared/config'
import { Link } from '../core'
import { InstallButton } from './InstallButton'

/** The three promises shown beside every account screen. */
const AUTH_POINTS = [
  'Live floor count, the active roster and 876 movements.',
  'Log sets, track estimated 1RM and keep your best on record.',
  'Diet targets, protein days and the board standings.',
]

/** The left-hand brand panel shared by the sign-in, sign-up and welcome pages. */
export function AuthBrand({
  eyebrow,
  title,
  lede,
  points = AUTH_POINTS,
}: {
  eyebrow: string
  title: ReactNode
  lede: string
  points?: string[]
}) {
  return (
    <aside className="login-brand">
      <div className="login-brand-top">
        <Link href="/" className="wordmark">
          <Dumbbell size={18} strokeWidth={1.5} aria-hidden="true" />
          {GYM.name}
        </Link>
        {/* Installing works before signing in, so it sits on this panel too. */}
        <InstallButton />
      </div>
      <div className="login-brand-copy">
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="display">{title}</h1>
        <p className="lede">{lede}</p>
        <ul className="login-points">
          {points.map((point) => (
            <li key={point}>
              <Check size={15} strokeWidth={2} aria-hidden="true" />
              {point}
            </li>
          ))}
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
  )
}
