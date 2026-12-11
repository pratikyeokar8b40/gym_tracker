import type { DietGoal, DietTargets, Gender } from './types'

export function feetInchesToCm(feet: number, inches: number): number {
  const totalInches = Math.max(0, feet) * 12 + Math.max(0, inches)
  return Math.round(totalInches * 2.54 * 10) / 10
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(Math.max(0, cm) / 2.54)
  const feet = Math.floor(totalInches / 12)
  const inches = totalInches % 12
  return { feet, inches }
}

export type BodyTargetBreakdown = {
  bmr: number
  maintenanceCalories: number
  maintenanceProtein: number
  target: DietTargets
}

/**
 * Estimates BMR via Mifflin-St Jeor, scales to moderate gym activity (1.55x),
 * and computes both maintenance and goal-specific calorie/protein/carb/fat targets.
 */
export function calculateBodyTargets(input: {
  weightKg: number
  heightCm: number
  age?: number | null
  gender?: Gender
  goal: DietGoal
}): BodyTargetBreakdown {
  const weightKg = Math.max(25, Math.min(300, input.weightKg))
  const heightCm = Math.max(100, Math.min(250, input.heightCm))
  const age =
    typeof input.age === 'number' && Number.isFinite(input.age) && input.age >= 13 && input.age <= 100
      ? input.age
      : 25
  const sexOffset =
    input.gender === 'male' ? 5 : input.gender === 'female' ? -161 : -78

  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset)
  const maintenanceCalories = Math.round(bmr * 1.55)
  const maintenanceProtein = Math.round(weightKg * 1.6)

  let calories = maintenanceCalories
  let protein = maintenanceProtein
  if (input.goal === 'cut') {
    calories = Math.max(1200, maintenanceCalories - 450)
    protein = Math.round(weightKg * 2.0)
  } else if (input.goal === 'bulk') {
    calories = maintenanceCalories + 350
    protein = Math.round(weightKg * 1.8)
  }

  const fat = Math.max(30, Math.round((calories * 0.25) / 9))
  const carbs = Math.max(50, Math.round((calories - protein * 4 - fat * 9) / 4))

  return {
    bmr,
    maintenanceCalories,
    maintenanceProtein,
    target: {
      goal: input.goal,
      calories,
      protein,
      carbs,
      fat,
    },
  }
}
