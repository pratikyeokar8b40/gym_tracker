import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

// The uploader accepts dedicated public output, without metadata/source maps.
function clean(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.name.startsWith('.') || entry.name.endsWith('.map'))
      rmSync(path, { recursive: true, force: true })
    else if (entry.isDirectory()) clean(path)
  }
}
const dist = fileURLToPath(new URL('../dist', import.meta.url))
if (existsSync(dist)) clean(dist)

// The CSS minifier writes `(width<=760px)`. Android WebViews older than
// Chrome 104 ignore that form, so the phone got the desktop layout, a page
// wider than the screen, and no scrolling. Write the classic form back.
const assets = fileURLToPath(new URL('../dist/client/assets', import.meta.url))
if (existsSync(assets)) {
  for (const file of readdirSync(assets)) {
    if (!file.endsWith('.css')) continue
    const path = join(assets, file)
    const css = readFileSync(path, 'utf8')
    const fixed = css
      .replace(/\(width<=([\d.]+)(px|em|rem)\)/g, '(max-width: $1$2)')
      .replace(/\(width>=([\d.]+)(px|em|rem)\)/g, '(min-width: $1$2)')
    if (fixed !== css) writeFileSync(path, fixed)
  }
}

// Removing the .map files leaves the Worker bundle pointing at a source map
// that no longer exists, and Wrangler refuses to upload that dangling path.
// The Vercel build (vite.vercel.config.ts) only emits dist/client, so this
// Worker-only step has nothing to do there.
const webApp = fileURLToPath(new URL('../dist/web_app', import.meta.url))
if (existsSync(webApp)) {
  for (const file of readdirSync(webApp)) {
    if (!file.endsWith('.js')) continue
    const path = join(webApp, file)
    const code = readFileSync(path, 'utf8')
    const stripped = code.replace(/\n?\/\/# sourceMappingURL=\S+/g, '')
    if (stripped !== code) writeFileSync(path, stripped)
  }
}

// Emit a tiny build stamp so BOTH Web/PWA and Capacitor Android detect every
// live deploy automatically (even when sw.js or versionCode didn't change).
const clientDir = fileURLToPath(new URL('../dist/client', import.meta.url))
if (existsSync(clientDir)) {
  const builtAt = Date.now()
  writeFileSync(
    join(clientDir, 'version.json'),
    JSON.stringify({ buildId: String(builtAt), builtAt }),
  )
}
