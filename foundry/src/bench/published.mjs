/**
 * The spend the docs quote, held to the code that produces it.
 *
 * `docs/SIZES.md`, `HISTORY.md` and `results/README.md` quote one bill per size
 * class — `run19` for `nano`, `run20` for `micro`, `run21` for `milli` — and until
 * v0.10.1 nothing checked that the committed code still charged them. It did not:
 * reuse was on by default and the published numbers described a program that no
 * longer existed (correction 37).
 *
 * Each class is re-run as a **ledger delta**, because the guard's ledger is
 * process-wide. Its ceiling is per process too (6e10, against 7.96e10 for `micro`
 * plus `milli`), which is why the classes are pinned in separate test files.
 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { runAll } from './suite.mjs'
import { ledgerSnapshot } from '../guard.mjs'

/** The artifact each class's published cost comes from. */
const PUBLISHED_SPEND = Object.freeze({
  nano: '2026-11-28-run19.json',
  micro: '2026-11-28-run20.json',
  milli: '2026-11-28-run21.json',
})

/** Run one class's suite and report what this process charged for it. */
async function measuredSpend(presetName) {
  const file = PUBLISHED_SPEND[presetName]
  const artifact = JSON.parse(await readFile(new URL(`../../results/${file}`, import.meta.url), 'utf8'))
  const before = ledgerSnapshot()
  const fresh = runAll(presetName)
  return {
    file,
    artifact,
    spent: fresh.budget.flops - before.flops,
    counted: fresh.budget.measurements - before.measurements,
    reusedFlops: fresh.budget.avoided.flops - before.avoided.flops,
    refusals: fresh.budget.refusals,
  }
}

/**
 * Assert that a fresh run of `presetName` charges its published bill, to the
 * FLOP and to the measurement, with reuse off.
 */
export async function assertPublishedSpend(presetName) {
  const result = await measuredSpend(presetName)
  const { artifact, file } = result
  assert.equal(artifact.preset, presetName, `${file} did not run at ${presetName}`)
  assert.equal(
    result.spent,
    artifact.budget.flops,
    `the ${presetName} suite no longer charges what ${file} records: ${result.spent} against ${artifact.budget.flops}`,
  )
  assert.equal(
    result.counted,
    artifact.budget.measurements,
    `the ${presetName} suite no longer takes ${artifact.budget.measurements} measurements`,
  )
  assert.equal(result.reusedFlops, 0, 'reuse must be off by default, or the bill above is not the bill the code runs')
  assert.deepEqual(result.refusals, [], `${presetName} hit the guard`)
  return result
}
