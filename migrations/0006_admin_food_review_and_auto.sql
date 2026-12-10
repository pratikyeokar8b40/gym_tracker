-- Migration 0006: Admin food search review & automated food ingestion tracking
CREATE TABLE IF NOT EXISTS food_search_logs (
  id TEXT PRIMARY KEY,
  query TEXT NOT NULL,
  display_query TEXT NOT NULL,
  member_id TEXT NOT NULL,
  d1_count INTEGER NOT NULL DEFAULT 0,
  external_added INTEGER NOT NULL DEFAULT 0,
  top_food_id TEXT NOT NULL DEFAULT '',
  top_food_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'matched',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS food_search_logs_status_time
  ON food_search_logs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS food_search_logs_query
  ON food_search_logs(query, created_at DESC);
