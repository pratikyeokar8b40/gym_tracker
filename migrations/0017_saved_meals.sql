-- Reusable multi-item meals a member saves once and adds in one tap.
--
-- Apply against a hosted database:
--   npx wrangler d1 execute web-app --remote --file=migrations/0017_saved_meals.sql
-- Or against the local dev database:
--   npx wrangler d1 execute web-app --local  --file=migrations/0017_saved_meals.sql
--
-- The Worker also creates these on cold start (see src/worker/db.ts + src/worker/diet.ts).

CREATE TABLE IF NOT EXISTS saved_meals (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS saved_meals_member ON saved_meals(member_id, created_at DESC);

CREATE TABLE IF NOT EXISTS saved_meal_items (
  id TEXT PRIMARY KEY,
  saved_meal_id TEXT NOT NULL,
  food_id TEXT,
  custom_food_id TEXT,
  name TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  grams REAL NOT NULL,
  calories REAL NOT NULL,
  protein_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  fiber_g REAL NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS saved_meal_items_meal ON saved_meal_items(saved_meal_id, position);
