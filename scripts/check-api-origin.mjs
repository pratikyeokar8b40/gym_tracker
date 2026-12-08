/**
 * The packaged Android app is served from https://localhost, so it has no
 * same-origin API: every `/api/*` call goes to the deployed Worker and the
 * origin is baked in at build time. A build without it sends the phone to
 * `https://localhost/api/...`, which silently fails, so this check runs before
 * the web build and fails loudly instead of shipping a half-working APK.
 *
 * `--probe` also asks the origin `/api/health`, so CI proves the Worker it just
 * baked in actually answers.
 */
import { existsSync, readFileSync } from 'node:fs'

const DEFAULT_ORIGIN = 'https://web-app.pratikyeokar8b40.workers.dev'
const NAMES = ['VITE_API_ORIGIN', 'NEXT_PUBLIC_API_ORIGIN']

function fail(message) {
  console.error(`\n[api-origin] ${message}\n`)
  process.exit(1)
}

function envFile() {
  if (!existsSync('.env')) return {}
  const values = {}
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line)
    if (match) values[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
  }
  return values
}

const file = envFile()
let source = 'built-in default'
let configured = ''
for (const name of NAMES) {
  const value = String(process.env[name] ?? file[name] ?? '').trim()
  if (!value) continue
  configured = value
  source = process.env[name] ? `$${name}` : `.env ${name}`
  break
}

if (!configured) {
  console.warn(
    `[api-origin] No VITE_API_ORIGIN set: using the built-in default ${DEFAULT_ORIGIN}.\n` +
      'Set the repository variable VITE_API_ORIGIN to the deployed Worker origin to override it.',
  )
}

const raw = configured || DEFAULT_ORIGIN
let url
try {
  url = new URL(raw)
} catch {
  fail(`VITE_API_ORIGIN is not a URL: "${raw}". Use the deployed Worker origin, e.g. ${DEFAULT_ORIGIN}`)
}
if (!/^https?:$/.test(url.protocol))
  fail(`VITE_API_ORIGIN must be http(s), got "${raw}".`)
if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname))
  fail(`VITE_API_ORIGIN must be https outside localhost, got "${raw}".`)
if (url.pathname !== '/' || url.search || url.hash || url.username || url.password)
  fail(
    `VITE_API_ORIGIN must be an origin with no path, query or credentials, got "${raw}" ` +
      `(did you paste an /api or /rest/v1 URL?). Use ${url.protocol}//${url.host}`,
  )

const origin = url.origin
console.log(`[api-origin] Android build calls the API at ${origin} (from ${source})`)

if (process.argv.includes('--probe')) {
  let lastError = ''
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(`${origin}/api/health`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      })
      const body = await response.text()
      if (response.ok && body.includes('"ok":true')) {
        console.log(`[api-origin] ${origin}/api/health answered ${response.status}.`)
        process.exit(0)
      }
      lastError = `${response.status} ${body.slice(0, 200)}`
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    if (attempt < 3) await new Promise((done) => setTimeout(done, 2_000))
  }
  fail(
    `${origin}/api/health never answered (${lastError}). ` +
      'The APK would have no backend: fix VITE_API_ORIGIN or deploy the Worker.',
  )
}
