// Launch Vitest with a canonical Windows working directory.
//
// From Git Bash, process.cwd() is `d:\...` (lowercase drive), while Vite's module
// runner resolves external packages as `file:///D:/...`. The same `vitest` module
// is then evaluated twice — the worker's runner state is set on one copy and the
// test file imports the other — so every suite dies with
// "Vitest failed to find the runner" before any test executes. Spawning from the
// uppercase path keeps a single module instance. Native shells/CI are unaffected.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cwd = process.platform === 'win32' && /^[a-z]:/.test(root)
  ? root[0].toUpperCase() + root.slice(1)
  : root
// Keep the CLI path relative: resolving it against the normalized cwd also gives it
// an uppercase drive letter, so Node evaluates vitest from exactly one URL.
const bin = 'node_modules/vitest/vitest.mjs'

const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], {
  cwd,
  stdio: 'inherit',
  env: process.env,
})
if (result.error) {
  console.error(result.error)
  process.exit(1)
}
process.exit(result.status ?? 1)
