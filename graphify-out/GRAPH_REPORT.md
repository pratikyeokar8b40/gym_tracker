# Graph Report - Gym tracker  (2026-12-25)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1396 nodes · 3023 edges · 91 communities (72 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 32 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ed576c47`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61
- Community 62
- Community 63
- Community 64
- Community 65
- Community 66
- Community 67
- Community 68
- Community 70
- Community 71
- Community 72
- Community 73
- Community 74
- Community 75
- Community 76
- Community 77
- Community 78
- Community 79
- Community 80
- Community 82

## God Nodes (most connected - your core abstractions)
1. `createApp()` - 117 edges
2. `send()` - 50 edges
3. `DietPage()` - 36 edges
4. `api()` - 32 edges
5. `WorkoutLog()` - 31 edges
6. `useApp()` - 30 edges
7. `writeCached()` - 28 edges
8. `isNative()` - 28 edges
9. `App()` - 26 edges
10. `ExerciseCard()` - 22 edges

## Surprising Connections (you probably didn't know these)
- `ExercisePicker()` --indirect_call--> `hasHasaneyGif()`  [INFERRED]
  src/client/components/ExercisePicker.tsx → src/utils/exerciseMedia.ts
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

## Communities (91 total, 9 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (71): androidReleaseConfig(), AppContext, AppVariables, Authenticate, bad(), clientIp(), coalescedExternalFoods(), createApp() (+63 more)

### Community 1 - "Community 1"
Cohesion: 0.08
Nodes (52): NotificationPrompt(), NotificationsToggle(), Prefs, SlotChoice, SLOTS, submit(), send(), isNative() (+44 more)

### Community 2 - "Community 2"
Cohesion: 0.06
Nodes (42): ManualFoodForm, AdminFoodItem, AdminFoodReviewResponse, Food, FoodPortion, DAILY_HOME_FOODS, DailyHomeFoodEntry, SeedPortion (+34 more)

### Community 3 - "Community 3"
Cohesion: 0.06
Nodes (50): readTargets(), adminAddFood(), adminDietRows(), adminFoodReview(), applyFoodPatch(), attachPortions(), createSavedMeal(), customFoods() (+42 more)

### Community 4 - "Community 4"
Cohesion: 0.07
Nodes (43): POINTS, LeaderRow, OverviewDay, OverviewStreak, SetRecord, floorFlight(), rememberSummary(), summaryFlight() (+35 more)

### Community 5 - "Community 5"
Cohesion: 0.07
Nodes (32): WebUpdateBanner(), clearCached(), AdminPage, App(), navigateHome(), signOut(), AuthCallbackPage, BootstrapSnapshot (+24 more)

### Community 6 - "Community 6"
Cohesion: 0.09
Nodes (29): HeightMode, ProfilePage(), save(), GENDERS, GOAL_IDS, isGoalId(), ProfileDetails, BodyTargetBreakdown (+21 more)

### Community 7 - "Community 7"
Cohesion: 0.10
Nodes (25): aiAnalyzeFoodPhotoFile(), AiFoodItem, AiFoodItemsResponse, AiFoodLookupResponse, aiIdentifyMachineFile(), AiMachinePhotoResponse, aiParseFoodVoice(), aiParseWorkoutVoice() (+17 more)

### Community 8 - "Community 8"
Cohesion: 0.11
Nodes (24): CATEGORIES, CATEGORY_LABEL, SuggestionBox(), api(), AppContext, AppState, elapsed(), inflightGets (+16 more)

### Community 9 - "Community 9"
Cohesion: 0.14
Nodes (30): aliasMatchRank(), COMPOUND_MUSCLE_GROUPS, naturalNameScore(), searchExercises(), bigrams(), diceSimilarity(), editSimilarity(), EXERCISE_SYNONYMS (+22 more)

### Community 10 - "Community 10"
Cohesion: 0.10
Nodes (27): Anatomy, AnatomyVariant, AthleteFallback(), Hover, Outline, titleCase(), View, VIEWS (+19 more)

### Community 11 - "Community 11"
Cohesion: 0.13
Nodes (26): add(), args, BASE_URL, BINARY, fail(), isBrowserZone(), lineOf(), LIVE_WRITE (+18 more)

### Community 12 - "Community 12"
Cohesion: 0.14
Nodes (21): AUTH_POINTS, AuthBrand(), GoogleMark(), Link(), navigate(), loadSignup(), authRedirect(), openExternal() (+13 more)

### Community 13 - "Community 13"
Cohesion: 0.11
Nodes (25): AI_DAILY_LIMIT, aiAnalyzeFoodPhoto(), AiConfigError, AiFoodItem, AiFoodLookupResult, AiFoodPhotoResult, aiIdentifyMachine(), aiLookupFood() (+17 more)

### Community 14 - "Community 14"
Cohesion: 0.11
Nodes (16): addExerciseToToday(), localDay(), pad(), shiftDay(), CalendarStrip(), longDate(), pad(), RestTimer() (+8 more)

### Community 15 - "Community 15"
Cohesion: 0.14
Nodes (22): loadAuthCallback(), AuthCallbackPage(), Stage, detailsFromMetadata(), authHeaders(), AuthStep, completeSignIn(), describe() (+14 more)

### Community 16 - "Community 16"
Cohesion: 0.11
Nodes (25): PreviousSession, RoutineExercise, SessionStats, SetType, WorkoutRoutine, WorkoutSession, copyLastSessionExercises(), copyRoutineIntoSession() (+17 more)

### Community 17 - "Community 17"
Cohesion: 0.15
Nodes (18): checkForAppUpdate(), clearForcedUpdate(), emit(), getInstalledAppBuild(), InstalledBuildInfo, listeners, nativeVersionHeaders(), subscribeAppUpdate() (+10 more)

### Community 18 - "Community 18"
Cohesion: 0.13
Nodes (19): catalog, ExerciseSearch, filterByMuscle(), fetchCatalog(), JEFIT_QUICK_PARTS, LibraryPage(), loadExercises(), VoiceEvent (+11 more)

### Community 19 - "Community 19"
Cohesion: 0.15
Nodes (22): adjustRestTimer(), cancelRestNotification(), currentRest, ensureTicker(), notifyTimer(), OFFLINE_QUEUE_KEY, persistTimer(), QueuedWrite (+14 more)

### Community 20 - "Community 20"
Cohesion: 0.20
Nodes (22): barcodeProduct(), fetchAndAutoSaveFoods(), fetchJson(), findFoodByBarcodeInD1(), fromOpenFoodFacts(), hasValidMacros(), importProduct(), normalizeUsdaFood() (+14 more)

### Community 21 - "Community 21"
Cohesion: 0.09
Nodes (23): @capacitor/android, @capacitor/app, @capacitor/core, @capacitor/local-notifications, @capacitor/push-notifications, @freebuff/auth, hono, lucide-react (+15 more)

### Community 22 - "Community 22"
Cohesion: 0.09
Nodes (23): @capacitor/cli, @cloudflare/workers-types, miniflare, devDependencies, @capacitor/cli, @cloudflare/workers-types, miniflare, sharp (+15 more)

### Community 23 - "Community 23"
Cohesion: 0.09
Nodes (21): DOM, DOM.Iterable, src/client, src/utils, vite/client, vite.config.ts, vite.vercel.config.ts, compilerOptions (+13 more)

### Community 24 - "Community 24"
Cohesion: 0.14
Nodes (20): CANONICAL_TO_HASANEY_ID, EXERCISES_PATH, fetchWithRetry(), inferCategory(), inferForce(), inferLevel(), main(), mapEquipment() (+12 more)

### Community 25 - "Community 25"
Cohesion: 0.13
Nodes (15): captureImageFrame(), ExerciseGifPreview(), ExerciseGifPreviewProps, initials(), ExerciseThumbnail(), EMPTY_FALLBACKS, MovementMedia(), Props (+7 more)

### Community 26 - "Community 26"
Cohesion: 0.11
Nodes (19): emptyPlan, CATEGORY_LABEL, FILTERS, AdminDietDay, AdminDietRow, AdminSuggestion, DayLog, DietPlan (+11 more)

### Community 27 - "Community 27"
Cohesion: 0.17
Nodes (21): deliver(), emptyResult(), isPreferredSlot(), isSlotChoice(), istDayStart(), istDayString(), istHour(), mergeResult() (+13 more)

### Community 28 - "Community 28"
Cohesion: 0.18
Nodes (19): writeCached(), chimeRestDone(), haptic(), scheduleUndoableDelete(), copyYesterdayMeal(), logAiItems(), logSavedMeal(), removeCustomFood() (+11 more)

### Community 29 - "Community 29"
Cohesion: 0.12
Nodes (16): aiLookupFood(), BuilderItem, CalorieWaffleGrid, DiaryWeekStrip, searchAiFood(), kcal(), MEAL_ORDER, Selected (+8 more)

### Community 30 - "Community 30"
Cohesion: 0.22
Nodes (14): RFC-4180, buildIfct(), buildOfc(), buildSangat(), CACHE, clean(), fetchText(), ifctLocalName() (+6 more)

### Community 31 - "Community 31"
Cohesion: 0.18
Nodes (14): EMPTY_FALLBACKS, EQUIPMENT, equipmentLabel(), ExercisePicker(), GROUP_MUSCLES, GROUPS, LibraryCard, titleCase() (+6 more)

### Community 32 - "Community 32"
Cohesion: 0.16
Nodes (6): DietPage(), importExternal(), pick(), saveMissingBarcodeProduct(), saveTargets(), selectBarcodeFood()

### Community 33 - "Community 33"
Cohesion: 0.13
Nodes (7): Env, env, app, runtime, TODAY, app, runtime

### Community 34 - "Community 34"
Cohesion: 0.21
Nodes (13): RFC-8291, RFC-8292, concat(), enc, encryptPayload(), fromB64u(), hkdf(), PUSH_HOSTS (+5 more)

### Community 35 - "Community 35"
Cohesion: 0.24
Nodes (13): accessToken(), base64Url(), deliverNative(), NativeRow, nativeToAll(), nativeToMember(), nativeToRole(), pemToBytes() (+5 more)

### Community 36 - "Community 36"
Cohesion: 0.15
Nodes (12): bun, @cloudflare/workers-types, src/worker, tests, ./tsconfig.json, compilerOptions, lib, types (+4 more)

### Community 37 - "Community 37"
Cohesion: 0.19
Nodes (11): projectUrl(), AppUser, EdgeRateLimiter, isNativeAppOrigin(), LimiterNamespace, LOOPBACK, PRODUCTION_ORIGINS, supabaseUser() (+3 more)

### Community 38 - "Community 38"
Cohesion: 0.17
Nodes (12): API surface, Architecture, Authentication and identity, Build and deployment paths, D1 schema, Nutrition, Progression and points, Repository map (+4 more)

### Community 39 - "Community 39"
Cohesion: 0.17
Nodes (12): 1. Create the Supabase project, 2. Enable Google in Supabase Auth, 3. Add the public build settings, 4. Build the Android project locally (optional), 5. Download the APK from GitHub Actions, 6. How sign-in behaves, 7. Mobile layout, 8. Common fixes (+4 more)

### Community 40 - "Community 40"
Cohesion: 0.17
Nodes (12): scripts, android:debug, build, build:vercel, cap:open, cap:sync, check:api-origin, dev (+4 more)

### Community 41 - "Community 41"
Cohesion: 0.17
Nodes (12): Phase 0 — Base workspace · Done, Phase 10 — Post-launch · Next, Phase 1 — Accounts and membership · Done, Phase 2 — Floor and roster · Done, Phase 3 — Movement library and sets · Done, Phase 4 — Nutrition · Done, Phase 5 — Search overhaul · Done, Phase 6 — Android package · Done (+4 more)

### Community 42 - "Community 42"
Cohesion: 0.17
Nodes (9): ENTRY_SUFFIXES, entryRoots, EXTS, files, fileSet, imported, orphans, ROOT (+1 more)

### Community 43 - "Community 43"
Cohesion: 0.23
Nodes (9): EXERCISE_GIF_MAP, GifSource, HAS_GYMVISUAL_GIFS, HAS_REPDB_MEDIA, HASANEY_EXERCISE_COUNT, hasHasaneyGif(), isHasaneyGifUrl(), MEDIA_CREDITS (+1 more)

### Community 44 - "Community 44"
Cohesion: 0.18
Nodes (11): API, Credits, Deploy, Documentation, Environment variables, Features, IRONHOUSE, Project layout (+3 more)

### Community 45 - "Community 45"
Cohesion: 0.24
Nodes (10): ExerciseSparkline(), Metric, METRICS, number(), ProgressPanel(), RANGES, shortDate(), TrendChart() (+2 more)

### Community 46 - "Community 46"
Cohesion: 0.29
Nodes (10): level(), shortDate(), StreakHeatmap(), StreakPill(), StreakSheet(), weekColumns(), WEEKDAYS, HeatDay (+2 more)

### Community 47 - "Community 47"
Cohesion: 0.20
Nodes (6): estimated(), ExerciseCard(), logSet(), nextSetType(), prevLabel(), setLabel()

### Community 48 - "Community 48"
Cohesion: 0.24
Nodes (8): BarcodeDetectorCtor, BarcodeDetectorHit, BarcodeScanner(), scanPhoto(), FOOD_FORMATS, getNativeDetector(), NativeBarcodeDetector, Props

### Community 49 - "Community 49"
Cohesion: 0.20
Nodes (10): Accessibility, Components, Design, Do and don't, Layout and surfaces, Layout frames, Motion, Palette (+2 more)

### Community 50 - "Community 50"
Cohesion: 0.31
Nodes (10): enqueueOfflineWrite(), flushOfflineQueue(), isNetworkError(), readQueue(), useOfflineQueue(), writeQueue(), addFood(), removeLog() (+2 more)

### Community 51 - "Community 51"
Cohesion: 0.33
Nodes (5): ExampleInstrumentedTest, ExampleUnitTest, androidx.test.ext.junit.runners.AndroidJUnit4, org.junit.runner.RunWith, org.junit.Test

### Community 52 - "Community 52"
Cohesion: 0.22
Nodes (8): Data facts, Decisions that should not be relitigated, Memory, Open items, Removed from the working tree, Status (as of 2026-12-05), Verification workflow, What this project is

### Community 53 - "Community 53"
Cohesion: 0.28
Nodes (8): BACKGROUND, chunk(), crc32(), LIME, out, png(), root, table

### Community 54 - "Community 54"
Cohesion: 0.28
Nodes (5): getAuth(), app, fetch(), scheduled(), IpLimiter

### Community 55 - "Community 55"
Cohesion: 0.36
Nodes (6): SiteverifyResponse, skippedResult(), TurnstileOptions, TurnstileResult, verifyTurnstileRequest(), verifyTurnstileToken()

### Community 56 - "Community 56"
Cohesion: 0.22
Nodes (8): 1. Import the repository, 2. Add Environment Variables, 3. Update Supabase Auth URLs, 4. Test the search after deploying, 5. Deploy checklist, Deploy Gym Tracker to Vercel, Troubleshooting, What is in the repo for Vercel

### Community 57 - "Community 57"
Cohesion: 0.25
Nodes (3): ErrorBoundary, Props, State

### Community 58 - "Community 58"
Cohesion: 0.29
Nodes (8): dismissUndoById(), flushEntryCommit(), flushPendingDeletes(), notifyUndo(), undoById(), useUndoToasts(), FloatingFloorBar(), pad2()

### Community 59 - "Community 59"
Cohesion: 0.25
Nodes (5): app, Mine, runtime, TestDietDay, TestFood

### Community 60 - "Community 60"
Cohesion: 0.25
Nodes (3): app, PRIVATE, runtime

### Community 61 - "Community 61"
Cohesion: 0.25
Nodes (7): buildCommand, framework, headers, installCommand, outputDirectory, rewrites, $schema

### Community 62 - "Community 62"
Cohesion: 0.43
Nodes (6): dayNumber(), DayTotals, localDay(), shiftDay(), StreakOptions, workoutStreak()

### Community 63 - "Community 63"
Cohesion: 0.33
Nodes (6): app, call(), Day, dayOf(), Mine, runtime

### Community 64 - "Community 64"
Cohesion: 0.33
Nodes (5): Graphify Knowledge Graph, IRONHOUSE — Agent Instructions (Antigravity & TRAE), Mandatory Final Self-Review Gate, Minimal Code Discipline (Ponytail), Non-Negotiable Security Rules

### Community 65 - "Community 65"
Cohesion: 0.47
Nodes (4): MainActivity, android.os.Bundle, com.getcapacitor.BridgeActivity, Override

### Community 66 - "Community 66"
Cohesion: 0.47
Nodes (4): InstallButton(), InstallPromptEvent, isIos(), isStandalone()

### Community 67 - "Community 67"
Cohesion: 0.67
Nodes (6): SignupPage(), createAccount(), finish(), readDetails(), saveProfile(), saveDetails()

### Community 68 - "Community 68"
Cohesion: 0.33
Nodes (5): body-muscles, ExerciseGymGifsDB, free-exercise-db, Nutrition datasets, Third-party notices

### Community 70 - "Community 70"
Cohesion: 0.40
Nodes (4): name, private, type, version

### Community 72 - "Community 72"
Cohesion: 0.40
Nodes (3): assets, dist, webApp

### Community 73 - "Community 73"
Cohesion: 0.83
Nodes (3): gradlew script, die(), warn()

## Knowledge Gaps
- **436 isolated node(s):** `ORIGIN`, `config`, `name`, `version`, `private` (+431 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 548 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `send()` connect `Community 1` to `Community 32`, `Community 2`, `Community 67`, `Community 6`, `Community 7`, `Community 8`, `Community 14`, `Community 50`, `Community 19`, `Community 25`, `Community 26`, `Community 28`, `Community 29`?**
  _High betweenness centrality (0.022) - this node is a cross-community bridge._
- **Why does `DietPage()` connect `Community 32` to `Community 8`, `Community 12`, `Community 14`, `Community 50`, `Community 28`, `Community 29`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **Why does `Food` connect `Community 2` to `Community 0`, `Community 3`, `Community 7`, `Community 20`, `Community 26`, `Community 29`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **What connects `ORIGIN`, `config`, `name` to the rest of the system?**
  _436 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.0539906103286385 - nodes in this community are weakly interconnected._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.07837301587301587 - nodes in this community are weakly interconnected._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.05587808417997097 - nodes in this community are weakly interconnected._