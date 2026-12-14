export type Session = {
  user: { sub: string; name?: string; email?: string } | null
  mode: 'local' | 'supabase' | 'freebuff' | 'setup'
  database: boolean
  /** Why a bearer token was refused, when there is one. Never a token. */
  authCheck?: string
}

export type Role = 'admin' | 'member'

export type Gender = 'male' | 'female' | 'other' | 'unspecified'

export type Me = {
  id: string
  name: string
  nickname: string
  phone: string
  email: string
  gender: Gender
  age: number | null
  weightKg: number | null
  heightCm: number | null
  goal: DietGoal
  /** False until the member has given their name, gender, age and phone. */
  profileComplete: boolean
  /** The member chose "not now" on the details form, so it is not asked again. */
  profileSkipped: boolean
  role: Role
  plan: string
  active: boolean
  points: number
  visits30: number
  logs30: number
  dietDays30: number
  streak: number
  gymRank: number | null
  totalRankedMembers: number
  inside: boolean
  since: number | null
}

export type OverviewStreak = {
  current: number
  longest: number
  total30: number
}

export type OverviewDay = {
  date: string
  checkedIn: boolean
  visitsCount: number
  dietCompleted: boolean
  caloriesLogged: number
  proteinLogged: number
}

export type MemberOverview = {
  me: Me
  targets: DietTargets
  days: OverviewDay[]
  streaks: {
    checkIn: OverviewStreak
    diet: OverviewStreak
    workout: OverviewStreak
  }
}

export type LeaderRow = {
  rank: number
  nickname: string
  points: number
  visits: number
  logs: number
  proteinDays: number
  inside: boolean
}

export type DietGoal = 'cut' | 'bulk' | 'maintain'
export type Meal = 'breakfast' | 'lunch' | 'pre_post' | 'dinner'

/** One household or metric serving option for a food (FatSecret-style). */
export type FoodPortion = {
  id: string
  foodId: string
  label: string
  gramWeight: number
  isDefault: boolean
}

/** Macros are per 100 g; servingGrams is one household portion. */
export type Food = {
  id: string
  name: string
  localName: string
  brand?: string
  aliases?: string
  category: string
  servingUnit: string
  servingGrams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  source: string
  portions?: FoodPortion[]
  recentCount?: number
}

export type DietTargets = {
  goal: DietGoal
  calories: number
  protein: number
  carbs: number
  fat: number
}

export type DietLog = {
  id: string
  day: string
  meal: Meal
  foodId: string | null
  name: string
  quantity: number
  unit: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  createdAt: number
}

export type DietTotals = {
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

export type CustomFood = {
  id: string
  name: string
  servingUnit: string
  servingGrams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

/** One line of a saved meal: what to drop into the diary when it is picked. */
export type SavedMealItem = {
  id: string
  name: string
  foodId: string | null
  customFoodId: string | null
  quantity: number
  unit: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

/** A member's reusable multi-item meal, private to them. */
export type SavedMeal = {
  id: string
  name: string
  createdAt: number
  itemCount: number
  calories: number
  protein: number
  items: SavedMealItem[]
}

export type DietPlan = {
  goal: DietGoal
  calories: number
  protein: number
  carbs: number
  fat: number
  notes: string
  assignedAt: number
}

export type DietDay = {
  date: string
  targets: DietTargets
  plan: DietPlan | null
  logs: DietLog[]
  totals: DietTotals
  proteinPct: number
  bonus: boolean
  customFoods: CustomFood[]
  savedMeals: SavedMeal[]
  waterMl?: number
  waterTargetMl?: number
  weekDaysLogged?: string[]
  recentFoods?: Food[]
}

export type AdminDietRow = {
  id: string
  name: string
  nickname: string
  active: boolean
  goal: DietGoal
  targetCalories: number
  targetProtein: number
  calories: number
  protein: number
  items: number
  bonus: boolean
}

export type AdminDietDay = {
  member: { id: string; name: string; nickname: string }
  day: DietDay
}

export type PublicSummary = {
  occupancy: number
  members: number
  sessionsWeek: number
  leaderboard: LeaderRow[]
}

export type AdminMember = {
  id: string
  name: string
  nickname: string
  plan: string
  phone: string
  email: string
  role: Role
  active: boolean
  joinedAt: number
  claimed: boolean
  points: number
  visits30: number
  logs30: number
  inside: boolean
}

export type ProgressEntry = {
  id: string
  loggedAt: number
  bodyweightKg: number | null
  workout: string
  note: string
  exerciseId: string | null
  weightKg: number | null
  reps: number | null
}

/** Best set logged for one exercise, scored by estimated 1-rep max. */
export type SetRecord = {
  weightKg: number
  reps: number
  e1rm: number
  at: number
}

export type MySets = {
  exerciseId: string
  best: SetRecord | null
  count: number
}

/* ---------- Day-wise workout log ---------- */

export type SetType = 'warmup' | 'working' | 'dropset' | 'failure'

export type WorkoutSet = {
  id: string
  sessionId: string
  exerciseId: string
  setNumber: number
  setType: SetType
  weightKg: number
  reps: number
  rpe: number | null
  estimated1rm: number
  isPr: boolean
  completedAt: number
}

export type PreviousSet = {
  weightKg: number
  reps: number
  setType: SetType
}

export type PreviousSession = {
  date: string
  sets: PreviousSet[]
}

export type WorkoutExercise = {
  exerciseId: string
  orderIndex: number
  targetSets: number
  targetReps: number
  defaultRestSec: number
  sets: WorkoutSet[]
  previous: PreviousSession | null
  /** Up to six recent sessions' best estimated 1RM, oldest first. */
  recent?: SparkPoint[]
}

export type WorkoutSession = {
  id: string
  date: string
  routineId: string | null
  title: string
  notes: string
  durationSec: number
  startedAt: number
  completedAt: number | null
  exercises: WorkoutExercise[]
}

export type SessionStats = {
  exercises: number
  workingSets: number
  volumeKg: number
  prs: number
}

export type DayLog = {
  date: string
  sessions: WorkoutSession[]
  /** Dates in the selected month that have a logged workout. */
  daysWithWorkouts: string[]
  stats: SessionStats
}

export type HistoryPoint = {
  date: string
  maxWeightKg: number
  estimated1rm: number
  totalVolumeKg: number
  bestSetReps: number
}

export type ExerciseHistory = {
  exerciseId: string
  lastSession: PreviousSession | null
  series: HistoryPoint[]
  records: {
    maxWeightKg: number
    maxEstimated1rm: number
    maxSessionVolumeKg: number
    sessions: number
  }
}

export type RoutineExercise = {
  exerciseId: string
  orderIndex: number
  targetSets: number
  targetReps: number
  defaultRestSec: number
}

export type WorkoutRoutine = {
  id: string
  name: string
  dayOfWeek: number | null
  createdAt: number
  exercises: RoutineExercise[]
}

/* ---------- Streak & heatmap ---------- */

export type StreakDay = {
  date: string
  /** Working sets logged that day (quick movement-page sets count as one). */
  sets: number
  logged: boolean
}

export type SparkPoint = {
  date: string
  best1rm: number
}

/** One cell of the 90-day contribution grid. */
export type HeatDay = {
  date: string
  setsCount: number
  volumeKg: number
}

export type WeekProgress = {
  /** Monday → Sunday of the week that contains today. */
  days: boolean[]
  completedCount: number
  weeklyTarget: number
}

export type WorkoutStreak = {
  current: number
  longest: number
  trainedToday: boolean
  weekSets: number
  totalDays: number
  /** Oldest to newest, ending today (90 entries). */
  days: StreakDay[]
  weekProgress: WeekProgress
  heatmap: HeatDay[]
  /** How the streak is computed, so the UI can explain a rest-day gap. */
  restDaysAllowed: number
}

export type Exercise = {
  id: string
  name: string
  force: string | null
  level: string
  mechanic: string | null
  equipment: string | null
  primaryMuscles: string[]
  secondaryMuscles: string[]
  instructions: string[]
  category: string
  images: string[]
  /** External CDN GIF. Only the URL is stored; media is never kept in the database. */
  gifUrl?: string | null
}


/* ---------- Admin Food Review & Auto-Ingestion ---------- */

export type MissingSearchRow = {
  query: string
  displayQuery: string
  searches: number
  lastSearchedAt: number
  lastMemberName: string
  d1Count: number
  topFoodName: string
  status: string
}

export type AdminFoodItem = {
  id: string
  name: string
  localName: string
  brand: string
  category: string
  servingUnit: string
  servingGrams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  source: string
  portions: FoodPortion[]
}

/* ---------- Suggestions ---------- */

export type SuggestionCategory = 'app' | 'feature' | 'gym' | 'other'
export type SuggestionStatus = 'open' | 'replied' | 'resolved'

/** A note a member sends to the staff: a flaw or a feature they want. */
export type Suggestion = {
  id: string
  category: SuggestionCategory
  message: string
  status: SuggestionStatus
  reply: string
  repliedAt: number | null
  createdAt: number
  updatedAt: number
}

/** The staff view of a suggestion, with the member who raised it. */
export type AdminSuggestion = Suggestion & {
  member: {
    id: string
    name: string
    nickname: string
    phone: string
    email: string
    role: Role
    plan: string
  }
}

export type AdminFoodReviewResponse = {
  stats: {
    totalFoods: number
    seedFoods: number
    autoCachedFoods: number
    communityFoods: number
    pendingMissingQueries: number
  }
  missing: MissingSearchRow[]
  recentAdditions: AdminFoodItem[]
}
