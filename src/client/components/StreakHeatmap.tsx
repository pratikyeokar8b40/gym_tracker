import { Flame, X } from 'lucide-react'
import type { HeatDay, StreakDay, WorkoutStreak } from '../../shared/types'

/** The spec's four intensity steps: rest, light, solid, heavy day. */
const level = (sets: number) => {
  if (sets <= 0) return 0
  if (sets <= 8) return 1
  if (sets <= 16) return 2
  return 3
}

const shortDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
  })

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** The closely-tracked pill in the MY LOG top bar. */
export function StreakPill({
  data,
  onOpen,
}: {
  data: WorkoutStreak | null
  onOpen: () => void
}) {
  if (!data) return null
  return (
    <button
      type="button"
      className="streak-pill-btn"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${data.current} day streak, ${data.weekProgress.completedCount} of ${data.weekProgress.weeklyTarget} this week. Open consistency details.`}
    >
      <Flame size={14} strokeWidth={2} aria-hidden="true" />
      <span className="mono">{data.current}D STREAK</span>
      <span className="streak-sep" aria-hidden="true">
        ·
      </span>
      <span className="mono muted">
        {data.weekProgress.completedCount}/{data.weekProgress.weeklyTarget} WK
      </span>
    </button>
  )
}

/** Columns of seven days, Monday first, for the contribution grid. */
function weekColumns(days: HeatDay[]): (HeatDay | null)[][] {
  const first = days[0]
  if (!first) return []
  const lead = (new Date(`${first.date}T00:00:00`).getUTCDay() + 6) % 7
  const cells: (HeatDay | null)[] = [...Array<null>(lead).fill(null), ...days]
  const result: (HeatDay | null)[][] = []
  for (let index = 0; index < cells.length; index += 7)
    result.push(cells.slice(index, index + 7))
  return result
}

export function StreakSheet({
  data,
  onClose,
}: {
  data: WorkoutStreak
  onClose: () => void
}) {
  const columns = weekColumns(data.heatmap)
  const today = data.heatmap[data.heatmap.length - 1]?.date
  const week = data.weekProgress
  const totalSets = data.heatmap.reduce((sum, day) => sum + day.setsCount, 0)
  const totalVolume = data.heatmap.reduce((sum, day) => sum + day.volumeKg, 0)

  return (
    <div className="picker-scrim" role="dialog" aria-modal="true" aria-label="Consistency">
      <div className="picker chart-sheet streak-sheet">
        <header className="picker-head">
          <div>
            <span className="eyebrow">Consistency</span>
            <h2>Training streak</h2>
          </div>
          <button type="button" className="btn ghost small" onClick={onClose}>
            <X size={14} strokeWidth={1.5} aria-hidden="true" />
            Close
          </button>
        </header>

        <dl className="streak-stats">
          <div>
            <dt>Current streak</dt>
            <dd className="mono">
              <Flame size={16} strokeWidth={2} aria-hidden="true" />
              {data.current}
              <em>{data.current === 1 ? 'day' : 'days'}</em>
            </dd>
          </div>
          <div>
            <dt>Longest streak</dt>
            <dd className="mono">
              {data.longest}
              <em>{data.longest === 1 ? 'day' : 'days'}</em>
            </dd>
          </div>
        </dl>

        <p className="muted small">
          Up to {data.restDaysAllowed} rest days are allowed between sessions, so
          a 5–6 day week never breaks the run. The streak resets after three full
          days off.
        </p>

        <div className="streak-week" role="group" aria-label="This week">
          <div className="streak-week-head">
            <span className="eyebrow">This week</span>
            <span className="muted small mono">
              {week.completedCount}/{week.weeklyTarget} sessions
            </span>
          </div>
          <div className="streak-week-days">
            {week.days.map((done, index) => (
              <span
                key={index}
                className={`week-day${done ? ' on' : ''}`}
                title={`${WEEKDAYS[index]} · ${done ? 'trained' : 'rest'}`}
              >
                <i>{WEEKDAYS[index]}</i>
                <b aria-hidden="true">{done ? '✓' : ''}</b>
              </span>
            ))}
          </div>
        </div>

        <div className="streak-grid-head">
          <span className="eyebrow">Last 90 days</span>
          <span className="muted small mono">
            {data.totalDays} sessions · {totalSets} sets ·{' '}
            {Math.round(totalVolume).toLocaleString('en-IN')} kg
          </span>
        </div>

        <div className="streak-grid" role="img" aria-label="Training days over the last 90 days">
          {WEEKDAYS.map((label, weekday) => (
            <div className="streak-grid-row" key={`${label}-${weekday}`}>
              <span className="streak-grid-label">{weekday % 2 === 0 ? label : ''}</span>
              {columns.map((column, index) => {
                const day = column[weekday]
                if (!day) return <span className="heat-cell blank" key={index} />
                return (
                  <span
                    key={day.date}
                    className={`heat-cell l${level(day.setsCount)}${
                      day.date === today ? ' today' : ''
                    }`}
                    title={`${shortDate(day.date)} · ${
                      day.setsCount
                        ? `${day.setsCount} sets · ${day.volumeKg.toLocaleString('en-IN')} kg`
                        : 'rest day'
                    }`}
                  />
                )
              })}
            </div>
          ))}
        </div>

        <div className="heat-legend">
          <span>less</span>
          <span className="heat-scale">
            <i className="heat-cell l0" />
            <i className="heat-cell l1" />
            <i className="heat-cell l2" />
            <i className="heat-cell l3" />
          </span>
          <span>more</span>
        </div>
      </div>
    </div>
  )
}

/** Kept for the movement page, which shows a compact diary-style grid. */
export function StreakHeatmap({ data }: { data: WorkoutStreak | null }) {
  if (!data) return null
  const days: StreakDay[] = data.days
  const columns = weekColumns(
    days.map((day) => ({
      date: day.date,
      setsCount: day.sets,
      volumeKg: 0,
    })),
  )

  return (
    <section className="streak-card" aria-label="Training streak">
      <div className="streak-top">
        <span className="streak-pill">
          <Flame size={16} strokeWidth={1.8} aria-hidden="true" />
          {data.current}
          <em>day streak</em>
        </span>
        <span className="muted small">
          {data.weekSets} sets this week · best {data.longest}{' '}
          {data.longest === 1 ? 'day' : 'days'} · {data.totalDays} trained
        </span>
      </div>
      <div className="heatmap" role="img" aria-label="Training days over the last 90 days">
        {columns.map((week, index) => (
          <div className="heat-col" key={index}>
            {week.map((day, slot) =>
              day ? (
                <span
                  key={day.date}
                  className={`heat-cell l${level(day.setsCount)}`}
                  title={`${shortDate(day.date)} · ${
                    day.setsCount ? `${day.setsCount} sets` : 'rest day'
                  }`}
                />
              ) : (
                <span className="heat-cell blank" key={`blank-${slot}`} />
              ),
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
