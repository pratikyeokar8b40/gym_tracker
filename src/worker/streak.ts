import type { HeatDay, StreakDay, WorkoutStreak } from '../shared/types'

const DAY_MS = 86_400_000
const WINDOW_DAYS = 90
/** A 5–6 day/week lifter must not lose a streak over a weekend. */
const REST_DAYS_ALLOWED = 2
const DEFAULT_WEEKLY_TARGET = 5
const DEFAULT_TZ_OFFSET = 330

/** `tz_offset` is minutes east of UTC (IST = 330), so a set at 01:00 IST counts today. */
const localDay = (at: number, tzOffset: number) =>
  new Date(at + tzOffset * 60_000).toISOString().slice(0, 10)

const dayNumber = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS)

const shiftDay = (date: string, days: number) => {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

type DayTotals = { sets: number; volume: number }

export type StreakOptions = {
  tzOffsetMinutes?: number
  weeklyTarget?: number
  windowDays?: number
}

/**
 * Training streak and the last 90 days for the heatmap.
 *
 * A day counts when it has at least one completed set: a logged set on a
 * workout session or a quick set on a movement page (`progress`). Sessions with
 * no completed set do not stretch a streak.
 *
 * Consecutive training days are chained while at most two full rest days sit
 * between them, so a 5–6 day/week lifter keeps their streak over a rest day.
 * The streak only resets to zero once more than two full days have passed since
 * the last logged workout.
 */
export async function workoutStreak(
  db: D1Database,
  userId: string,
  options: StreakOptions = {},
): Promise<WorkoutStreak> {
  const tzOffset = Number.isFinite(options.tzOffsetMinutes)
    ? (options.tzOffsetMinutes as number)
    : DEFAULT_TZ_OFFSET
  const windowDays = Math.max(7, Math.min(365, options.windowDays ?? WINDOW_DAYS))
  const weeklyTarget = Math.round(
    Math.max(1, Math.min(7, options.weeklyTarget ?? DEFAULT_WEEKLY_TARGET)),
  )

  const [sessions, quick] = await Promise.all([
    db
      .prepare(
        `SELECT w.session_date AS day,
                COUNT(s.id) AS sets,
                COALESCE(SUM(s.weight_kg * s.reps), 0) AS volume
         FROM workout_sessions w
         JOIN workout_sets s ON s.session_id = w.id AND s.set_type != 'warmup'
         WHERE w.user_id = ?
         GROUP BY w.session_date`,
      )
      .bind(userId)
      .all<{ day: string; sets: number; volume: number }>(),
    db
      .prepare(
        `SELECT p.logged_at AS at, p.weight_kg AS weight, p.reps AS reps
         FROM progress p
         JOIN members m ON m.id = p.member_id
         WHERE m.user_sub = ? AND p.exercise_id IS NOT NULL
           AND p.weight_kg IS NOT NULL AND p.reps IS NOT NULL
           AND p.logged_at >= ?`,
      )
      .bind(userId, Date.now() - 400 * DAY_MS)
      .all<{ at: number; weight: number; reps: number }>(),
  ])

  const totals = new Map<string, DayTotals>()
  const add = (day: string, sets: number, volume: number) => {
    const current = totals.get(day) ?? { sets: 0, volume: 0 }
    current.sets += sets
    current.volume += volume
    totals.set(day, current)
  }
  for (const row of sessions.results)
    add(String(row.day), Number(row.sets ?? 0), Number(row.volume ?? 0))
  for (const row of quick.results) {
    // A quick set has no sets table, so it counts as one completed set.
    const day = localDay(Number(row.at), tzOffset)
    add(day, 1, Number(row.weight ?? 0) * Number(row.reps ?? 0))
  }

  const trained = [...totals.keys()].sort()
  const today = localDay(Date.now(), tzOffset)

  // Current run: every logged workout, bridged by up to two rest days.
  let current = 0
  const last = trained[trained.length - 1]
  if (last && dayNumber(today) - dayNumber(last) <= REST_DAYS_ALLOWED) {
    current = 1
    for (let index = trained.length - 1; index > 0; index -= 1) {
      const gap = dayNumber(trained[index]!) - dayNumber(trained[index - 1]!)
      if (gap > REST_DAYS_ALLOWED + 1) break
      current += 1
    }
  }

  let longest = 0
  let run = 0
  for (let index = 0; index < trained.length; index += 1) {
    const gap = index === 0 ? 0 : dayNumber(trained[index]!) - dayNumber(trained[index - 1]!)
    run = index > 0 && gap <= REST_DAYS_ALLOWED + 1 ? run + 1 : 1
    if (run > longest) longest = run
  }

  const days: StreakDay[] = []
  const heatmap: HeatDay[] = []
  const start = shiftDay(today, -(windowDays - 1))
  for (let index = 0; index < windowDays; index += 1) {
    const date = shiftDay(start, index)
    const day = totals.get(date)
    days.push({ date, sets: day?.sets ?? 0, logged: Boolean(day) })
    heatmap.push({
      date,
      setsCount: day?.sets ?? 0,
      volumeKg: Math.round(day?.volume ?? 0),
    })
  }

  // The calendar week, Monday first, for the "M T W T F S S" tracker.
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const monday = shiftDay(today, -weekday)
  const week = Array.from({ length: 7 }, (_, index) => shiftDay(monday, index))
  const weekDays = week.map((date) => Boolean(totals.get(date)))
  const weekSets = week
    .filter((date) => date <= today)
    .reduce((sum, date) => sum + (totals.get(date)?.sets ?? 0), 0)

  return {
    current,
    longest,
    trainedToday: Boolean(totals.get(today)),
    weekSets,
    totalDays: trained.length,
    days,
    weekProgress: {
      days: weekDays,
      completedCount: weekDays.filter(Boolean).length,
      weeklyTarget,
    },
    heatmap,
    restDaysAllowed: REST_DAYS_ALLOWED,
  }
}
