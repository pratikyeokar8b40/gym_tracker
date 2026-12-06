import { useEffect, useState } from 'react'
import type { Exercise } from '../shared/types'
import { loadExercises } from './pages/Library'

const catalog = new Map<string, Exercise>()
let loaded = false

/**
 * The 876-movement catalog as an id -> exercise map. Shared by the logger,
 * the exercise picker and the progress chart so the JSON is fetched once.
 */
export function useCatalog(): Map<string, Exercise> | null {
  const [ready, setReady] = useState(loaded)
  useEffect(() => {
    if (loaded) {
      setReady(true)
      return
    }
    let live = true
    loadExercises()
      .then((all) => {
        for (const exercise of all) catalog.set(exercise.id, exercise)
        loaded = true
        if (live) setReady(true)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return ready ? catalog : null
}
