import type {
  DayLog,
  ExerciseHistory,
  HistoryPoint,
  PreviousSession,
  RoutineExercise,
  SetType,
  SessionStats,
  WorkoutRoutine,
  WorkoutSession,
  WorkoutSet,
} from '../shared/types'

/**
 * Day-wise workout log tables. Mirrors migrations/0002_workout_logs.sql so a
 * fresh local database (or a hosted one where the migration was not run by
 * hand) still works on the first request.
 */
export const workoutSchema = [
  `CREATE TABLE IF NOT EXISTS workout_routines (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    day_of_week INTEGER,
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS workout_routines_user ON workout_routines(user_id, created_at DESC)',
  `CREATE TABLE IF NOT EXISTS routine_exercises (
    id TEXT PRIMARY KEY,
    routine_id TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    target_sets INTEGER NOT NULL DEFAULT 3,
    target_reps INTEGER NOT NULL DEFAULT 10,
    default_rest_sec INTEGER NOT NULL DEFAULT 90,
    UNIQUE (routine_id, exercise_id)
  )`,
  'CREATE INDEX IF NOT EXISTS routine_exercises_routine ON routine_exercises(routine_id, order_index)',
  `CREATE TABLE IF NOT EXISTS workout_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    session_date TEXT NOT NULL,
    routine_id TEXT,
    title TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    duration_sec INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL,
    completed_at INTEGER
  )`,
  'CREATE INDEX IF NOT EXISTS workout_sessions_user_date ON workout_sessions(user_id, session_date DESC)',
  `CREATE TABLE IF NOT EXISTS workout_session_exercises (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    target_sets INTEGER NOT NULL DEFAULT 3,
    target_reps INTEGER NOT NULL DEFAULT 10,
    default_rest_sec INTEGER NOT NULL DEFAULT 90,
    UNIQUE (session_id, exercise_id)
  )`,
  'CREATE INDEX IF NOT EXISTS workout_session_exercises_session ON workout_session_exercises(session_id, order_index)',
  `CREATE TABLE IF NOT EXISTS workout_sets (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    set_number INTEGER NOT NULL DEFAULT 1,
    set_type TEXT NOT NULL DEFAULT 'working',
    weight_kg REAL NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    rpe REAL,
    estimated_1rm REAL NOT NULL DEFAULT 0,
    is_pr INTEGER NOT NULL DEFAULT 0,
    completed_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS workout_sets_session ON workout_sets(session_id, exercise_id, set_number)',
  'CREATE INDEX IF NOT EXISTS workout_sets_exercise ON workout_sets(exercise_id, completed_at DESC)',
]

/** Epley: the estimate every set and record is compared by. */
export const estimatedOneRm = (weightKg: number, reps: number) =>
  Math.round(weightKg * (1 + reps / 30) * 10) / 10

const SET_TYPES: SetType[] = ['warmup', 'working', 'dropset', 'failure']

export const isSetType = (value: unknown): value is SetType =>
  typeof value === 'string' && SET_TYPES.includes(value as SetType)

type SessionRow = {
  id: string
  session_date: string
  routine_id: string | null
  title: string
  notes: string
  duration_sec: number
  started_at: number
  completed_at: number | null
}

type MembershipRow = {
  session_id: string
  exercise_id: string
  order_index: number
  target_sets: number
  target_reps: number
  default_rest_sec: number
}

type SetRow = {
  id: string
  session_id: string
  exercise_id: string
  set_number: number
  set_type: SetType
  weight_kg: number
  reps: number
  rpe: number | null
  estimated_1rm: number
  is_pr: number
  completed_at: number
}

const toSet = (row: SetRow): WorkoutSet => ({
  id: row.id,
  sessionId: row.session_id,
  exerciseId: row.exercise_id,
  setNumber: row.set_number,
  setType: row.set_type,
  weightKg: row.weight_kg,
  reps: row.reps,
  rpe: row.rpe,
  estimated1rm: row.estimated_1rm,
  isPr: row.is_pr === 1,
  completedAt: row.completed_at,
})

const toSession = (row: SessionRow): WorkoutSession => ({
  id: row.id,
  date: row.session_date,
  routineId: row.routine_id,
  title: row.title,
  notes: row.notes,
  durationSec: row.duration_sec,
  startedAt: row.started_at,
  completedAt: row.completed_at,
  exercises: [],
})

function statsOf(sessions: WorkoutSession[]): SessionStats {
  let exercises = 0
  let workingSets = 0
  let volumeKg = 0
  let prs = 0
  for (const session of sessions) {
    exercises += session.exercises.length
    for (const exercise of session.exercises)
      for (const set of exercise.sets) {
        if (set.isPr) prs += 1
        if (set.setType === 'warmup') continue
        workingSets += 1
        volumeKg += set.weightKg * set.reps
      }
  }
  return {
    exercises,
    workingSets,
    volumeKg: Math.round(volumeKg),
    prs,
  }
}

/** Sets from the most recent earlier session that trained this movement. */
async function previousSession(
  db: D1Database,
  userId: string,
  exerciseId: string,
  beforeDate: string,
): Promise<PreviousSession | null> {
  const latest = await db
    .prepare(
      `SELECT w.session_date AS date
       FROM workout_sets s JOIN workout_sessions w ON w.id = s.session_id
       WHERE w.user_id = ? AND s.exercise_id = ? AND w.session_date < ?
       ORDER BY w.session_date DESC LIMIT 1`,
    )
    .bind(userId, exerciseId, beforeDate)
    .first<{ date: string }>()
  if (!latest) return null
  const rows = await db
    .prepare(
      `SELECT s.weight_kg, s.reps, s.set_type FROM workout_sets s
       JOIN workout_sessions w ON w.id = s.session_id
       WHERE w.user_id = ? AND s.exercise_id = ? AND w.session_date = ?
       ORDER BY s.set_number, s.completed_at`,
    )
    .bind(userId, exerciseId, latest.date)
    .all<{ weight_kg: number; reps: number; set_type: SetType }>()
  return {
    date: latest.date,
    sets: rows.results.map((row) => ({
      weightKg: row.weight_kg,
      reps: row.reps,
      setType: row.set_type,
    })),
  }
}

/**
 * The last few sessions' best estimated 1RM for one movement, oldest first.
 * The mobile log renders it as a 40×16 sparkline in the card header.
 */
async function recentBest1rm(
  db: D1Database,
  userId: string,
  exerciseId: string,
  until: string,
  limit = 6,
): Promise<{ date: string; best1rm: number }[]> {
  const rows = await db
    .prepare(
      `SELECT w.session_date AS date, MAX(s.estimated_1rm) AS best
       FROM workout_sets s JOIN workout_sessions w ON w.id = s.session_id
       WHERE w.user_id = ? AND s.exercise_id = ? AND s.set_type != 'warmup'
         AND w.session_date <= ?
       GROUP BY w.session_date
       ORDER BY w.session_date DESC LIMIT ?`,
    )
    .bind(userId, exerciseId, until, limit)
    .all<{ date: string; best: number }>()
  return rows.results
    .reverse()
    .map((row) => ({ date: row.date, best1rm: Number(row.best) || 0 }))
}

/**
 * One calendar day: its sessions with every movement and set, the dates in
 * that month that have a log (for the calendar dots) and the day's totals.
 */
export async function dayLog(
  db: D1Database,
  userId: string,
  date: string,
): Promise<DayLog> {
  const [sessions, memberships, sets, logged] = await Promise.all([
    db
      .prepare(
        `SELECT id, session_date, routine_id, title, notes, duration_sec,
                started_at, completed_at
         FROM workout_sessions WHERE user_id = ? AND session_date = ?
         ORDER BY started_at`,
      )
      .bind(userId, date)
      .all<SessionRow>(),
    db
      .prepare(
        `SELECT e.session_id, e.exercise_id, e.order_index, e.target_sets,
                e.target_reps, e.default_rest_sec
         FROM workout_session_exercises e
         JOIN workout_sessions w ON w.id = e.session_id
         WHERE w.user_id = ? AND w.session_date = ?
         ORDER BY e.order_index, e.exercise_id`,
      )
      .bind(userId, date)
      .all<MembershipRow>(),
    db
      .prepare(
        `SELECT s.id, s.session_id, s.exercise_id, s.set_number, s.set_type,
                s.weight_kg, s.reps, s.rpe, s.estimated_1rm, s.is_pr, s.completed_at
         FROM workout_sets s JOIN workout_sessions w ON w.id = s.session_id
         WHERE w.user_id = ? AND w.session_date = ?
         ORDER BY s.set_number, s.completed_at`,
      )
      .bind(userId, date)
      .all<SetRow>(),
    db
      .prepare(
        `SELECT DISTINCT session_date FROM workout_sessions
         WHERE user_id = ? AND substr(session_date, 1, 7) = ?
         ORDER BY session_date`,
      )
      .bind(userId, date.slice(0, 7))
      .all<{ session_date: string }>(),
  ])

  const byId = new Map<string, WorkoutSession>()
  for (const row of sessions.results) byId.set(row.id, toSession(row))

  const setsFor = new Map<string, WorkoutSet[]>()
  for (const row of sets.results) {
    const key = `${row.session_id}|${row.exercise_id}`
    const list = setsFor.get(key) ?? []
    list.push(toSet(row))
    setsFor.set(key, list)
  }

  for (const row of memberships.results) {
    const session = byId.get(row.session_id)
    if (!session) continue
    const key = `${row.session_id}|${row.exercise_id}`
    session.exercises.push({
      exerciseId: row.exercise_id,
      orderIndex: row.order_index,
      targetSets: row.target_sets,
      targetReps: row.target_reps,
      defaultRestSec: row.default_rest_sec,
      sets: setsFor.get(key) ?? [],
      previous: null,
    })
    setsFor.delete(key)
  }
  // A movement can only hold sets (older data or a race); never drop it.
  for (const [key, list] of setsFor) {
    const [sessionId, exerciseId] = key.split('|') as [string, string]
    const session = byId.get(sessionId)
    if (!session) continue
    session.exercises.push({
      exerciseId,
      orderIndex: session.exercises.length,
      targetSets: 3,
      targetReps: 10,
      defaultRestSec: 90,
      sets: list,
      previous: null,
    })
  }

  const ordered = [...byId.values()]
  await Promise.all(
    ordered.flatMap((session) =>
      session.exercises.map(async (exercise) => {
        const [previous, recent] = await Promise.all([
          previousSession(db, userId, exercise.exerciseId, date),
          recentBest1rm(db, userId, exercise.exerciseId, date),
        ])
        exercise.previous = previous
        exercise.recent = recent
      }),
    ),
  )

  return {
    date,
    sessions: ordered,
    daysWithWorkouts: logged.results.map((row) => row.session_date),
    stats: statsOf(ordered),
  }
}

export async function sessionDate(
  db: D1Database,
  userId: string,
  sessionId: string,
): Promise<string | null> {
  const row = await db
    .prepare('SELECT session_date FROM workout_sessions WHERE id = ? AND user_id = ?')
    .bind(sessionId, userId)
    .first<{ session_date: string }>()
  return row?.session_date ?? null
}

async function copyRoutineIntoSession(
  db: D1Database,
  sessionId: string,
  routineId: string,
) {
  const rows = await db
    .prepare(
      `SELECT exercise_id, order_index, target_sets, target_reps, default_rest_sec
       FROM routine_exercises WHERE routine_id = ? ORDER BY order_index`,
    )
    .bind(routineId)
    .all<MembershipRow>()
  if (!rows.results.length) return
  await db.batch(
    rows.results.map((row) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO workout_session_exercises
            (id, session_id, exercise_id, order_index, target_sets, target_reps, default_rest_sec)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          sessionId,
          row.exercise_id,
          row.order_index,
          row.target_sets,
          row.target_reps,
          row.default_rest_sec,
        ),
    ),
  )
}

async function copyLastSessionExercises(
  db: D1Database,
  userId: string,
  targetSessionId: string,
  beforeDate: string,
): Promise<string | null> {
  const prev = await db
    .prepare(
      `SELECT ws.id, ws.title
       FROM workout_sessions ws
       WHERE ws.user_id = ? AND ws.session_date < ?
         AND EXISTS (SELECT 1 FROM workout_session_exercises wse WHERE wse.session_id = ws.id)
       ORDER BY ws.session_date DESC, ws.started_at DESC
       LIMIT 1`,
    )
    .bind(userId, beforeDate)
    .first<{ id: string; title: string }>()
  if (!prev) return null
  const exercises = await db
    .prepare(
      `SELECT exercise_id, order_index, target_sets, target_reps, default_rest_sec
       FROM workout_session_exercises
       WHERE session_id = ?
       ORDER BY order_index`,
    )
    .bind(prev.id)
    .all<Record<string, unknown>>()
  if (!exercises.results.length) return null
  await db.batch(
    exercises.results.map((ex, idx) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO workout_session_exercises
            (id, session_id, exercise_id, order_index, target_sets, target_reps, default_rest_sec)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          targetSessionId,
          String(ex.exercise_id),
          idx,
          Number(ex.target_sets ?? 3),
          Number(ex.target_reps ?? 10),
          Number(ex.default_rest_sec ?? 90),
        ),
    ),
  )
  return prev.title || 'Last workout'
}

export async function openSession(
  db: D1Database,
  userId: string,
  date: string,
  title: string,
  routineId: string | null,
  repeatLast = false,
): Promise<{ id: string; created: boolean }> {
  let effectiveTitle = title
  if (!effectiveTitle && routineId) {
    const routine = await db
      .prepare('SELECT name FROM workout_routines WHERE id = ? AND user_id = ?')
      .bind(routineId, userId)
      .first<{ name: string }>()
    if (routine?.name) effectiveTitle = routine.name
  }

  const existing = await db
    .prepare(
      'SELECT id, title FROM workout_sessions WHERE user_id = ? AND session_date = ? ORDER BY started_at LIMIT 1',
    )
    .bind(userId, date)
    .first<{ id: string; title: string }>()
  if (existing) {
    if (routineId) {
      const count = await db
        .prepare('SELECT COUNT(*) AS n FROM workout_session_exercises WHERE session_id = ?')
        .bind(existing.id)
        .first<{ n: number }>()
      if ((count?.n ?? 0) === 0) {
        await copyRoutineIntoSession(db, existing.id, routineId)
        await db
          .prepare('UPDATE workout_sessions SET routine_id = ?, title = ? WHERE id = ?')
          .bind(routineId, existing.title || effectiveTitle, existing.id)
          .run()
      }
    } else if (repeatLast) {
      const count = await db
        .prepare('SELECT COUNT(*) AS n FROM workout_session_exercises WHERE session_id = ?')
        .bind(existing.id)
        .first<{ n: number }>()
      if ((count?.n ?? 0) === 0) {
        const copiedTitle = await copyLastSessionExercises(db, userId, existing.id, date)
        if (copiedTitle) {
          await db
            .prepare('UPDATE workout_sessions SET title = ? WHERE id = ?')
            .bind(existing.title || copiedTitle, existing.id)
            .run()
        }
      }
    }
    return { id: existing.id, created: false }
  }

  const id = crypto.randomUUID()
  await db
    .prepare(
      `INSERT INTO workout_sessions (id, user_id, session_date, routine_id, title,
        notes, duration_sec, started_at, completed_at)
       VALUES (?, ?, ?, ?, ?, '', 0, ?, NULL)`,
    )
    .bind(id, userId, date, routineId, effectiveTitle, Date.now())
    .run()

  if (routineId) {
    await copyRoutineIntoSession(db, id, routineId)
  } else if (repeatLast) {
    const copiedTitle = await copyLastSessionExercises(db, userId, id, date)
    if (copiedTitle && !effectiveTitle) {
      await db
        .prepare('UPDATE workout_sessions SET title = ? WHERE id = ?')
        .bind(copiedTitle, id)
        .run()
    }
  }
  return { id, created: true }
}

export async function updateSession(
  db: D1Database,
  userId: string,
  sessionId: string,
  patch: {
    title?: string
    notes?: string
    completed?: boolean
    durationSec?: number
  },
): Promise<string | null> {
  const row = await db
    .prepare(
      'SELECT id, session_date, title, notes, duration_sec, started_at, completed_at FROM workout_sessions WHERE id = ? AND user_id = ?',
    )
    .bind(sessionId, userId)
    .first<SessionRow>()
  if (!row) return null
  const title = patch.title !== undefined ? patch.title : row.title
  const notes = patch.notes !== undefined ? patch.notes : row.notes
  let completedAt = row.completed_at
  let durationSec = row.duration_sec
  if (patch.completed === true) {
    const now = Date.now()
    completedAt = now
    durationSec =
      patch.durationSec !== undefined
        ? patch.durationSec
        : Math.max(60, Math.round((now - row.started_at) / 1000))
  } else if (patch.completed === false) {
    completedAt = null
    if (patch.durationSec !== undefined) durationSec = patch.durationSec
  } else if (patch.durationSec !== undefined) {
    durationSec = patch.durationSec
  }
  await db
    .prepare(
      'UPDATE workout_sessions SET title = ?, notes = ?, duration_sec = ?, completed_at = ? WHERE id = ? AND user_id = ?',
    )
    .bind(title, notes, durationSec, completedAt, sessionId, userId)
    .run()
  return row.session_date
}

export async function deleteSession(
  db: D1Database,
  userId: string,
  sessionId: string,
): Promise<string | null> {
  const row = await db
    .prepare('SELECT session_date FROM workout_sessions WHERE id = ? AND user_id = ?')
    .bind(sessionId, userId)
    .first<{ session_date: string }>()
  if (!row) return null
  await db.batch([
    db.prepare('DELETE FROM workout_sets WHERE session_id = ?').bind(sessionId),
    db.prepare('DELETE FROM workout_session_exercises WHERE session_id = ?').bind(sessionId),
    db.prepare('DELETE FROM workout_sessions WHERE id = ? AND user_id = ?').bind(sessionId, userId),
  ])
  return row.session_date
}

/** Adds movements to a session in one trip, keeping the chosen order. */
export async function addExercises(
  db: D1Database,
  sessionId: string,
  exerciseIds: string[],
): Promise<number> {
  const last = await db
    .prepare(
      'SELECT COALESCE(MAX(order_index), -1) AS n FROM workout_session_exercises WHERE session_id = ?',
    )
    .bind(sessionId)
    .first<{ n: number }>()
  let order = (last?.n ?? -1) + 1
  let added = 0
  for (const exerciseId of exerciseIds) {
    const result = await db
      .prepare(
        `INSERT OR IGNORE INTO workout_session_exercises
          (id, session_id, exercise_id, order_index, target_sets, target_reps, default_rest_sec)
         VALUES (?, ?, ?, ?, 3, 10, 90)`,
      )
      .bind(crypto.randomUUID(), sessionId, exerciseId, order)
      .run()
    if (result.meta.changes) added += 1
    order += 1
  }
  return added
}

export async function updateSessionExercise(
  db: D1Database,
  userId: string,
  sessionId: string,
  exerciseId: string,
  patch: { targetSets?: number; targetReps?: number; defaultRestSec?: number },
): Promise<boolean> {
  const owner = await db
    .prepare('SELECT id FROM workout_sessions WHERE id = ? AND user_id = ?')
    .bind(sessionId, userId)
    .first<{ id: string }>()
  if (!owner) return false
  const existing = await db
    .prepare(
      'SELECT target_sets, target_reps, default_rest_sec FROM workout_session_exercises WHERE session_id = ? AND exercise_id = ?',
    )
    .bind(sessionId, exerciseId)
    .first<{ target_sets: number; target_reps: number; default_rest_sec: number }>()
  if (!existing) return false
  await db
    .prepare(
      'UPDATE workout_session_exercises SET target_sets = ?, target_reps = ?, default_rest_sec = ? WHERE session_id = ? AND exercise_id = ?',
    )
    .bind(
      patch.targetSets ?? existing.target_sets,
      patch.targetReps ?? existing.target_reps,
      patch.defaultRestSec ?? existing.default_rest_sec,
      sessionId,
      exerciseId,
    )
    .run()
  return true
}

export type SavedSet = {
  set: WorkoutSet
  pr: boolean
  best: { weightKg: number; reps: number; estimated1rm: number } | null
}

/**
 * Logs a new set or updates one. A set is a PR when it beats the account's
 * all-time estimated 1RM or top weight for the movement. Warm-ups never are.
 */
export async function saveSet(
  db: D1Database,
  userId: string,
  input: {
    id?: string
    sessionId: string
    exerciseId: string
    setNumber?: number
    setType: SetType
    weightKg: number
    reps: number
    rpe: number | null
  },
): Promise<SavedSet | null> {
  const owner = await db
    .prepare('SELECT id FROM workout_sessions WHERE id = ? AND user_id = ?')
    .bind(input.sessionId, userId)
    .first<{ id: string }>()
  if (!owner) return null

  if (input.id) {
    const existing = await db
      .prepare('SELECT session_id FROM workout_sets WHERE id = ?')
      .bind(input.id)
      .first<{ session_id: string }>()
    if (!existing || existing.session_id !== input.sessionId) return null
  }

  // Records also cover the quick set log on a movement page (the `progress`
  // table), so the two loggers agree on what counts as a personal best.
  const history = await db
    .prepare(
      `SELECT COUNT(*) AS n,
              COALESCE(MAX(e1rm), 0) AS e1rm,
              COALESCE(MAX(weight_kg), 0) AS weight
       FROM (
         SELECT s.estimated_1rm AS e1rm, s.weight_kg
         FROM workout_sets s JOIN workout_sessions w ON w.id = s.session_id
         WHERE w.user_id = ? AND s.exercise_id = ? AND s.set_type != 'warmup'
           AND s.id != ?
         UNION ALL
         SELECT p.weight_kg * (1 + p.reps / 30.0) AS e1rm, p.weight_kg
         FROM progress p JOIN members m ON m.id = p.member_id
         WHERE m.user_sub = ? AND p.exercise_id = ?
           AND p.weight_kg IS NOT NULL AND p.reps IS NOT NULL
       )`,
    )
    .bind(userId, input.exerciseId, input.id ?? '', userId, input.exerciseId)
    .first<{ n: number; e1rm: number; weight: number }>()

  const estimated1rm = estimatedOneRm(input.weightKg, input.reps)
  const previousBest = history?.n ?? 0
  const pr =
    input.setType !== 'warmup' &&
    estimated1rm > (history?.e1rm ?? 0) + 0.01 &&
    previousBest > 0

  let setNumber = input.setNumber
  if (!setNumber) {
    if (input.id) {
      const current = await db
        .prepare('SELECT set_number FROM workout_sets WHERE id = ?')
        .bind(input.id)
        .first<{ set_number: number }>()
      setNumber = current?.set_number ?? 1
    } else {
      const last = await db
        .prepare(
          'SELECT COALESCE(MAX(set_number), 0) AS n FROM workout_sets WHERE session_id = ? AND exercise_id = ?',
        )
        .bind(input.sessionId, input.exerciseId)
        .first<{ n: number }>()
      setNumber = (last?.n ?? 0) + 1
    }
  }

  await db
    .prepare(
      `INSERT OR IGNORE INTO workout_session_exercises
        (id, session_id, exercise_id, order_index, target_sets, target_reps, default_rest_sec)
       VALUES (?, ?, ?, (SELECT COALESCE(MAX(order_index), -1) + 1
          FROM workout_session_exercises WHERE session_id = ?), 3, 10, 90)`,
    )
    .bind(crypto.randomUUID(), input.sessionId, input.exerciseId, input.sessionId)
    .run()

  const id = input.id ?? crypto.randomUUID()
  const completedAt = Date.now()
  if (input.id) {
    await db
      .prepare(
        `UPDATE workout_sets SET set_number = ?, set_type = ?, weight_kg = ?,
          reps = ?, rpe = ?, estimated_1rm = ?, is_pr = ?, completed_at = ?
         WHERE id = ?`,
      )
      .bind(
        setNumber,
        input.setType,
        input.weightKg,
        input.reps,
        input.rpe,
        estimated1rm,
        pr ? 1 : 0,
        completedAt,
        id,
      )
      .run()
  } else {
    await db
      .prepare(
        `INSERT INTO workout_sets (id, session_id, exercise_id, set_number, set_type,
          weight_kg, reps, rpe, estimated_1rm, is_pr, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.sessionId,
        input.exerciseId,
        setNumber,
        input.setType,
        input.weightKg,
        input.reps,
        input.rpe,
        estimated1rm,
        pr ? 1 : 0,
        completedAt,
      )
      .run()
  }

  return {
    set: {
      id,
      sessionId: input.sessionId,
      exerciseId: input.exerciseId,
      setNumber,
      setType: input.setType,
      weightKg: input.weightKg,
      reps: input.reps,
      rpe: input.rpe,
      estimated1rm,
      isPr: pr,
      completedAt,
    },
    pr,
    best: pr
      ? { weightKg: input.weightKg, reps: input.reps, estimated1rm }
      : null,
  }
}

export async function deleteSet(
  db: D1Database,
  userId: string,
  setId: string,
): Promise<string | null> {
  const row = await db
    .prepare(
      `DELETE FROM workout_sets
       WHERE id = ? AND session_id IN (SELECT id FROM workout_sessions WHERE user_id = ?)
       RETURNING session_id`,
    )
    .bind(setId, userId)
    .first<{ session_id: string }>()
  return row?.session_id ?? null
}

export async function deleteExercise(
  db: D1Database,
  userId: string,
  sessionId: string,
  exerciseId: string,
): Promise<boolean> {
  const owner = await db
    .prepare('SELECT id FROM workout_sessions WHERE id = ? AND user_id = ?')
    .bind(sessionId, userId)
    .first<{ id: string }>()
  if (!owner) return false
  await db.batch([
    db
      .prepare('DELETE FROM workout_sets WHERE session_id = ? AND exercise_id = ?')
      .bind(sessionId, exerciseId),
    db
      .prepare(
        'DELETE FROM workout_session_exercises WHERE session_id = ? AND exercise_id = ?',
      )
      .bind(sessionId, exerciseId),
  ])
  return true
}

/** Trend series, last session and all-time records for one movement (sessions + quick logs). */
export async function exerciseHistory(
  db: D1Database,
  userId: string,
  exerciseId: string,
): Promise<ExerciseHistory> {
  const rows = await db
    .prepare(
      `SELECT day AS date,
              COALESCE(MAX(weight_kg), 0) AS max_weight,
              COALESCE(MAX(e1rm), 0) AS max_e1rm,
              COALESCE(SUM(weight_kg * reps), 0) AS volume,
              COALESCE(MAX(reps), 0) AS best_reps
       FROM (
         SELECT w.session_date AS day, s.weight_kg, s.reps, s.estimated_1rm AS e1rm
         FROM workout_sets s JOIN workout_sessions w ON w.id = s.session_id
         WHERE w.user_id = ?1 AND s.exercise_id = ?2 AND s.set_type != 'warmup'
         UNION ALL
         SELECT date((p.logged_at / 1000) + 19800, 'unixepoch') AS day,
                p.weight_kg, p.reps,
                ROUND(p.weight_kg * (1 + p.reps / 30.0), 1) AS e1rm
         FROM progress p JOIN members m ON m.id = p.member_id
         WHERE m.user_sub = ?1 AND p.exercise_id = ?2
           AND p.weight_kg IS NOT NULL AND p.reps IS NOT NULL
       )
       GROUP BY day ORDER BY day`,
    )
    .bind(userId, exerciseId)
    .all<{
      date: string
      max_weight: number
      max_e1rm: number
      volume: number
      best_reps: number
    }>()

  const series: HistoryPoint[] = rows.results.map((row) => ({
    date: row.date,
    maxWeightKg: row.max_weight,
    estimated1rm: row.max_e1rm,
    totalVolumeKg: Math.round(row.volume),
    bestSetReps: row.best_reps,
  }))

  const last = series.length ? series[series.length - 1]! : null
  const lastSession = last
    ? await previousSession(db, userId, exerciseId, nextDay(last.date))
    : null

  return {
    exerciseId,
    lastSession,
    series,
    records: {
      maxWeightKg: Math.max(0, ...series.map((point) => point.maxWeightKg)),
      maxEstimated1rm: Math.max(0, ...series.map((point) => point.estimated1rm)),
      maxSessionVolumeKg: Math.max(0, ...series.map((point) => point.totalVolumeKg)),
      sessions: series.length,
    },
  }
}

const nextDay = (date: string) => {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + 1)
  return at.toISOString().slice(0, 10)
}

type RoutineRow = { id: string; name: string; day_of_week: number | null; created_at: number }

export async function listRoutines(
  db: D1Database,
  userId: string,
): Promise<WorkoutRoutine[]> {
  const [routines, exercises] = await Promise.all([
    db
      .prepare(
        `SELECT id, name, day_of_week, created_at FROM workout_routines
         WHERE user_id = ? ORDER BY day_of_week IS NULL, day_of_week, created_at`,
      )
      .bind(userId)
      .all<RoutineRow>(),
    db
      .prepare(
        `SELECT e.routine_id, e.exercise_id, e.order_index, e.target_sets,
                e.target_reps, e.default_rest_sec
         FROM routine_exercises e JOIN workout_routines r ON r.id = e.routine_id
         WHERE r.user_id = ? ORDER BY e.order_index`,
      )
      .bind(userId)
      .all<{
        routine_id: string
        exercise_id: string
        order_index: number
        target_sets: number
        target_reps: number
        default_rest_sec: number
      }>(),
  ])
  return routines.results.map((row) => ({
    id: row.id,
    name: row.name,
    dayOfWeek: row.day_of_week,
    createdAt: row.created_at,
    exercises: exercises.results
      .filter((exercise) => exercise.routine_id === row.id)
      .map(
        (exercise): RoutineExercise => ({
          exerciseId: exercise.exercise_id,
          orderIndex: exercise.order_index,
          targetSets: exercise.target_sets,
          targetReps: exercise.target_reps,
          defaultRestSec: exercise.default_rest_sec,
        }),
      ),
  }))
}

export async function createRoutine(
  db: D1Database,
  userId: string,
  input: {
    name: string
    dayOfWeek: number | null
    exercises: {
      exerciseId: string
      targetSets: number
      targetReps: number
      defaultRestSec: number
    }[]
  },
): Promise<WorkoutRoutine> {
  const id = crypto.randomUUID()
  const createdAt = Date.now()
  await db
    .prepare(
      'INSERT INTO workout_routines (id, user_id, name, day_of_week, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(id, userId, input.name, input.dayOfWeek, createdAt)
    .run()
  if (input.exercises.length) {
    await db.batch(
      input.exercises.map((exercise, index) =>
        db
          .prepare(
            `INSERT OR IGNORE INTO routine_exercises
              (id, routine_id, exercise_id, order_index, target_sets, target_reps, default_rest_sec)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            id,
            exercise.exerciseId,
            index,
            exercise.targetSets,
            exercise.targetReps,
            exercise.defaultRestSec,
          ),
      ),
    )
  }
  return {
    id,
    name: input.name,
    dayOfWeek: input.dayOfWeek,
    createdAt,
    exercises: input.exercises.map((exercise, index) => ({
      ...exercise,
      orderIndex: index,
    })),
  }
}

export async function deleteRoutine(
  db: D1Database,
  userId: string,
  routineId: string,
): Promise<boolean> {
  const owner = await db
    .prepare('SELECT id FROM workout_routines WHERE id = ? AND user_id = ?')
    .bind(routineId, userId)
    .first<{ id: string }>()
  if (!owner) return false
  await db.batch([
    db.prepare('DELETE FROM routine_exercises WHERE routine_id = ?').bind(routineId),
    db.prepare('DELETE FROM workout_routines WHERE id = ? AND user_id = ?').bind(routineId, userId),
  ])
  return true
}
