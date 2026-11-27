/**
 * The kernel algorithm, checked. The launch is not checked, because nothing
 * here may launch: what is verified is the recurrence the CUDA file is written
 * around, and the bucketing the Triton file is written around.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { attentionNaive } from '../src/linalg.mjs'
import { windowAttentionRow, moeBuckets, moeGather } from '../src/kernels/reference.mjs'
import { streamFor, randn } from '../src/rng.mjs'

function rows(n, d, seed) {
  const rng = streamFor(seed, 2)
  return Array.from({ length: n }, () => {
    const row = new Float64Array(d)
    for (let i = 0; i < d; i++) row[i] = randn(rng)
    return row
  })
}

test('the fused windowed row equals the naive row, for every sink and window', () => {
  const T = 21
  const D = 6
  const q = rows(T, D, 31)
  const k = rows(T, D, 32)
  const v = rows(T, D, 33)
  for (const position of [0, 1, 7, 20]) {
    for (const window of [1, 3, 8, Infinity]) {
      for (const sink of [-Infinity, -3, 0, 2]) {
        for (const block of [1, 4, 16]) {
          const fused = windowAttentionRow(q, k, v, { scale: 0.9, window, sink, block, position })
          const naive = attentionNaive(q, k, v, { scale: 0.9, window, sink })[position]
          for (let d = 0; d < D; d++) {
            assert.ok(
              Math.abs(fused[d] - naive[d]) < 1e-12,
              `position=${position} window=${window} sink=${sink} block=${block} d=${d}: ${fused[d]} vs ${naive[d]}`,
            )
          }
        }
      }
    }
  }
})

test('the bucket build is a partition, and the gather agrees with the scatter', () => {
  const assignments = [0, 2, 1, 0, 3, 0, 2, 2]
  const gates = assignments.map((_, i) => 0.5 + i / 20)
  const experts = 4
  const { counts, offsets, buckets } = moeBuckets(assignments, gates, experts)
  assert.equal(counts.reduce((a, b) => a + b, 0), assignments.length)
  for (let e = 0; e < experts; e++) assert.equal(buckets[e].length, counts[e])
  for (let e = 1; e <= experts; e++) assert.ok(offsets[e] >= offsets[e - 1])

  // The reference scatter: every token appears exactly once, in its own bucket.
  const seen = new Array(assignments.length).fill(0)
  buckets.forEach((bucket, e) => {
    for (const entry of bucket) {
      assert.equal(assignments[entry.token], e)
      seen[entry.token]++
    }
  })
  for (const s of seen) assert.equal(s, 1)

  const d = 3
  const expertOutputs = Array.from({ length: experts }, (_, e) => assignments.map((_, i) => new Float64Array(d).fill(e + i)))
  const gathered = moeGather(assignments, gates, expertOutputs)
  for (let i = 0; i < assignments.length; i++) {
    const e = assignments[i]
    for (let j = 0; j < d; j++) {
      assert.ok(Math.abs(gathered[i][j] - gates[i] * expertOutputs[e][i][j]) < 1e-12)
    }
  }
})
