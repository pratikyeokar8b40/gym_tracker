import { useEffect, useState } from 'react'
import { Trophy } from 'lucide-react'
import type { PublicSummary } from '../../shared/types'
import { api, readCached, useApp, writeCached } from '../core'
import { ShareCardButton } from '../components/ShareCardButton'

const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?'

export function LeaderboardPage() {
  const { me } = useApp()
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h1>Ranking</h1>
          {me?.gymRank && me.gymRank <= 10 && (
            <ShareCardButton
              title={`#${me.gymRank} on the Board`}
              stat={`${me.points} PTS`}
              subtitle={`${me.streak}d streak · ${me.visits30} visits`}
              label="Share Rank"
            />
          )}
        </div>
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
        <>
          {summary.leaderboard.length > 0 && (
            <div className="podium-grid" aria-label="Top 3 members">
              {summary.leaderboard.slice(0, 3).map((row) => (
                <article
                  key={row.nickname}
                  className={`podium-card rank-${row.rank}`}
                >
                  <span className="podium-rank">
                    {row.rank === 1 && <Trophy size={12} strokeWidth={1.8} aria-hidden="true" />}
                    #{row.rank}
                  </span>
                  <div className="podium-avatar" aria-hidden="true">
                    {initialsOf(row.nickname)}
                  </div>
                  <strong>
                    {row.nickname}
                    {row.inside && <span className="live-dot" title="Inside now" />}
                  </strong>
                  <div className="podium-pts">{row.points}</div>
                  <span className="muted small">
                    {row.visits} visits · {row.proteinDays} protein
                  </span>
                </article>
              ))}
            </div>
          )}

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
                {(summary.leaderboard.length > 3
                  ? summary.leaderboard.slice(3)
                  : summary.leaderboard
                ).map((row) => {
                  const isMe = Boolean(me?.nickname && row.nickname === me.nickname)
                  return (
                    <tr
                      key={row.nickname}
                      className={[row.rank <= 3 ? 'top' : '', isMe ? 'is-me' : '']
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <td className={row.rank === 1 ? 'rank first' : 'rank'}>
                        {row.rank === 1 && (
                          <Trophy size={13} strokeWidth={1.5} aria-hidden="true" />
                        )}
                        {row.rank}
                      </td>
                      <td>
                        {row.nickname}
                        {isMe && (
                          <span className="muted small" style={{ marginLeft: 6 }}>
                            (you)
                          </span>
                        )}
                        {row.inside && <span className="live-dot" title="Inside now" />}
                      </td>
                      <td>{row.visits}</td>
                      <td>{row.logs}</td>
                      <td>{row.proteinDays}</td>
                      <td className="right points">{row.points}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!summary.leaderboard.length && (
              <p className="empty">
                No sessions yet this month. The board fills as members check in.
              </p>
            )}
          </div>
        </>
      )}
    </main>
  )
}
