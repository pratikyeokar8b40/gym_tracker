# Mobile APK, Capacitor and Supabase Google sign-in

The gym tracker now runs as the same web app on a phone. Capacitor wraps the
built web app into an Android project, and GitHub Actions compiles a debug APK
for free on every push to `main` (or on demand under **Actions → Build Android
APK → Run workflow**). Nothing here needs a paid build server or an Android
Studio install on your own computer.

## What is in the repo

| Path | Purpose |
| --- | --- |
| `capacitor.config.ts` | appId `com.pratikyeokar.gymtracker`, appName `Gym Tracker`, `webDir: dist/client` |
| `android/` | the generated Android project (commit it) |
| `src/client/pages/Login.tsx` | `/login` — Continue with Google, email + password fallback |
| `src/client/pages/AuthCallback.tsx` | `/auth/callback` — finishes OAuth and syncs the profile |
| `src/client/supabase.ts` | Supabase client, Google OAuth, deep links, bearer headers |
| `src/client/native.ts` | native detection, deep-link URL, API origin |
| `supabase/schema.sql` | `profiles` table, role protection, new-user trigger, RLS |
| `.github/workflows/build-android-apk.yml` | web build → `cap sync` → Gradle APK → artifact upload |
| `src/client/mobile.css` | safe areas, bottom tab bar, thumb-friendly controls, login theme |

## 1. Create the Supabase project

1. Create a project at <https://supabase.com> (the free tier is enough).
2. Open **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon / publishable key** → `SUPABASE_ANON_KEY`
3. Open **SQL Editor**, paste `supabase/schema.sql` and run it. This creates
   `profiles`, the role guard, the `auth.users` trigger and row-level security.
   Only a user can read or update their own row; only an `admin` can read or
   change everyone's. A member cannot promote themselves.
4. After your first sign-in, promote the owner once:

   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users order by created_at limit 1);
   ```

   The Worker itself already makes the first account the gym admin (and later
   accounts wait for front-desk approval), matching the existing D1 flow.

## 2. Enable Google in Supabase Auth

1. In Google Cloud Console, create an **OAuth client ID** of type *Web
   application*.
2. Add these **Authorized redirect URIs** (replace `<project-ref>`):

   ```
   https://<project-ref>.supabase.co/auth/v1/callback
   ```

   The Supabase callback is the only redirect Google needs; Supabase forwards
   the user back to the app.
3. Add these **Authorized JavaScript origins**:

   ```
   https://your-published-site.example
   http://localhost:5173
   https://localhost
   ```

4. In Supabase **Authentication → Providers → Google**, enable the provider,
   paste the Client ID and Client Secret and save.
5. In **Authentication → URL Configuration** set the **Site URL** to your
   published site and add these **Redirect URLs**:

   ```
   https://your-published-site.example/auth/callback
   http://localhost:5173/auth/callback
   com.pratikyeokar.gymtracker://auth/callback
   ```

   The custom scheme is what brings the user back into the Android app after
   Chrome finishes Google sign-in.

### Android package and SHA-1 (only needed for native Google Sign-In)

This project uses Supabase's browser OAuth, so no Android OAuth client is
required. If you later add Google's native One Tap / Credential Manager, also
create an **Android** OAuth client with package name
`com.pratikyeokar.gymtracker` and the SHA-1 of the signing key:

```sh
keytool -list -v -keystore release.keystore -alias gymtracker
```

## 3. Add the public build settings

The web build reads the public values at build time. Vite exposes both `VITE_*`
and `NEXT_PUBLIC_*` names in this project, so either set works:

```sh
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

or

```sh
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<anon key>
```

For the packaged Android app, also set the deployed Worker origin so the app
has an API (a phone build has no same-origin server):

```sh
VITE_API_ORIGIN=https://your-published-site.example
```

On the Worker, set the runtime secrets used to verify access tokens:

```sh
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_ANON_KEY
```

The session endpoint reports `"mode": "supabase"` once the Worker has these,
and every `/api/*` request accepts `Authorization: Bearer <access token>`.

### GitHub repository secrets and variables

Under **Settings → Secrets and variables → Actions**:

| Name | Type | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | secret | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | secret | Supabase anon key |
| `VITE_API_ORIGIN` | variable | deployed Worker origin (no trailing slash) |

The workflow also accepts `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` as
variables/secrets and `NEXT_PUBLIC_SUPABASE_URL` as a variable.

Never commit `.env` or keys; `.env` is already ignored, and `.env.example`
lists the names only.

## 4. Build the Android project locally (optional)

```sh
bun install
bun run build          # writes dist/client
bunx cap add android   # only once; android/ is committed afterwards
bunx cap sync android
```

Open it in Android Studio with `bunx cap open android`, or build from the
command line:

```sh
cd android
./gradlew assembleDebug
```

The APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`.

`bun run cap:sync` rebuilds the web app and syncs it; `bun run android:debug`
does both and assembles the debug APK.

## 5. Download the APK from GitHub Actions

1. Push to `main` (or run the workflow manually).
2. Open the repository's **Actions** tab.
3. Select the latest **Build Android APK** run.
4. Download **Artifacts → gym-tracker-debug-apk**.
5. Unzip it, copy `app-debug.apk` to the phone and allow installing from this
   source when prompted.

Debug APKs are signed with the standard debug key, which is fine for testing
but not for Play Store updates. For an installable signed release, add these
repository secrets and the workflow will also build and upload
`gym-tracker-release-apk`:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 release.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | key alias, e.g. `gymtracker` |
| `ANDROID_KEY_PASSWORD` | key password |

Without them the workflow skips the release step and still uploads the debug
APK, so the free build never fails for missing signing secrets.

## 6. How sign-in behaves

- **Browser:** `/login` → Continue with Google → Google → Supabase →
  `/auth/callback` → profile upsert → back to the floor. Email + password
  sign-in and sign-up are the fallback, with a confirmation email for new
  accounts.
- **Android:** Continue with Google opens the consent page in the **system
  browser** (Google blocks OAuth inside embedded webviews). Supabase returns
  to `com.pratikyeokar.gymtracker://auth/callback`; Capacitor's `appUrlOpen`
  event exchanges the code, syncs the profile and reloads the app. A cold
  start from the deep link is handled too (`App.getLaunchUrl`).
- **API:** every request carries the Supabase access token; the Worker
  verifies it with Supabase and maps it to the existing D1 member, so visits,
  sets and diet logs follow the same account as the web app.
- **Theme:** Obsidian Black `#090B0A`, Carbon Slate `#121614`, Electric Lime
  `#82D616` for actions and the active tab, Cyber Gold `#FACC15` for the small
  members tag and the #1 board rank.

## 7. Mobile layout

- Bottom tab bar (Floor, Movements, Roster, Nutrition, My log) under 760px,
  with `env(safe-area-inset-*)` padding for notches and gesture bars.
- The login and callback pages use safe-area padding as well.
- Buttons, inputs and tabs are at least 46px tall on small screens; icon
  buttons are 40px.
- The top navigation links are replaced by the bottom bar on phones; the header
  keeps the wordmark and account action.
- Tables scroll horizontally, forms collapse to one column and the library,
  leaderboard, diet, admin desk and exercise pages all stack.

## 8. Common fixes

- **Google says `redirect_uri_mismatch`** — the exact
  `https://<project-ref>.supabase.co/auth/v1/callback` URL is missing in the
  Google client, or the site URL is not in Supabase **Redirect URLs**.
- **The app opens but says sign-in is not configured** — the build ran
  without the Supabase variables. Add them to Actions and rerun the workflow.
- **Signed in on the phone, API says sign in required** — set
  `SUPABASE_URL` and `SUPABASE_ANON_KEY` on the Worker, redeploy, and set
  `VITE_API_ORIGIN` for the APK build.
- **Google page stays blank inside the app** — the APK is running an old
  build whose external URLs were not sent to the system browser; rebuild after
  syncing, and keep `allowNavigation` empty in `capacitor.config.ts`.
