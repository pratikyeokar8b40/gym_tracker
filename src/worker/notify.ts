// Web Push delivery and scheduled reminders. Free at $0: Cloudflare Cron
// Triggers call `runMissedSlotReminders`, and VAPID messages go directly to the
// browser push services from the Worker.
import type { Env } from './auth'
import { nativeToMember, nativeToRole } from './nativepush'
import { sendPush, type Subscription, type Vapid } from './webpush'

export type PushPayload = {
  title: string
  body: string
  url?: string
}

export type PushResult = {
  sent: number
  failed: number
  removed: number
  total: number
}

const emptyResult = (): PushResult => ({ sent: 0, failed: 0, removed: 0, total: 0 })

/** Web Push and native FCM count as one result for the caller. */
function mergeResult(a: PushResult, b: PushResult): PushResult {
  return {
    sent: a.sent + b.sent,
    failed: a.failed + b.failed,
    removed: a.removed + b.removed,
    total: a.total + b.total,
  }
}

export type PreferredSlot = 'morning' | 'afternoon' | 'evening'
export type SlotChoice = PreferredSlot | 'none'

const SLOT_LABELS: Record<PreferredSlot, string> = {
  morning: '6:00–11:00 AM',
  afternoon: '12:00–4:00 PM',
  evening: '5:00–10:00 PM',
}

const IST_OFFSET_MS = 330 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

export function vapidFrom(env: Env): Vapid | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = env.VAPID_PRIVATE_KEY?.trim()
  const subject = env.VAPID_SUBJECT?.trim()
  if (!publicKey || !privateKey || !subject) return null
  return { publicKey, privateKey, subject }
}

type SubRow = {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

async function deliver(
  db: D1Database,
  vapid: Vapid,
  rows: SubRow[],
  payload: string,
): Promise<PushResult> {
  let sent = 0
  let failed = 0
  let removed = 0
  for (const row of rows) {
    const sub: Subscription = {
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    }
    try {
      const res = await sendPush(sub, payload, vapid)
      await res.body?.cancel()
      if (res.status === 404 || res.status === 410) {
        // The device uninstalled the app or revoked permission.
        await db
          .prepare('DELETE FROM push_subscriptions WHERE id = ?')
          .bind(row.id)
          .run()
        removed += 1
      } else if (res.ok || res.status === 201) {
        sent += 1
      } else {
        failed += 1
      }
    } catch {
      failed += 1
    }
  }
  return { sent, failed, removed, total: rows.length }
}

async function subscriptions(
  db: D1Database,
  where: string,
  value: string,
): Promise<SubRow[]> {
  const rows = await db
    .prepare(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE ${where}`,
    )
    .bind(value)
    .all<SubRow>()
  return rows.results
}

export async function pushToRole(
  db: D1Database,
  env: Env,
  role: 'member' | 'admin',
  payload: PushPayload,
): Promise<PushResult> {
  const vapid = vapidFrom(env)
  const web = vapid
    ? await deliver(db, vapid, await subscriptions(db, 'role = ?', role), JSON.stringify(payload))
    : emptyResult()
  const native = await nativeToRole(db, env, role, payload)
  return mergeResult(web, native)
}

export async function pushToMember(
  db: D1Database,
  env: Env,
  memberId: string,
  payload: PushPayload,
): Promise<PushResult> {
  const vapid = vapidFrom(env)
  const web = vapid
    ? await deliver(
        db,
        vapid,
        await subscriptions(db, 'user_id = ?', memberId),
        JSON.stringify(payload),
      )
    : emptyResult()
  const native = await nativeToMember(db, env, memberId, payload)
  return mergeResult(web, native)
}

export async function pushToAll(
  db: D1Database,
  env: Env,
  payload: PushPayload,
): Promise<PushResult> {
  const vapid = vapidFrom(env)
  if (!vapid) return { sent: 0, failed: 0, removed: 0, total: 0 }
  const rows = await db
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions')
    .all<SubRow>()
  return deliver(db, vapid, rows.results, JSON.stringify(payload))
}

export const isPreferredSlot = (value: unknown): value is PreferredSlot =>
  value === 'morning' || value === 'afternoon' || value === 'evening'

export const isSlotChoice = (value: unknown): value is SlotChoice =>
  isPreferredSlot(value) || value === 'none'

export function istDayString(at: number): string {
  return new Date(at + IST_OFFSET_MS).toISOString().slice(0, 10)
}

function istHour(at: number): number {
  return new Date(at + IST_OFFSET_MS).getUTCHours()
}

function istDayStart(at: number): number {
  return Math.floor((at + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS
}

/** The slot a cron tick belongs to. Crons run at 10:00, 15:00 and 21:00 IST. */
export function slotForHour(hour: number): PreferredSlot {
  if (hour < 12) return 'morning'
  if (hour < 18) return 'afternoon'
  return 'evening'
}

type ReminderRow = {
  id: string
  name: string
  preferred_slot: string
}

/**
 * One gentle nudge per member per day, for a member who picked a gym slot and
 * has no visit, no quick log and no workout session today. Runs from the
 * Worker's `scheduled` handler.
 */
export async function runMissedSlotReminders(
  db: D1Database,
  env: Env,
  now = Date.now(),
): Promise<{
  checked: number
  reminded: number
  skipped: number
  streakReminded: number
}> {
  const slot = slotForHour(istHour(now))
  const today = istDayString(now)
  const start = istDayStart(now)
  const rows = await db
    .prepare(
      `SELECT m.id, m.name, p.preferred_slot
       FROM member_notification_prefs p
       JOIN members m ON m.id = p.user_id
       WHERE m.active = 1
         AND p.enabled = 1
         AND p.missed_slot_reminders = 1
         AND p.preferred_slot = ?
         AND (p.last_reminded_date IS NULL OR p.last_reminded_date <> ?)`,
    )
    .bind(slot, today)
    .all<ReminderRow>()

  let reminded = 0
  let skipped = 0
  for (const row of rows.results) {
    const active = await db
      .prepare(
        `SELECT (
           (SELECT COUNT(*) FROM visits WHERE member_id = ?1 AND checked_in_at >= ?2) +
           (SELECT COUNT(*) FROM progress WHERE member_id = ?1 AND logged_at >= ?2) +
           (SELECT COUNT(*) FROM workout_sessions w
              JOIN members m ON m.user_sub = w.user_id
              WHERE m.id = ?1 AND w.started_at >= ?2)
         ) AS n`,
      )
      .bind(row.id, start)
      .first<{ n: number }>()
    if ((active?.n ?? 0) === 0) {
      const firstName = row.name.split(/\s+/)[0] || 'there'
      await pushToMember(db, env, row.id, {
        title: 'Your gym slot is now',
        body: `Your ${SLOT_LABELS[slot]} slot started, ${firstName}. Even a 20-minute session keeps your streak alive.`,
        url: '/me',
      })
      reminded += 1
    } else {
      skipped += 1
    }
    await db
      .prepare(
        'UPDATE member_notification_prefs SET last_reminded_date = ? WHERE user_id = ?',
      )
      .bind(today, row.id)
      .run()
  }
  // Evening only: an active streak holder with no activity today gets one
  // nudge. Members whose evening slot reminder already ran are skipped, so no
  // one gets two messages in one evening.
  let streakReminded = 0
  if (istHour(now) >= 18) {
    const twoDaysAgo = start - DAY_MS
    const streaks = await db
      .prepare(
        `SELECT m.id, m.name
         FROM member_notification_prefs p
         JOIN members m ON m.id = p.user_id
         WHERE m.active = 1
           AND p.enabled = 1
           AND p.streak_reminders = 1
           AND p.preferred_slot <> 'evening'
           AND (p.last_reminded_date IS NULL OR p.last_reminded_date <> ?1)
           AND EXISTS (
             SELECT 1 FROM visits v
             WHERE v.member_id = m.id AND v.checked_in_at >= ?2
           )`,
      )
      .bind(today, twoDaysAgo)
      .all<{ id: string; name: string }>()
    for (const row of streaks.results) {
      const active = await db
        .prepare(
          `SELECT (
             (SELECT COUNT(*) FROM visits WHERE member_id = ?1 AND checked_in_at >= ?2) +
             (SELECT COUNT(*) FROM progress WHERE member_id = ?1 AND logged_at >= ?2)
           ) AS n`,
        )
        .bind(row.id, start)
        .first<{ n: number }>()
      if ((active?.n ?? 0) === 0) {
        const firstName = row.name.split(/\s+/)[0] || 'there'
        await pushToMember(db, env, row.id, {
          title: 'Your streak ends at midnight',
          body: `${firstName}, one quick session today keeps your IRONHOUSE streak alive.`,
          url: '/me',
        })
        streakReminded += 1
      }
      await db
        .prepare(
          'UPDATE member_notification_prefs SET last_reminded_date = ? WHERE user_id = ?',
        )
        .bind(today, row.id)
        .run()
    }
  }
  return {
    checked: rows.results.length,
    reminded,
    skipped,
    streakReminded,
  }
}
