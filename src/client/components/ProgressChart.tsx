import { useEffect, useMemo, useState } from 'react'
import { Loader2, TrendingUp } from 'lucide-react'
import type { ExerciseHistory, HistoryPoint } from '../../shared/types'
import { api } from '../core'

type Metric = 'estimated1rm' | 'maxWeightKg' | 'totalVolumeKg'

const METRICS: { id: Metric; label: string; unit: string }[] = [
  { id: 'estimated1rm', label: 'Est. 1RM', unit: 'kg' },
  { id: 'maxWeightKg', label: 'Max weight', unit: 'kg' },
  { id: 'totalVolumeKg', label: 'Session volume', unit: 'kg' },
]

const RANGES = [
  { id: '1M', days: 31 },
  { id: '3M', days: 92 },
  { id: '6M', days: 183 },
  { id: '1Y', days: 366 },
  { id: 'ALL', days: 0 },
]

const shortDate = (date: string) => {
  const [, month, day] = date.split('-')
  return `${day}/${month}`
}

const number = (value: number) =>
  Math.round(value).toLocaleString('en-IN')

function TrendChart({
  points,
  metric,
  unit,
}: {
  points: HistoryPoint[]
  metric: Metric
  unit: string
}) {
  const width = 640
  const height = 220
  const pad = { top: 16, right: 16, bottom: 28, left: 44 }
  const values = points.map((point) => point[metric])
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || Math.max(1, max * 0.1)
  const low = Math.max(0, min - span * 0.15)
  const high = max + span * 0.15
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const x = (index: number) =>
    pad.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW)
  const y = (value: number) =>
    pad.top + innerH - ((value - low) / (high - low || 1)) * innerH

  const line = points.map((point, index) => `${x(index)},${y(point[metric])}`).join(' ')
  const area = `${pad.left},${pad.top + innerH} ${line} ${x(points.length - 1)},${pad.top + innerH}`
  const ticks = [high, (high + low) / 2, low]

  return (
    <svg
      className="trend-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${METRICS.find((item) => item.id === metric)?.label} trend over ${points.length} sessions`}
    >
      {ticks.map((tick, index) => (
        <g key={index}>
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={y(tick)}
            y2={y(tick)}
            className="trend-grid"
          />
          <text x={pad.left - 8} y={y(tick) + 4} className="trend-axis" textAnchor="end">
            {Math.round(tick)}
          </text>
        </g>
      ))}
      {points.length > 1 && <polygon points={area} className="trend-area" />}
      <polyline points={line} className="trend-line" fill="none" />
      {points.map((point, index) => (
        <circle
          key={`${point.date}-${index}`}
          cx={x(index)}
          cy={y(point[metric])}
          r={points.length > 40 ? 2 : 3.4}
          className="trend-dot"
        >
          <title>{`${point.date} · ${number(point[metric])} ${unit}`}</title>
        </circle>
      ))}
      <text x={pad.left} y={height - 8} className="trend-axis">
        {shortDate(points[0]!.date)}
      </text>
      <text x={width - pad.right} y={height - 8} className="trend-axis" textAnchor="end">
        {shortDate(points[points.length - 1]!.date)}
      </text>
    </svg>
  )
}

export function ProgressPanel({
  exerciseId,
  name,
  compact = false,
}: {
  exerciseId: string
  name: string
  compact?: boolean
}) {
  const [history, setHistory] = useState<ExerciseHistory | null>(null)
  const [error, setError] = useState('')
  const [metric, setMetric] = useState<Metric>('estimated1rm')
  const [range, setRange] = useState('3M')

  useEffect(() => {
    let live = true
    setHistory(null)
    setError('')
    api<ExerciseHistory>(
      `/api/logs/exercises/${encodeURIComponent(exerciseId)}/history`,
    )
      .then((data) => live && setHistory(data))
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : 'Could not load history.')
      })
    return () => {
      live = false
    }
  }, [exerciseId])

  const points = useMemo(() => {
    if (!history) return []
    const days = RANGES.find((item) => item.id === range)?.days ?? 0
    if (!days) return history.series
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
    const filtered = history.series.filter((point) => point.date >= cutoff)
    return filtered.length ? filtered : history.series.slice(-1)
  }, [history, range])

  const unit = METRICS.find((item) => item.id === metric)?.unit ?? 'kg'

  if (error) return <p className="error">{error}</p>
  if (!history)
    return (
      <p className="muted small chart-loading">
        <Loader2 size={14} strokeWidth={1.5} aria-hidden="true" />
        Loading history…
      </p>
    )

  return (
    <div className={compact ? 'progress-panel compact' : 'progress-panel'}>
      <div className="section-head tight">
        <h3>
          <TrendingUp size={15} strokeWidth={1.5} aria-hidden="true" /> {name}
        </h3>
        <span className="muted small mono">
          {history.records.sessions} {history.records.sessions === 1 ? 'session' : 'sessions'}
        </span>
      </div>

      <dl className="pr-cards">
        <div>
          <dt>Best weight</dt>
          <dd>{history.records.maxWeightKg ? `${history.records.maxWeightKg} kg` : '—'}</dd>
        </div>
        <div>
          <dt>Best est. 1RM</dt>
          <dd>{history.records.maxEstimated1rm ? `${history.records.maxEstimated1rm} kg` : '—'}</dd>
        </div>
        <div>
          <dt>Best volume</dt>
          <dd>
            {history.records.maxSessionVolumeKg
              ? `${number(history.records.maxSessionVolumeKg)} kg`
              : '—'}
          </dd>
        </div>
      </dl>

      <div className="chart-controls">
        <div className="chip-row">
          {METRICS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={metric === item.id ? 'chip-btn on' : 'chip-btn'}
              onClick={() => setMetric(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="chip-row">
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={range === item.id ? 'chip-btn on' : 'chip-btn'}
              onClick={() => setRange(item.id)}
            >
              {item.id}
            </button>
          ))}
        </div>
      </div>

      {points.length ? (
        <TrendChart points={points} metric={metric} unit={unit} />
      ) : (
        <p className="empty small">
          Log a working set of this movement and the trend appears here.
        </p>
      )}

      {points.length > 0 && (
        <div className="table-wrap">
          <table className="set-table history-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Top weight</th>
                <th>Est. 1RM</th>
                <th>Volume</th>
                <th>Best reps</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.date}>
                  <td className="mono">{point.date}</td>
                  <td className="mono">{point.maxWeightKg} kg</td>
                  <td className="mono">{point.estimated1rm} kg</td>
                  <td className="mono">{number(point.totalVolumeKg)} kg</td>
                  <td className="mono">{point.bestSetReps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
