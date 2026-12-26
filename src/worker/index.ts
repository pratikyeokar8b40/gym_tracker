import { createApp } from './app'
import { getAuth, type Env } from './auth'
import { ensureSchema } from './db'
import {
  autoCheckoutGhostSessions,
  generateWeeklyAiBriefs,
  recomputeMemberRankings,
  runChurnAndExpiryWatchdog,
} from './autopilot'
import { runMissedSlotReminders } from './notify'

export { IpLimiter } from './limiter'

const app = createApp()
export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    try {
      const handler = (req: Request) =>
        Promise.resolve(app.fetch(req, env, ctx))
      const auth = getAuth(env)
      // SDK auth routes and refreshed cookies run before static assets.
      return await (auth ? auth.wrap(handler)(request) : handler(request))
    } catch {
      return Response.json(
        { error: 'Sign-in setup is unavailable. Please try again later.' },
        {
          status: 503,
          headers: { 'Cache-Control': 'private, no-store' },
        },
      )
    }
  },

  /** Cloudflare Cron Trigger router for Layer 1 autopilot and reminders. */
  async scheduled(
    event: ScheduledEvent,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const db = env.DB
    if (!db) return
    const now = event.scheduledTime || Date.now()
    const run = async () => {
      await ensureSchema(db)
      switch (event.cron) {
        case '*/30 * * * *':
          await autoCheckoutGhostSessions(db, now)
          return
        case '30 14 * * *':
          await runChurnAndExpiryWatchdog(db, env, now)
          return
        case '30 18 * * *':
          await recomputeMemberRankings(db, now)
          return
        case '30 15 * * *':
          await runMissedSlotReminders(db, env, now)
          await recomputeMemberRankings(db, now)
          if (new Date(now).getUTCDay() === 0) {
            await generateWeeklyAiBriefs(db, env, now)
          }
          return
        case '30 15 * * SUN':
          await generateWeeklyAiBriefs(db, env, now)
          return
        default:
          await runMissedSlotReminders(db, env, now)
      }
    }
    ctx.waitUntil(run().catch(() => undefined))
  },
}
