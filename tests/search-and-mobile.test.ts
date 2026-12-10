import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import { filterByMuscle, searchExercises } from '../src/client/exerciseSearch'
import { QUICK_PRACTICE_SPLITS } from '../src/data/indianExerciseAliases'
import { sortByPopularity } from '../src/client/popularity'
import { MUSCLE_ID_MAP } from '../src/utils/muscleMapper'
import type { Exercise } from '../src/shared/types'

const rawLibrary = JSON.parse(
  readFileSync('public/exercises.json', 'utf8'),
) as Array<{
  id: string
  name: string
  category?: string
  primaryMuscles?: string[]
  secondaryMuscles?: string[]
  equipment?: string | null
  gifUrl?: string
}>

const EXERCISES: Exercise[] = rawLibrary.map((item) => ({
  id: item.id,
  name: item.name,
  category: item.category ?? 'strength',
  primaryMuscles: item.primaryMuscles ?? [],
  secondaryMuscles: item.secondaryMuscles ?? [],
  equipment: item.equipment ?? null,
  level: 'intermediate',
  force: null,
  mechanic: null,
  instructions: [],
  images: [],
  gifUrl: item.gifUrl,
}))

function assertGifFirst(items: Exercise[], query: string) {
  let seenNonGif = false
  for (const item of items) {
    const hasGif = Boolean(item.gifUrl)
    if (!hasGif) seenNonGif = true
    if (seenNonGif && hasGif) {
      throw new Error(
        `Query "${query}" returned GIF exercise "${item.name}" after a non-GIF exercise`,
      )
    }
  }
}

describe('Exercise search: body parts, typos, splits & GIF-first ordering', () => {
  const queries = [
    'chest',
    'back',
    'leg',
    'legs',
    'quads',
    'quadriceps',
    'hamstrings',
    'glutes',
    'calves',
    'calf',
    'biceps',
    'bicep',
    'triceps',
    'tricep',
    'forearms',
    'shoulders',
    'shoulder',
    'lats',
    'traps',
    'abs',
    'abdominals',
    'obliques',
    'abductors',
    'adductors',
    'neck',
    'lower back',
    'middle back',
    'push',
    'pull',
    'upper',
    'lower',
    'cardio',
    'hiit',
    'bench',
    'bnech',
    'sqaut',
    'pulldwn',
    'deadlift',
    'curl',
    'pushup',
    'pullup',
  ]

  for (const query of queries) {
    test(`"${query}" returns relevant results with GIF exercises first`, () => {
      const result = searchExercises(EXERCISES, query)
      expect(result.items.length).toBeGreaterThan(0)
      assertGifFirst(result.items, query)
    })
  }

  test('sortByPopularity puts GIF exercises ahead of non-GIF exercises', () => {
    const sample: Exercise[] = [
      {
        id: 'non-gif-bench',
        name: 'Bench Press',
        category: 'strength',
        primaryMuscles: ['chest'],
        secondaryMuscles: ['triceps'],
        equipment: 'barbell',
        level: 'intermediate',
        force: 'push',
        mechanic: 'compound',
        instructions: [],
        images: [],
      },
      {
        id: 'gif-pushup',
        name: 'Push-Up',
        category: 'strength',
        primaryMuscles: ['chest'],
        secondaryMuscles: ['triceps'],
        equipment: 'body only',
        level: 'beginner',
        force: 'push',
        mechanic: 'compound',
        instructions: [],
        images: [],
        gifUrl: 'https://example.test/pushup.gif',
      },
      {
        id: 'non-gif-fly',
        name: 'Cable Fly',
        category: 'strength',
        primaryMuscles: ['chest'],
        secondaryMuscles: [],
        equipment: 'cable',
        level: 'beginner',
        force: 'push',
        mechanic: 'isolation',
        instructions: [],
        images: [],
      },
    ]

    const sorted = sortByPopularity(sample)
    expect(sorted[0]?.id).toBe('gif-pushup')
    assertGifFirst(sorted, 'sortByPopularity')
  })

  test('every anatomy body-map muscle filter (including obliques and abdominals) returns exercises', () => {
    for (const muscle of Object.keys(MUSCLE_ID_MAP)) {
      const matched = filterByMuscle(EXERCISES, muscle)
      expect(matched.length).toBeGreaterThan(0)
    }
    for (const group of ['legs', 'back', 'arms', 'abs']) {
      expect(filterByMuscle(EXERCISES, group).length).toBeGreaterThan(20)
    }
    const obliques = filterByMuscle(sortByPopularity(EXERCISES), 'obliques')
    expect(obliques.length).toBeGreaterThan(20)
    expect(
      /oblique|twist|side|windmill|woodchop|bicycle|russian/i.test(
        obliques[0]!.name,
      ),
    ).toBe(true)
  })

  test('Indian gym search aliases rank expected #1 movements and Quick Practice Splits map to valid catalog IDs', () => {
    const cases: [string, string[]][] = [
      ['lat pull down', ['Wide-Grip_Lat_Pulldown']],
      ['rowing', ['Seated_Cable_Rows']],
      ['pull ups', ['Pullups']],
      ['hyperextention', ['Hyperextensions_Back_Extensions']],
      ['bend over back', ['Bent_Over_Barbell_Row']],
      ['tricep push down', ['Triceps_Pushdown', 'Triceps_Pushdown_-_Rope_Attachment']],
      [
        'overhead extention',
        ['Cable_Rope_Overhead_Triceps_Extension', 'Standing_Dumbbell_Triceps_Extension'],
      ],
      ['butterfly', ['Butterfly']],
      ['flat bench', ['Barbell_Bench_Press_-_Medium_Grip']],
      ['upper chest', ['Incline_Dumbbell_Press']],
      ['side raises', ['Side_Lateral_Raise']],
      ['front thigh', ['Leg_Extensions']],
      ['hamstring curl', ['Lying_Leg_Curls']],
      ['scott curl', ['Preacher_Curl']],
    ]
    for (const [q, allowedTop] of cases) {
      const res = searchExercises(EXERCISES, q)
      expect(res.items.length).toBeGreaterThan(0)
      expect(allowedTop).toContain(res.items[0]!.id)
    }

    const byId = new Set(EXERCISES.map((e) => e.id))
    for (const split of QUICK_PRACTICE_SPLITS) {
      expect(split.exerciseIds.length).toBeGreaterThanOrEqual(5)
      for (const id of split.exerciseIds) {
        expect(byId.has(id)).toBe(true)
      }
    }
  })

  test('exact multi-word exercise titles are not outranked by aliases or unrelated GIF matches', () => {
    const exactCases: [string, string][] = [
      ['Incline Dumbbell Curl', 'Incline_Dumbbell_Curl'],
      ['Cable Crossover', 'Cable_Crossover'],
      ['Decline Barbell Bench Press', 'Decline_Barbell_Bench_Press'],
      ['Chin-Up', 'Chin-Up'],
      ['Donkey Calf Raises', 'Donkey_Calf_Raises'],
      ['Cross Body Hammer Curl', 'Cross_Body_Hammer_Curl'],
      ['Barbell Squat', 'Barbell_Squat'],
      ['Bench Dips', 'Bench_Dips'],
    ]
    for (const [query, expectedId] of exactCases) {
      const res = searchExercises(EXERCISES, query)
      expect(res.items[0]?.id).toBe(expectedId)
    }
  })
})
