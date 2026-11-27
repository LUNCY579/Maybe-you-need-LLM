/**
 * Organ 2: gated linear attention, the unbounded-context organ.
 *
 * The state is a matrix S of shape headDim x headDim, updated once per token:
 *
 *     S_t = diag(gamma_t) S_{t-1} + k_t v_t^T          (write)
 *     o_t = q_t^T S_t                                  (read)
 *
 * This is the linear-attention family (Katharopoulos et al.), in the gated form
 * used by Qwen3-Next's Gated DeltaNet, Kimi Linear and the Mamba/SSM line: the
 * per-channel gate `gamma` decides how long the state remembers. At `gamma = 1`
 * the state is an exact running sum — an accumulator with no depth limit, which
 * no softmax attention has. At `gamma < 1` the read is recency-weighted, which
 * is exactly what an induction circuit wants: the *most recent* occurrence of a
 * pattern should win, and here it wins by construction rather than by training.
 *
 * The cost is O(1) state and O(headDim^2) arithmetic per token, independent of
 * the context: the whole reason to put this organ in the stack.
 */

import { matrix, zeros, project, l2Normalize, sigmoid } from '../linalg.mjs'

export function linearConfig(cfg) {
  const heads = cfg.linHeads ?? 1
  return {
    heads,
    headDim: Math.floor((cfg.dModel ?? 0) / heads),
    gateBias: cfg.linGateBias ?? 0,
    qkNorm: cfg.qkNorm ?? true,
  }
}

export function neutralLinear(cfg, dModel) {
  const c = linearConfig({ ...cfg, dModel })
  const dim = c.heads * c.headDim
  return {
    wq: matrix(dim, dModel),
    wk: matrix(dim, dModel),
    wv: matrix(dim, dModel),
    wo: matrix(dModel, dim),
    wg: matrix(c.heads, dModel),
    gateBias: zeros(c.heads).fill(c.gateBias),
    headDim: c.headDim,
    heads: c.heads,
    /** 0 = plain gated accumulation; 1 = the delta rule (overwrite the key). */
    delta: 0,
  }
}

export function linearForward(x, T, d, W, cfg, cache) {
  const c = linearConfig({ ...cfg, dModel: d })
  const dim = c.heads * c.headDim
  const dh = c.headDim
  const out = zeros(T * d)
  const q = zeros(T * dim)
  const k = zeros(T * dim)
  const v = zeros(T * dim)
  const gate = zeros(T * c.heads)
  for (let t = 0; t < T; t++) {
    project(W.wq, x, t * d, null, q, t * dim)
    project(W.wk, x, t * d, null, k, t * dim)
    project(W.wv, x, t * d, null, v, t * dim)
    for (let h = 0; h < c.heads; h++) {
      let s = W.gateBias[h]
      for (let j = 0; j < d; j++) s += W.wg.data[h * d + j] * x[t * d + j]
      gate[t * c.heads + h] = sigmoid(s)
    }
  }

  const state = cache.state
  const readScratch = new Float64Array(dh)
  const o = zeros(dim)
  for (let t = 0; t < T; t++) {
    for (let h = 0; h < c.heads; h++) {
      const off = t * dim + h * dh
      if (c.qkNorm) {
        l2Normalize(q, off, dh)
        l2Normalize(k, off, dh)
        l2Normalize(v, off, dh)
      }
      const g = gate[t * c.heads + h]
      const sBase = h * dh * dh
      const beta = W.delta ?? 0
      if (beta > 0) {
        // The delta rule (Gated DeltaNet): before writing, remove the component
        // of the state that the current key already addresses. A unit key with
        // beta = 1 therefore *overwrites* its own row instead of adding to it,
        // which is the difference between a memory that accumulates and a
        // memory that remembers what it was told last.
        for (let b = 0; b < dh; b++) {
          let s = 0
          for (let a = 0; a < dh; a++) s += k[off + a] * state[sBase + a * dh + b]
          readScratch[b] = s
        }
        for (let a = 0; a < dh; a++) {
          const ka = k[off + a] * beta
          for (let b = 0; b < dh; b++) {
            state[sBase + a * dh + b] = g * (state[sBase + a * dh + b] - ka * readScratch[b]) + ka * v[off + b]
          }
        }
      } else {
        for (let a = 0; a < dh; a++) {
          const ka = k[off + a]
          for (let b = 0; b < dh; b++) {
            state[sBase + a * dh + b] = g * state[sBase + a * dh + b] + ka * v[off + b]
          }
        }
      }
      // Read: o = q^T S.
      for (let b = 0; b < dh; b++) {
        let s = 0
        for (let a = 0; a < dh; a++) s += q[off + a] * state[sBase + a * dh + b]
        o[h * dh + b] = s
      }
    }
    for (let outDim = 0; outDim < d; outDim++) {
      let s = 0
      for (let j = 0; j < dim; j++) {
        const w = W.wo.data[outDim * dim + j]
        if (w !== 0) s += w * o[j]
      }
      out[t * d + outDim] = s
    }
  }
  cache.tokens += T
  return out
}

export function newLinearCache(cfg, dModel) {
  const c = linearConfig({ ...cfg, dModel })
  return { state: zeros(c.heads * c.headDim * c.headDim), tokens: 0 }
}

export function linearParams(W) {
  return (
    W.wq.data.length +
    W.wk.data.length +
    W.wv.data.length +
    W.wo.data.length +
    W.wg.data.length +
    W.gateBias.length
  )
}

/** The organ's cache is its state, and it does not grow with the context. */
export function linearCacheBytes(W, bytesPerElement = 4) {
  return W.heads * W.headDim * W.headDim * bytesPerElement
}
