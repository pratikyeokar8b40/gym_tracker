import type { DietGoal, DietTargets, Gender, Me } from '../shared/types'
import { send } from './core'

/** The personal details a member gives when creating their account. */
export type ProfileDetails = {
  name: string
  gender: Gender
  age: number
  phone: string
  goal: DietGoal
  /** Optional body data; null means the member did not give it. */
  weightKg?: number | null
  heightCm?: number | null
}

export const GENDERS: { id: Gender; label: string }[] = [
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
  { id: 'other', label: 'Other' },
  { id: 'unspecified', label: 'Prefer not to say' },
]

const GOAL_IDS: DietGoal[] = ['cut', 'bulk', 'maintain']

export function isGoalId(value: unknown): value is DietGoal {
  return typeof value === 'string' && (GOAL_IDS as string[]).includes(value)
}

/**
 * Saves the details onto the member record the API already linked to the
 * account. The reply also carries the recalculated goal targets, so the Me page
 * shows the new calories and protein at once.
 */
export async function saveDetails(
  details: ProfileDetails,
): Promise<{ me: Me; targets?: DietTargets }> {
  return send<{ me: Me; targets?: DietTargets }>('/api/me/profile', 'POST', details)
}

/** "Not now": records the decline so the account is not asked again. */
export async function skipDetails(): Promise<void> {
  await send<{ ok: boolean }>('/api/me/profile/skip', 'POST')
}

/**
 * Supabase keeps the signup details in the new account's metadata, which is
 * still there after the email confirmation link is opened. This rebuilds them
 * so the API record can be filled in on the first signed-in visit.
 */
export function detailsFromMetadata(
  metadata: Record<string, unknown> | undefined,
): ProfileDetails | null {
  if (!metadata) return null
  const name =
    typeof metadata.full_name === 'string'
      ? metadata.full_name
      : typeof metadata.name === 'string'
        ? metadata.name
        : ''
  const gender = typeof metadata.gender === 'string' ? metadata.gender : ''
  const age = Number(metadata.age)
  if (name.trim().length < 2) return null
  if (!['male', 'female', 'other', 'unspecified'].includes(gender)) return null
  if (!Number.isInteger(age) || age < 13 || age > 100) return null
  return {
    name: name.trim().slice(0, 80),
    gender: gender as Gender,
    age,
    phone: typeof metadata.phone === 'string' ? metadata.phone.trim().slice(0, 20) : '',
    goal: isGoalId(metadata.goal) ? metadata.goal : 'maintain',
  }
}
