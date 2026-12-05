# Memory

Durable notes for anyone (human or agent) continuing this repository. Keep it
current: update the status and open items at the end of each phase.

## What this project is

- Product: **IRONHOUSE**, a single-gym tracker: floor occupancy, member roster,
  876-movement exercise library, workout/set logging with estimated 1RM, a
  points leaderboard, and Indian-food diet tracking with a protein bonus.
- Repository: `pratikyeokar8b40/gym_tracker`, local path
  `C:\Desktop\Gym tracker`.
- Chosen Vercel project name: **ironhouse-gym-tracker** (the repository name
  does not change).
- Theme is fixed: Obsidian Black `#090B0A`, Carbon Slate `#121614`, Electric
  Lime `#82D616`, Cyber Yellow `#FACC15`. Do not reskin it.

## Decisions that should not be relitigated

- **Cloudflare Worker + D1 is the source of truth.** Vercel hosts the browser
  build and proxies `/api/*` through `api/[...path].js`, because Vercel cannot
  run this D1 database or the Worker directly.
- **One shared search engine** (`src/shared/search.ts`) for exercises and foods.
  Do not add a second matching implementation or a server-side `LIKE` search for
  foods; the 5,469-row seed is searched in memory.
- **Search must never dead-end.** Every search returns either matching items or
  the closest/popular items with a notice and suggestion chips.
- **Typo matching only fills in when no direct match exists.** Allowing it to
  compete with direct matches made every item containing "leg" tie and broke
  ordering (`leg` returned curls before squats, `pulldwn` returned a pull-through
  band movement first).
- **Synonym weights**: broad muscle words (chest, back, leg, arm, abs) weigh
  name 6 / extra 3.2, while words with their own synonym list weigh name 1.8 /
  extra 4.2. A synonym scores `max(name, extra) × 2.2 × rank` — never sum name
  and extra, which over-weighted equipment names.
- **Synonym order is a relevance order.** The first listed movement for a body
  part wins (`leg` → squat, lunge, press, rdl, deadlift, curl...), ranked down
  3 % per entry, capped at eight.
- **Stretching is excluded** from the exercise pool unless the query mentions
  stretch, mobility, flexibility or warm-up; otherwise "chest" surfaced chest
  stretches above bench presses.
- **Bare "raise" was removed** from the abs synonyms; it surfaced shoulder and
  calf raises for "abs".
- **Membership rule**: the first account is the gym admin; later accounts are
  inactive until an admin approves them; an admin-created row is claimed by
  matching email on first sign-in. Admin routes require `role === 'admin'`.
- **Ownership rule**: the member id is never read from the request body. Every
  query predicates on the authenticated member; a foreign log id answers 404.
- **Local preview only** seeds demo data and uses the `local-preview` identity.
  This never happens on a hosted origin or with partial auth configuration.
- **Auth order**: Freebuff SDK wrap (if configured) → Supabase bearer
  verification → local preview fallback → otherwise 401.
- **Vite env prefix** is `['VITE_', 'NEXT_PUBLIC_']` so both naming styles
  work. Supabase is optional at build time; the app must still build and show a
  clear setup state without it.
- **Android OAuth uses the system browser** and returns through
  `com.pratikyeokar.gymtracker://auth/callback`; Google blocks embedded
  webviews. `allowNavigation` stays empty.

## Data facts

- `public/exercises.json`: 876 exercises with `force`, `level`, `mechanic`,
  `equipment`, `primaryMuscles`, `secondaryMuscles`, `instructions`,
  `category`, `images`, optional `gifUrl`.
- Food seed: 5,469 rows in `src/worker/diet.ts`, with sources `ifct2017`,
  `open-food-calories` and `sangat-food-db`, macros per 100 g.
- Points: visit 10, logged set 5, protein day 10, over a 30-day window.
- Protein bonus triggers once per day at ≥ 90 % of the protein target.
- Visits left open for more than five hours stop counting toward occupancy.
- Diet days use IST (`istDay`); the client-facing date is `YYYY-MM-DD`.
- Demo seed: 18 members, derived visits/progress, three people on the floor.

## Verification workflow

- Use the bundled runtime: `"$FREEBUFF_BUN"` when `bun` is not on `PATH`.
  Bash is Git Bash on Windows, so use POSIX commands.
- Checks, in this order and each with its own exit code:
  `"$FREEBUFF_BUN" run typecheck`, `"$FREEBUFF_BUN" test`,
  `"$FREEBUFF_BUN" run build`, `"$FREEBUFF_BUN" run build:vercel`,
  `"$FREEBUFF_BUN" x cap sync android`.
- `bun test` runs ten Miniflare-backed D1 integration tests (about 14 s, 84
  assertions); the food seed test needs the longer timeout.
- `bun run dev` serves the Worker and Vite on `127.0.0.1` (Vite prints the
  port; 5173 can be busy). A loopback preview uses the labelled Local preview
  identity.
- Do not read `.env` contents, print keys, or commit any secret.

## Status (as of 2026-12-05)

- Typecheck, ten tests, Cloudflare build, Vercel browser build and
  `cap sync android` all pass.
- Search probes after the last tuning pass: `leg` → full squats first;
  `chest` → chest presses first; `pulldwn` → lat pulldowns (31 matches);
  `bnech` → Barbell Bench Press with a `Bench` chip; `sqaut` → Barbell Full
  Squat with a `Squat` chip; `abs` → ab crunch/roller first; `chiken` →
  chicken foods with a `Chicken` chip; `panner` → Paneer; `dal`/`roti`/`oats`
  exact hits.
- **Not deployed to Vercel from this machine**: no Vercel CLI, token, linked
  project, or `API_ORIGIN` was available. `VERCEL_DEPLOY.md` contains the
  owner steps and `vercel.json` is ready; importing the repository and adding
  the Supabase variables plus `API_ORIGIN` is the remaining action.
- Not published to Cloudflare Sites from here either; `deploy.json` is ready
  for the Publish flow.

## Removed from the working tree

- `wger-master/` (an unused upstream Django clone, 1,295 tracked files) was
  deleted. It is recoverable from git history with
  `git restore --source=HEAD -- wger-master` until the deletion is committed.
- `dist/` and `.wrangler/` (build output and local Miniflare state, both
  gitignored) were deleted; both are regenerated by the build and dev server.
- `android/app/src/main/assets/public/` (the 1.8 MB generated copy of the web
  build) and the empty `android/app/build/` output directory were deleted.
  `bun run cap:sync` regenerates the assets before a Gradle build.
- `node_modules/`, `android/` (except its generated assets/build output),
  `api/`, `supabase/`, `public/`, `scripts/`, `tests/`, `LICENSES/` and the
  guides are required; do not remove them.
- `public/images/floor.jpg` and `public/images/grip.jpg` are used by Home and
  Login but are still untracked; commit them with the rest or a fresh clone
  loses the photos.

## Open items

- Deploy to Vercel once the owner supplies the account access and `API_ORIGIN`.
- Publish the Cloudflare site with its D1 database and Supabase worker secrets.
- Re-run the post-deploy search checks (`sqaut`, `bnech`, `pushup`, `bicep`,
  `back`, `dal`) on the live domain.
- If search relevance changes again, re-run typo and broad-term probes before
  finishing; do not tune only one query.
- Optional: attribute the three food seed datasets in
  `THIRD-PARTY-NOTICES.md` if the repository is distributed publicly.
