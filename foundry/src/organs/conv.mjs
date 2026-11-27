/**
 * Organ 3: the double-gated short convolution (LFM2 / Griffin / Mamba-style).
 *
 *     z_t = sum_{i=0}^{K-1} c_i (.) x_{t-i}          a depthwise causal FIR
 *     y_t = (z_t (.) sigmoid(W_g x_t + b_g)) W_o     a multiplicative gate
 *
 * Three taps, one gate, one output projection. It is the cheapest organ in the
 * stack and it does one thing attention cannot: it moves a token's identity
 * *sideways in time* by a fixed number of positions. That is not a metaphor —
 * the induction circuit in `src/synth.mjs` is built out of exactly this shift,
 * which is why the organ is in the motif.
 *
 * Because the taps are depthwise and `c_0` may be zero, the organ has an exact
 * identity setting (`c_0 = 1`, gate open) and an exact one-step shift setting
 * (`c_0 = 0`, `c_1 = 1`). Both are used: the first to make an ablation honest,
 * the second to build a circuit.
 */

import { matrix, zeros, project, sigmoid } from '../linalg.mjs'

export function neutralConv(cfg, dModel, taps = 3) {
  return {
    taps: Array.from({ length: taps }, () => zeros(dModel)),
    wg: matrix(dModel, dModel),
    gateBias: zeros(dModel),
    wo: matrix(dModel, dModel),
  }
}

/**
 * A one-step shift restricted to one block, written into another: the organ
 * that lets a key at position j be a function of the token at j-1.
 */
export function shiftConv(cfg, dModel, fromStart, toStart, width) {
  const W = neutralConv(cfg, dModel)
  for (let i = 0; i < width; i++) W.taps[1][fromStart + i] = 1
  W.gateBias.fill(20)
  for (let i = 0; i < width; i++) W.wo.data[(toStart + i) * dModel + (fromStart + i)] = 1
  return W
}

export function convForward(x, T, d, W, cfg, cache) {
  const out = zeros(T * d)
  const z = zeros(d)
  const g = zeros(d)
  const taps = W.taps.length
  for (let t = 0; t < T; t++) {
    z.fill(0)
    for (let i = 0; i < taps; i++) {
      const src = t - i
      if (src < 0) {
        // The tokens before the sequence start are the cache's; a fresh cache
        // holds zeros, which is the correct "nothing came before".
        if (cache.history.length > 0) {
          const row = cache.history[cache.history.length + src]
          if (row) for (let j = 0; j < d; j++) z[j] += W.taps[i][j] * row[j]
        }
        continue
      }
      for (let j = 0; j < d; j++) z[j] += W.taps[i][j] * x[src * d + j]
    }
    project(W.wg, x, t * d, W.gateBias, g, 0)
    for (let j = 0; j < d; j++) z[j] *= sigmoid(g[j])
    for (let o = 0; o < d; o++) {
      let s = 0
      for (let j = 0; j < d; j++) {
        const w = W.wo.data[o * d + j]
        if (w !== 0) s += w * z[j]
      }
      out[t * d + o] = s
    }
  }
  // Keep the last two rows for the next call's history.
  for (let t = Math.max(0, T - (taps - 1)); t < T; t++) {
    cache.history.push(x.slice(t * d, (t + 1) * d))
  }
  while (cache.history.length > taps - 1) cache.history.shift()
  return out
}

export function newConvCache() {
  return { history: [] }
}

export function convParams(W) {
  return W.taps.reduce((n, t) => n + t.length, 0) + W.wg.data.length + W.gateBias.length + W.wo.data.length
}
