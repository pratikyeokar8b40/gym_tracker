import { useEffect, useState } from 'react'
import type { PublicSummary } from '../../shared/types'
import { api } from '../core'

export function LeaderboardPage() {
  const [summary, setSummary] = useState<PublicSummary | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api<PublicSummary>('/api/public/summary')
      .then((data) => live && setSummary(data))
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
        <span className="eyebrow">Last 30 days</span>
        <h1>Member leaderboard</h1>
        <p className="lede">
          Ten points per visit and per protein day, five per logged session. A
          protein day means logging meals and reaching 90% of your daily protein
          target. Only nicknames and scores are public.
        </p>
      </header>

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
                  <td className="rank">{row.rank}</td>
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
