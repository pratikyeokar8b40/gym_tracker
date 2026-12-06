-- 0003 — Read-through nutrition cache (zero-cost packaged-food lookups).
--
-- The app ships ~5,000 Indian staples and dishes in `src/worker/data/foods.json`.
-- Anything packaged is fetched once from Open Food Facts and kept here, keyed by
-- barcode (`barcode:<code>`) or query (`search:<term>`), so the second lookup is
-- a local D1 read and the app needs no paid nutrition API or key.
--
-- Apply with:
--   Local:  npx wrangler d1 execute web-app --local  --file=./migrations/0003_nutrition_tracker.sql
--   Remote: npx wrangler d1 execute web-app --remote --file=./migrations/0003_nutrition_tracker.sql
--
-- The Worker also creates this table on first boot (see src/worker/nutrition.ts),
-- so this file is safe to run more than once.

CREATE TABLE IF NOT EXISTS nutrition_cache (
  key TEXT PRIMARY KEY, -- 'barcode:8901058000019' or 'search:protein bar'
  kind TEXT NOT NULL, -- 'product' | 'search'
  payload TEXT NOT NULL, -- JSON: NutritionProduct or NutritionProduct[]
  fetched_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS nutrition_cache_fetched
  ON nutrition_cache(fetched_at DESC);
