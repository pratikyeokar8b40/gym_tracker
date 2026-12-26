import { useEffect, useState } from 'react'
import { api } from '../core'

type HourBucket = { hour: number; label: string; count: number; avg: number }
type PopularData = {
  hours: HourBucket[]
  quietest: { hour: number; label: string } | null
  peak: { hour: number; label: string } | null
}

/** Zero-AI-cost 30-day popular times bar chart from D1 visit timestamps. */
export function PopularTimesChart() {
  const [data, setData] = useState<PopularData | null>(null)

  useEffect(() => {
    api<PopularData>('/api/public/popular-times')
      .then(setData)
      .catch(() => undefined)
  }, [])

  if (!data || !data.hours.length) return null
  const max = Math.max(1, ...data.hours.map((h) => h.count))

  return (
    <div className="panel" style={{ marginTop: 12 }}>
      <div className="section-head tight">
        <span className="eyebrow">Popular times (30d avg)</span>
        <span className="muted small">
          {data.quietest && data.peak
            ? `Quietest ${data.quietest.label} · Peaks ${data.peak.label}`
            : 'Building baseline'}
        </span>
      </div>
      <div
        role="img"
        aria-label="Hourly gym floor popularity chart"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${data.hours.length}, 1fr)`,
          alignItems: 'end',
          gap: 3,
          height: 52,
          marginTop: 8,
        }}
      >
        {data.hours.map((h) => {
          const pct = Math.max(8, Math.round((h.count / max) * 100))
          const isPeak = data.peak?.hour === h.hour && h.count > 0
          return (
            <div
              key={h.hour}
              title={`${h.label}: ${h.avg}/day`}
              style={{
                height: `${pct}%`,
                borderRadius: 3,
                background: isPeak ? 'var(--accent, #a3e635)' : 'rgba(255,255,255,0.2)',
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
