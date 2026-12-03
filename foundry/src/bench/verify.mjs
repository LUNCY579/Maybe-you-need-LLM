/**
 * The reproducibility check: a planting matrix, twice, with the second pass
 * visiting the hosts in a different order.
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
 * Two host sets are measured by the same `surgeryStudy`:
 *
 * - `surgery` (the default) — the eight published hosts, whose digest
 *   `c69dc2a6` every artifact and every doc figure is stated on;
 * - `portability` (Phase D) — ten geometries: the eight plus DeepSeek's MLA and
 *   Gemma 2's sliding window. Its cells are built by the same function on the
 *   same task, so a host cannot mean one thing in the published matrix and
 *   another in the portability pass. Its canonical digest is `446d2ae3`, and it is
 *   **pinned**: `PORTABILITY_PIN` records it, and this script refuses a canonical
 *   run that does not reproduce it — as `test/portability.test.mjs` does too.
 *
 * Usage:
 *   node src/bench/verify.mjs                     two passes (natural, reversed)
 *   node src/bench/verify.mjs --order=shuffled    the same against a fixed shuffle
 *   node src/bench/verify.mjs --one               one pass, printing a digest to
 *                                                 diff against another process's
 *   node src/bench/verify.mjs --one --hosts=portability
 *                                                 the ten-host sweep, one digest
 *
 * Budget: one full pass of the eight is ~1.8 × 10¹⁰ FLOP and one of the ten is
 * ~2.25 × 10¹⁰; two fit in one process under the 6 × 10¹⁰ per-run ceiling, and so
 * would a third. The cross-process check still runs `--one` in separate
 * processes, because a second process is a stronger claim than a second pass. No
 * GPU, no gradient, no checkpoint: the same forward pass over the same shape.
 */

import { assertCpuOnly, ledgerSnapshot, BUDGET } from '../guard.mjs'
import {
  SURGERY_HOSTS,
  PORTABILITY_HOSTS,
  surgeryStudy,
  portabilityStudy,
  matrixDigest,
  assertSameTask,
  assertPinnedDigest,
  isCanonicalTask,
} from '../surgery.mjs'

/**
 * The host sets. Each carries its own fixed shuffle, written down so the shuffle
 * is itself reproducible — a permutation generated at run time would be a second
 * variable in a check whose whole point is one.
 */
const HOST_SETS = {
  surgery: {
    hosts: SURGERY_HOSTS,
    shuffled: ['phi', 'mosaic', 'internlm', 'qwen', 'stablelm', 'llama', 'gptoss', 'gemma'],
    study: (options) => surgeryStudy(options),
  },
  portability: {
    hosts: PORTABILITY_HOSTS,
    shuffled: ['gemma2', 'phi', 'mla', 'mosaic', 'internlm', 'qwen', 'stablelm', 'llama', 'gptoss', 'gemma'],
    study: (options) => portabilityStudy(options),
  },
}

function setFor(name) {
  const set = HOST_SETS[name]
  if (!set) throw new Error(`unknown host set ${name}: ${Object.keys(HOST_SETS).join(' or ')}`)
  return set
}

function orderFor(name, set) {
  const ids = set.hosts.map((host) => host.id)
  if (name === 'natural') return ids
  if (name === 'reversed') return [...ids].reverse()
  if (name === 'shuffled') return set.shuffled
  throw new Error(`unknown order ${name}: natural, reversed or shuffled`)
}

/** Cells in a canonical order, so the digest cannot depend on visit order. */
function canonical(study) {
  return study.rows
    .slice()
    .sort((a, b) => a.width - b.width || (a.host < b.host ? -1 : a.host > b.host ? 1 : 0))
}

/** One cell's full content, at full precision — the same line `matrixDigest` hashes. */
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

function runPass(order, set) {
  const study = set.study({ hostOrder: orderFor(order, set) })
  return { order, study, digest: matrixDigest(study) }
}

/**
 * Check the pin where it is claimed, and nowhere else.
 *
 * A digest is the fingerprint of *these* cells on *this* task, so `446d2ae3` on a
 * 2 × 24 run would be the wrong number rather than a passing check. Only the
 * portability set on the canonical instance has a pin; any other run prints its
 * digest and is compared by hand.
 */
function checkPin(pass) {
  if (pass.study.label !== 'portability' || !isCanonicalTask(pass.study)) return null
  const pinned = assertPinnedDigest(pass.study)
  console.log(
    `pin       ${pinned.digest} reproduced: ${pinned.cells} cells, ${pinned.hosts} hosts x ${pinned.widths} widths, task ${pinned.task}`,
  )
  return pinned
}

function main() {
  assertCpuOnly()
  const args = new Set(process.argv.slice(2))
  const orderArg = process.argv.find((arg) => arg.startsWith('--order='))?.split('=')[1]
  const hostsArg = process.argv.find((arg) => arg.startsWith('--hosts='))?.split('=')[1] ?? 'surgery'
  const set = setFor(hostsArg)

  if (args.has('--one')) {
    const pass = runPass(orderArg ?? 'natural', set)
    const { task } = pass.study
    console.log(
      `matrix ${pass.digest} cells ${pass.study.rows.length} task ${task.digest} ${task.sequences}x${task.length} hosts ${pass.study.label} order ${pass.order}`,
    )
    checkPin(pass)
    return
  }

  const first = runPass('natural', set)
  const second = runPass(orderArg ?? 'reversed', set)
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
    `hosts     ${first.study.rows.length / first.study.widths.length} of set ${first.study.label}, ${first.study.widths.length} widths`,
    `pass 1    ${first.digest}  (${first.order})`,
    `pass 2    ${second.digest}  (${second.order})`,
    `cells     ${a.length} ${mismatch ? `— first mismatch at ${mismatch.at}` : 'identical, every column, full precision'}`,
    `guards    gpu ${BUDGET.gpuSeconds}s, gradients 0, ${ledgerSnapshot().flops.toExponential(3)} of ${BUDGET.maxFlopsPerRun.toExponential(1)} FLOP, ${ledgerSnapshot().measurements} measures`,
  ]
  console.log(report.join('\n'))
  checkPin(first)
  checkPin(second)
  if (mismatch) {
    console.log(`\n${mismatch.first}\n${mismatch.second}`)
    process.exitCode = 1
  }
}

main()
