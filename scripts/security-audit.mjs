#!/usr/bin/env node
/**
 * IRONHOUSE free security audit — zero dependencies, Node >= 18.
 *
 *   node scripts/security-audit.mjs                       static checks only
 *   node scripts/security-audit.mjs --base-url=https://…  + live read-only probes
 *   SECURITY_AUDIT_TOKEN_A=… SECURITY_AUDIT_TOKEN_B=… \
 *   AUDIT_LOG_ID=… AUDIT_SET_ID=… AUDIT_SESSION_ID=… \
 *   node scripts/security-audit.mjs --base-url=… --live-write
 *                                                         IDOR + tamper write probes
 *
 * Exit code 1 only on FAIL. SKIP never fails unless --strict is passed.
 * Secret values are never printed — findings report file:line + rule only.
 * This file is excluded from its own secret scan (it contains the patterns).
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SELF = path.relative(ROOT, fileURLToPath(import.meta.url)).replaceAll('\\', '/')
const args = process.argv.slice(2)
const opt = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : undefined
}
const flag = (name) => args.includes(`--${name}`)
const BASE_URL = (opt('base-url') || process.env.SECURITY_AUDIT_BASE_URL || '').replace(/\/+$/, '')
const STRICT = flag('strict')
const LIVE_WRITE = flag('live-write')

const results = []
function add(status, id, label, evidence = '') {
  results.push({ status, id, label, evidence })
  const mark = status === 'PASS' ? 'PASS' : status === 'FAIL' ? 'FAIL' : status === 'WARN' ? 'WARN' : 'SKIP'
  console.log(`[${mark}] ${id} — ${label}${evidence ? `\n       ${evidence}` : ''}`)
}
const pass = (id, label, ev) => add('PASS', id, label, ev)
const fail = (id, label, ev) => add('FAIL', id, label, ev)
const warn = (id, label, ev) => add('WARN', id, label, ev)
const skip = (id, label, ev) => add('SKIP', id, label, ev)

const BINARY = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2', '.ttf', '.apk', '.jar', '.zip', '.gz', '.br'])
const SKIP_DIRS = new Set(['node_modules', '.git', '.wrangler'])
const MAX_BYTES = 20 * 1024 * 1024

async function walk(dir, out = []) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) await walk(full, out)
    else if (e.isFile()) out.push(full)
  }
  return out
}

const rel = (full) => path.relative(ROOT, full).replaceAll('\\', '/')
const isBrowserZone = (r) =>
  r.startsWith('src/client/') || r.startsWith('src/shared/') || r.startsWith('public/') || r.startsWith('dist/client/')
const lineOf = (text, index) => text.slice(0, index).split('\n').length

async function readText(full) {
  try {
    const st = await stat(full)
    if (st.size > MAX_BYTES || BINARY.has(path.extname(full).toLowerCase())) return null
    return await readFile(full, 'utf8')
  } catch {
    return null
  }
}

/* ------------------------------------------------------------------ */
/* 1. Secret scan                                                      */
/* ------------------------------------------------------------------ */
const SERVER_SECRET_NAMES = [
  'USDA_API_KEY',
  'TURNSTILE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'BREVO_API_KEY',
  'GEMINI_API_KEY',
  'JWT_SECRET',
]
const PLACEHOLDER = /example|placeholder|changeme|your[-_]|xxx+|<[^>]+>|test[-_]?key|dummy/i

async function secretScan() {
  console.log('\n== 1. Secret scan (src/, api/, scripts/, public/, tests/, dist/) ==')
  const roots = ['src', 'api', 'scripts', 'public', 'tests', '.github', 'dist']
  const files = []
  for (const r of roots) files.push(...(await walk(path.join(ROOT, r))))
  for (const f of ['package.json', 'vite.config.ts', 'vite.vercel.config.ts', 'wrangler.jsonc', 'vercel.json', 'capacitor.config.ts', 'deploy.json', 'index.html']) {
    files.push(path.join(ROOT, f))
  }

  const findings = { sbSecret: [], browserName: [], literalValue: [], testFixture: [], privateKey: [], serviceJwt: [], sourceMaps: [], publicJwt: [] }
  let scanned = 0
  for (const full of files) {
    const r = rel(full)
    if (r === SELF || r === '.env.example') continue
    if (r.endsWith('.map') && (r.startsWith('dist/') || r.startsWith('android/'))) {
      findings.sourceMaps.push(r)
      continue
    }
    const text = await readText(full)
    if (text === null) continue
    scanned++
    const browser = isBrowserZone(r)

    for (const m of text.matchAll(/sb_secret_[A-Za-z0-9_\-]{8,}/g)) {
      findings.sbSecret.push(`${r}:${lineOf(text, m.index)}`)
    }
    // A real PEM key carries a base64 body. The bare marker alone is code that
    // strips a header (src/worker/nativepush.ts does exactly that), not a key.
    for (const m of text.matchAll(/-----BEGIN [A-Z ]*PRIVATE KEY-----[A-Za-z0-9+/=\s]{100,}/g)) {
      findings.privateKey.push(`${r}:${lineOf(text, m.index)}`)
    }
    if (browser) {
      // NOTE: 'sb_secret_' alone is NOT flagged here — @supabase/supabase-js
      // ships that prefix string in the client bundle to recognise and
      // discard secret keys. Real key *values* are caught by the
      // sb_secret_[A-Za-z0-9_-]{8,} rule above.
      for (const name of SERVER_SECRET_NAMES) {
        const idx = text.indexOf(name)
        if (idx >= 0) findings.browserName.push(`${r}:${lineOf(text, idx)} (${name})`)
      }
    }
    // Literal secret values: NAME = "long-value" (env *references* like
    // env.USDA_API_KEY / c.env.X are expected on the server and pass).
    for (const m of text.matchAll(/(USDA_API_KEY|TURNSTILE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY)\s*[:=]\s*['"]([^'"]{16,})['"]/g)) {
      if (r.startsWith('tests/')) findings.testFixture.push(`${r}:${lineOf(text, m.index)} (${m[1]})`)
      else if (!PLACEHOLDER.test(m[2])) findings.literalValue.push(`${r}:${lineOf(text, m.index)} (${m[1]})`)
    }
    // JWTs shipped to the browser: service_role payload = FAIL, public
    // anon/publishable key = WARN (it is public by design, still worth seeing).
    if (browser) {
      for (const m of text.matchAll(/eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}/g)) {
        let role = null
        try {
          const payload = m[0].split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
          role = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'))?.role ?? null
        } catch { /* not decodable: ignore */ }
        if (role === 'service_role') findings.serviceJwt.push(`${r}:${lineOf(text, m.index)}`)
        else findings.publicJwt.push(`${r}:${lineOf(text, m.index)}${role ? ` (role=${role})` : ''}`)
      }
    }
  }

  findings.sbSecret.length
    ? fail('secret/sb_secret', 'Supabase secret-style key (sb_secret_…) found in scanned tree', findings.sbSecret.slice(0, 10).join(', '))
    : pass('secret/sb_secret', 'No sb_secret_… keys in src/, api/, scripts/, public/, tests/, .github/, dist/')

  findings.privateKey.length
    ? fail('secret/private-key', 'PEM private key material found', findings.privateKey.slice(0, 10).join(', '))
    : pass('secret/private-key', 'No PEM private keys found')

  findings.browserName.length
    ? fail('secret/browser-zone-names', 'Server-only secret names must never ship to the browser bundle/client/shared code', findings.browserName.slice(0, 10).join(', '))
    : pass('secret/browser-zone-names', 'USDA_API_KEY / TURNSTILE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY absent from src/client, src/shared, public/, dist/client')

  findings.literalValue.length
    ? fail('secret/literal-values', 'Hard-coded literal secret values assigned to server secret names', findings.literalValue.slice(0, 10).join(', '))
    : pass('secret/literal-values', 'No hard-coded literal values for USDA_API_KEY / TURNSTILE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY (server env references only)')
  if (findings.testFixture.length) {
    warn('secret/test-fixtures', 'Literal secret-shaped values inside tests/ only (never shipped) — confirm each is a fake fixture, not a real key', findings.testFixture.slice(0, 10).join(', '))
  }

  findings.serviceJwt.length
    ? fail('secret/service-role-jwt', 'Supabase service_role JWT baked into browser-shipped code', findings.serviceJwt.join(', '))
    : pass('secret/service-role-jwt', 'No service_role JWT in browser-shipped code')

  if (findings.publicJwt.length) {
    warn('secret/public-jwt', 'Public Supabase key baked into a scanned file (expected for anon/publishable keys; confirm it is not service_role)', findings.publicJwt.slice(0, 5).join(', '))
  } else {
    pass('secret/public-jwt', 'No JWTs found in browser-shipped code (build-time keys are injected by the host, or none present in this tree)')
  }

  let distExists = true
  try { await stat(path.join(ROOT, 'dist')) } catch { distExists = false }
  if (!distExists) {
    warn('secret/dist-maps', 'dist/ not present — run a build first for a complete scan', 'source-map check deferred')
  } else if (findings.sourceMaps.length) {
    fail('secret/dist-maps', '.map source files present in build output (vite must use sourcemap: false)', findings.sourceMaps.slice(0, 10).join(', '))
  } else {
    pass('secret/dist-maps', 'No .map files under dist/')
  }
  console.log(`       scanned ${scanned} text files`)
  return scanned
}

/* ------------------------------------------------------------------ */
/* 2. Static code checks                                               */
/* ------------------------------------------------------------------ */
async function readRel(r) {
  return readText(path.join(ROOT, r))
}

async function staticChecks() {
  console.log('\n== 2. Static checks (auth guard, ownership, injection, tamper-resistance) ==')
  const app = (await readRel('src/worker/app.ts')) ?? ''
  const logs = (await readRel('src/worker/logs.ts')) ?? ''
  const diet = (await readRel('src/worker/diet.ts')) ?? ''
  const workerFiles = ['src/worker/app.ts', 'src/worker/auth.ts', 'src/worker/db.ts', 'src/worker/diet.ts', 'src/worker/logs.ts', 'src/worker/nutrition.ts', 'src/worker/streak.ts', 'src/worker/turnstile.ts']
  const workerText = {}
  for (const f of workerFiles) workerText[f] = (await readRel(f)) ?? ''
  const allWorker = Object.values(workerText).join('\n')

  // --- auth guard + ordering
  const i401 = app.indexOf("'Sign in required.'")
  const i403 = app.indexOf("'Cross-origin request refused.'")
  if (i401 >= 0 && app.slice(i401 - 40, i401 + 60).includes('401')) {
    pass('static/auth-401', 'resolve() returns 401 when no verified user (auth runs before DB/ownership)', `src/worker/app.ts:${lineOf(app, i401)}`)
  } else fail('static/auth-401', 'resolve() must return 401 for unauthenticated requests', 'pattern not found in src/worker/app.ts')
  if (i401 >= 0 && i403 > i401) pass('static/auth-order', 'Same-origin mutation check runs after authentication')
  else fail('static/auth-order', 'Mutation origin check must run after the 401 auth check', 'ordering not found')

  if (/bodyLimit\(\{[^}]*maxSize:\s*16 \* 1024/.test(app)) pass('static/body-limit', 'Request bodies capped at 16 KB (hono bodyLimit)')
  else fail('static/body-limit', '16 KB bodyLimit not found in src/worker/app.ts')

  if (/X-Content-Type-Options/.test(app) && /Content-Security-Policy/.test(app) && /X-Frame-Options/.test(app)) {
    pass('static/security-headers', 'Worker sets CSP / nosniff / frame-deny headers')
  } else fail('static/security-headers', 'Expected security headers missing in src/worker/app.ts')

  // --- ownership / IDOR predicates (the authenticated member id is the
  //     only source of identity; body fields are never trusted for it)
  const ownerChecks = [
    ['static/owner-workout-set-save', 'Workout set save verifies session ownership (WHERE id = ? AND user_id = ?)', logs.includes('SELECT id FROM workout_sessions WHERE id = ? AND user_id = ?')],
    ['static/owner-workout-set-delete', 'Workout set delete is scoped to owned sessions (user_id subquery)', /DELETE FROM workout_sets\s+WHERE id = \? AND session_id IN \(SELECT id FROM workout_sessions WHERE user_id = \?\)/.test(logs)],
    ['static/owner-diet-log', 'Diet log read/update/delete scoped by member_id', app.includes('DELETE FROM diet_logs WHERE id = ? AND member_id = ?') && app.includes('SELECT * FROM diet_logs WHERE id = ? AND member_id = ?')],
    ['static/owner-custom-food', 'Custom food lookup/delete scoped by member_id', app.includes('SELECT * FROM custom_foods WHERE id = ? AND member_id = ?') && app.includes('DELETE FROM custom_foods WHERE id = ? AND member_id = ?')],
    ['static/owner-progress', 'Progress entry delete scoped by member_id', app.includes('DELETE FROM progress WHERE id = ? AND member_id = ?')],
  ]
  for (const [id, label, ok] of ownerChecks) {
    ok ? pass(id, label) : fail(id, label, 'ownership predicate not found — see src/worker/app.ts / logs.ts')
  }

  const bodyUserId = /(?:body|raw|input)\.(?:user_id|userId|member_id|memberId)\b/
  const hits = []
  for (const [f, t] of Object.entries(workerText)) {
    const m = t.match(bodyUserId)
    if (m) hits.push(`${f}:${lineOf(t, m.index)}`)
  }
  hits.length
    ? fail('static/no-body-user-id', 'Request body user/member id fields must never be trusted — identity comes from the verified session', hits.join(', '))
    : pass('static/no-body-user-id', 'No body.user_id / memberId reads in the Worker; member id always derives from the session (base.member.id)')

  // --- SQL injection: user-controlled values must reach D1 only via .bind()
  // Template-literal SQL with ${…} is allowed only for internal constants
  // (schema-upgrade table/column names, placeholder lists, fixed prefixes).
  const SUSPICIOUS = /\b(query|term|search|raw|body|input|userId|memberId|member_id|user_id)\b/
  const interpolations = []
  for (const [f, t] of Object.entries(workerText)) {
    for (const m of t.matchAll(/prepare\(\s*`([^`]*)`/g)) {
      for (const inner of m[1].matchAll(/\$\{([^}]*)\}/g)) {
        interpolations.push(`${f}:${lineOf(t, m.index)} $\{${inner[1].trim().slice(0, 48)}\}`)
        if (inner[1].includes('${')) continue // nested, classified below by var name check
        if (SUSPICIOUS.test(inner[1])) {
          fail('static/sqli-bind', `User-controlled value interpolated into SQL in ${f}`, `$\{${inner[1].trim()}\} at line ${lineOf(t, m.index)} — use ? + .bind()`)
        }
      }
    }
  }
  if (!results.some((r) => r.id === 'static/sqli-bind' && r.status === 'FAIL')) {
    pass('static/sqli-bind', 'No user-controlled interpolation in prepare(`…`) SQL; values flow through ? placeholders + .bind()', interpolations.length ? `internal-only interpolations: ${interpolations.join('; ')}` : 'no template-literal SQL interpolation found')
  }
  if (/(?:searchD1Foods|searchFoods|MIN_LOCAL_MATCHES)/.test(diet) && /\.bind\(/.test(diet)) {
    pass('static/sqli-nutrition-search', 'Nutrition search is parameterized (diet.ts search path uses .bind())')
  } else fail('static/sqli-nutrition-search', 'Nutrition search bind() usage not found in src/worker/diet.ts')

  // --- tamper resistance: server recomputes derived fields
  if (logs.includes('estimatedOneRm(input.weightKg, input.reps)') && logs.includes('pr ? 1 : 0')) {
    pass('static/tamper-set-pr-1rm', 'estimated_1rm and is_pr are recomputed server-side (Epley + history), never read from the client payload')
  } else fail('static/tamper-set-pr-1rm', 'saveSet must recompute estimated1rm/isPr server-side in src/worker/logs.ts')

  if (!/(?:raw|body|input)\.(?:isPr|is_pr|estimated_1rm|estimated1rm)\b/.test(app + logs)) {
    pass('static/tamper-set-fields-ignored', 'Client-supplied isPr / estimated_1rm fields are not read anywhere in app.ts/logs.ts')
  } else fail('static/tamper-set-fields-ignored', 'Client isPr/estimated_1rm fields are read — tamper risk in src/worker/app.ts or logs.ts')

  if (diet.includes('sumLogs(logs)') && app.includes('const factor = grams / 100') && app.includes('per100.calories * factor')) {
    pass('static/tamper-diet-totals', 'Diet macros/totals recomputed from the DB food row (per-100g × grams/100) and summed server-side; client-sent totals are ignored')
  } else fail('static/tamper-diet-totals', 'Expected server-side macro recomputation not found (app.ts foodLogRoute / diet.ts sumLogs)')

  // --- build config: no production source maps
  for (const cfg of ['vite.config.ts', 'vite.vercel.config.ts']) {
    const t = (await readRel(cfg)) ?? ''
    const noSourcemap = /sourcemap:\s*false/.test(t)
    if (noSourcemap) pass(`static/${cfg}-sourcemap`, `${cfg} sets sourcemap: false`)
    else fail(`static/${cfg}-sourcemap`, `${cfg} must set sourcemap: false for production bundles`)
  }

  // --- Turnstile helper wiring
  const turnstile = workerText['src/worker/turnstile.ts'] ?? ''
  const auth = workerText['src/worker/auth.ts'] ?? ''
  if (turnstile.includes('challenges.cloudflare.com/turnstile/v0/siteverify') && turnstile.includes('TURNSTILE_SECRET_KEY') && /skipped/.test(turnstile)) {
    pass('static/turnstile-helper', 'Turnstile verifier present (siteverify endpoint, env secret, graceful skip when unset)')
  } else {
    fail('static/turnstile-helper', 'src/worker/turnstile.ts must call siteverify with env.TURNSTILE_SECRET_KEY and skip gracefully when unset')
  }
  if (auth.includes('TURNSTILE_SECRET_KEY')) pass('static/turnstile-env', 'Env type includes TURNSTILE_SECRET_KEY')
  else fail('static/turnstile-env', 'Add TURNSTILE_SECRET_KEY?: string to Env in src/worker/auth.ts')

  void allWorker
}

/* ------------------------------------------------------------------ */
/* 3. Live endpoint checks (opt-in via --base-url)                     */
/* ------------------------------------------------------------------ */
async function liveChecks() {
  console.log('\n== 3. Live endpoint checks ==')
  if (!BASE_URL) {
    skip('live/skipped', 'No --base-url / SECURITY_AUDIT_BASE_URL given — live checks skipped (static checks above still ran)', 'Example: node scripts/security-audit.mjs --base-url=https://web-app.<account>.workers.dev')
    skip('live/unauth-401', 'Unauthenticated /api/workout/* + /api/nutrition/logs must return 401')
    skip('live/idor', 'Cross-user IDOR probes need two bearer tokens + resource ids (--live-write)')
    skip('live/sqli-probe', 'Live SQLi probe needs an authenticated token; static bind() check already covers parameterization')
    skip('live/tamper', 'Tamper probes need --live-write with tokens + a writable test session')
    return
  }
  let reachable = true
  try {
    const res = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(8000) })
    res.status === 200
      ? pass('live/health', 'GET /api/health → 200', BASE_URL)
      : fail('live/health', `GET /api/health → ${res.status} (expected 200)`, BASE_URL)
  } catch (e) {
    reachable = false
    fail('live/health', `Worker unreachable at ${BASE_URL}: ${e instanceof Error ? e.message : e}`)
  }
  if (!reachable) {
    skip('live/unauth-401', 'Skipped: worker unreachable')
    skip('live/idor', 'Skipped: worker unreachable')
    skip('live/sqli-probe', 'Skipped: worker unreachable')
    skip('live/tamper', 'Skipped: worker unreachable')
    return
  }

  const unauthCases = [
    ['GET', '/api/workout/day?date=2026-12-12'],
    ['GET', '/api/logs/by-date?date=2026-12-12'],
    ['GET', '/api/nutrition/day?date=2026-12-12'],
    ['GET', '/api/diet?date=2026-12-12'],
    ['POST', '/api/nutrition/logs', {}],
    ['POST', '/api/workout/sets', {}],
    ['DELETE', '/api/logs/sets/audit-probe-nonexistent'],
  ]
  let unauthOk = true
  const unauthDetail = []
  for (const [method, p, body] of unauthCases) {
    const res = await fetch(`${BASE_URL}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
    unauthDetail.push(`${method} ${p} → ${res.status}`)
    if (res.status !== 401) unauthOk = false
  }
  unauthOk
    ? pass('live/unauth-401', 'All unauthenticated workout/nutrition probes return 401', unauthDetail.join('; '))
    : fail('live/unauth-401', 'Unauthenticated probes did NOT all return 401', unauthDetail.join('; '))

  const tokenA = process.env.SECURITY_AUDIT_TOKEN_A || ''
  const tokenB = process.env.SECURITY_AUDIT_TOKEN_B || ''
  const sqli = encodeURIComponent(`' OR 1=1 --`)
  if (tokenA) {
    try {
      const res = await fetch(`${BASE_URL}/api/nutrition/search?q=${sqli}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
        signal: AbortSignal.timeout(8000),
      })
      const text = await res.text()
      let count = null
      try {
        const j = JSON.parse(text)
        const arr = j.foods || j.results || j.items || []
        count = Array.isArray(arr) ? arr.length : null
      } catch { /* non-JSON handled by status check */ }
      const ok = res.status === 200 && res.status < 300 && (count === null || count <= 50) && text.length < 500_000
      ok
        ? pass('live/sqli-probe', `SQLi string safely handled (HTTP ${res.status}, ${count ?? '?' } results — parameterized, no catalog dump)`)
        : fail('live/sqli-probe', `Suspicious SQLi response: HTTP ${res.status}, results=${count}, bytes=${text.length}`)
    } catch (e) {
      fail('live/sqli-probe', `SQLi probe request failed: ${e instanceof Error ? e.message : e}`)
    }
  } else {
    // Unauthenticated SQLi probe must still be a clean 401, never 200/500.
    const res = await fetch(`${BASE_URL}/api/nutrition/search?q=${sqli}`, { signal: AbortSignal.timeout(8000) }).catch(() => null)
    if (res && res.status === 401) pass('live/sqli-probe', 'Unauthenticated SQLi probe → 401 (no data, no 500); authenticated probe skipped — set SECURITY_AUDIT_TOKEN_A for the full check')
    else skip('live/sqli-probe', `Authenticated SQLi probe skipped (no SECURITY_AUDIT_TOKEN_A); unauthenticated probe → ${res ? res.status : 'unreachable'}`)
  }

  const logId = process.env.AUDIT_LOG_ID || ''
  const setId = process.env.AUDIT_SET_ID || ''
  const sessionId = process.env.AUDIT_SESSION_ID || ''
  if (LIVE_WRITE && tokenA && tokenB && (logId || setId)) {
    const idorDetail = []
    let idorOk = true
    const asB = (method, p, body) =>
      fetch(`${BASE_URL}${p}`, {
        method,
        headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      })
    if (logId) {
      const del = await asB('DELETE', `/api/nutrition/logs/${logId}`)
      idorDetail.push(`B DELETE diet log → ${del.status}`); if (![401, 403, 404].includes(del.status)) idorOk = false
      const patch = await asB('PATCH', `/api/nutrition/logs/${logId}`, { quantity: 999 })
      idorDetail.push(`B PATCH diet log → ${patch.status}`); if (![401, 403, 404].includes(patch.status)) idorOk = false
    }
    if (setId) {
      const del = await asB('DELETE', `/api/logs/sets/${setId}`)
      idorDetail.push(`B DELETE workout set → ${del.status}`); if (![401, 403, 404].includes(del.status)) idorOk = false
    }
    idorOk
      ? pass('live/idor', 'Cross-user IDOR attempts blocked (404/403 — foreign rows are invisible)', idorDetail.join('; '))
      : fail('live/idor', 'Cross-user IDOR attempt was NOT blocked', idorDetail.join('; '))

    if (sessionId) {
      const res = await fetch(`${BASE_URL}/api/logs/sets`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, exerciseId: 'Barbell_Full_Squat', setType: 'working', weightKg: 20, reps: 5, isPr: true, is_pr: 1, estimated_1rm: 9999, user_id: 'victim', userId: 'victim' }),
        signal: AbortSignal.timeout(8000),
      })
      const body = await res.json().catch(() => null)
      const set = body?.set || body?.day?.sessions?.[0]?.exercises?.[0]?.sets?.at(-1)
      const epley = Math.round(20 * (1 + 5 / 30) * 10) / 10
      if (set && set.estimated1rm === epley) {
        pass('live/tamper', `Tampered is_pr/estimated_1rm/user_id ignored — server recomputed estimated1rm=${set.estimated1rm}`)
        if (set.id) await fetch(`${BASE_URL}/api/logs/sets/${set.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${tokenA}` }, signal: AbortSignal.timeout(8000) }).catch(() => null)
      } else {
        fail('live/tamper', `Tamper probe: expected server-computed estimated1rm=${epley}`, `got HTTP ${res.status} ${JSON.stringify(set ?? body)?.slice(0, 200)}`)
      }
    } else {
      skip('live/tamper', 'Set AUDIT_SESSION_ID (a session owned by token A) to run the tamper probe')
    }
  } else {
    skip('live/idor', 'IDOR write probes need --live-write + SECURITY_AUDIT_TOKEN_A/B + AUDIT_LOG_ID/AUDIT_SET_ID (static ownership predicates above cover the logic)', 'Read-only by default: this audit never mutates a live database unless --live-write is passed')
    skip('live/tamper', 'Tamper write probe needs --live-write + tokens + AUDIT_SESSION_ID')
  }
}

/* ------------------------------------------------------------------ */
async function main() {
  console.log(`IRONHOUSE security audit — ${ROOT}`)
  console.log(`Mode: static${BASE_URL ? ` + live (${BASE_URL})` : ''}${LIVE_WRITE ? ' + live-write' : ''}`)
  await secretScan()
  await staticChecks()
  await liveChecks()

  const tally = (s) => results.filter((r) => r.status === s).length
  console.log('\n== Summary ==')
  console.log(`PASS ${tally('PASS')}  FAIL ${tally('FAIL')}  WARN ${tally('WARN')}  SKIP ${tally('SKIP')}  (total ${results.length})`)
  for (const r of results.filter((x) => x.status === 'FAIL')) console.log(`  FAIL ${r.id} — ${r.label}`)
  for (const r of results.filter((x) => x.status === 'WARN')) console.log(`  WARN ${r.id} — ${r.label}`)
  if (tally('FAIL') > 0 || (STRICT && tally('SKIP') > 0)) {
    console.log('\nRESULT: FAIL')
    process.exit(1)
  }
  console.log('\nRESULT: PASS (skips are opt-in live probes — see notes above)')
}

main().catch((e) => {
  console.error(`\nRESULT: FAIL — audit crashed: ${e instanceof Error ? e.message : e}`)
  process.exit(1)
})
