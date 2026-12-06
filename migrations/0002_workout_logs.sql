-- 0002 — Day-wise workout logging (Jefit-style splits, sessions, sets).
--
-- `exercise_id` values are the catalogue ids shipped in `public/exercises.json`
-- (for example `Bench_Press`), so a movement needs no local table. `user_id`
-- is the signed-in account id; it maps to `members.user_sub` in the app.
--
-- Apply with:
--   Local:  npx wrangler d1 execute web-app --local  --file=./migrations/0002_workout_logs.sql
--   Remote: npx wrangler d1 execute web-app --remote --file=./migrations/0002_workout_logs.sql
--
-- The Worker also creates these tables on first boot (see src/worker/logs.ts),
-- so this file is safe to run more than once.

-- Reusable day-wise templates, e.g. "Push — Chest & Triceps" on Monday.
CREATE TABLE IF NOT EXISTS workout_routines (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  day_of_week INTEGER, -- 0 = Sunday … 6 = Saturday, NULL = unscheduled
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS workout_routines_user
  ON workout_routines(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS routine_exercises (
  id TEXT PRIMARY KEY,
  routine_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  target_sets INTEGER NOT NULL DEFAULT 3,
  target_reps INTEGER NOT NULL DEFAULT 10,
  default_rest_sec INTEGER NOT NULL DEFAULT 90,
  UNIQUE (routine_id, exercise_id)
);

CREATE INDEX IF NOT EXISTS routine_exercises_routine
  ON routine_exercises(routine_id, order_index);

-- One logged day. A member normally has a single session per calendar day.
CREATE TABLE IF NOT EXISTS workout_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_date TEXT NOT NULL, -- YYYY-MM-DD
  routine_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  duration_sec INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE INDEX IF NOT EXISTS workout_sessions_user_date
  ON workout_sessions(user_id, session_date DESC);

-- Which movements a session contains, in display order. Kept separate from
-- workout_sets so an exercise added to today's log survives before its first set.
CREATE TABLE IF NOT EXISTS workout_session_exercises (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  target_sets INTEGER NOT NULL DEFAULT 3,
  target_reps INTEGER NOT NULL DEFAULT 10,
  default_rest_sec INTEGER NOT NULL DEFAULT 90,
  UNIQUE (session_id, exercise_id)
);

CREATE INDEX IF NOT EXISTS workout_session_exercises_session
  ON workout_session_exercises(session_id, order_index);

-- Granular set tracking. estimated_1rm uses Epley: weight * (1 + reps / 30).
CREATE TABLE IF NOT EXISTS workout_sets (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  set_number INTEGER NOT NULL DEFAULT 1,
  set_type TEXT NOT NULL DEFAULT 'working', -- warmup | working | dropset | failure
  weight_kg REAL NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  rpe REAL,
  estimated_1rm REAL NOT NULL DEFAULT 0,
  is_pr INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS workout_sets_session
  ON workout_sets(session_id, exercise_id, set_number);

CREATE INDEX IF NOT EXISTS workout_sets_exercise
  ON workout_sets(exercise_id, completed_at DESC);
