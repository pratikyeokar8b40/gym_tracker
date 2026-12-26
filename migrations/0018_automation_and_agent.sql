-- Layer 1 Automation & Layer 2 Command Agent schema additions.
-- Safe to apply on existing production D1 databases.

ALTER TABLE visits ADD COLUMN auto_checked_out INTEGER NOT NULL DEFAULT 0;

ALTER TABLE members ADD COLUMN plan_expires_at INTEGER;
ALTER TABLE members ADD COLUMN last_churn_nudge_at INTEGER;
ALTER TABLE members ADD COLUMN diet_pref TEXT NOT NULL DEFAULT 'any';

CREATE TABLE IF NOT EXISTS member_rankings (
  member_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  visits_30 INTEGER NOT NULL DEFAULT 0,
  logs_30 INTEGER NOT NULL DEFAULT 0,
  protein_days_30 INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  rank INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS member_rankings_rank ON member_rankings(rank ASC);

CREATE TABLE IF NOT EXISTS member_briefs (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  bullets_json TEXT NOT NULL,
  stats_json TEXT NOT NULL DEFAULT '{}',
  dismissed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (member_id, week_key)
);

CREATE INDEX IF NOT EXISTS member_briefs_member ON member_briefs(member_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sponsor_events (
  id TEXT PRIMARY KEY,
  sponsor_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  member_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sponsor_events_sponsor ON sponsor_events(sponsor_name, event_type, created_at DESC);
