import { spawnSync } from 'node:child_process'

const isWin = process.platform === 'win32'

function run(label, cmd, args) {
  console.log(`\n==> ${label}`)
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: isWin,
  })
  if (res.status !== 0) {
    console.error(`[FAIL] ${label} (exit ${res.status ?? 1})`)
    process.exit(res.status || 1)
  }
  console.log(`[PASS] ${label}`)
}

const hasBun = spawnSync(isWin ? 'where.exe' : 'which', ['bun'], { stdio: 'ignore' }).status === 0

run('TypeScript check (client + worker)', 'npm', ['run', 'typecheck'])
run('Dead-code / orphan file check', 'node', ['scripts/review-dead-code.mjs', '--strict'])
if (hasBun) {
  run('Critical test suite', 'bun', ['test', 'tests/critical.test.ts'])
} else {
  run('Critical test suite', 'npx', ['--yes', 'bun', 'test', 'tests/critical.test.ts'])
}
run('Security audit', 'node', ['scripts/security-audit.mjs'])

console.log('\n[PASS] All automated review checks passed.')
