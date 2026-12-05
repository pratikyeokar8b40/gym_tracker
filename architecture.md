# Architecture

IRONHOUSE is one repository with three delivery targets: a Cloudflare
Worker site (the source of truth), a Vercel-hosted copy of the browser app,
and an Android package built with Capacitor. The browser never talks to D1
directly; every read and write goes through the Worker's `/api/*` routes.

## Runtime topology

```
                 ┌─────────────────────────────┐
                 │  Browser / Android WebView  │
                 │  React 19 + Vite SPA        │
                 └──────────────┬──────────────┘
                                │ same-origin /api/* (or VITE_API_ORIGIN on Android)
                 ┌──────────────▼──────────────┐
                 │  Worker (Hono)              │
                 │  src/worker/app.ts          │
                 │  auth + validation + API    │
                 └───────┬──────────┬──────────┘
                         │          │
                ┌────────▼───┐  ┌───▼─────────────┐
                │ D1 database│  │ Static assets     │
                │ DB binding │  │ ASSETS binding    │
                └────────────┘  └───────────────────┘
```

| Target | Frontend | API | Data |
| --- | --- | --- | --- |
| Local dev | Vite dev server on `127.0.0.1` | Worker from `@cloudflare/vite-plugin` | Local Miniflare D1 |
| Cloudflare Sites | `dist/client` via `ASSETS` | Same Worker | Provisioned D1 `DB` |
| Vercel | `dist/client`, SPA rewrite | `api/[...path].js` proxy | Forwarded to the deployed Worker |
| Android | Bundled `dist/client` in the WebView | Same Worker via `VITE_API_ORIGIN` | Cloudflare D1 |

`deploy.json` describes the Cloudflare deployment: Worker entry
`dist/web_app/index.js`, assets `dist/client`, SPA fallback. Vercel never runs
the Worker; `vercel.json` sets `outputDirectory: dist/client`, excludes
`/api/*` from the SPA rewrite and sends those paths to the Node function in
`api/[...path].js`.

## Repository map

| Path | Responsibility |
| --- | --- |
| `index.html` | HTML shell, fonts, root mount |
| `src/client/main.tsx` | Router shell (paths, header, mobile tab bar, footer), session loading |
| `src/client/core.tsx` | `api()` fetch helper with bearer token and API origin, `Link`, `usePath` |
| `src/client/pages/` | `Home`, `Library`, `Exercise`, `Leaderboard`, `Diet`, `Me`, `Admin`, `AdminDiet`, `Login`, `AuthCallback` |
| `src/client/supabase.ts` | Supabase client, Google OAuth, PKCE callback, profile sync, auth state |
| `src/client/native.ts` | Capacitor detection, deep-link URL, baked `VITE_API_ORIGIN` |
| `src/client/exerciseSearch.ts` | Exercise search wrapper over the shared engine |
| `src/client/style.css` | Desktop/global design system |
| `src/client/mobile.css` | Login, safe-area, bottom tab bar, phone layouts |
| `src/shared/config.ts` | Gym identity, points, diet goals, meals, protein ratio |
| `src/shared/types.ts` | Every API type shared by browser and Worker |
| `src/shared/search.ts` | Normalization, typo tolerance, synonyms, ranking, suggestion chips |
| `src/worker/index.ts` | Worker entry; runs Freebuff auth wrapper before `ASSETS` |
| `src/worker/app.ts` | Hono app, all routes, validation, report/PR logic |
| `src/worker/auth.ts` | Freebuff SDK, Supabase bearer verification, local preview, session mode |
| `src/worker/db.ts` | D1 schema and member/visit/progress/leaderboard queries |
| `src/worker/diet.ts` | Food seed data (5,469 rows), food search, diet day aggregation, bonus |
| `api/[...path].js` | Vercel serverless proxy to `API_ORIGIN` |
| `vite.vercel.config.ts` | Browser-only Vercel build |
| `scripts/postbuild.mjs` | Removes unsupported files from `dist` before Sites deploy |
| `tests/app.test.ts` | Miniflare D1 integration tests against the real Hono app |
| `public/exercises.json` | 876 movements with images and instructions |
| `android/` | Capacitor Android project |
| `supabase/schema.sql` | `profiles` table, new-user trigger, role guard, RLS |
| `.github/workflows/build-android-apk.yml` | Builds a debug APK (and optional signed release) |

## Request lifecycle

1. The React app reads `/api/session` on load. A signed-in session with a
   database fetches `/api/me` and the progress feed.
2. Every API response is `private, no-store`, requests larger than 16 KB are
   rejected with 413, and the first API middleware normalizes those headers.
3. `resolve()` authenticates the request, then enforces the same-origin rule
   for mutations. The packaged Android app is allowed to mutate from
   `https://localhost` with a Supabase bearer token.
4. `ensureSchema()` runs the idempotent DDL batch once per isolate and
   applies additive column upgrades for older local databases.
5. Local previews seed a clearly labelled demo gym only when the database is
   empty and the origin is loopback.
6. `bootstrapMember()` maps the token `sub` to a member row. The first account
   becomes the gym admin; a row pre-created by an admin with a matching email
   is claimed; everyone else starts inactive and appears in Admin for approval.
7. Routes scope every query by the authenticated member id. Member ids are
   never taken from the request body, and a foreign log id returns 404.

## API surface

| Route | Notes |
| --- | --- |
| `GET /api/health` | Liveness |
| `GET /api/session` | `{ user, mode, database }`; `mode` is `local`, `supabase`, `freebuff` or `setup` |
| `GET /api/public/summary` | Public occupancy, member count, weekly sessions, leaderboard |
| `GET /api/me` | Profile, points, streak, progress feed |
| `POST /api/me/checkin` / `checkout` | Floor visits; check-in is idempotent |
| `GET /api/me/sets?exerciseId=` | Best set and logged set count for one movement |
| `POST /api/me/progress` | Bodyweight, workout note or a weighted set; returns PR flag |
| `GET /api/foods?q=` | Search the 5,469-row food index |
| `GET /api/diet?date=` | Targets, plan, logs, totals, protein %, bonus, custom foods |
| `PUT /api/diet/targets` | Validated daily targets |
| `POST /api/diet/logs` / `DELETE /api/diet/logs/:id` | Log or remove a meal entry |
| `GET /POST /api/diet/custom-foods` | Private per-member dishes |
| `GET /POST /api/admin/members` | Owner-only roster and creation |
| `PATCH /DELETE /api/admin/members/:id` | Approve, change plan/role, remove all rows |
| `POST /api/admin/members/:id/checkin` | Front-desk check-in |
| `POST /api/admin/visits/:id/checkout` | Close a floor visit |
| `GET /api/admin/live` | Current floor list |
| `GET /api/admin/diet` | Today's nutrition summary for every member |
| `GET /api/admin/members/:id/diet` | One member's day |
| `POST /api/admin/members/:id/diet-plan` | Assign a plan, which becomes their targets |

Anything outside `/api/*` is served from `ASSETS` with SPA fallback.

## Authentication and identity

- **Freebuff SDK** (`@freebuff/auth`): enabled when `FREEBUFF_CLIENT_ID` and
  `APP_ORIGIN` are configured. `auth.wrap()` runs first in the Worker so the
  SDK's routes and refreshed cookies always win.
- **Supabase bearer**: `src/worker/auth.ts` verifies the token with
  `GET {SUPABASE_URL}/auth/v1/user` and the anon key. Revoked or expired tokens
  return null. This path needs `SUPABASE_URL` and `SUPABASE_ANON_KEY` on the
  Worker and the public Supabase variables at build time.
- **Local preview**: a loopback origin without auth configuration behaves as
  one clearly labelled `local-preview` identity. This fallback is impossible on a
  hosted origin or with partial auth configuration.
- The browser attaches the current Supabase access token through
  `authHeaders()`; the Android build redirects Google sign-in to the system
  browser and returns via `com.pratikyeokar.gymtracker://auth/callback`.

## D1 schema

`members`, `visits`, `progress`, plus the diet schema (`foods`,
`diet_targets`, `diet_logs`, `custom_foods`, `diet_plans`, `diet_bonus`).
Details live in `src/worker/db.ts` and `src/worker/diet.ts`.

- Ownership is enforced by predicates (`WHERE member_id = ? AND id = ?`), not by
  trusting client input.
- `members.nickname` is unique (case-insensitive); an admin-created row starts
  unclaimed (`user_sub IS NULL`) and is claimed by matching email on first
  sign-in.
- Schema creation is a single `db.batch()`, cached per isolate in a `WeakMap`.
  Older local databases get additive `ALTER TABLE` upgrades.
- Visits older than five hours with no checkout are ignored for occupancy, and
  the "inside" state is derived from the newest open visit.

## Progression and points

- A set is stored with `weight_kg` and `reps`; a PR is reported when its
  Epley estimate `weight × (1 + reps / 30)` beats the member's previous best
  for that exercise (with a 0.01 guard for floating point).
- Points are `10 × visits + 5 × logged sessions + 10 × protein days` over 30
  days. The leaderboard filters zero-point rows and sorts by points, then
  visits.

## Nutrition

- Food macros are stored per 100 g. `serving_grams` gives one household
  portion (katori, piece, serving) and a log stores both the entered quantity
  and the computed grams.
- Totals scale every macro by `grams / 100`; the day's `proteinPct` compares
  logged protein to the member's target.
- A protein day is awarded once per day at 90 % of the protein target
  (`PROTEIN_TARGET_RATIO`), adds 10 board points, and is stored in
  `diet_bonus` so a second meal cannot award it again.
- Members own their custom foods and logs; staff can read logs and assign
  plans, but cannot edit a member's log.

## Search pipeline

One engine in `src/shared/search.ts` powers exercises and foods:

1. Normalize: NFD, strip accents, lowercase, drop apostrophes, non-alphanumeric
   to spaces. Then singularize (`ies` → `y`, `ves` → `f`, `es` after
   `ch/sh/x/z/ss/o`, trailing `s` except `ss`/`us`).
2. Score: exact title 160; phrase inside a name 110 (suppressed for broad
   synonym words); broad terms weigh name 6 / extra 3.2, narrow synonym terms
   weigh name 1.8 / extra 4.2; a synonym scores `max(name, extra) × 2.2 ×
   rank`, where rank decays 3 % per listed synonym (capped at eight).
3. Typo tolerance fills in only when nothing matched directly: similarity is the
   best of Dice bigrams and Levenshtein, accepted at ≥ 0.6 with a shared first
   two letters or an adjacent swap, ≥ 0.78 when lengths differ by two.
4. Every matched token adds a 24-point full-coverage bonus, or a pro-rata part.
5. Results are sorted by score with ties keeping caller order (files are
   pre-sorted by popularity). No score at all → fallback to the popular items.
6. `exact` is true when any word matched a name, muscle, category or
   equipment. When it is false, the UI shows "similar matches" and one-click
   chips built from the query's synonyms and corrected typos.

Exercise-specific filters: the pool excludes `category === 'stretching'` unless
the query mentions stretch, mobility, flexibility or warm-up; the wrapper adds
popular fallback chips (Squat, Bench press, Deadlift, Pull-up, Plank,
Dumbbell). Foods are searched in memory from the shipped seed, so the diet
search does not depend on a D1 `LIKE` scan.

## Build and deployment paths

- Cloudflare: `bun run build` → Vite + Worker build → `bun scripts/postbuild.mjs`
  → `dist/`; `deploy.json` uploads `dist/client` and
  `dist/web_app/index.js`.
- Vercel: `bun run build:vercel` → browser-only `vite.vercel.config.ts` →
  `dist/client`, no Worker code. The proxy function needs `API_ORIGIN`.
- Android: `bun run cap:sync` copies `dist/client` into the Capacitor project;
  the GitHub workflow builds the APK.
- Environment variables:
  - Browser: `NEXT_PUBLIC_SUPABASE_URL`,
    `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Vite names and the anon key are
    accepted), `VITE_API_ORIGIN` for the packaged app.
  - Vercel server-only: `API_ORIGIN`.
  - Worker secrets: `SUPABASE_URL`, `SUPABASE_ANON_KEY`; Sites injects
    `FREEBUFF_CLIENT_ID`, `FREEBUFF_ISSUER`, `APP_ORIGIN`, `DB`, `ASSETS`.

## Verification

`bun run typecheck` (two tsconfigs), `bun test` (Miniflare-backed D1, ten
tests), `bun run build`, `bun run build:vercel`, and `bun x cap sync android`.
The tests exercise auth refusals, membership approval, check-in/out, progress
validation and scoring, member management, origin and size limits, the seeded
food datasets, diet targets and logs, the protein bonus and cross-member
isolation.
