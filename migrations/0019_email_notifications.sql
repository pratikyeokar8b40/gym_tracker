-- Live email notification tracking & opt-out preference.
-- Safe to apply on existing production D1 databases.

ALTER TABLE members ADD COLUMN email_opt_out INTEGER NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN last_email_nudge_at INTEGER;
