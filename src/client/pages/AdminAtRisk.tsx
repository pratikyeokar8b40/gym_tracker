import { useCallback, useEffect, useState } from 'react'
import { IndianRupee, MessageCircle, RefreshCw } from 'lucide-react'
import { GYM } from '../../shared/config'
import { api } from '../core'

type AtRiskMember = {
  id: string
  name: string
  nickname: string
  phone: string
  plan: string
  planExpiresAt: number | null
  lastVisitAt: number | null
  daysSinceVisit: number | null
  daysUntilExpiry: number | null
  reason: 'expiring' | 'inactive' | 'both'
}

function buildWhatsAppUrl(member: AtRiskMember): string | null {
  const digits = member.phone.replace(/\D/g, '').slice(-10)
  if (digits.length < 10) return null
  const status =
    member.reason === 'expiring' || member.reason === 'both'
      ? member.daysUntilExpiry !== null && member.daysUntilExpiry <= 0
        ? 'has expired'
        : `expires in ${member.daysUntilExpiry ?? 3} day${member.daysUntilExpiry === 1 ? '' : 's'}`
      : `misses you on the floor (${member.daysSinceVisit ?? 5}+ days since your last session)`
  const msg = `Hi ${member.name}, your IRONHOUSE ${member.plan} membership ${status}. Renew at the front desk or reply for our UPI payment link to keep your momentum going!`
  return `https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`
}

function buildUpiUrl(member: AtRiskMember): string {
  const note = `IRONHOUSE ${member.plan} renewal - ${member.name}`
  return `upi://pay?pa=${encodeURIComponent(GYM.upiId)}&pn=${encodeURIComponent(GYM.upiName)}&cu=INR&tn=${encodeURIComponent(note)}`
}

export function AdminAtRisk() {
  const [expiring, setExpiring] = useState<AtRiskMember[]>([])
  const [inactive, setInactive] = useState<AtRiskMember[]>([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const data = await api<{ expiring: AtRiskMember[]; inactive: AtRiskMember[] }>(
        '/api/admin/at-risk?days=3',
      )
      setExpiring(data.expiring)
      setInactive(data.inactive)
    } catch {
      // Quietly degrade if table is empty or unavailable.
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const combined = new Map<string, AtRiskMember>()
  for (const m of [...expiring, ...inactive]) combined.set(m.id, m)
  const list = Array.from(combined.values())

  return (
    <section className="panel">
      <div className="section-head tight">
        <div>
          <h2>Expiring &amp; At-Risk</h2>
          <span className="muted small">
            {expiring.length} expiring (≤3d) · {inactive.length} inactive (5d+)
          </span>
        </div>
        <button className="btn ghost small" onClick={() => void load()} disabled={busy}>
          <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
          Refresh
        </button>
      </div>
      {list.length === 0 ? (
        <p className="empty">Everyone is active and up to date.</p>
      ) : (
        <ul className="inside-list">
          {list.map((m) => {
            const wa = buildWhatsAppUrl(m)
            return (
              <li key={m.id}>
                <div>
                  <strong>{m.name}</strong>
                  <span className="muted small block">
                    {m.plan}
                    {m.daysUntilExpiry !== null && ` · expires in ${m.daysUntilExpiry}d`}
                    {m.daysSinceVisit !== null && ` · last visit ${m.daysSinceVisit}d ago`}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <a href={buildUpiUrl(m)} className="btn ghost small">
                    <IndianRupee size={13} strokeWidth={1.6} aria-hidden="true" />
                    UPI Pay
                  </a>
                  {wa ? (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      className="btn ghost small"
                    >
                      <MessageCircle size={14} strokeWidth={1.6} aria-hidden="true" />
                      WhatsApp Renewal
                    </a>
                  ) : (
                    <span className="muted small">No phone</span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
