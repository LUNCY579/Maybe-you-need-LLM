/**
 * The kernel reference: the algorithm the CUDA file implements, in JavaScript.
 *
 * A GPU kernel that cannot be run cannot be trusted either, so the foundry
 * checks the *algorithm* instead of the launch: this file implements exactly
 * the tiling, the sink term and the two-pass MoE dispatch the kernels are
 * written around, and the test suite asserts it agrees with the naive form to
 * within a rounding error. What remains unverified in the CUDA file is the
 * memory layout and the instructions, and `docs/KERNELS.md` says so in the same
 * words.
 *
 * The sink is the part worth being careful about. A sink is a key that is
 * always available and whose value is zero: it contributes `exp(sink - m)` to
 * the denominator and nothing to the numerator. In a streaming kernel that is
 * one extra scalar in the running maximum and the running sum, and it must be
 * seeded *before* the first block, or a head with no evidence gets a uniform
 * distribution over the keys instead of the sink it asked for.
 */

import { zeros } from '../linalg.mjs'

/**
 * Fused windowed attention over one query row, the way the kernel does it:
 * one pass over the keys in blocks, a running maximum, a running denominator
 * seeded with the sink, and a running output accumulator.
 */
export function windowAttentionRow(q, k, v, options = {}) {
  const { scale = 1, window = Infinity, sink = -Infinity, block = 16, position = q.length - 1 } = options
  const headDim = q[0].length
  const lo = Math.max(0, position - window + 1)
  const acc = zeros(headDim)
  let m = sink
  let l = sink === -Infinity ? 0 : Math.exp(0) // the sink contributes exactly one to the sum at its own maximum
  for (let start = lo; start <= position; start += block) {
    const end = Math.min(position, start + block - 1)
    let blockMax = -Infinity
    const scores = zeros(end - start + 1)
    for (let j = start; j <= end; j++) {
      let s = 0
      for (let d = 0; d < headDim; d++) s += q[position][d] * k[j][d]
      scores[j - start] = s * scale
      if (scores[j - start] > blockMax) blockMax = scores[j - start]
    }
    const newMax = Math.max(m, blockMax)
    const correction = Math.exp(m - newMax)
    for (let d = 0; d < headDim; d++) acc[d] *= correction
    l *= correction
    for (let j = start; j <= end; j++) {
      const p = Math.exp(scores[j - start] - newMax)
      l += p
      for (let d = 0; d < headDim; d++) acc[d] += p * v[j][d]
    }
    m = newMax
  }
  const out = zeros(headDim)
  if (l > 0) for (let d = 0; d < headDim; d++) out[d] = acc[d] / l
  return out
}

/**
 * Two-pass MoE dispatch, as the Triton kernel does it: pass one counts the
 * tokens per expert (the scatter offsets), pass two writes each token's
 * weighted contribution into its expert's slot. The reference returns the
 * per-expert buckets so the test can compare against a naïve gather.
 */
export function moeBuckets(assignments, gates, experts) {
  const counts = new Int32Array(experts)
  for (const e of assignments) counts[e]++
  const offsets = new Int32Array(experts + 1)
  for (let e = 0; e < experts; e++) offsets[e + 1] = offsets[e] + counts[e]
  const cursor = offsets.slice(0, experts)
  const buckets = Array.from({ length: experts }, () => [])
  assignments.forEach((e, i) => {
    buckets[e].push({ token: i, gate: gates[i] })
    cursor[e]++
  })
  return { counts, offsets, buckets }
}

/**
 * The fused pair's epilogue, as the Triton kernel writes it: two votes over the
 * same answer register, a share for each, one sigmoid, and a mix that is
 * normalised to top-1 mass 1 before it is written back.
 *
 * This is deliberately a second implementation of the arithmetic in
 * `organs/hybrid.mjs` rather than a call into it. A kernel reference that
 * imported the organ would check nothing: the point is that the formula can be
 * written from the equation and land on the organ's output to the last bit, and
 * the test asserts exactly that on the planted pair.
 */
export function pairFusedEpilogue(voteWindow, voteLinear, T, d, register, beta) {
  const start = register.answer
  const end = start + register.tokenWidth
  const out = new Float64Array(T * d)
  const alpha = new Float64Array(T)

  const peak = (v, base) => {
    let max = 0
    let total = 0
    for (let i = start; i < end; i++) {
      const x = v[base + i]
      if (x > max) max = x
      if (x > 0) total += x
    }
    return { max, share: total > 0 ? max / total : 0 }
  }

  for (let t = 0; t < T; t++) {
    const base = t * d
    const pw = peak(voteWindow, base)
    const pl = peak(voteLinear, base)
    const a = 1 / (1 + Math.exp(-(beta * (pw.share - pl.share))))
    alpha[t] = a
    // Outside the answer register the two votes are mixed as they are; inside
    // it, each is divided by its own peak first, so neither organ's gain can
    // decide the answer.
    for (let j = 0; j < d; j++) out[base + j] = a * voteWindow[base + j] + (1 - a) * voteLinear[base + j]
    const kw = pw.max > 0 ? a / pw.max : 0
    const kl = pl.max > 0 ? (1 - a) / pl.max : 0
    for (let j = start; j < end; j++) out[base + j] = kw * voteWindow[base + j] + kl * voteLinear[base + j]
  }
  return { out, alpha }
}

/** A dense gather of the same dispatch, to compare the bucketed form against. */
export function moeGather(assignments, gates, expertOutputs) {
  const n = assignments.length
  const d = expertOutputs[0][0].length
  const out = Array.from({ length: n }, () => zeros(d))
  for (let i = 0; i < n; i++) {
    const e = assignments[i]
    const row = expertOutputs[e][i]
    for (let j = 0; j < d; j++) out[i][j] += gates[i] * row[j]
  }
  return out
}
