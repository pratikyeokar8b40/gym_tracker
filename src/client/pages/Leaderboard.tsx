import { useEffect, useState } from 'react'
import { Trophy } from 'lucide-react'
import type { PublicSummary } from '../../shared/types'
import { api, readCached, writeCached } from '../core'

export function LeaderboardPage() {
  const [summary, setSummary] = useState<PublicSummary | null>(() =>
    readCached<PublicSummary>('public-summary-v1'),
  )
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api<PublicSummary>('/api/public/summary')
      .then((data) => {
        if (!live) return
        setSummary(data)
        writeCached('public-summary-v1', data)
      })
      .catch((e: unknown) =>
        live && setError(e instanceof Error ? e.message : 'Failed to load.'),
      )
    return () => {
      live = false
    }
  }, [])

  return (
    <main className="wrap section">
      <header className="page-head">
        <span className="eyebrow">30-day standings · Public</span>
        <h1>Ranking</h1>
        <p className="lede">
          Ten points per visit and per protein day, five per logged session. A
          protein day means meals logged and 90% of the daily protein target.
          Only nickname and score are public.
        </p>
      </header>

      <ul className="scoring">
        <li>
          <strong>10</strong> per visit
        </li>
        <li>
          <strong>10</strong> per protein day
        </li>
        <li>
          <strong>5</strong> per session logged
        </li>
      </ul>

      {error && <p className="error">{error}</p>}
      {!summary && !error && <p className="muted">Loading the board…</p>}

      {summary && (
        <div className="table-wrap">
          <table className="table board-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Member</th>
                <th>Visits</th>
                <th>Logs</th>
                <th>Protein days</th>
                <th className="right">Points</th>
              </tr>
            </thead>
            <tbody>
              {summary.leaderboard.map((row) => (
                <tr key={row.nickname} className={row.rank <= 3 ? 'top' : ''}>
                  <td className={row.rank === 1 ? 'rank first' : 'rank'}>
                    {row.rank === 1 && (
                      <Trophy size={13} strokeWidth={1.5} aria-hidden="true" />
                    )}
                    {row.rank}
                  </td>
                  <td>
                    {row.nickname}
                    {row.inside && <span className="live-dot" title="Inside now" />}
                  </td>
                  <td>{row.visits}</td>
                  <td>{row.logs}</td>
                  <td>{row.proteinDays}</td>
                  <td className="right points">{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!summary.leaderboard.length && (
            <p className="empty">
              No sessions yet this month. The board fills as members check in.
            </p>
          )}
        </div>
      )}
    </main>
  )
}
