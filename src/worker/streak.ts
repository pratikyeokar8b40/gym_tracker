import type { StreakDay, WorkoutStreak } from '../shared/types'

const DAY_MS = 86_400_000
const WINDOW_DAYS = 90

/** Day strings use the gym's IST calendar, matching `today()` in diet.ts. */
const istDay = (at: number) =>
  new Date(at + 330 * 60 * 1000).toISOString().slice(0, 10)

const shiftDay = (date: string, days: number) => {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

/**
 * Training streak and the last 90 days for the heatmap.
 *
 * A day counts when it has a workout session (even with no sets logged yet) or
 * a quick set on a movement page (`progress`), so both loggers feed the streak.
 * The streak survives "today not trained yet" by starting at yesterday.
 */
export async function workoutStreak(
  db: D1Database,
  userId: string,
  windowDays = WINDOW_DAYS,
): Promise<WorkoutStreak> {
  const [sessions, quick] = await Promise.all([
    db
      .prepare(
        `SELECT w.session_date AS day, COUNT(s.id) AS sets
         FROM workout_sessions w
         LEFT JOIN workout_sets s
           ON s.session_id = w.id AND s.set_type != 'warmup'
         WHERE w.user_id = ?
         GROUP BY w.session_date`,
      )
      .bind(userId)
      .all<{ day: string; sets: number }>(),
    db
      .prepare(
        `SELECT p.logged_at AS at FROM progress p
         JOIN members m ON m.id = p.member_id
         WHERE m.user_sub = ? AND p.exercise_id IS NOT NULL
           AND p.weight_kg IS NOT NULL AND p.reps IS NOT NULL
           AND p.logged_at >= ?`,
      )
      .bind(userId, Date.now() - 400 * DAY_MS)
      .all<{ at: number }>(),
  ])

  const setsByDay = new Map<string, number>()
  for (const row of sessions.results)
    setsByDay.set(row.day, (setsByDay.get(row.day) ?? 0) + Number(row.sets ?? 0))
  for (const row of quick.results) {
    const day = istDay(Number(row.at))
    setsByDay.set(day, (setsByDay.get(day) ?? 0) + 1)
  }
  const trained = new Set(setsByDay.keys())

  const today = istDay(Date.now())
  const anchor = trained.has(today) ? today : shiftDay(today, -1)
  let current = 0
  while (trained.has(shiftDay(anchor, -current))) current += 1

  const ordered = [...trained].sort()
  let longest = 0
  let run = 0
  let previous = ''
  for (const day of ordered) {
    run = previous && shiftDay(previous, 1) === day ? run + 1 : 1
    if (run > longest) longest = run
    previous = day
  }

  const days: StreakDay[] = []
  const start = shiftDay(today, -(windowDays - 1))
  for (let index = 0; index < windowDays; index += 1) {
    const date = shiftDay(start, index)
    days.push({
      date,
      sets: setsByDay.get(date) ?? 0,
      logged: trained.has(date),
    })
  }

  const weekStart = shiftDay(today, -6)
  const weekSets = days
    .filter((day) => day.date >= weekStart)
    .reduce((sum, day) => sum + day.sets, 0)

  return {
    current,
    longest,
    trainedToday: trained.has(today),
    weekSets,
    totalDays: ordered.length,
    days,
  }
}
