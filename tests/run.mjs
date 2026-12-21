// Runs every tests/*.test.ts file with tsx. Usage: npm test
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const files = readdirSync(join(root, 'tests')).filter((name) => name.endsWith('.test.ts')).sort()
const nodePath = [join(root, 'tests', 'stubs'), process.env.NODE_PATH].filter(Boolean).join(delimiter)
let failed = 0
for (const file of files) {
  console.log(`\n# ${file}`)
  const result = spawnSync(process.execPath, [join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), '--tsconfig', join(root, 'tsconfig.json'), join(root, 'tests', file)], {
    stdio: 'inherit',
    env: { ...process.env, NODE_PATH: nodePath },
  })
  if (result.status !== 0) failed++
}
console.log(failed ? `\n${failed} test file(s) FAILED` : `\nAll ${files.length} test files passed`)
process.exit(failed ? 1 : 0)
