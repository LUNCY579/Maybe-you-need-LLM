/**
 * Every quoted figure traces to an artifact and an instance.
 *
 * The v0.6 audit found that the lane table in the docs had been quoted from a
 * lane sweep at 2 × 24 tokens while the matrix ran 3 × 32, and that the cache
 * span had been written as 72× since v0.3 when the artifact says 73.3×. Both are
 * the same class of defect: a number a reader cannot check. So this file checks
 * them — it loads the newest full-matrix artifact, verifies it ran the canonical
 * instance, re-derives each headline count, and fails if a named document stops
 * quoting the artifact's numbers.
 *
 * It is deliberately a *coupling* test: the docs and the artifact are allowed to
 * disagree only if the test fails.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { CANONICAL_TASK, taskSignature } from '../src/surgery.mjs'
import { automatonSequences } from '../src/bench/tasks.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const resultsDir = path.resolve(here, '../results')
const root = path.resolve(here, '..')
const read = (relative) => readFileSync(path.join(root, relative), 'utf8')

/** The newest artifact that ran the whole matrix, the lane sweep and the schedule. */
function newestFullMatrix() {
  const files = readdirSync(resultsDir)
    .filter((name) => /^\d{4}-\d{2}-\d{2}-run\d+\.json$/.test(name))
    .sort()
  for (let i = files.length - 1; i >= 0; i--) {
    const report = JSON.parse(readFileSync(path.join(resultsDir, files[i]), 'utf8'))
    if (report.surgery && report.lanes && report.schedule && report.surgery.widths) {
      return { id: files[i].replace('.json', ''), report }
    }
  }
  throw new Error('no full-matrix artifact in results/')
}

const { id: artifactId, report } = newestFullMatrix()
const canonicalDigest = taskSignature({
  cases: automatonSequences({ n: CANONICAL_TASK.sequences, length: CANONICAL_TASK.length, alphabet: CANONICAL_TASK.alphabet, seed: CANONICAL_TASK.seed }),
  alphabet: CANONICAL_TASK.alphabet,
  seed: CANONICAL_TASK.seed,
}).digest

const rows = report.surgery.rows
const exactAtR = rows.filter((row) => row.accuracy.replantAtRotation === 1).length
const closed = rows.filter((row) => !row.canHost)
const recovered = closed.filter((row) => row.accuracy.replantAtBest === 1).length
const ceilingsBelowOne = rows.filter((row) => row.accuracy.ceiling < 1).length
const byWidth = (width) => rows.filter((row) => row.width === width)

test('the newest artifact ran the canonical instance, and both studies ran the same one', () => {
  assert.equal(report.surgery.task.digest, canonicalDigest, `${artifactId} scored a different task than CANONICAL_TASK`)
  assert.deepEqual(report.surgery.task, {
    alphabet: CANONICAL_TASK.alphabet,
    seed: CANONICAL_TASK.seed,
    sequences: CANONICAL_TASK.sequences,
    length: CANONICAL_TASK.length,
    digest: canonicalDigest,
  })
  // The lane sweep is the same measurement at another offset, so it must be the
  // same instance; that equality is what makes its lane-0 column the matrix's.
  assert.equal(report.lanes.task.digest, canonicalDigest)
  assert.equal(report.lanes.task.length, CANONICAL_TASK.length)
  assert.equal(report.schedule.probe.digest.length, 8)
})

test('the artifact leaves the budget real headroom', () => {
  // v0.7 raised the per-run ceiling from 4e10 to 6e10 because the suite had
  // reached 99% of it. A guard that close to the work refuses the next honest
  // experiment, so the requirement is a margin, not just "it fit".
  const ceiling = report.budget.budget.maxFlopsPerRun
  assert.ok(ceiling >= 6e10, `the per-run ceiling is ${ceiling.toExponential(1)}, which leaves the suite no room`)
  assert.ok(report.budget.flops < 0.8 * ceiling, `${artifactId} spent ${report.budget.flops.toExponential(3)} of ${ceiling.toExponential(1)}`)
  assert.deepEqual(report.budget.refusals, [])
  assert.equal(report.budget.budget.gpuSeconds, 0)
})

test('the headline counts are what the docs say they are', () => {
  assert.deepEqual(report.surgery.widths, [128, 200, 384, 512])
  assert.equal(rows.length, 32)
  assert.equal(exactAtR, 12)
  assert.equal(closed.length, 20)
  assert.equal(recovered, 20)
  assert.equal(ceilingsBelowOne, 0)
  // Every width has the same three exact hosts, which is the width-independence
  // claim itself: it is the count per width, not just the total, that must hold.
  for (const width of report.surgery.widths) {
    assert.equal(byWidth(width).filter((row) => row.accuracy.replantAtRotation === 1).length, 3, `width ${width}`)
  }
})

test('the lane sweep’s lane 0 is the matrix’s re-plant at 0, on every host', () => {
  const laneZero = report.lanes.rows.filter((row) => row.laneOffset === 0)
  assert.equal(laneZero.length, 8)
  for (const lane of laneZero) {
    const cell = rows.find((row) => row.width === 384 && row.host === lane.host)
    assert.ok(cell, `no 384 cell for ${lane.host}`)
    assert.equal(lane.accuracy, cell.accuracy.replantAtZero, `${lane.host}: lane sweep and matrix disagree at lane 0`)
  }
})

test('the schedule is free at an equal budget', () => {
  assert.equal(report.schedule.paramSpread, 0)
  assert.equal(report.schedule.flopSpread, 0)
  const first = report.schedule.rows[0]
  for (const row of report.schedule.rows) {
    assert.equal(row.params, first.params)
    assert.equal(row.flopsPerToken, first.flopsPerToken)
    assert.equal(row.cacheAt8192, first.cacheAt8192)
  }
  assert.ok(report.schedule.signalSpread > 0 && report.schedule.signalSpread < 0.02)
})

test('the size class is in the artifact, and it agrees with the sweep', () => {
  // D27's claim, asserted rather than quoted: the class width is a width, so on
  // the same task it must not move a single verdict column.
  const s = report.sizeClass
  assert.ok(s, `${artifactId} has no sizeClass section`)
  assert.equal(s.preset, report.preset)
  assert.equal(s.dModel, { nano: 96, micro: 160, milli: 320 }[report.preset], 'the class width is the preset dModel')
  assert.equal(s.task.digest, canonicalDigest)
  assert.equal(s.rows.length, 8)
  assert.equal(s.rows.filter((row) => row.accuracy.replantAtRotation === 1).length, 3)
  assert.equal(s.rows.filter((row) => row.accuracy.ceiling < 1).length, 0)
  assert.equal(s.rows.filter((row) => !row.canHost && row.accuracy.replantAtBest === 1).length, 5)
  for (const row of s.rows) {
    const cell = rows.find((r) => r.width === 384 && r.host === row.host)
    assert.ok(cell, `no 384 cell for ${row.host}`)
    // The lane verdicts are what the rule predicts and must not move with width;
    // the copy is allowed to (Gemma at 96, stated in docs/SIZES.md).
    for (const key of ['replantAtZero', 'replantAtRotation', 'replantAtBest', 'ceiling']) {
      assert.equal(row.accuracy[key], cell.accuracy[key], `${row.host} ${key}: the width moved a verdict`)
    }
  }
})

test('a reduced grid is declared, not hidden', () => {
  // The milli class cannot run nano's grid inside the per-run ceiling, so it
  // runs a smaller one — declared in code, printed in the artifact, and attached
  // to the studies it governs. A number without its grid is the defect this
  // whole file exists to catch.
  assert.equal(report.grid.reduced, true, `${artifactId} is a reduced class and must say so`)
  assert.ok(report.grid.note.length > 20)
  const effective = report.grid.effective
  assert.ok(effective, 'the artifact must record the grid it actually ran')
  assert.ok(effective.induction.sequences < 24, 'a reduced class must declare the reduction it made')
  assert.equal(report.induction.sequences, effective.induction.sequences)
  assert.equal(report.depth.sequences, effective.depth.sequences)
  assert.equal(report.motifs.length, effective.motifs.length)
  assert.equal(report.motifs.sequences, effective.motifs.sequences)
  assert.equal(report.retrieval.rows[0].byPairs.length, effective.retrieval.pairCounts.length)
})

test('every document quotes the artifact it is quoting from', () => {
  const figures = {
    'ARCHITECTURE.md': ['f830c40c', '12 of 32', '0.98', '3.10', '58.6', '320', 'D27'],
    'docs/DISCOVERIES.md': ['f830c40c', '12 of 32', '0.98', '3.10', '58.6', '6,432,184', '437 KB', '73.3×', '88.4×', 'D27'],
    'docs/SURGERY.md': ['f830c40c', '58.6', '73×', '88.4×', '320'],
    'docs/BENCHMARKS.md': ['f830c40c', '12 of 32', '58.6', '6,432,184', '437 KB', '7e6ea278', '4.57 × 10¹⁰'],
    'README.md': ['f830c40c', '12 of 32', '0.98', '3.10', '58.6', '73×', 'D27'],
    '../STATUS.md': ['f830c40c', '12 of 32', '0.98', '3.10', '58.6', '73×', '88.4×', '4.57 × 10¹⁰'],
    'results/README.md': ['f830c40c', '7e6ea278', 'milli', '4.571'],
    'docs/SIZES.md': ['f830c40c', '106.1×', 'grid artefact', 'MATCHED_GRID'],
  }
  for (const [file, needles] of Object.entries(figures)) {
    const text = read(file)
    for (const needle of needles) {
      assert.ok(text.includes(needle), `${file} no longer quotes \`${needle}\`, which ${artifactId} reports`)
    }
  }
})

test('no live document still quotes the superseded cache span', () => {
  const live = [
    'ARCHITECTURE.md',
    'docs/DISCOVERIES.md',
    'docs/SURGERY.md',
    'docs/BENCHMARKS.md',
    'README.md',
    '../STATUS.md',
    'results/README.md',
  ]
  for (const file of live) {
    assert.ok(!read(file).includes('72×'), `${file} still says 72×; the artifact says 73.3× (21 KB → 1.50 MiB)`)
  }
})

test('the numbers in the artifact are the numbers in its own tables', () => {
  // A light transcription check on the two figures most often retyped by hand:
  // the cache span at 384 and Phi's lane-0 score.
  const caches = byWidth(384).map((row) => row.cacheAt512)
  assert.equal(Math.min(...caches), 21504)
  assert.equal(Math.max(...caches), 1575936)
  assert.ok(Math.max(...caches) / Math.min(...caches) > 73 && Math.max(...caches) / Math.min(...caches) < 74)
  const phi = rows.find((row) => row.host === 'phi' && row.width === 384)
  assert.equal((phi.accuracy.replantAtZero * 100).toFixed(1), '58.6')
  assert.equal((phi.accuracy.replantAtRotation * 100).toFixed(1), '100.0')
  const qwen = rows.find((row) => row.host === 'qwen' && row.width === 384)
  assert.equal((qwen.accuracy.replantAtZero * 100).toFixed(1), '63.8')
  assert.equal(qwen.accuracy.replantAtRotation, null)
})
