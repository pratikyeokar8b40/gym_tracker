CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'app',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  reply TEXT NOT NULL DEFAULT '',
  replied_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS suggestions_member ON suggestions(member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS suggestions_status ON suggestions(status, created_at DESC);
