# Graph Report - Gym tracker  (2026-12-26)

## Corpus Check
- 154 files · ~409,293 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1396 nodes · 3018 edges · 93 communities (74 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 32 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `6ba40576`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- send
- indianFoods.ts
- diet.ts
- db.ts
- main.tsx
- Profile.tsx
- client/ai.ts
- core.tsx
- search.ts
- Anatomy.tsx
- security-audit.mjs
- Signup.tsx
- worker/ai.ts
- WorkoutLog.tsx
- supabase.ts
- logs.ts
- appUpdate.ts
- Library.tsx
- floorState.ts
- nutrition.ts
- dependencies
- devDependencies
- compilerOptions
- sync-exercise-gifs.mjs
- MovementMedia.tsx
- types.ts
- notify.ts
- Admin.tsx
- Diet.tsx
- build-foods.mjs
- ExercisePicker.tsx
- DietPage
- Env
- webpush.ts
- nativepush.ts
- tsconfig.worker.json
- auth.ts
- Architecture
- Mobile APK, Capacitor and Supabase Google sign-in
- scripts
- Phases
- review-dead-code.mjs
- exerciseMedia.ts
- IRONHOUSE
- ProgressChart.tsx
- StreakHeatmap.tsx
- ExerciseCard
- BarcodeScanner.tsx
- Design
- enqueueOfflineWrite
- ExampleInstrumentedTest.java
- Memory
- make-icons.mjs
- index.ts
- turnstile.ts
- Deploy Gym Tracker to Vercel
- ErrorBoundary
- scheduleUndoableDelete
- app.test.ts
- critical.test.ts
- vercel.json
- streak.ts
- workout.test.ts
- IRONHOUSE — Agent Instructions (Antigravity & TRAE)
- MainActivity.java
- InstallButton.tsx
- SignupPage
- Third-party notices
- package.json
- check-api-origin.mjs
- postbuild.mjs
- gradlew
- [...path].js
- rules/graphify.md
- SKILL.md
- workflows/graphify.md
- capacitor.config.ts
- @cloudflare/vite-plugin
- @supabase/supabase-js
- vite.config.ts
- Exercise.tsx
- AdminDiet.tsx

## God Nodes (most connected - your core abstractions)
1. `createApp()` - 117 edges
2. `send()` - 50 edges
3. `DietPage()` - 36 edges
4. `api()` - 32 edges
5. `WorkoutLog()` - 31 edges
6. `useApp()` - 30 edges
7. `writeCached()` - 28 edges
8. `isNative()` - 28 edges
9. `App()` - 25 edges
10. `ExerciseCard()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `assign()` --calls--> `send()`  [EXTRACTED]
  src/client/pages/AdminDiet.tsx → src/client/core.tsx
- `saveTargets()` --calls--> `send()`  [EXTRACTED]
  src/client/pages/Diet.tsx → src/client/core.tsx
- `WorkoutLog()` --indirect_call--> `hasHasaneyGif()`  [INFERRED]
  src/client/pages/WorkoutLog.tsx → src/utils/exerciseMedia.ts
- `aiLookupFood()` --calls--> `send()`  [EXTRACTED]
  src/client/ai.ts → src/client/core.tsx
- `aiAnalyzeFoodPhotoFile()` --calls--> `send()`  [EXTRACTED]
  src/client/ai.ts → src/client/core.tsx

## Import Cycles
- None detected.

## Communities (93 total, 9 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.05
Nodes (71): androidReleaseConfig(), AppContext, AppVariables, Authenticate, bad(), clientIp(), coalescedExternalFoods(), createApp() (+63 more)

### Community 1 - "send"
Cohesion: 0.12
Nodes (39): NotificationPrompt(), NotificationsToggle(), Prefs, SlotChoice, SLOTS, submit(), send(), isNative() (+31 more)

### Community 2 - "indianFoods.ts"
Cohesion: 0.06
Nodes (42): ManualFoodForm, AdminFoodItem, AdminFoodReviewResponse, Food, FoodPortion, DAILY_HOME_FOODS, DailyHomeFoodEntry, SeedPortion (+34 more)

### Community 3 - "diet.ts"
Cohesion: 0.06
Nodes (50): readTargets(), adminAddFood(), adminDietRows(), adminFoodReview(), applyFoodPatch(), attachPortions(), createSavedMeal(), customFoods() (+42 more)

### Community 4 - "db.ts"
Cohesion: 0.07
Nodes (43): POINTS, LeaderRow, OverviewDay, OverviewStreak, SetRecord, floorFlight(), rememberSummary(), summaryFlight() (+35 more)

### Community 5 - "main.tsx"
Cohesion: 0.07
Nodes (32): WebUpdateBanner(), clearCached(), AdminPage, App(), navigateHome(), signOut(), AuthCallbackPage, BootstrapSnapshot (+24 more)

### Community 6 - "Profile.tsx"
Cohesion: 0.09
Nodes (29): HeightMode, ProfilePage(), save(), GENDERS, GOAL_IDS, isGoalId(), ProfileDetails, BodyTargetBreakdown (+21 more)

### Community 7 - "client/ai.ts"
Cohesion: 0.10
Nodes (24): aiAnalyzeFoodPhotoFile(), AiFoodItem, AiFoodItemsResponse, AiFoodLookupResponse, aiIdentifyMachineFile(), AiMachinePhotoResponse, aiParseFoodVoice(), aiParseWorkoutVoice() (+16 more)

### Community 8 - "core.tsx"
Cohesion: 0.12
Nodes (23): CATEGORIES, CATEGORY_LABEL, SuggestionBox(), api(), AppContext, AppState, elapsed(), inflightGets (+15 more)

### Community 9 - "search.ts"
Cohesion: 0.13
Nodes (31): aliasMatchRank(), COMPOUND_MUSCLE_GROUPS, ExerciseSearch, naturalNameScore(), searchExercises(), bigrams(), diceSimilarity(), editSimilarity() (+23 more)

### Community 10 - "Anatomy.tsx"
Cohesion: 0.10
Nodes (27): Anatomy, AnatomyVariant, AthleteFallback(), Hover, Outline, titleCase(), View, VIEWS (+19 more)

### Community 11 - "security-audit.mjs"
Cohesion: 0.13
Nodes (26): add(), args, BASE_URL, BINARY, fail(), isBrowserZone(), lineOf(), LIVE_WRITE (+18 more)

### Community 12 - "Signup.tsx"
Cohesion: 0.14
Nodes (21): AUTH_POINTS, AuthBrand(), GoogleMark(), Link(), navigate(), loadSignup(), authRedirect(), openExternal() (+13 more)

### Community 13 - "worker/ai.ts"
Cohesion: 0.11
Nodes (25): AI_DAILY_LIMIT, aiAnalyzeFoodPhoto(), AiConfigError, AiFoodItem, AiFoodLookupResult, AiFoodPhotoResult, aiIdentifyMachine(), aiLookupFood() (+17 more)

### Community 14 - "WorkoutLog.tsx"
Cohesion: 0.11
Nodes (16): addExerciseToToday(), localDay(), pad(), shiftDay(), CalendarStrip(), longDate(), pad(), RestTimer() (+8 more)

### Community 15 - "supabase.ts"
Cohesion: 0.13
Nodes (23): loadAuthCallback(), AuthCallbackPage(), Stage, detailsFromMetadata(), authHeaders(), AuthStep, completeSignIn(), describe() (+15 more)

### Community 16 - "logs.ts"
Cohesion: 0.10
Nodes (26): DayLog, RoutineExercise, SessionStats, SetType, WorkoutRoutine, WorkoutSession, WorkoutSet, copyLastSessionExercises() (+18 more)

### Community 17 - "appUpdate.ts"
Cohesion: 0.15
Nodes (18): checkForAppUpdate(), clearForcedUpdate(), emit(), getInstalledAppBuild(), InstalledBuildInfo, listeners, nativeVersionHeaders(), subscribeAppUpdate() (+10 more)

### Community 18 - "Library.tsx"
Cohesion: 0.11
Nodes (23): catalog, useCatalog(), filterByMuscle(), fetchCatalog(), JEFIT_QUICK_PARTS, LibraryPage(), loadExercises(), VoiceEvent (+15 more)

### Community 19 - "floorState.ts"
Cohesion: 0.15
Nodes (22): adjustRestTimer(), cancelRestNotification(), currentRest, ensureTicker(), notifyTimer(), OFFLINE_QUEUE_KEY, persistTimer(), QueuedWrite (+14 more)

### Community 20 - "nutrition.ts"
Cohesion: 0.20
Nodes (22): barcodeProduct(), fetchAndAutoSaveFoods(), fetchJson(), findFoodByBarcodeInD1(), fromOpenFoodFacts(), hasValidMacros(), importProduct(), normalizeUsdaFood() (+14 more)

### Community 21 - "dependencies"
Cohesion: 0.09
Nodes (23): @capacitor/android, @capacitor/app, @capacitor/core, @capacitor/local-notifications, @capacitor/push-notifications, @freebuff/auth, hono, lucide-react (+15 more)

### Community 22 - "devDependencies"
Cohesion: 0.09
Nodes (23): @capacitor/cli, @cloudflare/workers-types, miniflare, devDependencies, @capacitor/cli, @cloudflare/workers-types, miniflare, sharp (+15 more)

### Community 23 - "compilerOptions"
Cohesion: 0.09
Nodes (21): DOM, DOM.Iterable, src/client, src/utils, vite/client, vite.config.ts, vite.vercel.config.ts, compilerOptions (+13 more)

### Community 24 - "sync-exercise-gifs.mjs"
Cohesion: 0.14
Nodes (20): CANONICAL_TO_HASANEY_ID, EXERCISES_PATH, fetchWithRetry(), inferCategory(), inferForce(), inferLevel(), main(), mapEquipment() (+12 more)

### Community 25 - "MovementMedia.tsx"
Cohesion: 0.22
Nodes (9): captureImageFrame(), ExerciseGifPreview(), ExerciseGifPreviewProps, initials(), ExerciseThumbnail(), EMPTY_FALLBACKS, MovementMedia(), Props (+1 more)

### Community 26 - "types.ts"
Cohesion: 0.13
Nodes (15): CATEGORY_LABEL, FILTERS, AdminSuggestion, DietPlan, DietTotals, MissingSearchRow, MySets, PreviousSession (+7 more)

### Community 27 - "notify.ts"
Cohesion: 0.17
Nodes (21): deliver(), emptyResult(), isPreferredSlot(), isSlotChoice(), istDayStart(), istDayString(), istHour(), mergeResult() (+13 more)

### Community 28 - "Admin.tsx"
Cohesion: 0.19
Nodes (11): AdminPage(), act(), add(), addWithRole(), Inside, PLANS, AdminPushBroadcast(), AdminSuggestions() (+3 more)

### Community 29 - "Diet.tsx"
Cohesion: 0.12
Nodes (16): aiLookupFood(), BuilderItem, CalorieWaffleGrid, DiaryWeekStrip, searchAiFood(), kcal(), MEAL_ORDER, Selected (+8 more)

### Community 30 - "build-foods.mjs"
Cohesion: 0.22
Nodes (14): RFC-4180, buildIfct(), buildOfc(), buildSangat(), CACHE, clean(), fetchText(), ifctLocalName() (+6 more)

### Community 31 - "ExercisePicker.tsx"
Cohesion: 0.26
Nodes (12): EMPTY_FALLBACKS, EQUIPMENT, equipmentLabel(), ExercisePicker(), GROUP_MUSCLES, GROUPS, LibraryCard, titleCase() (+4 more)

### Community 32 - "DietPage"
Cohesion: 0.11
Nodes (19): writeCached(), chimeRestDone(), haptic(), DietPage(), copyYesterdayMeal(), importExternal(), logAiItems(), logSavedMeal() (+11 more)

### Community 33 - "Env"
Cohesion: 0.13
Nodes (7): Env, env, app, runtime, TODAY, app, runtime

### Community 34 - "webpush.ts"
Cohesion: 0.21
Nodes (13): RFC-8291, RFC-8292, concat(), enc, encryptPayload(), fromB64u(), hkdf(), PUSH_HOSTS (+5 more)

### Community 35 - "nativepush.ts"
Cohesion: 0.24
Nodes (13): accessToken(), base64Url(), deliverNative(), NativeRow, nativeToAll(), nativeToMember(), nativeToRole(), pemToBytes() (+5 more)

### Community 36 - "tsconfig.worker.json"
Cohesion: 0.15
Nodes (12): bun, @cloudflare/workers-types, src/worker, tests, ./tsconfig.json, compilerOptions, lib, types (+4 more)

### Community 37 - "auth.ts"
Cohesion: 0.19
Nodes (11): projectUrl(), AppUser, EdgeRateLimiter, isNativeAppOrigin(), LimiterNamespace, LOOPBACK, PRODUCTION_ORIGINS, supabaseUser() (+3 more)

### Community 38 - "Architecture"
Cohesion: 0.17
Nodes (12): API surface, Architecture, Authentication and identity, Build and deployment paths, D1 schema, Nutrition, Progression and points, Repository map (+4 more)

### Community 39 - "Mobile APK, Capacitor and Supabase Google sign-in"
Cohesion: 0.17
Nodes (12): 1. Create the Supabase project, 2. Enable Google in Supabase Auth, 3. Add the public build settings, 4. Build the Android project locally (optional), 5. Download the APK from GitHub Actions, 6. How sign-in behaves, 7. Mobile layout, 8. Common fixes (+4 more)

### Community 40 - "scripts"
Cohesion: 0.17
Nodes (12): scripts, android:debug, build, build:vercel, cap:open, cap:sync, check:api-origin, dev (+4 more)

### Community 41 - "Phases"
Cohesion: 0.17
Nodes (12): Phase 0 — Base workspace · Done, Phase 10 — Post-launch · Next, Phase 1 — Accounts and membership · Done, Phase 2 — Floor and roster · Done, Phase 3 — Movement library and sets · Done, Phase 4 — Nutrition · Done, Phase 5 — Search overhaul · Done, Phase 6 — Android package · Done (+4 more)

### Community 42 - "review-dead-code.mjs"
Cohesion: 0.17
Nodes (9): ENTRY_SUFFIXES, entryRoots, EXTS, files, fileSet, imported, orphans, ROOT (+1 more)

### Community 43 - "exerciseMedia.ts"
Cohesion: 0.24
Nodes (7): EXERCISE_GIF_MAP, GifSource, HAS_GYMVISUAL_GIFS, HAS_REPDB_MEDIA, HASANEY_EXERCISE_COUNT, isHasaneyGifUrl(), MEDIA_CREDITS

### Community 44 - "IRONHOUSE"
Cohesion: 0.18
Nodes (11): API, Credits, Deploy, Documentation, Environment variables, Features, IRONHOUSE, Project layout (+3 more)

### Community 45 - "ProgressChart.tsx"
Cohesion: 0.24
Nodes (10): ExerciseSparkline(), Metric, METRICS, number(), ProgressPanel(), RANGES, shortDate(), TrendChart() (+2 more)

### Community 46 - "StreakHeatmap.tsx"
Cohesion: 0.46
Nodes (7): level(), shortDate(), StreakHeatmap(), StreakPill(), StreakSheet(), weekColumns(), WEEKDAYS

### Community 47 - "ExerciseCard"
Cohesion: 0.20
Nodes (6): estimated(), ExerciseCard(), logSet(), nextSetType(), prevLabel(), setLabel()

### Community 48 - "BarcodeScanner.tsx"
Cohesion: 0.24
Nodes (8): BarcodeDetectorCtor, BarcodeDetectorHit, BarcodeScanner(), scanPhoto(), FOOD_FORMATS, getNativeDetector(), NativeBarcodeDetector, Props

### Community 49 - "Design"
Cohesion: 0.20
Nodes (10): Accessibility, Components, Design, Do and don't, Layout and surfaces, Layout frames, Motion, Palette (+2 more)

### Community 50 - "enqueueOfflineWrite"
Cohesion: 0.31
Nodes (10): enqueueOfflineWrite(), flushOfflineQueue(), isNetworkError(), readQueue(), useOfflineQueue(), writeQueue(), addFood(), removeLog() (+2 more)

### Community 51 - "ExampleInstrumentedTest.java"
Cohesion: 0.33
Nodes (5): ExampleInstrumentedTest, ExampleUnitTest, androidx.test.ext.junit.runners.AndroidJUnit4, org.junit.runner.RunWith, org.junit.Test

### Community 52 - "Memory"
Cohesion: 0.22
Nodes (8): Data facts, Decisions that should not be relitigated, Memory, Open items, Removed from the working tree, Status (as of 2026-12-05), Verification workflow, What this project is

### Community 53 - "make-icons.mjs"
Cohesion: 0.28
Nodes (8): BACKGROUND, chunk(), crc32(), LIME, out, png(), root, table

### Community 54 - "index.ts"
Cohesion: 0.28
Nodes (5): getAuth(), app, fetch(), scheduled(), IpLimiter

### Community 55 - "turnstile.ts"
Cohesion: 0.36
Nodes (6): SiteverifyResponse, skippedResult(), TurnstileOptions, TurnstileResult, verifyTurnstileRequest(), verifyTurnstileToken()

### Community 56 - "Deploy Gym Tracker to Vercel"
Cohesion: 0.22
Nodes (8): 1. Import the repository, 2. Add Environment Variables, 3. Update Supabase Auth URLs, 4. Test the search after deploying, 5. Deploy checklist, Deploy Gym Tracker to Vercel, Troubleshooting, What is in the repo for Vercel

### Community 57 - "ErrorBoundary"
Cohesion: 0.25
Nodes (3): ErrorBoundary, Props, State

### Community 58 - "scheduleUndoableDelete"
Cohesion: 0.20
Nodes (14): dismissUndoById(), flushEntryCommit(), flushPendingDeletes(), notifyUndo(), scheduleUndoableDelete(), undoById(), useUndoToasts(), FloatingFloorBar() (+6 more)

### Community 59 - "app.test.ts"
Cohesion: 0.25
Nodes (5): app, Mine, runtime, TestDietDay, TestFood

### Community 60 - "critical.test.ts"
Cohesion: 0.25
Nodes (3): app, PRIVATE, runtime

### Community 61 - "vercel.json"
Cohesion: 0.25
Nodes (7): buildCommand, framework, headers, installCommand, outputDirectory, rewrites, $schema

### Community 62 - "streak.ts"
Cohesion: 0.27
Nodes (9): HeatDay, StreakDay, WorkoutStreak, dayNumber(), DayTotals, localDay(), shiftDay(), StreakOptions (+1 more)

### Community 63 - "workout.test.ts"
Cohesion: 0.33
Nodes (6): app, call(), Day, dayOf(), Mine, runtime

### Community 64 - "IRONHOUSE — Agent Instructions (Antigravity & TRAE)"
Cohesion: 0.29
Nodes (6): Graphify Knowledge Graph, IRONHOUSE — Agent Instructions (Antigravity & TRAE), Mandatory Final Self-Review Gate, Minimal Code Discipline (Ponytail), Non-Negotiable Security Rules, Optional High-Level AI Repo Audit

### Community 65 - "MainActivity.java"
Cohesion: 0.47
Nodes (4): MainActivity, android.os.Bundle, com.getcapacitor.BridgeActivity, Override

### Community 66 - "InstallButton.tsx"
Cohesion: 0.47
Nodes (4): InstallButton(), InstallPromptEvent, isIos(), isStandalone()

### Community 67 - "SignupPage"
Cohesion: 0.67
Nodes (6): SignupPage(), createAccount(), finish(), readDetails(), saveProfile(), saveDetails()

### Community 68 - "Third-party notices"
Cohesion: 0.33
Nodes (5): body-muscles, ExerciseGymGifsDB, free-exercise-db, Nutrition datasets, Third-party notices

### Community 70 - "package.json"
Cohesion: 0.40
Nodes (4): name, private, type, version

### Community 72 - "postbuild.mjs"
Cohesion: 0.40
Nodes (3): assets, dist, webApp

### Community 73 - "gradlew"
Cohesion: 0.83
Nodes (3): gradlew script, die(), warn()

### Community 91 - "Exercise.tsx"
Cohesion: 0.31
Nodes (6): loadExercise(), imageUrl(), estimated(), ExercisePage(), logSet(), PoseShot()

### Community 92 - "AdminDiet.tsx"
Cohesion: 0.29
Nodes (5): AdminDiet(), assign(), emptyPlan, AdminDietDay, AdminDietRow

## Knowledge Gaps
- **437 isolated node(s):** `graphify`, `Ponytail — Minimal Code Discipline`, `Workflow: graphify`, `Minimal Code Discipline (Ponytail)`, `Non-Negotiable Security Rules` (+432 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 548 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `send()` connect `send` to `DietPage`, `indianFoods.ts`, `SignupPage`, `scheduleUndoableDelete`, `Profile.tsx`, `client/ai.ts`, `core.tsx`, `WorkoutLog.tsx`, `AdminDiet.tsx`, `enqueueOfflineWrite`, `floorState.ts`, `types.ts`, `Exercise.tsx`, `Admin.tsx`, `Diet.tsx`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Why does `Food` connect `indianFoods.ts` to `app.ts`, `diet.ts`, `client/ai.ts`, `nutrition.ts`, `types.ts`, `Diet.tsx`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Why does `GYM` connect `Signup.tsx` to `app.ts`, `main.tsx`, `Profile.tsx`, `core.tsx`, `appUpdate.ts`, `Diet.tsx`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **What connects `graphify`, `Ponytail — Minimal Code Discipline`, `Workflow: graphify` to the rest of the system?**
  _437 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0539906103286385 - nodes in this community are weakly interconnected._
- **Should `send` be split into smaller, more focused modules?**
  _Cohesion score 0.1211840888066605 - nodes in this community are weakly interconnected._
- **Should `indianFoods.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05587808417997097 - nodes in this community are weakly interconnected._