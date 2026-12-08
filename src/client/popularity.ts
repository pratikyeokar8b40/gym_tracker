import type { Exercise } from '../shared/types'

/**
 * Most-searched-first order, taken from the gym's own "what people look up"
 * list: big compounds above isolation work, and the familiar name of a
 * movement above its long-tail variants (which share the rank).
 */
const POPULAR: string[][] = [
  // Chest
  ['Barbell_Bench_Press_-_Medium_Grip'],
  ['Pushups', 'Pushups_Close_and_Wide_Hand_Positions', 'Push-Up_Wide'],
  ['Dumbbell_Bench_Press', 'Dumbbell_Bench_Press_with_Neutral_Grip'],
  ['Incline_Dumbbell_Press'],
  ['Barbell_Incline_Bench_Press_-_Medium_Grip'],
  ['Flat_Bench_Cable_Flyes', 'Butterfly'],
  ['Dips_-_Chest_Version'],
  ['Dumbbell_Flyes'],
  ['Machine_Bench_Press'],
  ['Decline_Barbell_Bench_Press', 'Decline_Dumbbell_Bench_Press'],

  // Back
  ['Pullups', 'Weighted_Pull_Ups'],
  ['Wide-Grip_Lat_Pulldown'],
  ['Bent_Over_Barbell_Row'],
  ['Seated_Cable_Rows'],
  ['Barbell_Deadlift'],
  ['One-Arm_Dumbbell_Row'],
  ['Chin-Up'],
  ['T-Bar_Row_with_Handle'],
  ['Straight-Arm_Pulldown', 'Rope_Straight-Arm_Pulldown'],
  ['Hyperextensions_Back_Extensions'],

  // Shoulders
  ['Standing_Military_Press', 'Seated_Barbell_Military_Press'],
  ['Side_Lateral_Raise'],
  ['Seated_Dumbbell_Press'],
  ['Front_Dumbbell_Raise'],
  ['Cable_Rear_Delt_Fly', 'Seated_Bent-Over_Rear_Delt_Raise'],
  ['Face_Pull'],
  ['Barbell_Shrug', 'Dumbbell_Shrug'],
  ['Arnold_Dumbbell_Press'],
  ['Upright_Barbell_Row'],
  ['Cable_Seated_Lateral_Raise'],

  // Legs
  ['Barbell_Squat', 'Barbell_Full_Squat'],
  ['Leg_Press'],
  ['Barbell_Lunge', 'Dumbbell_Lunges', 'Bodyweight_Walking_Lunge'],
  ['Romanian_Deadlift'],
  ['Leg_Extensions'],
  ['Lying_Leg_Curls', 'Seated_Leg_Curl'],
  ['Barbell_Hip_Thrust'],
  ['Split_Squat_with_Dumbbells', 'Split_Squats'],
  ['Standing_Calf_Raises'],
  ['Seated_Calf_Raise'],

  // Biceps
  ['Barbell_Curl'],
  ['Dumbbell_Bicep_Curl'],
  ['Hammer_Curls'],
  ['Preacher_Curl', 'Cable_Preacher_Curl', 'Machine_Preacher_Curls'],
  ['Incline_Dumbbell_Curl'],
  ['Standing_Biceps_Cable_Curl'],
  ['Concentration_Curls'],
  ['EZ-Bar_Curl'],
  ['Reverse_Barbell_Curl', 'Standing_Dumbbell_Reverse_Curl'],
  ['Spider_Curl'],

  // Triceps
  ['Triceps_Pushdown_-_Rope_Attachment'],
  ['EZ-Bar_Skullcrusher', 'Lying_Triceps_Press'],
  ['Standing_Dumbbell_Triceps_Extension', 'Seated_Triceps_Press'],
  ['Close-Grip_Barbell_Bench_Press'],
  ['Dips_-_Triceps_Version', 'Bench_Dips'],
  ['Triceps_Pushdown'],
  ['Cable_Rope_Overhead_Triceps_Extension'],
  ['Tricep_Dumbbell_Kickback'],
  ['Cable_One_Arm_Tricep_Extension'],
  ['Push-Ups_-_Close_Triceps_Position'],

  // Abs and core
  ['Plank'],
  ['Crunches'],
  ['Hanging_Leg_Raise'],
  ['Cable_Russian_Twists'],
  ['Russian_Twist'],
  ['Mountain_Climbers'],
  ['Ab_Roller', 'Barbell_Ab_Rollout'],
  ['Air_Bike'],
  ['Flat_Bench_Lying_Leg_Raise'],
  ['Side_Bridge'],
]

let ranks: Map<string, number> | null = null

const rankMap = () => {
  if (!ranks) {
    const map = new Map<string, number>()
    POPULAR.forEach((ids, index) => {
      for (const id of ids) if (!map.has(id)) map.set(id, index)
    })
    ranks = map
  }
  return ranks
}

/**
 * Sorts a filtered list so animated GIF movements and the movements people
 * search for most come first. Everything outside stays alphabetical underneath.
 */
export function sortByPopularity(exercises: Exercise[]): Exercise[] {
  const rank = rankMap()
  return [...exercises].sort((a, b) => {
    const aGif = a.gifUrl ? 1 : 0
    const bGif = b.gifUrl ? 1 : 0
    if (aGif !== bGif) return bGif - aGif
    const left = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER
    const right = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER
    if (left !== right) return left - right
    return a.name.localeCompare(b.name)
  })
}
