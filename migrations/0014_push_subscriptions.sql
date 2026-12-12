CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS push_subscriptions_endpoint ON push_subscriptions(endpoint);