# Deploy Gym Tracker to Vercel

Suggested Vercel project name: **ironhouse-gym-tracker** (the repository name
stays `pratikyeokar8b40/gym_tracker`).

Vercel serves the Vite browser app from `dist/client` and routes every
`/api/*` request through the serverless function in `api/[...path].js`, which
forwards to the deployed Cloudflare Worker that owns the D1 gym data. Nothing
needs a paid build server.

## What is in the repo for Vercel

| File | Purpose |
| --- | --- |
| `vercel.json` | Vite build, SPA rewrites (never `/api`), security headers |
| `vite.vercel.config.ts` | browser-only build to `dist/client` |
| `api/[...path].js` | same-origin `/api/*` proxy to the Worker (`API_ORIGIN`) |
| `scripts/postbuild.mjs` | removes hidden files and source maps from `dist` |
| `.env.example` | names of every variable, never the values |

`npm run build:vercel` is the exact command Vercel runs. It also works
locally, and `npm run build` (the Cloudflare Worker + Sites build) is unchanged.

## 1. Import the repository

1. Open <https://vercel.com/new> and import
   `pratikyeokar8b40/gym_tracker`.
2. If the framework is not detected, choose **Vite** and confirm:
   - **Install Command**: `bun install` (or `npm install`)
   - **Build Command**: `bun run build:vercel` (or `npm run build:vercel`)
   - **Output Directory**: `dist/client`
3. Give the project the name **ironhouse-gym-tracker**.

`vercel.json` already sets the install command, build command, output
directory, SPA rewrite and security headers, so importing with the defaults
works too. The `@cloudflare/vite-plugin` is not used by the Vercel build, so
D1 and Wrangler stay on Cloudflare.

## 2. Add Environment Variables

In **Project → Settings → Environment Variables**, add these to **Production
and Preview**, then redeploy so the values are baked into the build:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | your Supabase anon/publishable key |
| `API_ORIGIN` | the deployed Worker origin, e.g. `https://gym-tracker.example.workers.dev` |

Notes:

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `VITE_API_ORIGIN` are accepted as
  fallbacks; the `NEXT_PUBLIC_` pair above is the recommended one.
- `API_ORIGIN` is server-only: it powers the `/api/*` proxy and is never
  exposed to the browser. Without it, the app still loads and the library,
  exercise pages and login screen work, but visit/set/diet calls answer
  `503` with a clear setup message.
- Google sign-in itself is read from the same public Supabase variables, so the
  login screen lights up on the deployed build, not on a local build without
  them. Without the variables the page explains how to configure them instead
  of breaking the build.

## 3. Update Supabase Auth URLs

In Supabase **Authentication → URL Configuration**:

- **Site URL**: `https://ironhouse-gym-tracker.vercel.app`
- **Redirect URLs**:

  ```
  https://ironhouse-gym-tracker.vercel.app/**
  https://ironhouse-gym-tracker-*.vercel.app/**
  https://your-preview-deployment.vercel.app/auth/callback
  http://localhost:5173/auth/callback
  ```

Then deploy: **Deployments → Deploy** (or push to the connected branch).

## 4. Test the search after deploying

Search is now typo-tolerant, synonym-aware and never dead-ends. Try:

| Query | Expected |
| --- | --- |
| `sqaut`, `bnech`, `pulldwn` | squat, bench press, lat pulldown (with a "similar matches" notice and chips) |
| `bicep`, `pushup` | biceps movements, push-up movements |
| `back`, `chest`, `leg`, `abs` | row/pulldown/deadlift, bench/fly/push-up, squat/lunge/leg press, plank/crunch/leg raise |
| `dal`, `roti`, `chicken`, `paneer` | dal/d lentil, chapati/roti, chicken, paneer foods |

If a query has no direct hit, the screen shows **"Showing similar matches
for …"** (or the most popular items with a clear notice) plus one-click
suggestion chips that fill the search box.

## 5. Deploy checklist

- [ ] Repository imported and named **ironhouse-gym-tracker**
- [ ] `NEXT_PUBLIC_SUPABASE_URL` and
      `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` added to Production and
      Preview
- [ ] `API_ORIGIN` added, pointing at the deployed Worker
- [ ] Supabase redirect URLs include the Vercel domain and its previews
- [ ] Production deployment succeeded
- [ ] `https://<domain>/login` shows Continue with Google
- [ ] The typo and synonym searches above return items, not zero results

## Troubleshooting

- **`/api/*` returns 503** — `API_ORIGIN` is missing; add it and redeploy.
- **The page loads but sign-in is not configured** — the Supabase variables
  were missing at build time; add them and redeploy (Vite bakes `NEXT_PUBLIC_*`
  into the browser bundle).
- **Deep links open the homepage** — this is client-side routing; the SPA
  rewrite in `vercel.json` handles `/login` and `/auth/callback` on reload.
- **Google says `redirect_uri_mismatch`** — the Vercel callback URL is not in
  Supabase **Redirect URLs**, or the Supabase callback URL is missing from the
  Google OAuth client.
