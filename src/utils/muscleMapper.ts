import type { Exercise } from '../shared/types'

export type MuscleRole = 'primary' | 'secondary' | 'stabilizer'
export type BodyView = 'front' | 'back'
export type MusclePaths = Record<BodyView, string[]>

/**
 * Every muscle name used by free-exercise-db, mapped to the exact path ids on
 * the front and back anatomy views in src/client/components/anatomyPaths.ts.
 *
 * Path ids are the ones shipped by the body-muscles dataset; see the
 * THIRD-PARTY-NOTICES.md for its Apache-2.0 attribution.
 */
export const MUSCLE_ID_MAP: Record<string, MusclePaths> = {
  abdominals: {
    front: ['abs-upper-left', 'abs-upper-right', 'abs-lower-left', 'abs-lower-right'],
    back: [],
  },
  abductors: {
    front: [],
    back: ['gluteus-medius-left', 'gluteus-medius-right'],
  },
  adductors: {
    front: ['adductors-left', 'adductors-right'],
    back: [],
  },
  biceps: {
    front: ['biceps-left', 'biceps-right'],
    back: [],
  },
  calves: {
    front: [],
    back: [
      'calves-gastroc-medial-left',
      'calves-gastroc-lateral-left',
      'calves-gastroc-medial-right',
      'calves-gastroc-lateral-right',
      'calves-soleus-left',
      'calves-soleus-right',
    ],
  },
  chest: {
    front: [
      'chest-upper-left',
      'chest-lower-left',
      'chest-upper-right',
      'chest-lower-right',
    ],
    back: [],
  },
  forearms: {
    front: ['forearm-left', 'forearm-right'],
    back: [
      'forearm-flexors-left',
      'forearm-flexors-right',
      'forearm-extensors-left',
      'forearm-extensors-right',
    ],
  },
  glutes: {
    front: [],
    back: [
      'gluteus-maximus-left',
      'gluteus-maximus-right',
      'gluteus-medius-left',
      'gluteus-medius-right',
    ],
  },
  hamstrings: {
    front: [],
    back: [
      'hamstrings-medial-left',
      'hamstrings-lateral-left',
      'hamstrings-medial-right',
      'hamstrings-lateral-right',
    ],
  },
  lats: {
    front: [],
    back: [
      'lats-upper-left',
      'lats-mid-left',
      'lats-lower-left',
      'lats-upper-right',
      'lats-mid-right',
      'lats-lower-right',
    ],
  },
  'lower back': {
    front: [],
    back: [
      'lower-back-erectors-left',
      'lower-back-erectors-right',
      'lower-back-ql-left',
      'lower-back-ql-right',
    ],
  },
  'middle back': {
    front: [],
    back: [
      'spine',
      'traps-mid-left',
      'traps-mid-right',
      'traps-lower-left',
      'traps-lower-right',
    ],
  },
  neck: {
    front: ['neck-left', 'neck-right'],
    back: ['nape'],
  },
  obliques: {
    front: ['obliques-left', 'obliques-right'],
    back: [],
  },
  quadriceps: {
    front: ['quads-left', 'quads-right'],
    back: [],
  },
  shoulders: {
    front: [
      'shoulder-front-left',
      'shoulder-front-right',
      'shoulder-side-left',
      'shoulder-side-right',
    ],
    back: ['deltoid-rear-left', 'deltoid-rear-right'],
  },
  traps: {
    front: [],
    back: ['traps-upper-left', 'traps-upper-right'],
  },
  triceps: {
    front: [],
    back: [
      'triceps-long-left',
      'triceps-lateral-left',
      'triceps-long-right',
      'triceps-lateral-right',
    ],
  },
}

/** The extra core keys the anatomy map can show as stabilisers. */
export const CORE_MUSCLES = ['abdominals', 'lower back', 'obliques']

/**
 * Human names for the chart paths, so a hover reads like an anatomy chart
 * instead of a database key.
 */
export const ANATOMY_LABELS: Record<string, string> = {
  'neck-left': 'Sternocleidomastoid (left)',
  'neck-right': 'Sternocleidomastoid (right)',
  'shoulder-front-left': 'Anterior Deltoid (left)',
  'shoulder-front-right': 'Anterior Deltoid (right)',
  'shoulder-side-left': 'Lateral Deltoid (left)',
  'shoulder-side-right': 'Lateral Deltoid (right)',
  'biceps-left': 'Biceps Brachii (left)',
  'biceps-right': 'Biceps Brachii (right)',
  'triceps-long-left': 'Triceps, Long Head (left)',
  'triceps-long-right': 'Triceps, Long Head (right)',
  'triceps-lateral-left': 'Triceps, Lateral Head (left)',
  'triceps-lateral-right': 'Triceps, Lateral Head (right)',
  'forearm-left': 'Forearm Flexors (left)',
  'forearm-right': 'Forearm Flexors (right)',
  'forearm-flexors-left': 'Forearm Flexors (left)',
  'forearm-flexors-right': 'Forearm Flexors (right)',
  'forearm-extensors-left': 'Forearm Extensors (left)',
  'forearm-extensors-right': 'Forearm Extensors (right)',
  'chest-upper-left': 'Pectoralis Major, Clavicular (left)',
  'chest-upper-right': 'Pectoralis Major, Clavicular (right)',
  'chest-lower-left': 'Pectoralis Major, Sternal (left)',
  'chest-lower-right': 'Pectoralis Major, Sternal (right)',
  'serratus-anterior-left': 'Serratus Anterior (left)',
  'serratus-anterior-right': 'Serratus Anterior (right)',
  'obliques-left': 'External Oblique (left)',
  'obliques-right': 'External Oblique (right)',
  'abs-upper-left': 'Rectus Abdominis, Upper (left)',
  'abs-upper-right': 'Rectus Abdominis, Upper (right)',
  'abs-lower-left': 'Rectus Abdominis, Lower (left)',
  'abs-lower-right': 'Rectus Abdominis, Lower (right)',
  'hip-flexor-left': 'Hip Flexors (left)',
  'hip-flexor-right': 'Hip Flexors (right)',
  'adductors-left': 'Adductors (left)',
  'adductors-right': 'Adductors (right)',
  'quads-left': 'Quadriceps (left)',
  'quads-right': 'Quadriceps (right)',
  'tibialis-anterior-left': 'Tibialis Anterior (left)',
  'tibialis-anterior-right': 'Tibialis Anterior (right)',
  'traps-upper-left': 'Upper Trapezius (left)',
  'traps-upper-right': 'Upper Trapezius (right)',
  'traps-mid-left': 'Middle Trapezius (left)',
  'traps-mid-right': 'Middle Trapezius (right)',
  'traps-lower-left': 'Lower Trapezius (left)',
  'traps-lower-right': 'Lower Trapezius (right)',
  'deltoid-rear-left': 'Posterior Deltoid (left)',
  'deltoid-rear-right': 'Posterior Deltoid (right)',
  'lats-upper-left': 'Latissimus Dorsi, Upper (left)',
  'lats-upper-right': 'Latissimus Dorsi, Upper (right)',
  'lats-mid-left': 'Latissimus Dorsi, Mid (left)',
  'lats-mid-right': 'Latissimus Dorsi, Mid (right)',
  'lats-lower-left': 'Latissimus Dorsi, Lower (left)',
  'lats-lower-right': 'Latissimus Dorsi, Lower (right)',
  'lower-back-erectors-left': 'Erector Spinae (left)',
  'lower-back-erectors-right': 'Erector Spinae (right)',
  'lower-back-ql-left': 'Quadratus Lumborum (left)',
  'lower-back-ql-right': 'Quadratus Lumborum (right)',
  spine: 'Spinal Erectors',
  'gluteus-maximus-left': 'Gluteus Maximus (left)',
  'gluteus-maximus-right': 'Gluteus Maximus (right)',
  'gluteus-medius-left': 'Gluteus Medius (left)',
  'gluteus-medius-right': 'Gluteus Medius (right)',
  'hamstrings-medial-left': 'Hamstrings, Medial (left)',
  'hamstrings-medial-right': 'Hamstrings, Medial (right)',
  'hamstrings-lateral-left': 'Biceps Femoris (left)',
  'hamstrings-lateral-right': 'Biceps Femoris (right)',
  'calves-gastroc-medial-left': 'Gastrocnemius, Medial (left)',
  'calves-gastroc-medial-right': 'Gastrocnemius, Medial (right)',
  'calves-gastroc-lateral-left': 'Gastrocnemius, Lateral (left)',
  'calves-gastroc-lateral-right': 'Gastrocnemius, Lateral (right)',
  'calves-soleus-left': 'Soleus (left)',
  'calves-soleus-right': 'Soleus (right)',
  'nape': 'Upper Traps / Nape',
  'head-back': 'Occipitalis',
  'spine-back': 'Spine',
  'knee-left': 'Knee (left)',
  'knee-right': 'Knee (right)',
  'elbow-left': 'Elbow (left)',
  'elbow-right': 'Elbow (right)',
  'hand-left': 'Hand (left)',
  'hand-right': 'Hand (right)',
  'foot-left': 'Foot (left)',
  'foot-right': 'Foot (right)',
  'head': 'Head',
  'face': 'Face',
}

export const ROLE_LABEL: Record<MuscleRole, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  stabilizer: 'Stabilizer',
}

const RANK: Record<MuscleRole, number> = {
  primary: 3,
  secondary: 2,
  stabilizer: 1,
}

const clean = (value: string) => value.trim().toLowerCase()

/**
 * Movers from free-exercise-db, plus the core a compound movement braces:
 * the core shows as a stabiliser unless it is already a primary or secondary.
 */
export function muscleRoles(exercise: Exercise): Map<string, MuscleRole> {
  const roles = new Map<string, MuscleRole>()
  for (const muscle of exercise.primaryMuscles) roles.set(clean(muscle), 'primary')
  for (const muscle of exercise.secondaryMuscles) {
    const key = clean(muscle)
    if (!roles.has(key)) roles.set(key, 'secondary')
  }
  if (exercise.mechanic === 'compound' && exercise.category !== 'stretching')
    for (const muscle of CORE_MUSCLES)
      if (!roles.has(muscle)) roles.set(muscle, 'stabilizer')
  return roles
}

/** Turns database muscle roles into roles for the drawn anatomy paths. */
export function roleByPath(roles: Map<string, MuscleRole>): Map<string, MuscleRole> {
  const paths = new Map<string, MuscleRole>()
  for (const [muscle, role] of roles) {
    const mapped = MUSCLE_ID_MAP[muscle]
    if (!mapped) continue
    for (const id of [...mapped.front, ...mapped.back]) {
      const current = paths.get(id)
      if (!current || RANK[role] > RANK[current]) paths.set(id, role)
    }
  }
  return paths
}

const PATH_TO_MUSCLE = new Map<string, string>()
for (const [muscle, mapped] of Object.entries(MUSCLE_ID_MAP))
  for (const id of [...mapped.front, ...mapped.back])
    if (!PATH_TO_MUSCLE.has(id)) PATH_TO_MUSCLE.set(id, muscle)

/** The database muscle a drawn path feeds, or null for a decorative shape. */
export function muscleForPath(pathId: string): string | null {
  return PATH_TO_MUSCLE.get(pathId) ?? null
}

/** Every drawn path for a database muscle, both views. */
export function pathIdsFor(muscle: string): string[] {
  const mapped = MUSCLE_ID_MAP[clean(muscle)]
  return mapped ? [...mapped.front, ...mapped.back] : []
}

export function anatomyLabel(part: { id: string; name: string }): string {
  return ANATOMY_LABELS[part.id] ?? part.name
}
