/**
 * `docs/FRONTIER.md` is generated, never typed.
 *
 * `node src/frontier.mjs --write` renders the page from `frontierStudy()`;
 * `--check` renders it again and fails if the committed page differs, and
 * `test/frontier.test.mjs` runs the same comparison so a hand-edited verdict
 * cannot survive a test run.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { frontierStudy, renderFrontier } from './bench/frontier.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'docs/FRONTIER.md')
const mode = process.argv.includes('--check') ? 'check' : 'write'

const study = frontierStudy()
const page = renderFrontier(study)

if (mode === 'check') {
  let committed = ''
  try {
    committed = readFileSync(file, 'utf8')
  } catch {
    console.error('docs/FRONTIER.md is missing: run `node src/frontier.mjs --write`')
    process.exit(1)
  }
  if (committed !== page) {
    console.error('docs/FRONTIER.md is stale: run `node src/frontier.mjs --write`')
    process.exit(1)
  }
  console.log(`docs/FRONTIER.md is current: ${study.rows.length} rows, ${study.confirmed} confirmed, ${study.refuted} refuted`)
} else {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, page)
  console.log(
    `wrote docs/FRONTIER.md: ${study.rows.length} rows, ${study.confirmed} confirmed, ${study.refuted} refuted, ` +
      `${study.budget.flops.toExponential(2)} FLOP in ${study.budget.measurements} measures`,
  )
}
