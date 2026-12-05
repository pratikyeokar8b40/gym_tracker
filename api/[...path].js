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

  const parts = Array.isArray(request.query.path)
    ? request.query.path
    : [request.query.path].filter(Boolean)
  const segments = parts.map((part) => encodeURIComponent(String(part)))
  const url = new URL(`${ORIGIN}/api/${segments.join('/')}`)

  for (const [key, value] of Object.entries(request.query)) {
    if (key === 'path') continue
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item === undefined || item === null) continue
      url.searchParams.append(key, String(item))
    }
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
