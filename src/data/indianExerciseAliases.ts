import type { Exercise } from '../shared/types'

export type ExerciseAliasEntry = {
  displayName: string
  aliases: string[]
}

export type QuickPracticeSplit = {
  id: string
  label: string
  exerciseIds: string[]
}

/**
 * Indian gym terminology mapped onto existing 876-movement catalog IDs.
 * Preserves canonical dataset IDs and image paths (0.jpg / 1.jpg).
 */
export const INDIAN_EXERCISE_ALIASES: Record<string, ExerciseAliasEntry> = {
  // Back
  'Wide-Grip_Lat_Pulldown': {
    displayName: 'Lat Pulldown',
    aliases: ['lat pull down', 'lat pulldown', 'lat pull', 'wide grip lat pulldown'],
  },
  Seated_Cable_Rows: {
    displayName: 'Seated Cable Rowing',
    aliases: ['rowing', 'seated rowing', 'pulley row', 'seated cable row', 'seated row', 'cable rowing'],
  },
  Bent_Over_Barbell_Row: {
    displayName: 'Bent-Over Barbell Row',
    aliases: ['bend over back', 'bent over row', 'barbell rowing', 'bend over row', 'bent over barbell row'],
  },
  Pullups: {
    displayName: 'Pull-Ups',
    aliases: ['pull ups', 'pullups', 'pull-ups', 'chin up'],
  },
  Hyperextensions_Back_Extensions: {
    displayName: 'Hyperextension / Back Extension',
    aliases: ['hyperextention', 'hyperextension', 'back extension', 'back extention'],
  },
  'T-Bar_Row_with_Handle': {
    displayName: 'T-Bar Row',
    aliases: ['t bar row', 't-bar', 't bar', 'tbar row'],
  },
  'One-Arm_Dumbbell_Row': {
    displayName: 'Single-Arm Dumbbell Row',
    aliases: ['single arm dumbbell row', 'one arm row', 'one arm dumbbell row', 'dumbbell rowing'],
  },

  // Triceps
  Triceps_Pushdown: {
    displayName: 'Tricep Bar Pushdown',
    aliases: ['tricep push down', 'tripcep push down', 'cable pushdown', 'tricep pushdown', 'bar pushdown'],
  },
  'Triceps_Pushdown_-_Rope_Attachment': {
    displayName: 'Tricep Rope Pushdown',
    aliases: ['rope pushdown', 'tricep rope pushdown', 'tricep push down', 'tripcep push down', 'cable pushdown'],
  },
  Cable_Rope_Overhead_Triceps_Extension: {
    displayName: 'Overhead Tricep Rope Extension',
    aliases: ['overhead extension', 'overhead extention', 'rope overhead extension', 'cable overhead extension', 'french press'],
  },
  Standing_Dumbbell_Triceps_Extension: {
    displayName: 'Overhead Dumbbell Tricep Extension',
    aliases: ['overhead extension', 'overhead extention', 'dumbbell overhead', 'dumbbell overhead extension', 'french press'],
  },
  Lying_Triceps_Press: {
    displayName: 'Skull Crusher (Lying Tricep Extension)',
    aliases: ['skull crusher', 'skull crushers', 'lying tricep', 'lying tricep extension'],
  },
  'Dips_-_Triceps_Version': {
    displayName: 'Tricep Dips',
    aliases: ['tricep dips', 'bench dips', 'parallel bar dips'],
  },

  // Chest
  'Barbell_Bench_Press_-_Medium_Grip': {
    displayName: 'Flat Bench Press',
    aliases: ['flat bench', 'chest press', 'flat bench press', 'bench press'],
  },
  Incline_Dumbbell_Press: {
    displayName: 'Incline Dumbbell Press',
    aliases: ['upper chest', 'upper chest dumbbell', 'incline dumbbell', 'incline dumbbell press'],
  },
  Butterfly: {
    displayName: 'Peck Deck / Butterfly',
    aliases: ['butterfly', 'pec deck', 'peck deck', 'pec fly'],
  },

  // Biceps
  Dumbbell_Bicep_Curl: {
    displayName: 'Bicep Dumbbell Curl',
    aliases: ['bicep curl', 'biceps curl', 'alternate curl', 'dumbbell bicep curl'],
  },
  Hammer_Curls: {
    displayName: 'Hammer Curl',
    aliases: ['hammer curl', 'hammer curls'],
  },
  Preacher_Curl: {
    displayName: 'Preacher Curl',
    aliases: ['preacher curl', 'scott curl', 'machine curl'],
  },

  // Shoulders
  Dumbbell_Shoulder_Press: {
    displayName: 'Shoulder Dumbbell Press',
    aliases: ['overhead shoulder press', 'shoulder dumbbell press', 'dumbbell shoulder press'],
  },
  Side_Lateral_Raise: {
    displayName: 'Lateral Raises',
    aliases: ['side raises', 'side lateral', 'lateral raise', 'lateral raises'],
  },

  // Legs
  Barbell_Full_Squat: {
    displayName: 'Barbell Squat',
    aliases: ['squats', 'free squats', 'barbell squat'],
  },
  Leg_Press: {
    displayName: 'Leg Press',
    aliases: ['leg press machine', 'leg press'],
  },
  Leg_Extensions: {
    displayName: 'Leg Extension',
    aliases: ['front thigh', 'leg extension', 'leg extensions'],
  },
  Lying_Leg_Curls: {
    displayName: 'Leg Curl (Hamstring)',
    aliases: ['hamstring curl', 'leg curl', 'lying leg curls'],
  },
  Standing_Calf_Raises: {
    displayName: 'Standing Calf Raises',
    aliases: ['calf raises', 'calf raise'],
  },
}

export const QUICK_PRACTICE_SPLITS: QuickPracticeSplit[] = [
  {
    id: 'chest-triceps',
    label: 'Chest & Triceps',
    exerciseIds: [
      'Barbell_Bench_Press_-_Medium_Grip',
      'Incline_Dumbbell_Press',
      'Butterfly',
      'Dumbbell_Flyes',
      'Triceps_Pushdown',
      'Triceps_Pushdown_-_Rope_Attachment',
      'Cable_Rope_Overhead_Triceps_Extension',
    ],
  },
  {
    id: 'back-biceps',
    label: 'Back & Biceps',
    exerciseIds: [
      'Wide-Grip_Lat_Pulldown',
      'Seated_Cable_Rows',
      'Bent_Over_Barbell_Row',
      'Pullups',
      'Barbell_Curl',
      'Hammer_Curls',
      'Preacher_Curl',
    ],
  },
  {
    id: 'legs-shoulders',
    label: 'Legs & Shoulders',
    exerciseIds: [
      'Barbell_Squat',
      'Leg_Press',
      'Romanian_Deadlift',
      'Leg_Extensions',
      'Lying_Leg_Curls',
      'Standing_Calf_Raises',
      'Dumbbell_Shoulder_Press',
      'Side_Lateral_Raise',
      'Barbell_Shrug',
    ],
  },
  {
    id: 'abs-core',
    label: 'Abs & Core',
    exerciseIds: [
      'Hanging_Leg_Raise',
      'Cable_Seated_Crunch',
      'Decline_Crunch',
      'Russian_Twist',
      'Reverse_Crunch',
      'Ab_Roller',
    ],
  },
  {
    id: 'back-triceps',
    label: 'Back & Triceps',
    exerciseIds: [
      'Wide-Grip_Lat_Pulldown',
      'Seated_Cable_Rows',
      'Pullups',
      'Bent_Over_Barbell_Row',
      'One-Arm_Dumbbell_Row',
      'Triceps_Pushdown',
      'Cable_Rope_Overhead_Triceps_Extension',
    ],
  },
  {
    id: 'chest-biceps',
    label: 'Chest & Biceps',
    exerciseIds: [
      'Barbell_Bench_Press_-_Medium_Grip',
      'Incline_Dumbbell_Press',
      'Butterfly',
      'Dumbbell_Flyes',
      'Barbell_Curl',
      'Hammer_Curls',
    ],
  },
]

export function exerciseDisplayName(exercise: Pick<Exercise, 'id' | 'name'>): {
  primary: string
  subtitle: string | null
} {
  const entry = INDIAN_EXERCISE_ALIASES[exercise.id]
  if (!entry) return { primary: exercise.name, subtitle: null }
  const same = entry.displayName.toLowerCase() === exercise.name.toLowerCase()
  return {
    primary: entry.displayName,
    subtitle: same ? null : exercise.name,
  }
}
