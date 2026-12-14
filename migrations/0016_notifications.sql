-- Notification roles, device labels and member reminder preferences.
--
-- Apply against a hosted database:
--   npx wrangler d1 execute web-app --remote --file=migrations/0016_notifications.sql
-- Or against the local dev database:
--   npx wrangler d1 execute web-app --local  --file=migrations/0016_notifications.sql
--
-- The Worker also creates/upgrades these on cold start (see src/worker/db.ts).

ALTER TABLE push_subscriptions ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
ALTER TABLE push_subscriptions ADD COLUMN device_label TEXT NOT NULL DEFAULT '';
ALTER TABLE push_subscriptions ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS push_subscriptions_role ON push_subscriptions(role);

CREATE TABLE IF NOT EXISTS member_notification_prefs (
  user_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  preferred_slot TEXT NOT NULL DEFAULT 'none',
  missed_slot_reminders INTEGER NOT NULL DEFAULT 1,
  streak_reminders INTEGER NOT NULL DEFAULT 1,
  last_reminded_date TEXT
);
