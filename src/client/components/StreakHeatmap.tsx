import { Flame } from 'lucide-react'
import type { StreakDay, WorkoutStreak } from '../../shared/types'

/** 0 = rest, 4 = a very big day. Buckets keep the grid readable on a phone. */
const level = (sets: number) => {
  if (sets <= 0) return 0
  if (sets < 6) return 1
  if (sets < 13) return 2
  if (sets < 21) return 3
  return 4
}

const shortDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
  })

/** Monday-first columns of seven days, like a training diary page. */
function weeks(days: StreakDay[]): (StreakDay | null)[][] {
  const first = days[0]
  if (!first) return []
  const lead = (new Date(`${first.date}T00:00:00`).getDay() + 6) % 7
  const cells: (StreakDay | null)[] = [
    ...Array<null>(lead).fill(null),
    ...days,
  ]
  const result: (StreakDay | null)[][] = []
  for (let index = 0; index < cells.length; index += 7)
    result.push(cells.slice(index, index + 7))
  return result
}

export function StreakHeatmap({ data }: { data: WorkoutStreak | null }) {
  if (!data) return null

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
      <div
        className="heatmap"
        role="img"
        aria-label={`${data.current} day streak; training days over the last ${data.days.length} days`}
      >
        {weeks(data.days).map((week, index) => (
          <div className="heat-col" key={index}>
            {week.map((day, slot) =>
              day ? (
                <span
                  key={day.date}
                  className={`heat-cell l${level(day.sets)}`}
                  title={`${shortDate(day.date)} · ${
                    day.sets ? `${day.sets} working ${day.sets === 1 ? 'set' : 'sets'}` : 'rest day'
                  }`}
                />
              ) : (
                <span className="heat-cell blank" key={`blank-${slot}`} />
              ),
            )}
          </div>
        ))}
      </div>
      <div className="heat-legend">
        <span>{data.days.length} days</span>
        <span className="heat-scale">
          less
          <i className="heat-cell l0" />
          <i className="heat-cell l1" />
          <i className="heat-cell l2" />
          <i className="heat-cell l3" />
          <i className="heat-cell l4" />
          more
        </span>
      </div>
    </section>
  )
}
