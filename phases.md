# Phases

Status legend: **Done** = shipped and verified; **Current** = under way;
**Next** = planned, needs the owner's decision or credentials.

## Phase 0 — Base workspace · Done

Cloudflare Worker + Vite + React + D1 starter, the studio design system, and
the navigation shell (Floor, Movements, Roster, Nutrition, My log, Admin).

## Phase 1 — Accounts and membership · Done

- Freebuff SDK auth wrapper, Supabase bearer verification, labelled local
  preview identity, and a session endpoint that reports the mode.
- First account becomes admin; later accounts wait for approval; admin-created
  rows are claimed by matching email.
- `/login` with Google OAuth and email/password fallback, `/auth/callback`,
  and the Capacitor deep link.
- `supabase/schema.sql` with `profiles`, new-user trigger, role guard and RLS.

## Phase 2 — Floor and roster · Done

- Public floor summary (occupancy, members, weekly sessions, leaderboard).
- Check-in/check-out, idempotent check-in, stale-open-visit handling.
- Leaderboard points and the 30-day window.
- Admin roster: create, approve, change plan/role, front-desk check-in,
  check-out, delete a member with their history.

## Phase 3 — Movement library and sets · Done

- 876 exercises with instructions, images, muscles and equipment filters.
- Exercise detail with anatomy map, best set and PR tracking.
- Progress logging (bodyweight, workout, note, weighted set) with validation
  and Epley 1RM PR detection.

## Phase 4 — Nutrition · Done

- 5,469-row seed (ifct2017, Open Food Calories, Sangat Food DB) with Indian
  household units (g, katori, piece, serving).
- Daily targets per goal (cut, bulk, maintain), meal logs, day totals.
- Protein bonus once per day at 90 % of target, plus private custom foods.
- Staff view: every member's day and assigned diet plans.

## Phase 5 — Search overhaul · Done

- Shared normalization, singularization, Dice + Levenshtein typo tolerance,
  gym and Indian-kitchen synonyms, popularity fallback.
- Similar-match notice and one-click suggestion chips in the library, exercise
  filters and diet search; no blank "0 results" state.
- Tuning fixes: typo matching no longer competes with direct matches; synonym
  name/extra weights no longer summed; synonym order ranks the intended
  movement first; stretching excluded from non-stretch searches; bare "raise"
  removed from the abs synonyms.
- Verified probes: `leg` → full squat first; `chest` → chest press first;
  `pulldwn` → lat pulldowns; `bnech`/`sqaut` → bench/squat with chips;
  `chiken`/`panner` → chicken/paneer with chips; `dal`/`roti` exact.

## Phase 6 — Android package · Done

- Capacitor config (`com.pratikyeokar.gymtracker`), committed `android/`
  project with the deep-link intent filter, and `mobile.css` (safe areas,
  bottom tab bar, thumb targets, login layout).
- GitHub Actions workflow builds a debug APK on every push to `main`, with an
  optional signed release when the signing secrets exist.
- Setup guide: `MOBILE_APK_SETUP.md`.

## Phase 7 — Vercel readiness · Done

- `vercel.json` (Vite, SPA rewrite that leaves `/api` alone, security and
  cache headers), browser-only `vite.vercel.config.ts`, `build:vercel` script,
  `scripts/postbuild.mjs`, and `api/[...path].js` raising clear setup errors.
- Guide: `VERCEL_DEPLOY.md`, including the environment variables and the
  Supabase redirect URLs.
- Verified: the Vercel build succeeds locally; the app builds without Supabase
  variables and explains the missing setup instead of crashing.

## Phase 8 — Repository cleanup and documentation · Done

- Removed the unused `wger-master/` clone, the generated `dist/` and
  `.wrangler/` directories, and the generated Android web assets and empty
  build output (`android/app/src/main/assets/public`, `android/app/build`).
- Added `architecture.md`, `design.md`, `memory.md`, `phases.md`, and replaced
  the starter README with the project README.

## Phase 9 — Deployment · Current

Vercel:

- Import `pratikyeokar8b40/gym_tracker` as **ironhouse-gym-tracker**.
- Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  and the server-only `API_ORIGIN` to Production and Preview; redeploy.
- Add the Vercel domain and preview URLs to Supabase Auth redirect URLs.
- Test sign-in, the typo/broad searches, check-in and a diet log on the live
  domain.

Cloudflare Sites:

- Publish with `deploy.json`, provision or attach the D1 `DB` binding, and set
  the Supabase runtime secrets if Supabase sign-in is used.
- Verify Freebuff sign-in, two-user isolation and the same search checks.

Blocked on: Vercel/Cloudflare account access, `API_ORIGIN`, and the Supabase
public keys. None of these belong in the repository.

## Phase 10 — Post-launch · Next

- Confirm real sign-in, callback, refresh and sign-out on both hosts with two
  real accounts.
- Re-run the search checklist on the deployed domain.
- Add food dataset attribution to `THIRD-PARTY-NOTICES.md` if the repository is
  distributed publicly.
- Consider richer progress charts only if requested; the current feed and best
  set are intentionally compact.
