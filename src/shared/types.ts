export type Session = {
  user: { sub: string; name?: string; email?: string } | null
  mode: 'local' | 'supabase' | 'freebuff' | 'setup'
  database: boolean
}

export type Role = 'admin' | 'member'

export type Me = {
  id: string
  name: string
  nickname: string
  role: Role
  plan: string
  active: boolean
  points: number
  visits30: number
  logs30: number
  dietDays30: number
  streak: number
  inside: boolean
  since: number | null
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

/** Macros are per 100 g; servingGrams is one household portion. */
export type Food = {
  id: string
  name: string
  localName: string
  category: string
  servingUnit: string
  servingGrams: number
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  source: string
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
