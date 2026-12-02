/**
 * The spend the docs quote, held to the code that produces it.
 *
 * `docs/SIZES.md`, `HISTORY.md` and `results/README.md` quote one bill per size
 * class — `run19` for `nano`, `run20` for `micro`, `run21` for `milli` — and until
 * v0.10.1 nothing checked that the committed code still charged them. It did not:
 * reuse was on by default, and the published numbers described a program that no
 * longer existed (correction 37).
 *
 * So each class is re-run here and its ledger held to its artifact. The run is
 * measured as a **delta**, because the guard's ledger is process-wide and earlier
 * measurements in the same process are not this suite's:
 *
 *     spent = fresh.budget.flops - before.flops
 *
 * The guard's per-run ceiling is also per process (6e10), which is why the three
 * classes are pinned in three test files rather than one: `micro` and `milli`
 * alone sum to 7.96e10, so a second suite in the same process would be *refused*
 * before it ran. `node --test` gives each file its own process, which is the
 * isolation the ceiling already assumes.
 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { runAll } from './suite.mjs'
import { ledgerSnapshot } from '../guard.mjs'

/** The artifact each class's published cost comes from, and the class it ran at. */
export const PUBLISHED_SPEND = Object.freeze({
  nano: '2026-11-28-run19.json',
  micro: '2026-11-28-run20.json',
  milli: '2026-11-28-run21.json',
})

/** Run one class's suite and report what this process charged for it. */
export async function measuredSpend(presetName) {
  const file = PUBLISHED_SPEND[presetName]
  if (file === undefined) throw new Error(`no published spend for ${presetName}`)
  const artifact = JSON.parse(await readFile(new URL(`../../results/${file}`, import.meta.url), 'utf8'))
  const before = ledgerSnapshot()
  const fresh = runAll(presetName)
  return {
    presetName,
    file,
    artifact,
    spent: fresh.budget.flops - before.flops,
    counted: fresh.budget.measurements - before.measurements,
    reusedFlops: fresh.budget.avoided.flops - before.avoided.flops,
    reuseCount: fresh.budget.avoided.reuses - before.avoided.reuses,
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
  assert.equal(result.reuseCount, 0, 'no cell may be resumed or skipped by default')
  assert.deepEqual(result.refusals, [], `${presetName} hit the guard`)
  return result
}
