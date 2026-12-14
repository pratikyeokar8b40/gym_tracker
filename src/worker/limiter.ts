// One Durable Object per IP key. Every isolate and every Cloudflare location
// reaches the same instance, so a burst that spreads over several locations
// still shares one counter. In-memory state keeps the check fast; an eviction
// only resets the window, never blocks a request.
export class IpLimiter implements DurableObject {
  private count = 0
  private resetAt = 0
  private readonly loaded: Promise<void>

  constructor(private readonly state: DurableObjectState) {
    // A count kept only in memory resets when the object is evicted. Persist
    // it, so a burst that resumes after an eviction still meets the same limit.
    this.loaded = this.state.blockConcurrencyWhile(async () => {
      this.count = (await this.state.storage.get<number>('count')) ?? 0
      this.resetAt = (await this.state.storage.get<number>('resetAt')) ?? 0
    })
  }

  async fetch(request: Request): Promise<Response> {
    await this.loaded
    const url = new URL(request.url)
    const max = Math.max(1, Number(url.searchParams.get('max')) || 90)
    const windowMs = Math.max(
      1_000,
      Number(url.searchParams.get('window')) || 60_000,
    )
    const now = Date.now()
    if (now >= this.resetAt) {
      this.count = 0
      this.resetAt = now + windowMs
    }
    this.count += 1
    await this.state.storage.put({
      count: this.count,
      resetAt: this.resetAt,
    })
    return Response.json({
      ok: this.count <= max,
      remaining: Math.max(0, max - this.count),
      retryAfter: Math.max(1, Math.ceil((this.resetAt - now) / 1000)),
    })
  }
}
