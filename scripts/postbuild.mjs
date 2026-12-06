import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
clean(fileURLToPath(new URL('../dist', import.meta.url)))

// Removing the .map files leaves the Worker bundle pointing at a source map
// that no longer exists, and Wrangler refuses to upload that dangling path.
const webApp = fileURLToPath(new URL('../dist/web_app', import.meta.url))
for (const file of readdirSync(webApp)) {
  if (!file.endsWith('.js')) continue
  const path = join(webApp, file)
  const code = readFileSync(path, 'utf8')
  const stripped = code.replace(/\n?\/\/# sourceMappingURL=\S+/g, '')
  if (stripped !== code) writeFileSync(path, stripped)
}
