# IRONHOUSE

A single-gym tracker for the floor, the roster, the workout and the food.
Live occupancy and check-in, a roster that waits for admin approval, a 30-day
points board, 1,325 movements with form GIFs and estimated 1RM, and an Indian
diet log with household units, barcode lookup and a daily protein bonus.

The gym in this build is IRONHOUSE in Pune (capacity 60, open 5:30 am–11:00 pm).
Change the strings in `src/shared/config.ts` to point the same app at another
single gym.

The theme is fixed: Obsidian Black `#090B0A`, Carbon Slate `#121614`, Electric
Lime `#82D616` and Cyber Yellow `#FACC15`.

## Features

- **Home** — who is inside now against gym capacity (calm, moderate, peak),
  self check-in and check-out, and today's public summary.
- **Ranking** — points over 30 days: 10 per visit, 5 per logged session,
  10 per protein day. Rank one is cyber yellow.
- **Movements** — 1,325 exercises, each with a form GIF. Muscle, equipment and
  category filters, an anatomy map, instructions, best set and an Epley
  estimated 1RM.
- **Workout plan** — day sessions, set types (warmup, working, drop set,
  failure), saved routines, previous-session numbers, a rest timer, a streak
  that follows IST, and an offline queue that syncs when the connection returns.
- **Diet** — 5,469 seeded foods plus a curated Indian patch (home meals,
  restaurant dishes, Indo-Chinese and supplements). Units include gram, katori,
  piece and serving. Goals are cut, bulk and maintain, with optional targets
  from body stats. Per-meal logs, water, copy yesterday, private custom dishes,
  barcode scan, and one protein-day bonus at 90% of the protein target. A miss
  can be filled from Open Food Facts or USDA and saved into the catalog.
- **Profile** — body stats used for those calorie and macro targets.
- **Admin** — approve members, change plan and role, front-desk check-in, the
  live floor, every member's diet, assigned diet plans, and a queue of food
  searches that missed the catalog.
- **Search** — one engine for exercises and foods: lowercase, plural and hyphen
  normalization, gym and Indian-kitchen synonyms, typo tolerance, a
  similar-match notice and one-click chips. There is no blank "0 results"
  screen.
- **Install** — a PWA, plus an Android APK (current release 1.7) that the
  Worker can force-update before an old build continues.

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19, Vite 8, TypeScript, Lucide icons |
| Server | Hono 4 on a Cloudflare Worker |
| Database | Cloudflare D1 (SQLite) |
| Sign-in | Supabase Google OAuth and email. Optional Freebuff SDK when the Worker is published on Cloudflare Sites |
| Food lookup | Open Food Facts (world and India); USDA FoodData Central when `USDA_API_KEY` is set |
| Mobile | Capacitor 9 Android WebView. GitHub Actions builds the APK |
| Hosting | Vercel serves the browser app and proxies `/api` to the Worker. The Worker and D1 are the source of truth |

Live browser origin allowlisted in the Worker:
`https://gym-tracker-zeta-blond-19.vercel.app`.
API origin referenced by the Vercel build:
`https://web-app.pratikyeokar8b40.workers.dev`.

## Quick start

```sh
bun install
bun run dev
```

Open the URL Vite prints (it binds `127.0.0.1`, usually port 5173). A loopback
preview shows a labelled **Local preview** identity and seeds a demo gym into
the local D1 database the first time. The first account is the gym admin; later
accounts wait in **Admin** for approval.

On Windows you can double-click `run.bat` (default `dev`; also `build`, `check`,
`preview`, `install`), or type `run.bat build` in a terminal.

```sh
bun run typecheck    # browser + worker TypeScript
bun test             # Miniflare D1 integration tests
bun run build        # Cloudflare Worker + assets
bun run build:vercel # browser-only Vercel build
bun x cap sync android
```

## Environment variables

Copy the names from `.env.example`; never commit values.

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | browser build, Vercel, Actions | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser build, Vercel, Actions | public anon/publishable key |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | local dev | same values, Vite names |
| `VITE_API_ORIGIN` | Android build only | deployed Worker origin (no trailing slash) |
| `API_ORIGIN` | Vercel server only | deployed Worker origin for the `/api` proxy |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Worker secrets | verify bearer tokens in the Worker |
| `USDA_API_KEY` | Worker secret, optional | USDA fallback when a food search misses |
| `MIN_ANDROID_BUILD`, `APK_DOWNLOAD_URL` | Worker, optional | force an old APK to update |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Worker secrets | free Web Push (VAPID). Generate with `npx web-push generate-vapid-keys`, then `wrangler secret put VAPID_PUBLIC_KEY`, `wrangler secret put VAPID_PRIVATE_KEY`, and set `VAPID_SUBJECT` to `mailto:you@example.com` (or an https URL). Push is skipped when these are unset. |
| `FREEBUFF_CLIENT_ID`, `FREEBUFF_ISSUER`, `APP_ORIGIN` | Cloudflare Sites, optional | Freebuff sign-in |

The app builds and runs without Supabase configured: the login screen explains
the missing setup instead of failing the build. The browser build bakes the
public Supabase values at build time, so add them before deploying.

## Project layout

```
.
├── src/
│   ├── client/          React shell, pages, styles, Supabase, native helpers
│   ├── shared/          config, types, search, nutrition math, app version
│   ├── data/            exercise GIF map
│   └── worker/          Hono app, auth, D1, workouts, diet, nutrition lookup
├── public/              exercises.json (1,325 movements), PWA manifest, service worker
├── api/                 Vercel /api proxy function
├── scripts/             postbuild, food build, GIF sync, icons
├── tests/               Miniflare D1 integration tests
├── supabase/            schema.sql (profiles, trigger, RLS)
├── android/             Capacitor Android project
├── .github/workflows/   Build Android APK
├── deploy.json          Cloudflare Sites deploy manifest
├── vercel.json          Vercel build, SPA rewrite, headers
├── vite.vercel.config.ts browser-only build
├── wrangler.jsonc       Worker + local D1 (development)
├── capacitor.config.ts  Android app settings
├── architecture.md      runtime, API, data, search, deployment
├── design.md            palette, type, layout, components, motion
├── memory.md            decisions, data facts, status, open items
├── phases.md            completed, current and planned phases
├── VERCEL_DEPLOY.md     Vercel import and environment steps
└── MOBILE_APK_SETUP.md  Supabase, Capacitor and APK steps
```

## Search behaviour

| Query | Result |
| --- | --- |
| `bicep` | biceps curls (`biceps` normalized to `bicep`) |
| `pushup` | push-up movements (hyphen ignored) |
| `lat`, `pulldwn` | lats and lat-pulldown movements |
| `bnech`, `sqaut` | Barbell Bench Press / Barbell Full Squat, with a "similar matches" notice and `Bench` / `Squat` chips |
| `back`, `chest`, `leg`, `shoulder`, `abs` | rows/pulldowns/deadlifts, bench/fly/push-ups, squats/lunges/leg press, presses/raises, planks/crunches/leg raises |
| `dal`, `roti`, `chiken`, `panner` | lentils, flatbreads, chicken, paneer (Indian synonyms and typo tolerance) |

If nothing matches directly, the view keeps the most popular items with a clear
notice and one-click chips rather than an empty list. Exact details are in
`architecture.md`.

## API

All routes live under `/api` on the Worker. Vercel forwards them with
`api/[...path].js`. Public reads are `/api/health`, `/api/session`,
`/api/public/summary` and `/api/app-version`. Everything else needs a signed-in
member, and admin routes need the `admin` role.

Workout routes are under `/api/logs` and `/api/workout` (the same handlers).
Diet routes are under `/api/diet` and `/api/nutrition`. Mutations are
same-origin, or bearer-only from the packaged Android app and the allowlisted
web origins. Responses are private/no-store. See `architecture.md` for
ownership rules and the D1 schema. That document still describes an earlier
route list; the Worker in `src/worker/app.ts` is the current surface.

## Deploy

**Vercel (live browser)** — the production origin allowlisted in the Worker is
`https://gym-tracker-zeta-blond-19.vercel.app`. The project name used for
import is **ironhouse-gym-tracker**. It needs the public Supabase variables
and the server-only `API_ORIGIN`. Full steps:
[`VERCEL_DEPLOY.md`](VERCEL_DEPLOY.md).

**Cloudflare Worker (live API and database)** — D1 is attached as `DB`.
Worker secrets are `SUPABASE_URL` and `SUPABASE_ANON_KEY`. `deploy.json`
publishes the Worker plus assets to Cloudflare Sites when you want the
browser on the same origin as the API. See the Publish section at the end of
[`MOBILE_APK_SETUP.md`](MOBILE_APK_SETUP.md).

**Android** — push to `main` and download the APK from the Actions artifact,
or follow [`MOBILE_APK_SETUP.md`](MOBILE_APK_SETUP.md). Keep
`src/shared/appVersion.ts` aligned with `android/app/build.gradle` so an old
install is asked to update.

## Documentation

- [`architecture.md`](architecture.md) — runtime topology, API, auth, data,
  search, build and verification.
- [`design.md`](design.md) — colours, type, layout, components, motion and
  accessibility.
- [`memory.md`](memory.md) — decisions, constraints and project status.
- [`phases.md`](phases.md) — completed, current and planned work.
- [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md) — anatomy paths and
  nutrition dataset credits. The GIF section there still describes an older
  133-clip set; the catalog in this tree is the 1,325-GIF set below.

## Credits

Exercise names, instructions and form GIFs come from
[hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset),
linked through jsDelivr (`src/data/exerciseGifMap.ts`,
`scripts/sync-exercise-gifs.mjs`). Muscle contour geometry comes from
[body-muscles](https://github.com/vulovix/body-muscles) (Apache 2.0).

Food rows are seeded from ifct2017, Open Food Calories and Sangat Food DB
(`src/worker/data/foods.json`, 5,469 rows), then patched with curated Indian
home, restaurant, Indo-Chinese and supplement dishes. Packaged products can
also be cached from [Open Food Facts](https://world.openfoodfacts.org) and, when
configured, [USDA FoodData Central](https://fdc.nal.usda.gov).
