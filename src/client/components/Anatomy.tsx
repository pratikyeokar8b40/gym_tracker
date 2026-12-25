import { memo, useState } from 'react'
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import type { Exercise } from '../../shared/types'
import {
  BACK_PARTS,
  BACK_VIEWBOX,
  FRONT_PARTS,
  FRONT_VIEWBOX,
  type AnatomyPart,
} from './anatomyPaths'
import {
  ROLE_LABEL,
  anatomyLabel,
  muscleForPath,
  muscleRoles,
  roleByPath,
  type MuscleRole,
} from '../../utils/muscleMapper'

export type AnatomyVariant = 'card' | 'detail' | 'filter'

type View = 'front' | 'back'
type Hover = { id: string; side: View; x: number; y: number }

const titleCase = (value: string) =>
  value.replace(/(^|\s)\S/g, (match) => match.toUpperCase())

const VIEWS: Record<
  View,
  { viewBox: string; parts: AnatomyPart[]; label: string }
> = {
  front: { viewBox: FRONT_VIEWBOX, parts: FRONT_PARTS, label: 'Front' },
  back: { viewBox: BACK_VIEWBOX, parts: BACK_PARTS, label: 'Back' },
}

/**
 * The body outline. Each contour is its own path: the source data uses
 * relative moves, so concatenating paths would make them drift off the body.
 */
const Outline = memo(function Outline({ parts }: { parts: AnatomyPart[] }) {
  return (
    <g className="anat-base" aria-hidden="true">
      {parts.map((part) => (
        <path key={part.id} d={part.path} />
      ))}
    </g>
  )
})

/**
 * Realistic front and back anatomy. Training roles come from the exercise;
 * hovering or tapping a muscle names it, and the filter variant turns a click
 * into a database muscle name.
 */
export const Anatomy = memo(function Anatomy({
  exercise,
  variant = 'detail',
  selected = [],
  onPick,
  showLegend = false,
}: {
  exercise?: Exercise
  variant?: AnatomyVariant
  selected?: string[]
  onPick?: (muscle: string) => void
  showLegend?: boolean
}) {
  const [hover, setHover] = useState<Hover | null>(null)
  const [pinned, setPinned] = useState('')
  const roles = exercise ? roleByPath(muscleRoles(exercise)) : new Map<string, MuscleRole>()
  const picked = new Set(selected)
  const focus = hover?.id ?? pinned
  const filtering = variant === 'filter'
  const detailed = variant === 'detail'

  const shown = (part: AnatomyPart) => {
    if (detailed) return true
    if (filtering) return muscleForPath(part.id) !== null
    return roles.has(part.id)
  }

  const track = (
    event: ReactPointerEvent<SVGPathElement>,
    part: AnatomyPart,
    side: View,
  ) => {
    const box = event.currentTarget.ownerSVGElement?.getBoundingClientRect()
    if (!box) return
    setHover({
      id: part.id,
      side,
      x: Math.min(Math.max(((event.clientX - box.left) / box.width) * 100, 10), 90),
      y: Math.max(12, ((event.clientY - box.top) / box.height) * 100),
    })
  }

  const pick = (
    event: ReactMouseEvent<SVGPathElement>,
    part: AnatomyPart,
    muscle: string | null,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    if (filtering) {
      if (!muscle) return
      onPick?.(muscle)
      setPinned('')
      return
    }
    setPinned((current) => (current === part.id ? '' : part.id))
  }

  const tag = (part: AnatomyPart, role?: MuscleRole) => {
    if (role) return ROLE_LABEL[role]
    const muscle = muscleForPath(part.id)
    if (!muscle) return 'Not targeted'
    return filtering ? `Filter · ${titleCase(muscle)}` : titleCase(muscle)
  }

  const figure = (side: View) => {
    const view = VIEWS[side]
    const tip = hover?.side === side ? view.parts.find((part) => part.id === hover.id) : null
    const tipRole = tip ? roles.get(tip.id) : undefined
    return (
      <figure className="anat-figure" key={side}>
        <svg viewBox={view.viewBox} role="img" aria-label={`${view.label} anatomy`}>
          <Outline parts={view.parts} />
          {view.parts.filter(shown).map((part) => {
            const role = roles.get(part.id)
            const muscle = muscleForPath(part.id)
            const on = focus === part.id
            const isPicked = muscle ? picked.has(muscle) : false
            return (
              <path
                key={part.id}
                d={part.path}
                data-muscle={part.id}
                className={[
                  'anat-part',
                  role ? `anat-${role}` : '',
                  on ? 'anat-on' : '',
                  isPicked ? 'anat-picked' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onPointerEnter={(event) => track(event, part, side)}
                onPointerMove={(event) => track(event, part, side)}
                onPointerLeave={() => setHover(null)}
                onClick={(event) => pick(event, part, muscle)}
              >
                <title>
                  {anatomyLabel(part)} — {tag(part, role)}
                </title>
              </path>
            )
          })}
        </svg>
        {tip && (
          <span
            className="anat-tip"
            style={{ left: `${hover!.x}%`, top: `${hover!.y}%` }}
            aria-live="polite"
          >
            <strong>{anatomyLabel(tip)}</strong>
            <em>{tag(tip, tipRole)}</em>
          </span>
        )}
        <figcaption>{view.label}</figcaption>
      </figure>
    )
  }

  return (
    <div className={`anat tone-${variant}`}>
      <div className="anat-views">
        {figure('front')}
        {figure('back')}
      </div>
      {showLegend && (
        <ul className="anat-legend">
          <li>
            <span className="anat-dot primary" /> Primary
          </li>
          <li>
            <span className="anat-dot secondary" /> Secondary
          </li>
          <li>
            <span className="anat-dot stabilizer" /> Stabilizer
          </li>
        </ul>
      )}
    </div>
  )
})

/** An athletic silhouette drawn from the same contours as the map. */
export function AthleteSilhouette() {
  return (
    <svg className="athlete" viewBox={FRONT_VIEWBOX} aria-hidden="true">
      <Outline parts={FRONT_PARTS} />
    </svg>
  )
}

/** A framed fallback for a photo that never arrived. */
export function AthleteFallback({ label }: { label: string }) {
  return (
    <div className="pose-empty" role="img" aria-label={`${label}, no demo photo`}>
      <AthleteSilhouette />
    </div>
  )
}
