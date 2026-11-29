/**
 * The reproducibility check: the whole four-width planting matrix, twice, with
 * the second pass visiting the hosts in a different order.
 *
 * Why this file exists. v0.4 read two runs of this same matrix as evidence of
 * nondeterminism. They were not: run07 scored 6 × 40-token sequences and run08
 * scored 3 × 32-token ones, and a shorter task with fewer sequences is a
 * different measurement (Phi at lane 0 is 0.68711656… on the first and
 * 0.58620689… on the second, to the last digit, every time). The lesson is not
 * "seed harder" — it is that a score does not carry its own task. So:
 *
 * - every study now reports a `task` signature (alphabet, seed, sizes, digest),
 *   and `assertSameTask` refuses to compare two that differ;
 * - this script proves order- and process-independence the hard way, cell by
 *   cell, at full precision rather than "close enough".
 *
 * Usage:
 *   node src/bench/verify.mjs            two passes (natural, reversed), compared
 *   node src/bench/verify.mjs --order=shuffled   the same against a fixed shuffle
 *   node src/bench/verify.mjs --one      one pass, printing a digest to diff
 *                                        against another process's
 *
 * Budget: one full pass is ~1.8 × 10¹⁰ FLOP; two fit in one process under the
 * 6 × 10¹⁰ per-run ceiling, and so would a third. The cross-process check still
 * runs `--one` in separate processes, because a second process is a stronger
 * claim than a second pass. No GPU, no gradient, no checkpoint: the same forward
 * pass over the same shape.
 */

import { assertCpuOnly, ledgerSnapshot, BUDGET } from '../guard.mjs'
import { SURGERY_HOSTS, surgeryStudy, assertSameTask } from '../surgery.mjs'

const HOST_IDS = SURGERY_HOSTS.map((host) => host.id)

/** A fixed permutation, written down so the shuffle is itself reproducible. */
const SHUFFLED = ['phi', 'mosaic', 'internlm', 'qwen', 'stablelm', 'llama', 'gptoss', 'gemma']

function orderFor(name) {
  if (name === 'natural') return HOST_IDS
  if (name === 'reversed') return [...HOST_IDS].reverse()
  if (name === 'shuffled') return SHUFFLED
  throw new Error(`unknown order ${name}: natural, reversed or shuffled`)
}

/** FNV-1a over a string, hex — the same hash the task fingerprint uses. */
function fnv(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Cells in a canonical order, so the digest cannot depend on visit order. */
function canonical(study) {
  return study.rows
    .slice()
    .sort((a, b) => a.width - b.width || (a.host < b.host ? -1 : a.host > b.host ? 1 : 0))
}

/**
 * One cell's full content, at full precision. Every column the study reports is
 * in here, so a digest that matches means the matrix matches — not just its
 * accuracies.
 */
function cellLine(row) {
  return [
    row.width,
    row.host,
    row.accuracy.copy,
    row.accuracy.replantAtZero,
    row.accuracy.replantAtRotation,
    row.accuracy.replantAtBest,
    row.accuracy.ceiling,
    row.params,
    row.flopsPerToken,
    row.cacheAt512,
  ].join('|')
}

function digestOf(study) {
  return fnv(canonical(study).map(cellLine).join('\n'))
}

function runPass(order) {
  const study = surgeryStudy({ hostOrder: orderFor(order) })
  return { order, study, digest: digestOf(study) }
}

function main() {
  assertCpuOnly()
  const args = new Set(process.argv.slice(2))
  const orderArg = process.argv.find((arg) => arg.startsWith('--order='))?.split('=')[1]

  if (args.has('--one')) {
    const pass = runPass(orderArg ?? 'natural')
    const { task } = pass.study
    console.log(
      `matrix ${pass.digest} cells ${pass.study.rows.length} task ${task.digest} ${task.sequences}x${task.length} order ${pass.order}`,
    )
    return
  }

  const first = runPass('natural')
  const second = runPass(orderArg ?? 'reversed')
  assertSameTask(first.study.task, second.study.task, { aName: 'pass 1', bName: 'pass 2' })

  const a = canonical(first.study)
  const b = canonical(second.study)
  let mismatch = null
  for (let i = 0; i < a.length; i++) {
    if (cellLine(a[i]) !== cellLine(b[i])) {
      mismatch = { at: `${a[i].width} ${a[i].host}`, first: cellLine(a[i]), second: cellLine(b[i]) }
      break
    }
  }

  const report = [
    `task      ${first.study.task.sequences} x ${first.study.task.length} tokens, alphabet ${first.study.task.alphabet}, seed ${first.study.task.seed}, digest ${first.study.task.digest}`,
    `pass 1    ${first.digest}  (${first.order})`,
    `pass 2    ${second.digest}  (${second.order})`,
    `cells     ${a.length} ${mismatch ? `— first mismatch at ${mismatch.at}` : 'identical, every column, full precision'}`,
    `guards    gpu ${BUDGET.gpuSeconds}s, gradients 0, ${ledgerSnapshot().flops.toExponential(3)} of ${BUDGET.maxFlopsPerRun.toExponential(1)} FLOP`,
  ]
  console.log(report.join('\n'))
  if (mismatch) {
    console.log(`\n${mismatch.first}\n${mismatch.second}`)
    process.exitCode = 1
  }
}

main()
