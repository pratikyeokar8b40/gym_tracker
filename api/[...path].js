/**
 * Vercel's serverless API entry: the browser keeps calling same-origin
 * `/api/*`, and this function forwards to the deployed Cloudflare Worker that
 * owns the D1 gym data. It runs as a Node function, so nothing native or
 * Cloudflare-specific ships to the browser.
 *
 * Set `API_ORIGIN` (for example https://gym-tracker.example.workers.dev) in
 * the Vercel project's Environment Variables before deploying.
 */
const ORIGIN = (
  process.env.API_ORIGIN ||
  process.env.GYM_API_ORIGIN ||
  ''
).replace(/\/+$/, '')

export default async function handler(request, response) {
  if (!ORIGIN) {
    response
      .status(503)
      .setHeader('Cache-Control', 'private, no-store')
      .json({
        error:
          'The gym API is not configured on this deployment. Set API_ORIGIN in Vercel.',
      })
    return
  }

  // Vercel's plain Node functions do not populate `query.path` for a
  // catch-all file, so derive the path from the original request URL, which
  // the `/api/:path*` rewrite preserves. `query.path` remains a fallback for
  // local `vercel dev` runs.
  const incoming = new URL(request.url || '/', 'http://localhost')
  const pathname = incoming.pathname.replace(/^\/api\/?/, '')
  const segments = pathname
    ? pathname
        .split('/')
        .filter(Boolean)
        .map((part) => encodeURIComponent(decodeURIComponent(part)))
    : (Array.isArray(request.query.path)
        ? request.query.path
        : [request.query.path].filter(Boolean)
      ).map((part) => encodeURIComponent(String(part)))
  const url = new URL(`${ORIGIN}/api/${segments.join('/')}`)

  for (const [key, value] of incoming.searchParams) {
    if (key === 'path') continue
    url.searchParams.append(key, value)
  }

  const method = (request.method || 'GET').toUpperCase()
  const headers = { Origin: ORIGIN, Accept: 'application/json' }
  if (request.headers.authorization)
    headers.Authorization = request.headers.authorization

  let body
  if (!['GET', 'HEAD'].includes(method)) {
    headers['Content-Type'] =
      request.headers['content-type'] || 'application/json'
    body =
      request.body === undefined
        ? undefined
        : typeof request.body === 'string'
          ? request.body
          : JSON.stringify(request.body)
  }

  try {
    const upstream = await fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(25000),
    })
    response.status(upstream.status)
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader(
      'Content-Type',
      upstream.headers.get('content-type') || 'application/json',
    )
    response.send(await upstream.text())
  } catch {
    response
      .status(502)
      .setHeader('Cache-Control', 'private, no-store')
      .json({ error: 'The gym API could not be reached. Please try again.' })
  }
}
