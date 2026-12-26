-- Tracks whether a member has already received the IRONHOUSE welcome email.
-- Safe to apply on existing production D1 databases.

ALTER TABLE members ADD COLUMN welcome_sent_at INTEGER;
