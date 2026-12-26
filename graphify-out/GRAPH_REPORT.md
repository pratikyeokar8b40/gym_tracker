# Graph Report - Gym tracker  (2026-12-26)

## Corpus Check
- 167 files · ~422,624 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1481 nodes · 3265 edges · 94 communities (75 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 32 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `33b739c4`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.ts
- isNative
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
- agent.ts
- WorkoutLog.tsx
- supabase.ts
- logs.ts
- native.ts
- ExercisePicker.tsx
- floorState.ts
- nutrition.ts
- dependencies
- devDependencies
- compilerOptions
- sync-exercise-gifs.mjs
- ExerciseGifPreview.tsx
- types.ts
- notify.ts
- Admin.tsx
- config.ts
- build-foods.mjs
- send
- DietPage
- auth.ts
- Library.tsx
- AuthCallback.tsx
- tsconfig.worker.json
- shared/profile.ts
- Architecture
- Mobile APK, Capacitor and Supabase Google sign-in
- scripts
- Phases
- review-dead-code.mjs
- exerciseMedia.ts
- IRONHOUSE
- ProgressChart.tsx
- normalizeText
- ExerciseCard
- BarcodeScanner.tsx
- Design
- writeCached
- ExampleInstrumentedTest.java
- Memory
- make-icons.mjs
- navigate
- turnstile.ts
- Deploy Gym Tracker to Vercel
- AiCommandSheet
- FloatingFloorBar
- offlineDb.ts
- autopilot.ts
- vercel.json
- StreakHeatmap.tsx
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
- useApp
- AdminDiet.tsx
- useOfflineQueue

## God Nodes (most connected - your core abstractions)
1. `createApp()` - 124 edges
2. `send()` - 57 edges
3. `api()` - 37 edges
4. `DietPage()` - 36 edges
5. `useApp()` - 34 edges
6. `WorkoutLog()` - 31 edges
7. `isNative()` - 28 edges
8. `writeCached()` - 28 edges
9. `App()` - 24 edges
10. `searchExercises()` - 21 edges

## Surprising Connections (you probably didn't know these)
- `confirmFood()` --calls--> `send()`  [EXTRACTED]
  src/client/components/AiCommandSheet.tsx → src/client/core.tsx
- `confirmBroadcast()` --calls--> `send()`  [EXTRACTED]
  src/client/components/AiCommandSheet.tsx → src/client/core.tsx
- `dismissBrief()` --calls--> `send()`  [EXTRACTED]
  src/client/pages/Home.tsx → src/client/core.tsx
- `assign()` --calls--> `send()`  [EXTRACTED]
  src/client/pages/AdminDiet.tsx → src/client/core.tsx
- `saveTargets()` --calls--> `send()`  [EXTRACTED]
  src/client/pages/Diet.tsx → src/client/core.tsx

## Import Cycles
- None detected.

## Communities (94 total, 9 thin omitted)

### Community 0 - "app.ts"
Cohesion: 0.07
Nodes (53): androidReleaseConfig(), AppContext, AppVariables, Authenticate, bad(), clientIp(), coalescedExternalFoods(), createApp() (+45 more)

### Community 1 - "isNative"
Cohesion: 0.20
Nodes (27): NotificationPrompt(), NotificationsToggle(), Prefs, SlotChoice, SLOTS, isNative(), disableNativePush(), enableNativePush() (+19 more)

### Community 2 - "indianFoods.ts"
Cohesion: 0.06
Nodes (37): DAILY_HOME_FOODS, DailyHomeFoodEntry, SeedPortion, CURATED_FOOD_PATCHES, CURATED_INDIAN_FOODS, CuratedFoodEntry, FOODS_PATCH_VERSION, SeedPortion (+29 more)

### Community 3 - "diet.ts"
Cohesion: 0.08
Nodes (41): readTargets(), adminDietRows(), applyFoodPatch(), createSavedMeal(), customFoods(), defaultTargets(), deleteSavedMeal(), DIET_BONUS_POINTS (+33 more)

### Community 4 - "db.ts"
Cohesion: 0.08
Nodes (37): LeaderRow, OverviewDay, OverviewStreak, SetRecord, rememberSummary(), summaryFlight(), AdminRaw, bestSet() (+29 more)

### Community 5 - "main.tsx"
Cohesion: 0.05
Nodes (37): subscribeAppUpdate(), WebUpdateBanner(), clearCached(), usePath(), ErrorBoundary, Props, State, AdminPage (+29 more)

### Community 6 - "Profile.tsx"
Cohesion: 0.17
Nodes (15): HeightMode, ProfilePage(), save(), isGoalId(), BodyTargetBreakdown, calculateBodyTargets(), cmToFeetInches(), feetInchesToCm() (+7 more)

### Community 7 - "client/ai.ts"
Cohesion: 0.09
Nodes (27): aiAnalyzeFoodPhotoFile(), AiFoodItem, AiFoodItemsResponse, AiFoodLookupResponse, aiIdentifyMachineFile(), AiMachinePhotoResponse, aiParseFoodVoice(), aiParseWorkoutVoice() (+19 more)

### Community 8 - "core.tsx"
Cohesion: 0.11
Nodes (22): HourBucket, PopularData, PopularTimesChart(), Props, ShareCardButton(), api(), AppContext, AppState (+14 more)

### Community 9 - "search.ts"
Cohesion: 0.14
Nodes (24): bigrams(), diceSimilarity(), editSimilarity(), EXERCISE_SYNONYMS, expandedWords(), FOOD_SYNONYMS, fuzzyScore(), rankSearch() (+16 more)

### Community 10 - "Anatomy.tsx"
Cohesion: 0.10
Nodes (28): Anatomy, AnatomyVariant, AthleteFallback(), Hover, Outline, titleCase(), View, VIEWS (+20 more)

### Community 11 - "security-audit.mjs"
Cohesion: 0.13
Nodes (26): add(), args, BASE_URL, BINARY, fail(), isBrowserZone(), lineOf(), LIVE_WRITE (+18 more)

### Community 12 - "Signup.tsx"
Cohesion: 0.27
Nodes (8): AUTH_POINTS, AuthBrand(), GoogleMark(), Link(), loadSignup(), Mode, Busy, GYM

### Community 13 - "agent.ts"
Cohesion: 0.06
Nodes (50): ADMIN_TOOL_SET, ADMIN_TOOLS, AdminTool, AGENT_ADMIN_LIMIT, AGENT_MEMBER_LIMIT, AgentHttpError, AgentInput, AgentMatchedFoodItem (+42 more)

### Community 14 - "WorkoutLog.tsx"
Cohesion: 0.13
Nodes (9): longDate(), pad(), RestTimer(), routinePreviewExercise(), SessionHeader(), SET_TYPE_CYCLE, volume(), WEEKDAY_NAMES (+1 more)

### Community 15 - "supabase.ts"
Cohesion: 0.20
Nodes (16): APP_ID, authHeaders(), completeSignIn(), describe(), forceRefreshSession(), isAllowedNativeCallback(), key, mask() (+8 more)

### Community 16 - "logs.ts"
Cohesion: 0.07
Nodes (37): PreviousSession, RoutineExercise, SessionStats, SetType, WorkoutRoutine, WorkoutSession, WorkoutSet, addExercises() (+29 more)

### Community 17 - "native.ts"
Cohesion: 0.17
Nodes (18): checkForAppUpdate(), clearForcedUpdate(), emit(), getInstalledAppBuild(), InstalledBuildInfo, listeners, nativeVersionHeaders(), triggerForcedUpdate() (+10 more)

### Community 18 - "ExercisePicker.tsx"
Cohesion: 0.13
Nodes (20): EMPTY_FALLBACKS, EQUIPMENT, equipmentLabel(), ExercisePicker(), GROUP_MUSCLES, GROUPS, LibraryCard, titleCase() (+12 more)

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

### Community 25 - "ExerciseGifPreview.tsx"
Cohesion: 0.43
Nodes (5): captureImageFrame(), ExerciseGifPreview(), ExerciseGifPreviewProps, initials(), ExerciseThumbnail()

### Community 26 - "types.ts"
Cohesion: 0.08
Nodes (30): ManualFoodForm, CATEGORY_LABEL, FILTERS, BuilderItem, CalorieWaffleGrid, DiaryWeekStrip, MEAL_ORDER, Selected (+22 more)

### Community 27 - "notify.ts"
Cohesion: 0.07
Nodes (50): RFC-8291, RFC-8292, accessToken(), base64Url(), deleteNativeToken(), deliverNative(), NativeRow, nativeToAll() (+42 more)

### Community 28 - "Admin.tsx"
Cohesion: 0.12
Nodes (14): loadAdmin(), Inside, PLANS, AdminAtRisk(), AtRiskMember, buildUpiUrl(), buildWhatsAppUrl(), AdminPushBroadcast() (+6 more)

### Community 29 - "config.ts"
Cohesion: 0.33
Nodes (5): GoalKey, MealKey, MEALS, POINTS, PROTEIN_TARGET_RATIO

### Community 30 - "build-foods.mjs"
Cohesion: 0.22
Nodes (14): RFC-4180, buildIfct(), buildOfc(), buildSangat(), CACHE, clean(), fetchText(), ifctLocalName() (+6 more)

### Community 31 - "send"
Cohesion: 0.10
Nodes (28): CATEGORIES, CATEGORY_LABEL, SuggestionBox(), submit(), elapsed(), send(), timeAgo(), loadMe() (+20 more)

### Community 32 - "DietPage"
Cohesion: 0.09
Nodes (21): aiLookupFood(), chimeRestDone(), haptic(), DietPage(), copyYesterdayMeal(), importExternal(), logAiItems(), logSavedMeal() (+13 more)

### Community 33 - "auth.ts"
Cohesion: 0.06
Nodes (28): projectUrl(), AppUser, currentUser(), EdgeRateLimiter, Env, explainAuth(), getAuth(), isAllowedCorsOrigin() (+20 more)

### Community 34 - "Library.tsx"
Cohesion: 0.15
Nodes (17): catalog, useCatalog(), aliasMatchRank(), COMPOUND_MUSCLE_GROUPS, ExerciseSearch, filterByMuscle(), naturalNameScore(), searchExercises() (+9 more)

### Community 35 - "AuthCallback.tsx"
Cohesion: 0.18
Nodes (11): loadAuthCallback(), AuthCallbackPage(), Stage, detailsFromMetadata(), GENDERS, GOAL_IDS, ProfileDetails, AuthStep (+3 more)

### Community 36 - "tsconfig.worker.json"
Cohesion: 0.15
Nodes (12): bun, @cloudflare/workers-types, src/worker, tests, ./tsconfig.json, compilerOptions, lib, types (+4 more)

### Community 37 - "shared/profile.ts"
Cohesion: 0.22
Nodes (9): GENDERS, GOALS, PROFILE_FIELDS, ProfileFields, ProfileInput, ProfileResult, readProfile(), round1() (+1 more)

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
Cohesion: 0.15
Nodes (14): EMPTY_FALLBACKS, MovementMedia(), Props, reduceMotion(), EXERCISE_GIF_MAP, GifSource, HAS_GYMVISUAL_GIFS, HAS_REPDB_MEDIA (+6 more)

### Community 44 - "IRONHOUSE"
Cohesion: 0.18
Nodes (11): API, Credits, Deploy, Documentation, Environment variables, Features, IRONHOUSE, Project layout (+3 more)

### Community 45 - "ProgressChart.tsx"
Cohesion: 0.24
Nodes (10): ExerciseSparkline(), Metric, METRICS, number(), ProgressPanel(), RANGES, shortDate(), TrendChart() (+2 more)

### Community 46 - "normalizeText"
Cohesion: 0.29
Nodes (11): normalizeText(), queryTokens(), adminAddFood(), adminFoodReview(), attachPortions(), buildFtsPrefixQuery(), logFoodSearch(), mapFoodRow() (+3 more)

### Community 47 - "ExerciseCard"
Cohesion: 0.20
Nodes (6): estimated(), ExerciseCard(), logSet(), nextSetType(), prevLabel(), setLabel()

### Community 48 - "BarcodeScanner.tsx"
Cohesion: 0.28
Nodes (8): BarcodeDetectorCtor, BarcodeDetectorHit, BarcodeScanner(), scanPhoto(), FOOD_FORMATS, getNativeDetector(), NativeBarcodeDetector, Props

### Community 49 - "Design"
Cohesion: 0.20
Nodes (10): Accessibility, Components, Design, Do and don't, Layout and surfaces, Layout frames, Motion, Palette (+2 more)

### Community 50 - "writeCached"
Cohesion: 0.33
Nodes (12): writeCached(), enqueueOfflineWrite(), isNetworkError(), scheduleUndoableDelete(), addFood(), removeCustomFood(), removeLog(), removeExercise() (+4 more)

### Community 51 - "ExampleInstrumentedTest.java"
Cohesion: 0.33
Nodes (5): ExampleInstrumentedTest, ExampleUnitTest, androidx.test.ext.junit.runners.AndroidJUnit4, org.junit.runner.RunWith, org.junit.Test

### Community 52 - "Memory"
Cohesion: 0.22
Nodes (8): Data facts, Decisions that should not be relitigated, Memory, Open items, Removed from the working tree, Status (as of 2026-12-05), Verification workflow, What this project is

### Community 53 - "make-icons.mjs"
Cohesion: 0.28
Nodes (8): BACKGROUND, chunk(), crc32(), LIME, out, png(), root, table

### Community 54 - "navigate"
Cohesion: 0.24
Nodes (9): navigate(), LoginPage(), emailAuth(), finish(), google(), google(), skip(), skipDetails() (+1 more)

### Community 55 - "turnstile.ts"
Cohesion: 0.31
Nodes (7): turnstileGate(), SiteverifyResponse, skippedResult(), TurnstileOptions, TurnstileResult, verifyTurnstileRequest(), verifyTurnstileToken()

### Community 56 - "Deploy Gym Tracker to Vercel"
Cohesion: 0.22
Nodes (8): 1. Import the repository, 2. Add Environment Variables, 3. Update Supabase Auth URLs, 4. Test the search after deploying, 5. Deploy checklist, Deploy Gym Tracker to Vercel, Troubleshooting, What is in the repo for Vercel

### Community 57 - "AiCommandSheet"
Cohesion: 0.32
Nodes (8): AiCommandSheet(), confirmBroadcast(), confirmFood(), confirmWorkout(), onPickPhoto(), runAgent(), toggleVoice(), whatsappHref()

### Community 58 - "FloatingFloorBar"
Cohesion: 0.29
Nodes (8): dismissUndoById(), flushEntryCommit(), flushPendingDeletes(), notifyUndo(), undoById(), useUndoToasts(), FloatingFloorBar(), pad2()

### Community 59 - "offlineDb.ts"
Cohesion: 0.60
Nodes (4): flushIndexedDbQueue(), OfflineWriteItem, openDb(), queueOfflineAction()

### Community 60 - "autopilot.ts"
Cohesion: 0.10
Nodes (26): floorFlight(), AUTO_CHECKOUT_MS, autoCheckoutGhostSessions(), BRIEF_SCHEMA, generateWeeklyAiBriefs(), recomputeMemberRankings(), runChurnAndExpiryWatchdog(), weekKeyFor() (+18 more)

### Community 61 - "vercel.json"
Cohesion: 0.25
Nodes (7): buildCommand, framework, headers, installCommand, outputDirectory, rewrites, $schema

### Community 62 - "StreakHeatmap.tsx"
Cohesion: 0.18
Nodes (16): level(), shortDate(), StreakHeatmap(), StreakPill(), StreakSheet(), weekColumns(), WEEKDAYS, HeatDay (+8 more)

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

### Community 91 - "useApp"
Cohesion: 0.33
Nodes (6): useApp(), imageUrl(), estimated(), ExercisePage(), logSet(), PoseShot()

### Community 92 - "AdminDiet.tsx"
Cohesion: 0.21
Nodes (12): addExerciseToToday(), localDay(), pad(), shiftDay(), AdminDiet(), assign(), emptyPlan, CalendarStrip() (+4 more)

### Community 93 - "useOfflineQueue"
Cohesion: 0.67
Nodes (4): flushOfflineQueue(), readQueue(), useOfflineQueue(), writeQueue()

## Knowledge Gaps
- **465 isolated node(s):** `AgentFoodItem`, `AgentAtRisk`, `AgentResult`, `HourBucket`, `PopularData` (+460 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 581 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createApp()` connect `app.ts` to `auth.ts`, `diet.ts`, `db.ts`, `shared/profile.ts`, `Profile.tsx`, `search.ts`, `agent.ts`, `normalizeText`, `logs.ts`, `native.ts`, `nutrition.ts`, `turnstile.ts`, `notify.ts`, `autopilot.ts`, `StreakHeatmap.tsx`, `workout.test.ts`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._
- **Why does `GYM` connect `Signup.tsx` to `app.ts`, `Library.tsx`, `main.tsx`, `Profile.tsx`, `core.tsx`, `native.ts`, `types.ts`, `Admin.tsx`, `config.ts`, `send`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `Food` connect `types.ts` to `app.ts`, `indianFoods.ts`, `diet.ts`, `client/ai.ts`, `nutrition.ts`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **What connects `AgentFoodItem`, `AgentAtRisk`, `AgentResult` to the rest of the system?**
  _465 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `app.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07127882599580712 - nodes in this community are weakly interconnected._
- **Should `indianFoods.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.061979648473635525 - nodes in this community are weakly interconnected._
- **Should `diet.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0753045404208195 - nodes in this community are weakly interconnected._