-- Mandatory IN/OUT biometric punch ingestion for the eSSL device.
--
-- Apply against a hosted database:
--   npx wrangler d1 execute web-app --remote --file=migrations/0013_essl_punches.sql
-- Or against the local dev database:
--   npx wrangler d1 execute web-app --local  --file=migrations/0013_essl_punches.sql
--
-- The Worker also creates these tables on cold start (see src/worker/db.ts), so
-- running this file is only needed for a database that is already live.

-- Every punch the device reports. `device_log_id` is the device's own log id
-- and is unique, so a retried webhook never double-counts a punch.
CREATE TABLE IF NOT EXISTS essl_punches (
  id TEXT PRIMARY KEY,
  device_log_id TEXT NOT NULL,
  device_id TEXT NOT NULL DEFAULT '',
  biometric_user_id TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT '',
  punched_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'essl',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS essl_punches_device_log ON essl_punches(device_log_id);
CREATE INDEX IF NOT EXISTS essl_punches_user_time ON essl_punches(biometric_user_id, punched_at DESC);

-- One row per badge: the live floor state derived from the punch stream.
CREATE TABLE IF NOT EXISTS gym_presence (
  biometric_user_id TEXT PRIMARY KEY,
  is_inside INTEGER NOT NULL DEFAULT 0,
  last_punch_at INTEGER NOT NULL,
  last_direction TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gym_presence_inside ON gym_presence(is_inside);
