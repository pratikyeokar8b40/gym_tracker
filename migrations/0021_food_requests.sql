-- Smart missing-food discovery queue (pending items only; resolved/dismissed rows are hard-deleted).
-- Safe to apply on existing production D1 databases.

CREATE TABLE IF NOT EXISTS food_requests (
  id TEXT PRIMARY KEY,
  query TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  requested_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS food_requests_created ON food_requests(created_at DESC);
