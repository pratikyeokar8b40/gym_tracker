import { expect, test } from 'bun:test'
import { readProfile } from '../src/shared/profile'

const good = {
  name: '  Pratik   Yeokar ',
  gender: 'male',
  age: 31,
  phone: '+91 90000 00001',
  goal: 'cut',
  weightKg: 78.44,
  heightCm: 178,
}

test('a good profile is trimmed, rounded and accepted', () => {
  const result = readProfile(good)
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.details).toEqual({
    name: 'Pratik Yeokar',
    gender: 'male',
    age: 31,
    phone: '+91 90000 00001',
    goal: 'cut',
    weightKg: 78.4,
    heightCm: 178,
  })
})

test('body data is optional and null clears it', () => {
  const missing = readProfile({ ...good, weightKg: undefined, heightCm: undefined })
  expect(missing.ok && missing.details.weightKg).toBe(null)
  const cleared = readProfile({ ...good, weightKg: null, heightCm: null })
  expect(cleared.ok && cleared.details.heightCm).toBe(null)
})

test('an unknown field is ignored, not a reason to refuse a save', () => {
  const result = readProfile({ ...good, role: 'admin', id: 'x' })
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.details.name).toBe('Pratik Yeokar')
  expect('role' in result.details).toBe(false)
})

test('every rule gives one clear message', () => {
  const cases: [Record<string, unknown>, string][] = [
    [{ ...good, name: 'A' }, 'Enter your full name.'],
    [{ ...good, gender: 'unknown' }, 'Choose a gender.'],
    [{ ...good, age: 5 }, 'Enter an age between 13 and 100.'],
    [{ ...good, age: 30.5 }, 'Enter an age between 13 and 100.'],
    [{ ...good, phone: '' }, 'Enter your phone number.'],
    [{ ...good, phone: '123' }, 'Enter a phone number with 6 to 20 digits.'],
    [{ ...good, goal: 'shred' }, 'Choose a goal: cut, bulk or maintain.'],
    [{ ...good, weightKg: 400 }, 'Weight must be between 25 and 300.'],
    [{ ...good, heightCm: 90 }, 'Height must be between 100 and 250.'],
  ]
  for (const [input, message] of cases) {
    expect(readProfile(input)).toEqual({ ok: false, error: message })
  }
})
