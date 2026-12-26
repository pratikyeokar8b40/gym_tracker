import { useCallback, useEffect, useState } from 'react'
import { Printer, RefreshCw } from 'lucide-react'
import { api } from '../core'

type SponsorRow = {
  name: string
  impressions: number
  uniqueViewers: number
  clicks: number
  couponClaims: number
  ctrPct: number
}

export function AdminSponsors() {
  const [rows, setRows] = useState<SponsorRow[]>([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const res = await api<{ sponsors: SponsorRow[] }>('/api/admin/sponsors/report')
      setRows(res.sponsors)
    } catch {
      // Quietly degrade when no sponsor data exists yet.
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className="panel">
      <div className="section-head tight">
        <div>
          <h2>Sponsor ROI (30 days)</h2>
          <span className="muted small">
            Impressions, unique viewers, taps &amp; coupon claims for monthly sponsor reports.
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn ghost small" onClick={() => window.print()}>
            <Printer size={14} strokeWidth={1.5} aria-hidden="true" />
            Print Report
          </button>
          <button className="btn ghost small" onClick={() => void load()} disabled={busy}>
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="empty">No sponsor events tracked in the last 30 days.</p>
      ) : (
        <div className="table-wrap flat">
          <table className="table">
            <thead>
              <tr>
                <th>Sponsor</th>
                <th className="right">Views</th>
                <th className="right">Members</th>
                <th className="right">Taps</th>
                <th className="right">Coupons</th>
                <th className="right">CTR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.name}>
                  <td><strong>{s.name}</strong></td>
                  <td className="right">{s.impressions}</td>
                  <td className="right">{s.uniqueViewers}</td>
                  <td className="right">{s.clicks}</td>
                  <td className="right">{s.couponClaims}</td>
                  <td className="right">{s.ctrPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
