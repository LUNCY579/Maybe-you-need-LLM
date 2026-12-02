/**
 * The numerical substrate: dense matrices, the norm, the rotation, the softmax.
 *
 * Everything is Float64Array, row-major, with no dependencies. This is
 * deliberately slower than a BLAS and deliberately auditable: the same file is
 * the reference the GPU kernels in `src/kernels/` are checked against.
 */

export function zeros(n) {
  return new Float64Array(n)
}

/** A dense matrix of `rows` x `cols`. */
export function matrix(rows, cols, fill = 0) {
  return { rows, cols, data: new Float64Array(rows * cols).fill(fill) }
}

export const EYE = (n) => {
  const M = matrix(n, n)
  for (let i = 0; i < n; i++) M.data[i * n + i] = 1
  return M
}

/** out = W x + b, where x begins at `xoff`. */
export function project(W, x, xoff, bias, out, outoff = 0) {
  const { rows, cols, data } = W
  for (let i = 0; i < rows; i++) {
    let sum = bias ? bias[i] : 0
    const base = i * cols
    for (let j = 0; j < cols; j++) sum += data[base + j] * x[xoff + j]
    out[outoff + i] = sum
  }
}

/** x is renormalised to root-mean-square 1, then scaled by `gain`. */
export function rmsNormInto(x, xoff, gain, out, d, eps = 1e-8) {
  let sum = 0
  for (let i = 0; i < d; i++) {
    const v = x[xoff + i]
    sum += v * v
  }
  const inv = 1 / Math.sqrt(sum / d + eps)
  for (let i = 0; i < d; i++) out[i] = x[xoff + i] * inv * gain[i]
}

/** L2-normalise a slice in place; returns the norm before normalisation. */
export function l2Normalize(v, off, len, eps = 1e-12) {
  let sum = 0
  for (let i = 0; i < len; i++) sum += v[off + i] * v[off + i]
  const norm = Math.sqrt(sum)
  const inv = 1 / Math.max(norm, eps)
  for (let i = 0; i < len; i++) v[off + i] *= inv
  return norm
}

export function dot(a, aoff, b, boff, len) {
  let sum = 0
  for (let i = 0; i < len; i++) sum += a[aoff + i] * b[boff + i]
  return sum
}

export function silu(x) {
  return x / (1 + Math.exp(-x))
}

export function sigmoid(x) {
  if (x >= 0) return 1 / (1 + Math.exp(-x))
  const e = Math.exp(x)
  return e / (1 + e)
}

/** logit(p) for p in (0,1). */
export function logit(p) {
  return Math.log(p / (1 - p))
}

/**
 * Rotary position embedding on the first `rotaryDim` entries of a head vector.
 *
 * Partial RoPE (the Gemini/Phi/GLM borrowing): most of the head is left
 * unrotated, which is what lets a head keep a *content* channel free of
 * position. The frequency of pair `i` is base^(-2i/headDim), the convention
 * every open-weight family uses.
 */
export function ropeInPlace(vec, off, headDim, position, rotaryDim, base) {
  for (let i = 0; i < rotaryDim; i += 2) {
    const theta = position * Math.pow(base, (-2 * i) / headDim)
    const c = Math.cos(theta)
    const s = Math.sin(theta)
    const a = vec[off + i]
    const b = vec[off + i + 1]
    vec[off + i] = a * c - b * s
    vec[off + i + 1] = a * s + b * c
  }
}

/**
 * A softmax over `n` scores, with an extra `sink` logit in the denominator that
 * contributes nothing to the numerator (the gpt-oss attention sink). The sink
 * gives the head a way to attend to nothing, which is what lets it say "I have
 * no evidence" instead of averaging noise.
 */
export function softmaxRowWithSink(scores, offset, n, sink, out) {
  let max = sink
  for (let i = 0; i < n; i++) if (scores[offset + i] > max) max = scores[offset + i]
  let sum = Math.exp(sink - max)
  for (let i = 0; i < n; i++) {
    const e = Math.exp(scores[offset + i] - max)
    out[i] = e
    sum += e
  }
  const inv = 1 / sum
  for (let i = 0; i < n; i++) out[i] *= inv
  return sum
}

/**
 * Householder QR without the QR: an orthogonal matrix built as a product of
 * reflections. Used for the spectral initialisation, where the point is that
 * every mixing operator has condition number 1 and no singular value at zero —
 * the property a randomly-drawn Gaussian matrix does *not* have, and the reason
 * a randomly-initialised untrained model destroys the signal it carries.
 */
export function orthogonal(n, rng, reflections = null) {
  const Q = EYE(n)
  const k = reflections ?? n
  const v = new Float64Array(n)
  for (let r = 0; r < k; r++) {
    let sum = 0
    for (let i = 0; i < n; i++) {
      const x = rng() * 2 - 1
      v[i] = x
      sum += x * x
    }
    const inv = 2 / Math.max(sum, 1e-12)
    // Q <- Q (I - 2 v v^T / v^T v), accumulated row by row.
    for (let i = 0; i < n; i++) {
      let s = 0
      for (let j = 0; j < n; j++) s += Q.data[i * n + j] * v[j]
      s *= inv
      for (let j = 0; j < n; j++) Q.data[i * n + j] -= s * v[j]
    }
  }
  return Q
}

/**
 * Rank of the true token in a logit row: 1 means the model put it first.
 *
 * A tie is a miss. Every token that matches the target's logit to the last bit is
 * counted *ahead* of it, so rank 1 requires a strict maximum — before correction 40
 * only a strictly greater logit counted, which let one tie read as two wins and made
 * the ambiguous-key row report 100% right and 100% wrong on the same cases. MRR
 * follows the same rule, so a shared top scores below 1 rather than at it.
 */
export function rankOfTarget(logits, offset, vocab, target) {
  const value = logits[offset + target]
  let rank = 1
  for (let i = 0; i < vocab; i++) {
    if (i !== target && logits[offset + i] >= value) rank++
  }
  return rank
}

/**
 * The tiled online softmax attention (the FlashAttention recurrence), used as
 * the *reference* for the GPU kernel in `src/kernels/`. It never materialises
 * the score matrix: it walks the keys in blocks, keeping a running maximum and
 * a running denominator. The test asserts it equals the naive form.
 */
export function attentionOnline(q, k, v, options = {}) {
  const { blockSize = 8, scale = 1, window = Infinity, sink = -Infinity } = options
  const T = q.length
  const headDim = q[0].length
  const out = []
  for (let t = 0; t < T; t++) {
    const lo = Math.max(0, t - window + 1)
    let m = sink
    let l = sink === -Infinity ? 0 : 1
    const acc = new Float64Array(headDim)
    for (let start = lo; start <= t; start += blockSize) {
      const end = Math.min(t, start + blockSize - 1)
      // The block's own scores, and its own maximum.
      const scores = new Float64Array(end - start + 1)
      let blockMax = -Infinity
      for (let j = start; j <= end; j++) {
        let s = 0
        for (let d = 0; d < headDim; d++) s += q[t][d] * k[j][d]
        s *= scale
        scores[j - start] = s
        if (s > blockMax) blockMax = s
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
    const row = new Float64Array(headDim)
    if (l > 0) for (let d = 0; d < headDim; d++) row[d] = acc[d] / l
    out.push(row)
  }
  return out
}

/** The naive form the online form is checked against. */
export function attentionNaive(q, k, v, options = {}) {
  const { scale = 1, window = Infinity, sink = -Infinity } = options
  const T = q.length
  const headDim = q[0].length
  const out = []
  for (let t = 0; t < T; t++) {
    const lo = Math.max(0, t - window + 1)
    const scores = []
    let max = sink
    for (let j = lo; j <= t; j++) {
      let s = 0
      for (let d = 0; d < headDim; d++) s += q[t][d] * k[j][d]
      s *= scale
      scores.push(s)
      if (s > max) max = s
    }
    let sum = sink === -Infinity ? 0 : Math.exp(sink - max)
    const exps = scores.map((s) => {
      const e = Math.exp(s - max)
      sum += e
      return e
    })
    const row = new Float64Array(headDim)
    for (let i = 0; i < exps.length; i++) {
      const p = exps[i] / sum
      for (let d = 0; d < headDim; d++) row[d] += p * v[lo + i][d]
    }
    out.push(row)
  }
  return out
}
