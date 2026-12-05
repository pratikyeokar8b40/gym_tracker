# IRONHOUSE

A single-gym tracker for the floor, the roster and the food. Live occupancy,
check-in and check-out, a roster with approvals and a points board, 876
movements with start/finish photos and a best-set record, and an Indian-food
diet log with targets and a daily protein bonus.

The theme is fixed: Obsidian Black `#090B0A`, Carbon Slate `#121614`, Electric
Lime `#82D616` and Cyber Yellow `#FACC15`.

## Features

- **Floor** — who is inside now, today's sessions and the weekly board.
- **Roster** — points over 30 days, visits, logged sessions and protein days;
  rank one in cyber yellow.
- **Movements** — 876 exercises, muscle/equipment/category filters, anatomy
  map, instructions, start/finish images, best set and estimated 1RM PRs.
- **Nutrition** — 5,469 Indian foods with katori/piece/serving units, goals
  (cut, bulk, maintain), per-meal logs, day totals, one bonus protein day and
  private custom dishes.
- **Admin** — approve members, change plan/role, front-desk check-in, live
  floor, every member's diet, and assigned diet plans.
- **Search everywhere** — lowercase/plural/hyphen normalization, gym and
  Indian-kitchen synonyms, typo tolerance, similar-match notices and
  one-click chips. There is no blank "0 results" screen.

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19, Vite 8, TypeScript, Lucide icons |
| Server | Hono 4 on a Cloudflare Worker |
| Database | Cloudflare D1 (SQLite) |
| Sign-in | Supabase Google OAuth + email, or Freebuff SDK on Sites |
| Mobile | Capacitor 9, Android WebView, GitHub Actions APK |
| Hosting | Cloudflare Sites (source of truth) and/or Vercel (browser + proxy) |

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
bun run typecheck   # browser + worker TypeScript
bun test             # Miniflare D1 integration tests
bun run build        # Cloudflare Worker + assets
bun run build:vercel  # browser-only Vercel build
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

The app builds and runs without Supabase configured: the login screen explains
the missing setup instead of failing the build. The browser build bakes the
public Supabase values at build time, so add them before deploying.

## Project layout

```
.
├── src/
│   ├── client/          React shell, pages, styles, Supabase, native helpers
│   ├── shared/          config, types, search engine
│   └── worker/          Hono app, auth, D1 schema and queries, diet data
├── public/              exercises.json (876 movements)
├── api/                 Vercel /api proxy function
├── scripts/             postbuild cleanup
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

All routes live under `/api` on the Worker. Reads are public only for
`/api/health`, `/api/public/summary` and `/api/session`; everything else needs
a signed-in member, and admin routes need the `admin` role. Mutations are
same-origin (or bearer-only from the packaged Android app) and responses are
private/no-store. See `architecture.md` for the full endpoint list, ownership
rules and the D1 schema.

## Deploy

**Vercel** — import `pratikyeokar8b40/gym_tracker`, name it
**ironhouse-gym-tracker**, add the Supabase variables and server-only
`API_ORIGIN`, then deploy. Full steps: [`VERCEL_DEPLOY.md`](VERCEL_DEPLOY.md).

**Cloudflare Sites** — publish with `deploy.json`, attach the D1 `DB` binding
and the Supabase secrets. See the Publish section at the end of
`MOBILE_APK_SETUP.md`.

**Android** — push to `main` and download the debug APK from the Actions
artifact, or run the documented Capacitor/Gradle steps. Full steps:
[`MOBILE_APK_SETUP.md`](MOBILE_APK_SETUP.md).

The repository is deployment-ready and all local checks pass. Publishing from
the development machine is what remains: it needs the owner's Vercel/Cloudflare
account access and `API_ORIGIN`, none of which belong in the repository.

## Documentation

- [`architecture.md`](architecture.md) — runtime topology, API, auth, data,
  search, build and verification.
- [`design.md`](design.md) — colours, type, layout, components, motion and
  accessibility.
- [`memory.md`](memory.md) — decisions, constraints and project status.
- [`phases.md`](phases.md) — completed, current and planned work.
- [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md) — movement anatomy
  paths, exercise photos and GIF sources.

## Credits

Exercise names, instructions and photos come from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db); muscle contour
geometry from [body-muscles](https://github.com/vulovix/body-muscles) (Apache
2.0); optional movement GIFs through
[ExerciseGymGifsDB](https://github.com/JahelCuadrado/ExerciseGymGifsDB). Food
rows are seeded from the ifct2017, Open Food Calories and Sangat Food DB
datasets inside `src/worker/diet.ts`.
