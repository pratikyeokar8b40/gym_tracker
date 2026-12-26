import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  DoorClosed,
  LogIn,
  Pause,
  Play,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import type { AdminMember, Role } from '../../shared/types'
import { api, elapsed, send, useApp } from '../core'
import { AdminDiet } from './AdminDiet'
import { AdminFoodReview } from './AdminFoodReview'
import { AdminFoodRequests } from './AdminFoodRequests'
import { AdminSuggestions } from './AdminSuggestions'
import { AdminPushBroadcast } from './AdminPushBroadcast'
import { AdminAlerts } from './AdminAlerts'
import { AdminAtRisk } from './AdminAtRisk'
import { AdminSponsors } from './AdminSponsors'
import { AdminQrStickers } from './AdminQrStickers'

type Inside = {
  visitId: string
  since: number
  name: string
  nickname: string
  plan: string
}

const PLANS = ['monthly', 'quarterly', 'annual', 'day pass', 'staff']

export function AdminPage() {
  const { me } = useApp()
  const [members, setMembers] = useState<AdminMember[]>([])
  const [inside, setInside] = useState<Inside[]>([])
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'staff'>('all')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<AdminMember | null>(null)
  const [form, setForm] = useState({
    name: '',
    nickname: '',
    phone: '',
    email: '',
    plan: 'monthly',
  })

  const isAdmin = me?.role === 'admin'

  const load = useCallback(async () => {
    if (!isAdmin) return
    try {
      const [list, live] = await Promise.all([
        api<{ members: AdminMember[] }>('/api/admin/members'),
        api<{ inside: Inside[] }>('/api/admin/live'),
      ])
      setMembers(list.members)
      setInside(live.inside)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the member desk.')
    }
  }, [isAdmin])

  useEffect(() => {
    if (!isAdmin) return
    void load()
    const timer = window.setInterval(() => void load(), 15000)
    return () => window.clearInterval(timer)
  }, [isAdmin, load])

  async function act(run: () => Promise<unknown>, message?: string) {
    setBusy(true)
    setError('')
    setFlash('')
    try {
      await run()
      await load()
      if (message) setFlash(message)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That action failed.')
    } finally {
      setBusy(false)
    }
  }

  async function addWithRole(role: Role) {
    const label = form.name.trim()
    if (!label) return setError('Enter the member name.')
    await act(async () => {
      await send('/api/admin/members', 'POST', { ...form, role })
      setForm({ name: '', nickname: '', phone: '', email: '', plan: 'monthly' })
    }, `Added ${label} as ${role === 'admin' ? 'Admin' : 'Member'}.`)
  }

  function add(event: FormEvent) {
    event.preventDefault()
    void addWithRole('member')
  }

  if (me?.role !== 'admin')
    return (
      <main className="wrap section">
        <p className="notice">This area is for gym staff only.</p>
      </main>
    )

  const needle = query.trim().toLowerCase()
  const shown = members.filter((member) => {
    if (statusFilter === 'active' && !member.active) return false
    if (statusFilter === 'pending' && member.active) return false
    if (statusFilter === 'staff' && member.role !== 'admin') return false
    return (
      !needle ||
      member.name.toLowerCase().includes(needle) ||
      member.nickname.toLowerCase().includes(needle) ||
      member.phone.includes(needle) ||
      member.email.includes(needle)
    )
  })

  return (
    <main className="wrap section">
      <header className="page-head split">
        <div>
          <span className="eyebrow">Staff · front desk</span>
          <h1>Member directory</h1>
          <p className="lede">
            {members.length} members, {inside.length} on the floor right now.
            Contact details never leave this page.
          </p>
        </div>
        <input
          className="input"
          type="search"
          placeholder="Search name, phone or email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search members"
        />
      </header>

      {flash && <p className="notice">{flash}</p>}
      {error && <p className="error">{error}</p>}

      <section className="panel">
        <div className="section-head tight">
          <h2>On the floor</h2>
          <button className="btn ghost small" onClick={() => void load()} disabled={busy}>
            <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
            Refresh
          </button>
        </div>
        {inside.length ? (
          <ul className="inside-list">
            {inside.map((person) => (
              <li key={person.visitId}>
                <div>
                  <strong>{person.name}</strong>
                  <span className="muted small">
                    {person.nickname} · {person.plan} · in for {elapsed(person.since)}
                  </span>
                </div>
                <button
                  className="btn ghost small"
                  disabled={busy}
                  onClick={() =>
                    void act(() =>
                      send(`/api/admin/visits/${person.visitId}/checkout`, 'POST'),
                    )
                  }
                >
                  <DoorClosed size={14} strokeWidth={1.5} aria-hidden="true" />
                  Check out
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Nobody is checked in.</p>
        )}
      </section>

      <section className="panel">
        <div className="section-head tight">
          <h2>Add a member</h2>
        </div>
        <form className="form inline" onSubmit={add}>
          <label className="field">
            <span>Full name</span>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </label>
          <label className="field">
            <span>Nickname (public)</span>
            <input
              className="input"
              value={form.nickname}
              maxLength={24}
              onChange={(event) => setForm({ ...form, nickname: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Phone</span>
            <input
              className="input"
              value={form.phone}
              maxLength={20}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Email</span>
            <input
              className="input"
              type="email"
              value={form.email}
              maxLength={120}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Plan</span>
            <select
              className="input"
              value={form.plan}
              onChange={(event) => setForm({ ...form, plan: event.target.value })}
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
              <option value="day pass">Day pass</option>
              <option value="staff">Staff</option>
            </select>
          </label>
          <div className="admin-add-actions">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void addWithRole('member')}
            >
              <UserPlus size={16} strokeWidth={1.5} aria-hidden="true" />
              Add as Member
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => void addWithRole('admin')}
            >
              <Shield size={16} strokeWidth={1.5} aria-hidden="true" />
              Add as Admin
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="admin-toolbar">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <h2>Directory</h2>
            <span className="muted small">{shown.length} shown</span>
          </div>
          <div className="admin-filter-pills" role="group" aria-label="Filter members by status">
            {([
              ['all', 'All'],
              ['active', 'Active'],
              ['pending', 'Pending'],
              ['staff', 'Staff'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={statusFilter === key ? 'chip-btn on' : 'chip-btn'}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap flat">
          <table className="table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Plan</th>
                <th>Role</th>
                <th>Contact</th>
                <th className="right">Points</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((member) => {
                const activeVisit = inside.find((v) => v.nickname === member.nickname)
                const planOptions = PLANS.includes(member.plan)
                  ? PLANS
                  : [member.plan, ...PLANS]
                return (
                  <tr key={member.id}>
                    <td>
                      <strong>{member.name}</strong>
                      <span className="muted small block">
                        {member.nickname}
                        {!member.claimed && ' · not signed in yet'}
                      </span>
                    </td>
                    <td>
                      <select
                        className="select table-select"
                        value={member.plan}
                        disabled={busy}
                        aria-label={`Plan for ${member.name}`}
                        onChange={(event) =>
                          void act(
                            () =>
                              send(`/api/admin/members/${member.id}`, 'PATCH', {
                                plan: event.target.value,
                              }),
                            'Plan updated.',
                          )
                        }
                      >
                        {planOptions.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="select table-select"
                        value={member.role}
                        disabled={busy || member.id === me.id}
                        aria-label={`Role for ${member.name}`}
                        onChange={(event) =>
                          void act(
                            () =>
                              send(`/api/admin/members/${member.id}`, 'PATCH', {
                                role: event.target.value as Role,
                              }),
                            'Role updated.',
                          )
                        }
                      >
                        <option value="member">member</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td>
                      <span className="small">{member.phone || '—'}</span>
                      <span className="muted small block">{member.email || '—'}</span>
                    </td>
                    <td className="right points">{member.points}</td>
                    <td>
                      {member.inside ? (
                        <span className="tag active-glow">inside</span>
                      ) : member.active ? (
                        <span className="tag active-glow">active</span>
                      ) : (
                        <span className="tag off">pending</span>
                      )}
                    </td>
                    <td className="actions">
                      {!member.inside ? (
                        <button
                          className="btn ghost small icon"
                          disabled={busy}
                          onClick={() =>
                            void act(() =>
                              send(`/api/admin/members/${member.id}/checkin`, 'POST'),
                            )
                          }
                          title="Check in"
                          aria-label={`Check in ${member.name}`}
                        >
                          <LogIn size={15} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      ) : activeVisit ? (
                        <button
                          className="btn ghost small icon"
                          disabled={busy}
                          onClick={() =>
                            void act(() =>
                              send(`/api/admin/visits/${activeVisit.visitId}/checkout`, 'POST'),
                            )
                          }
                          title="Check out"
                          aria-label={`Check out ${member.name}`}
                        >
                          <DoorClosed size={15} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      ) : null}
                      <button
                        className="btn ghost small icon"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () =>
                              send(`/api/admin/members/${member.id}`, 'PATCH', {
                                active: !member.active,
                              }),
                            member.active ? 'Membership paused.' : 'Membership active.',
                          )
                        }
                        title={member.active ? 'Pause membership' : 'Activate membership'}
                        aria-label={
                          member.active
                            ? `Pause ${member.name}`
                            : `Activate ${member.name}`
                        }
                      >
                        {member.active ? (
                          <Pause size={15} strokeWidth={1.5} aria-hidden="true" />
                        ) : (
                          <Play size={15} strokeWidth={1.5} aria-hidden="true" />
                        )}
                      </button>
                      <button
                        className="btn ghost small icon danger"
                        disabled={busy || member.id === me.id}
                        onClick={() => setDeleteMemberTarget(member)}
                        title="Delete member"
                        aria-label={`Delete ${member.name}`}
                      >
                        <Trash2 size={15} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!shown.length && <p className="empty">No members match that search.</p>}
        </div>
      </section>

      <AdminAtRisk />
      <AdminSponsors />
      <AdminQrStickers />
      <AdminAlerts />
      <AdminSuggestions />
      <AdminPushBroadcast />
      <AdminDiet />
      <AdminFoodRequests />
      <AdminFoodReview />

      {deleteMemberTarget && (
        <div
          className="picker-scrim confirm-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete member"
          onClick={() => {
            if (!busy) setDeleteMemberTarget(null)
          }}
        >
          <div className="picker confirm-sheet" onClick={(e) => e.stopPropagation()}>
            <header className="picker-head">
              <div>
                <span className="eyebrow">Members</span>
                <h2>Delete member</h2>
              </div>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                onClick={() => setDeleteMemberTarget(null)}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                Close
              </button>
            </header>
            <p className="muted">
              Delete <strong>{deleteMemberTarget.name}</strong> and all of their gym history?
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => setDeleteMemberTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn confirm-danger-btn"
                disabled={busy}
                onClick={() => {
                  const target = deleteMemberTarget
                  setDeleteMemberTarget(null)
                  void act(
                    () => send(`/api/admin/members/${target.id}`, 'DELETE'),
                    'Member deleted.',
                  )
                }}
              >
                <Trash2 size={15} strokeWidth={1.7} aria-hidden="true" />
                Delete member
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
