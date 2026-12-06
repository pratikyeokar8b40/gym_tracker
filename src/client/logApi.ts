import type { DayLog } from '../shared/types'
import { send } from './core'

const pad = (value: number) => String(value).padStart(2, '0')

/** The browser's local calendar date, YYYY-MM-DD. */
export function localDay(offset = 0) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function shiftDay(date: string, days: number) {
  const at = new Date(`${date}T00:00:00`)
  at.setDate(at.getDate() + days)
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/** Adds a movement to today's log straight from the MOVEMENTS library page. */
export async function addExerciseToToday(exerciseId: string) {
  const opened = await send<{ sessionId: string; day: DayLog }>(
    '/api/logs/sessions',
    'POST',
    { date: localDay() },
  )
  return send<{ day: DayLog }>(
    `/api/logs/sessions/${opened.sessionId}/exercises`,
    'POST',
    { exerciseIds: [exerciseId] },
  )
}
