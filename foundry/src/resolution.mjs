/**
 * `docs/RESOLUTION.md` is generated, never typed.
 *
 * `node src/resolution.mjs --write` renders the page from
 * `resolutionStudy()`; `--check` renders it again and fails if the committed page
 * differs. `test/resolution.test.mjs` runs the same comparison, so a hand-edited
 * number cannot survive a test run.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolutionStudy, renderResolution } from './bench/resolution.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'docs/RESOLUTION.md')
const mode = process.argv.includes('--check') ? 'check' : 'write'

const study = resolutionStudy()
const page = renderResolution(study)

if (mode === 'check') {
  let committed = ''
  try {
    committed = readFileSync(file, 'utf8')
  } catch {
    console.error('docs/RESOLUTION.md is missing: run `node src/resolution.mjs --write`')
    process.exit(1)
  }
  if (committed !== page) {
    console.error('docs/RESOLUTION.md is stale: run `node src/resolution.mjs --write`')
    process.exit(1)
  }
  console.log(`docs/RESOLUTION.md is current: ${study.draws} draws, ${(study.resolution * 100).toFixed(1)} points`)
} else {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, page)
  console.log(
    `wrote docs/RESOLUTION.md: ${study.draws} draws at ${study.preset}, ` +
      `${(study.resolution * 100).toFixed(1)} points resolved, ${study.budget.flops.toExponential(2)} FLOP in ${study.budget.measurements} measures`,
  )
}
