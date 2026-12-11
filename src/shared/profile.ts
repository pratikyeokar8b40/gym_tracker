import type { DietGoal, Gender } from './types'

/** The values a member can send when they save their profile. */
export type ProfileInput = {
  name?: unknown
  gender?: unknown
  age?: unknown
  phone?: unknown
  goal?: unknown
  weightKg?: unknown
  heightCm?: unknown
  /** Other keys are ignored, so a client from another version still saves. */
  [key: string]: unknown
}

export type ProfileFields = {
  name: string
  gender: Gender
  age: number
  phone: string
  goal: DietGoal
  /** null means "not given"; `undefined` in the input means "keep the stored value". */
  weightKg: number | null
  heightCm: number | null
}

export type ProfileResult =
  | { ok: true; details: ProfileFields }
  | { ok: false; error: string }

export const PROFILE_FIELDS = [
  'name',
  'gender',
  'age',
  'phone',
  'goal',
  'weightKg',
  'heightCm',
] as const

const GENDERS: Gender[] = ['male', 'female', 'other', 'unspecified']
const GOALS: DietGoal[] = ['cut', 'bulk', 'maintain']

const round1 = (value: number) => Math.round(value * 10) / 10

/**
 * One set of profile checks for the signup form, the Me page and the API.
 * The same rule and the same message are used everywhere, so a value that the
 * form accepts is never rejected by the server (and the other way round).
 */
export function readProfile(input: ProfileInput): ProfileResult {
  // Only the known fields are read, so an extra field from an older or newer
  // app can never block a save.
  const name =
    typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : ''
  if (name.length < 2) return { ok: false, error: 'Enter your full name.' }
  if (name.length > 80) return { ok: false, error: 'Keep the name under 80 characters.' }

  const gender = typeof input.gender === 'string' ? input.gender.toLowerCase() : ''
  if (!GENDERS.includes(gender as Gender))
    return { ok: false, error: 'Choose a gender.' }

  const age = input.age
  if (typeof age !== 'number' || !Number.isInteger(age) || age < 13 || age > 100)
    return { ok: false, error: 'Enter an age between 13 and 100.' }

  const phone = typeof input.phone === 'string' ? input.phone.trim() : ''
  if (!phone) return { ok: false, error: 'Enter your phone number.' }
  if (!/^[+0-9][0-9\s-]{5,19}$/.test(phone))
    return { ok: false, error: 'Enter a phone number with 6 to 20 digits.' }

  const goal = typeof input.goal === 'string' ? input.goal.toLowerCase() : ''
  if (!GOALS.includes(goal as DietGoal))
    return { ok: false, error: 'Choose a goal: cut, bulk or maintain.' }

  const measure = (value: unknown, min: number, max: number, label: string) => {
    if (value === undefined || value === null || value === '')
      return { value: null as number | null }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
      return { error: `${label} must be between ${min} and ${max}.` }
    return { value: round1(value) }
  }
  const weight = measure(input.weightKg, 25, 300, 'Weight')
  if ('error' in weight) return { ok: false, error: weight.error! }
  const height = measure(input.heightCm, 100, 250, 'Height')
  if ('error' in height) return { ok: false, error: height.error! }

  return {
    ok: true,
    details: {
      name,
      gender: gender as Gender,
      age,
      phone,
      goal: goal as DietGoal,
      weightKg: weight.value,
      heightCm: height.value,
    },
  }
}
