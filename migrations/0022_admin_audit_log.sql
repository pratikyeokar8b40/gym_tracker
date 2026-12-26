-- Admin audit trail for sensitive mutations (role changes, deletions, plan updates, broadcasts).
-- Safe to apply on existing production D1 databases.

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS admin_audit_log_created ON admin_audit_log(created_at DESC);
