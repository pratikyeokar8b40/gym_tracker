/** Your gym. Change these strings and nothing else needs to move. */
export const GYM = {
  name: 'IRONHOUSE',
  tagline: 'Train. Track. Rank.',
  blurb:
    'One place for the floor: who is training right now, who is climbing the board, and 876 exercises with the form to match.',
  city: 'Pune',
  capacity: 60,
  openHours: '5:30 am - 11:00 pm',
  phone: '+91 00000 00000',
  email: 'frontdesk@ironhouse.example',
}

/** Ranking weights. A visit is worth more than a logged session. */
export const POINTS = { visit: 10, log: 5, diet: 10 }

/** Default daily targets per goal. Members can override every number. */
export const GOALS = {
  cut: { label: 'Cut', calories: 1800, protein: 150, carbs: 160, fat: 55 },
  bulk: { label: 'Bulk', calories: 2800, protein: 180, carbs: 330, fat: 80 },
  maintain: { label: 'Maintain', calories: 2300, protein: 150, carbs: 250, fat: 75 },
} as const

export type GoalKey = keyof typeof GOALS

/** Meals in the order they appear on the diet dashboard. */
export const MEALS = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'pre_post', label: 'Pre / Post-Workout' },
  { id: 'dinner', label: 'Dinner' },
] as const

export type MealKey = (typeof MEALS)[number]['id']

/** A protein day counts for the board at 90% of the daily target. */
export const PROTEIN_TARGET_RATIO = 0.9

export const THEMES = ['iron', 'ember', 'ice'] as const
export type Theme = (typeof THEMES)[number]
