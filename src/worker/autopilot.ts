/**
 * Layer 1 — Background Autopilot Agent (Cloudflare Worker Cron Triggers).
 *
 * 1. Auto-Checkout Ghost Sessions (`*\/30 * * * *`): pure D1 SQL (>150 min).
 * 2. Churn & Expiry Watchdog (`30 14 * * *` / 8:00 PM IST): pure D1 SQL + FCM push.
 * 3. Nightly Leaderboard & Protein-Day Tally (`30 18 * * *` / 12:00 AM IST): D1 cache.
 * 4. Sunday Night Weekly AI Brief (`30 15 * * 0` / 9:00 PM IST Sundays): Gemini JSON.
 */
import type { Env } from './auth'
import { POINTS } from '../shared/config'
import { WINDOW_MS, istDay } from './db'
import { callGeminiJson } from './ai'
import { escapeHtml, renderEmailTemplate, sendEmail } from './email'
import { pushToMember } from './notify'

const DAY_MS = 24 * 60 * 60 * 1000
/** 2.5 hours (150 minutes) — auto-checkout threshold for open floor sessions. */
export const AUTO_CHECKOUT_MS = 150 * 60 * 1000
const INACTIVE_DAYS = 5
const NUDGE_COOLDOWN_DAYS = 7
const EXPIRY_WINDOW_DAYS = 3

export type AtRiskMember = {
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

/**
 * 1. Auto-checkout any open visit older than 2.5 hours (150 min).
 * Pure D1 SQL — zero AI cost.
 */
export async function autoCheckoutGhostSessions(
  db: D1Database,
  now = Date.now(),
): Promise<{ checkedOut: number }> {
  const cutoff = now - AUTO_CHECKOUT_MS
  const result = await db
    .prepare(
      `UPDATE visits
       SET checked_out_at = ?, auto_checked_out = 1
       WHERE checked_out_at IS NULL AND checked_in_at <= ?`,
    )
    .bind(now, cutoff)
    .run()
  return { checkedOut: Number(result.meta?.changes ?? 0) }
}

/**
 * Read-only helper returning expiring (<= N days) and inactive (>= 5 days) active members.
 * Shared by /api/admin/at-risk and the admin `query_expiring_members` agent tool.
 */
export async function listAtRiskMembers(
  db: D1Database,
  now = Date.now(),
  expiryDays = EXPIRY_WINDOW_DAYS,
): Promise<{ expiring: AtRiskMember[]; inactive: AtRiskMember[] }> {
  const safeDays = Math.max(1, Math.min(90, Math.round(expiryDays)))
  const expiryCutoff = now + safeDays * DAY_MS
  const inactiveCutoff = now - INACTIVE_DAYS * DAY_MS

  const rows = await db
    .prepare(
      `SELECT m.id, m.name, m.nickname, m.phone, m.plan, m.plan_expires_at,
              (SELECT MAX(v.checked_in_at) FROM visits v WHERE v.member_id = m.id) AS last_visit_at
       FROM members m
       WHERE m.active = 1
       ORDER BY m.name COLLATE NOCASE`,
    )
    .all<{
      id: string
      name: string
      nickname: string
      phone: string
      plan: string
      plan_expires_at: number | null
      last_visit_at: number | null
    }>()

  const expiring: AtRiskMember[] = []
  const inactive: AtRiskMember[] = []

  for (const r of rows.results) {
    const isExpiring =
      typeof r.plan_expires_at === 'number' &&
      r.plan_expires_at >= now - DAY_MS &&
      r.plan_expires_at <= expiryCutoff
    const isInactive =
      r.last_visit_at === null ? false : r.last_visit_at <= inactiveCutoff

    if (!isExpiring && !isInactive) continue

    const daysSinceVisit =
      r.last_visit_at !== null
        ? Math.max(0, Math.floor((now - r.last_visit_at) / DAY_MS))
        : null
    const daysUntilExpiry =
      typeof r.plan_expires_at === 'number'
        ? Math.ceil((r.plan_expires_at - now) / DAY_MS)
        : null

    const item: AtRiskMember = {
      id: r.id,
      name: r.name,
      nickname: r.nickname,
      phone: r.phone,
      plan: r.plan,
      planExpiresAt: r.plan_expires_at ?? null,
      lastVisitAt: r.last_visit_at ?? null,
      daysSinceVisit,
      daysUntilExpiry,
      reason: isExpiring && isInactive ? 'both' : isExpiring ? 'expiring' : 'inactive',
    }
    if (isExpiring) expiring.push(item)
    if (isInactive) inactive.push(item)
  }

  return { expiring, inactive }
}

/**
 * 2. Churn & Expiry Watchdog (8:00 PM IST daily).
 * Nudges inactive active members (5+ days away, not nudged in last 7 days) via push.
 */
export async function runChurnAndExpiryWatchdog(
  db: D1Database,
  env: Env,
  now = Date.now(),
): Promise<{ inactiveFound: number; nudged: number; emailsSent: number; expiringCount: number }> {
  const inactiveCutoff = now - INACTIVE_DAYS * DAY_MS
  const cooldownCutoff = now - NUDGE_COOLDOWN_DAYS * DAY_MS
  const expiryCutoff = now + EXPIRY_WINDOW_DAYS * DAY_MS
  const appUrl = env.APP_ORIGIN?.trim() || 'https://web-app.pratikyeokar8b40.workers.dev'

  const inactiveRows = await db
    .prepare(
      `SELECT m.id, m.name, m.email, m.email_opt_out, m.last_email_nudge_at
       FROM members m
       WHERE m.active = 1
         AND (m.last_churn_nudge_at IS NULL OR m.last_churn_nudge_at < ?)
         AND EXISTS (SELECT 1 FROM visits v WHERE v.member_id = m.id)
         AND NOT EXISTS (
           SELECT 1 FROM visits v WHERE v.member_id = m.id AND v.checked_in_at >= ?
         )`,
    )
    .bind(cooldownCutoff, inactiveCutoff)
    .all<{
      id: string
      name: string
      email: string
      email_opt_out: number
      last_email_nudge_at: number | null
    }>()

  let nudged = 0
  let emailsSent = 0
  for (const row of inactiveRows.results) {
    const firstName = row.name.split(/\s+/)[0] || 'there'
    await pushToMember(db, env, row.id, {
      title: 'Miss seeing you on the floor',
      body: "Haven't seen you on the floor this week—your next session is ready.",
      url: '/me',
    }).catch(() => undefined)
    await db
      .prepare('UPDATE members SET last_churn_nudge_at = ? WHERE id = ?')
      .bind(now, row.id)
      .run()
    nudged += 1

    const emailEligible =
      row.email_opt_out !== 1 &&
      (row.last_email_nudge_at === null || row.last_email_nudge_at < cooldownCutoff)
    if (emailEligible && row.email) {
      const sent = await sendEmail(env, {
        to: row.email,
        optOut: row.email_opt_out,
        subject: `Miss seeing you at IRONHOUSE, ${firstName}`,
        text: `Hi ${firstName}, haven't seen you on the floor this week—your next session is ready at ${appUrl}/me`,
        html: renderEmailTemplate({
          title: 'Your next session is ready',
          bodyHtml: `<p>Hi ${escapeHtml(firstName)},</p><p>Haven&apos;t seen you on the floor this week. Even a quick 30-minute session keeps your IRONHOUSE streak alive.</p>`,
          ctaLabel: 'Open Workout Plan',
          ctaUrl: `${appUrl}/me`,
        }),
      })
      if (sent.ok) {
        emailsSent += 1
        await db
          .prepare('UPDATE members SET last_email_nudge_at = ? WHERE id = ?')
          .bind(now, row.id)
          .run()
      }
    }
  }

  const expiringRows = await db
    .prepare(
      `SELECT id, name, plan, email, email_opt_out, last_email_nudge_at, plan_expires_at
       FROM members
       WHERE active = 1
         AND plan_expires_at IS NOT NULL
         AND plan_expires_at >= ?
         AND plan_expires_at <= ?`,
    )
    .bind(now, expiryCutoff)
    .all<{
      id: string
      name: string
      plan: string
      email: string
      email_opt_out: number
      last_email_nudge_at: number | null
      plan_expires_at: number
    }>()

  for (const row of expiringRows.results) {
    const emailEligible =
      row.email_opt_out !== 1 &&
      (row.last_email_nudge_at === null || row.last_email_nudge_at < cooldownCutoff)
    if (!emailEligible || !row.email) continue
    const firstName = row.name.split(/\s+/)[0] || 'there'
    const daysLeft = Math.max(0, Math.ceil((row.plan_expires_at - now) / DAY_MS))
    const sent = await sendEmail(env, {
      to: row.email,
      optOut: row.email_opt_out,
      subject: `Your IRONHOUSE ${row.plan} plan expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
      text: `Hi ${firstName}, your IRONHOUSE ${row.plan} membership expires in ${daysLeft} day(s). Renew at the front desk to keep your streak going.`,
      html: renderEmailTemplate({
        title: `Plan expiring in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
        bodyHtml: `<p>Hi ${escapeHtml(firstName)},</p><p>Your <strong>${escapeHtml(row.plan)}</strong> membership at IRONHOUSE is expiring soon. Renew at the desk or message us on WhatsApp to stay on track.</p>`,
        ctaLabel: 'Open IRONHOUSE',
        ctaUrl: appUrl,
      }),
    })
    if (sent.ok) {
      emailsSent += 1
      await db
        .prepare('UPDATE members SET last_email_nudge_at = ? WHERE id = ?')
        .bind(now, row.id)
        .run()
    }
  }

  return {
    inactiveFound: inactiveRows.results.length,
    nudged,
    emailsSent,
    expiringCount: expiringRows.results.length,
  }
}

/**
 * 3. Nightly Leaderboard & Protein-Day Tally (12:00 AM IST daily).
 * Recomputes 30-day ranking points (10/visit, 10/protein day >= 90%, 5/logged session)
 * and current workout streaks into `member_rankings` for instant reads.
 */
export async function recomputeMemberRankings(
  db: D1Database,
  now = Date.now(),
): Promise<{ ranked: number; updated: number }> {
  const since = now - WINDOW_MS
  const sinceDay = istDay(since)
  const streakSince = now - 90 * DAY_MS

  const rows = await db
    .prepare(
      `SELECT m.id, m.nickname,
        (SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id AND v.checked_in_at >= ?1) AS visits,
        ((SELECT COUNT(*) FROM progress p WHERE p.member_id = m.id AND p.logged_at >= ?1) +
         (SELECT COUNT(DISTINCT w.id) FROM workout_sessions w
           JOIN workout_sets s ON s.session_id = w.id
           WHERE m.user_sub IS NOT NULL AND w.user_id = m.user_sub AND w.started_at >= ?1)) AS logs,
        (SELECT COUNT(*) FROM diet_bonus b WHERE b.member_id = m.id AND b.day >= ?2) AS protein_days
       FROM members m WHERE m.active = 1`,
    )
    .bind(since, sinceDay)
    .all<{ id: string; nickname: string; visits: number; logs: number; protein_days: number }>()

  const scored = rows.results.map((r) => ({
    id: r.id,
    nickname: r.nickname,
    visits: Number(r.visits ?? 0),
    logs: Number(r.logs ?? 0),
    proteinDays: Number(r.protein_days ?? 0),
    points:
      Number(r.visits ?? 0) * POINTS.visit +
      Number(r.logs ?? 0) * POINTS.log +
      Number(r.protein_days ?? 0) * POINTS.diet,
  }))

  scored.sort((a, b) => b.points - a.points || b.visits - a.visits)

  const visitDates = await db
    .prepare(
      `SELECT DISTINCT member_id, date((checked_in_at / 1000) + 19800, 'unixepoch') AS d
       FROM visits WHERE checked_in_at >= ?`,
    )
    .bind(streakSince)
    .all<{ member_id: string; d: string }>()
    .catch(() => ({ results: [] as Array<{ member_id: string; d: string }> }))

  const daysByMember = new Map<string, Set<string>>()
  for (const row of visitDates.results) {
    let set = daysByMember.get(row.member_id)
    if (!set) {
      set = new Set<string>()
      daysByMember.set(row.member_id, set)
    }
    set.add(row.d)
  }

  const dayKey = (offset: number) => istDay(now - offset * DAY_MS)
  const calcStreak = (memberId: string): number => {
    const seen = daysByMember.get(memberId)
    if (!seen || seen.size === 0) return 0
    const start = seen.has(dayKey(0)) ? 0 : seen.has(dayKey(1)) ? 1 : -1
    if (start < 0) return 0
    let s = 0
    while (seen.has(dayKey(start + s))) s += 1
    return s
  }

  const stmts: D1PreparedStatement[] = []
  let rankNum = 0
  for (const entry of scored) {
    const rank = entry.points > 0 ? (rankNum += 1) : null
    stmts.push(
      db
        .prepare(
          `INSERT INTO member_rankings
             (member_id, nickname, points, visits_30, logs_30, protein_days_30, streak, rank, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(member_id) DO UPDATE SET
             nickname = excluded.nickname,
             points = excluded.points,
             visits_30 = excluded.visits_30,
             logs_30 = excluded.logs_30,
             protein_days_30 = excluded.protein_days_30,
             streak = excluded.streak,
             rank = excluded.rank,
             updated_at = excluded.updated_at`,
        )
        .bind(
          entry.id,
          entry.nickname,
          entry.points,
          entry.visits,
          entry.logs,
          entry.proteinDays,
          calcStreak(entry.id),
          rank,
          now,
        ),
    )
  }

  if (stmts.length > 0) {
    await db.batch(stmts)
  }

  return { ranked: rankNum, updated: stmts.length }
}

const BRIEF_SCHEMA = {
  type: 'OBJECT',
  properties: {
    bullets: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['bullets'],
}

/** ISO week key in IST, e.g. `2026-W52`. */
export function weekKeyFor(now = Date.now()): string {
  const ist = new Date(now + 330 * 60 * 1000)
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

/**
 * 4. Sunday Night Weekly AI Brief (9:00 PM IST Sundays).
 * Aggregates weekly stats for active members who logged >= 1 workout or meal,
 * calls Gemini for a crisp 3-bullet brief, persists to `member_briefs`, and alerts.
 */
export async function generateWeeklyAiBriefs(
  db: D1Database,
  env: Env,
  now = Date.now(),
): Promise<{ eligible: number; generated: number; skipped: number }> {
  if (!env.GEMINI_API_KEY?.trim()) {
    return { eligible: 0, generated: 0, skipped: 0 }
  }

  const weekStart = now - 7 * DAY_MS
  const weekStartDay = istDay(weekStart)
  const weekKey = weekKeyFor(now)

  const members = await db
    .prepare(
      `SELECT m.id, m.name, m.email, m.email_opt_out, m.user_sub,
        (SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id AND v.checked_in_at >= ?1) AS visits,
        (SELECT COALESCE(SUM(s.weight_kg * s.reps), 0)
           FROM workout_sets s
           JOIN workout_sessions w ON w.id = s.session_id
           WHERE m.user_sub IS NOT NULL AND w.user_id = m.user_sub
             AND w.started_at >= ?1 AND s.set_type != 'warmup') AS volume_kg,
        (SELECT COUNT(DISTINCT w.id)
           FROM workout_sessions w
           WHERE m.user_sub IS NOT NULL AND w.user_id = m.user_sub AND w.started_at >= ?1) AS sessions,
        (SELECT COUNT(DISTINCT d.day)
           FROM diet_logs d WHERE d.member_id = m.id AND d.day >= ?2) AS diet_days,
        (SELECT COUNT(*)
           FROM diet_bonus b WHERE b.member_id = m.id AND b.day >= ?2) AS protein_days
       FROM members m
       WHERE m.active = 1`,
    )
    .bind(weekStart, weekStartDay)
    .all<{
      id: string
      name: string
      email: string
      email_opt_out: number
      user_sub: string | null
      visits: number
      volume_kg: number
      sessions: number
      diet_days: number
      protein_days: number
    }>()

  const eligible = members.results.filter(
    (m) => m.visits > 0 || m.sessions > 0 || m.diet_days > 0,
  )

  let generated = 0
  let skipped = 0

  for (const m of eligible) {
    const proteinHitRate =
      m.diet_days > 0 ? Math.min(100, Math.round((m.protein_days / 7) * 100)) : 0
    const stats = {
      visits: Number(m.visits ?? 0),
      sessions: Number(m.sessions ?? 0),
      volumeKg: Math.round(Number(m.volume_kg ?? 0)),
      dietDays: Number(m.diet_days ?? 0),
      proteinDays: Number(m.protein_days ?? 0),
      proteinHitRatePct: proteinHitRate,
    }

    try {
      const firstName = m.name.split(/\s+/)[0] || 'Athlete'
      const result = await callGeminiJson<{ bullets?: unknown[] }>(
        env,
        [
          {
            text: `Member: ${firstName}. Weekly stats (last 7 days): ${JSON.stringify(stats)}. Write exactly 4 short, motivating, specific bullet points (max 18 words each): 1) workouts completed, 2) total volume lifted, 3) protein-goal hit rate, 4) one specific focus for next week.`,
          },
        ],
        BRIEF_SCHEMA,
        'You are an upbeat, concise gym coach writing a 4-bullet weekly recap card. Return JSON with key "bullets" containing exactly 4 crisp plain-text strings. No markdown, no emoji spam.',
      )

      const bullets = (Array.isArray(result.bullets) ? result.bullets : [])
        .map((b) => (typeof b === 'string' ? b.replace(/[<>]/g, '').trim().slice(0, 160) : ''))
        .filter(Boolean)
        .slice(0, 4)

      if (bullets.length === 0) {
        skipped += 1
        continue
      }

      await db
        .prepare(
          `INSERT INTO member_briefs (id, member_id, week_key, bullets_json, stats_json, dismissed, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)
           ON CONFLICT(member_id, week_key) DO UPDATE SET
             bullets_json = excluded.bullets_json,
             stats_json = excluded.stats_json,
             dismissed = 0,
             created_at = excluded.created_at`,
        )
        .bind(crypto.randomUUID(), m.id, weekKey, JSON.stringify(bullets), JSON.stringify(stats), now)
        .run()

      await pushToMember(db, env, m.id, {
        title: 'Your weekly IRONHOUSE brief is ready',
        body: bullets[0] ?? 'Check your weekly stats and coaching recap on Home.',
        url: '/',
      }).catch(() => undefined)

      if (m.email && m.email_opt_out !== 1) {
        const appUrl = env.APP_ORIGIN?.trim() || 'https://web-app.pratikyeokar8b40.workers.dev'
        const listHtml = bullets
          .map((line) => `<li style="margin:6px 0">${escapeHtml(line)}</li>`)
          .join('')
        await sendEmail(env, {
          to: m.email,
          optOut: m.email_opt_out,
          subject: `Your IRONHOUSE Weekly Brief (${weekKey})`,
          text: `Hi ${firstName},\n\n${bullets.map((b) => `• ${b}`).join('\n')}\n\nOpen IRONHOUSE: ${appUrl}`,
          html: renderEmailTemplate({
            title: `Weekly Progress Brief · ${weekKey}`,
            bodyHtml: `<p>Hi ${escapeHtml(firstName)}, here is your week in review:</p><ul style="padding-left:18px;margin:12px 0">${listHtml}</ul>`,
            ctaLabel: 'View on Home',
            ctaUrl: appUrl,
          }),
        }).catch(() => undefined)
      }

      generated += 1
    } catch {
      skipped += 1
    }
  }

  return { eligible: eligible.length, generated, skipped }
}
