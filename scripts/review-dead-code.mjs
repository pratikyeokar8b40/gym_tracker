import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, dirname, extname } from 'node:path'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs']

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...walk(full))
    else if (EXTS.includes(extname(name))) out.push(full)
  }
  return out
}

const files = walk(SRC)
const fileSet = new Set(files)
const imported = new Set()

const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g

function resolveRel(fromFile, spec) {
  if (!spec.startsWith('.')) return null
  const base = resolve(dirname(fromFile), spec)
  for (const cand of [base, ...EXTS.map((e) => base + e), ...EXTS.map((e) => join(base, 'index' + e))]) {
    if (fileSet.has(cand)) return cand
  }
  return null
}

// Also include references from index.html, tests/, scripts/, and root configs.
const entryRoots = [...files]
for (const extraDir of ['tests', 'scripts']) {
  try {
    entryRoots.push(...walk(join(ROOT, extraDir)))
  } catch {
    // ignore missing dir
  }
}

for (const file of entryRoots) {
  const content = readFileSync(file, 'utf8')
  let m
  IMPORT_RE.lastIndex = 0
  while ((m = IMPORT_RE.exec(content))) {
    const spec = m[1] || m[2]
    if (!spec) continue
    const target = resolveRel(file, spec)
    if (target) imported.add(target)
  }
}

// Known entrypoints that are loaded by runtime/bundler rather than imported by another src file.
const ENTRY_SUFFIXES = [
  'src/client/main.tsx',
  'src/worker/index.ts',
  'src/shared/types.ts',
  'src/shared/env.ts',
  'src/client/vite-env.d.ts',
]

const orphans = files
  .filter((f) => !imported.has(f))
  .map((f) => relative(ROOT, f).replace(/\\/g, '/'))
  .filter((rel) => !ENTRY_SUFFIXES.includes(rel))
  .filter((rel) => !rel.startsWith('src/worker/data/'))
  .sort()

if (orphans.length > 0) {
  console.log('Potentially unused source files:')
  for (const o of orphans) console.log('  -', o)
  if (process.argv.includes('--strict')) process.exit(1)
} else {
  console.log(`[PASS] dead-code — 0 orphan source files (${files.length} scanned)`)
}
