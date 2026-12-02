/**
 * Organ 1: windowed grouped-query attention, with the four borrowings that make
 * it assemblable.
 *
 * - **GQA** (Llama 2/3, Mistral, Qwen): fewer key/value heads than query heads.
 *   The cache shrinks by the ratio, and the arithmetic does not.
 * - **Sliding window** (Mistral, Gemma 2/3): a query sees the last `window`
 *   keys. Cost per token stops growing with the context, at the price of
 *   forgetting anything older.
 * - **QK-norm** (Qwen3, Gemma 3): each query and key head is L2-normalised
 *   before the dot product, so a score is a cosine and cannot be saturated by
 *   the residual stream's scale. This is the single borrowing the surgery
 *   depends on: without it a hand-built circuit's logits move whenever the norm
 *   of the residual stream moves, and nothing can be constructed exactly.
 *   `docs/SURGERY.md` records what it is worth, measured.
 * - **Attention sink** (gpt-oss): one extra logit in the denominator that
 *   contributes nothing to the numerator, so a head can attend to nothing.
 *
 * Plus, optionally, **latent KV** (DeepSeek MLA): the cached key and value are
 * stored as a rank-`r` code and up-projected at read time. The cache shrinks by
 * `2 * headDim / r`; the read costs `r * headDim` more arithmetic per key. Which
 * `r` coordinates the code keeps is the caller's choice: the default is the first
 * `r`, and a circuit that knows the lanes it uses can name them instead — which is
 * the difference between a rank set by the head and a rank set by the register.
 *
 * Partial RoPE rotates the first `rotaryDim` entries of each head only, leaving
 * the rest as a position-free content channel.
 */

import { matrix, zeros, project, l2Normalize, dot, ropeInPlace, softmaxRowWithSink } from '../linalg.mjs'

export function windowConfig(cfg) {
  // The head width is explicit when the config names one. It used to be derived
  // from `dModel / heads`, which makes the geometry a consequence of width —
  // fine for one model, useless for a transplant: Qwen's 128, Llama's 64,
  // Gemma's 256 and Phi's 96 are *chosen*, not derived, and a surgery that
  // cannot state a head width cannot compare two of them. `surgery.mjs` is the
  // reason this is a field.
  const headDim = cfg.headDim ?? Math.floor(cfg.dModel / cfg.heads)
  const kvHeads = cfg.kvHeads ?? cfg.heads
  // The organ indexes a KV head as `floor(h / group)` with `group = floor(heads /
  // kvHeads)`, which is only a partition when the KV count divides the query
  // count. With 8 query heads and 3 KV heads it reads past the KV buffer —
  // silently, because a Float64Array read out of bounds is `undefined` and the
  // score becomes NaN rather than an error. Every family that ships GQA uses a
  // divisor; this refuses the configurations that are not.
  if (cfg.heads % kvHeads !== 0) {
    throw new Error(`kvHeads ${kvHeads} does not divide heads ${cfg.heads}: there is no grouping`)
  }
  return {
    heads: cfg.heads,
    kvHeads,
    headDim,
    window: cfg.window ?? cfg.contextLength ?? 64,
    rotaryDim: cfg.rotaryDim ?? 0,
    ropeBase: cfg.ropeBase ?? 10000,
    latentRank: cfg.latentRank ?? 0,
    qkNorm: cfg.qkNorm ?? true,
    qkGain: cfg.qkGain ?? 8,
    vNorm: cfg.vNorm ?? true,
    /** Logit softcap (Gemma 2/3): a monotone squash of the score, 0 = off. */
    softcap: cfg.softcap ?? 0,
  }
}

/** An attention organ with every weight at zero: its parameters count, it does nothing. */
export function neutralAttention(cfg, dModel) {
  const c = windowConfig({ ...cfg, dModel })
  const kvDim = c.kvHeads * c.headDim
  const qDim = c.heads * c.headDim
  return {
    wq: matrix(qDim, dModel),
    wk: matrix(kvDim, dModel),
    wv: matrix(kvDim, dModel),
    wo: matrix(dModel, qDim),
    qGain: zeros(qDim).fill(1),
    kGain: zeros(kvDim).fill(1),
    sinkLogit: zeros(c.heads).fill(-Infinity),
    latent: null,
  }
}

/**
 * Plant a circuit: the query reads block `qBlock`, each key head reads
 * `kBlock`, the value head copies `vBlock`, and the result is written to
 * `outBlock`.
 *
 * The default is the induction circuit: query = the token here, key = the token
 * one position back, value = the token here. A key at position j then matches a
 * query at position i exactly when token(j-1) == token(i), and the value it
 * carries is token(j) — the token that followed that earlier occurrence, which
 * is the prediction the circuit is supposed to make.
 */
export function circuitAttention(cfg, dModel, register, options = {}) {
  const c = windowConfig({ ...cfg, dModel })
  const kvDim = c.kvHeads * c.headDim
  const qDim = c.heads * c.headDim
  const W = neutralAttention(cfg, dModel)
  const width = register.tokenWidth
  const group = Math.max(1, Math.floor(c.heads / c.kvHeads))
  const qFrom = options.qBlock ?? register.token
  const kFrom = options.kBlock ?? register.shifted
  const vFrom = options.vBlock ?? register.token
  const outTo = options.outBlock ?? register.answer
  const gain = options.gain ?? 1
  // Which lane of the head the register starts at. Partial RoPE rotates lanes
  // `[0, rotaryDim)` of every head, so a register that has to match a token at
  // another position must sit at a lane the rotation never touches: `laneOffset`
  // >= `rotaryDim`, and `laneOffset + width <= headDim`. That is the whole of
  // the rule in `docs/SURGERY.md` §2.6, and it is why this is an option and not
  // a constant zero.
  const lane = options.laneOffset ?? 0
  if (lane + width > c.headDim) {
    throw new Error(`the register needs ${width} lanes at offset ${lane}, and the head is ${c.headDim} wide`)
  }

  for (let h = 0; h < c.heads; h++) {
    const kvHead = Math.floor(h / group)
    for (let i = 0; i < width; i++) {
      W.wq.data[(h * c.headDim + lane + i) * dModel + (qFrom + i)] = 1
      W.wk.data[(kvHead * c.headDim + lane + i) * dModel + (kFrom + i)] = 1
      W.wv.data[(kvHead * c.headDim + lane + i) * dModel + (vFrom + i)] = 1
      W.wo.data[(outTo + i) * qDim + (h * c.headDim + lane + i)] = gain / c.heads
    }
    W.sinkLogit[h] = options.sinkLogit ?? -Infinity
  }

  if (c.latentRank > 0) {
    const r = Math.min(c.latentRank, kvDim)
    // The basis the code keeps. A prefix is what a shipped model has to guess at;
    // a constructed circuit knows its own lanes and can name them, so the rank can
    // be the width of what it addresses rather than the width of the head.
    const lanes = options.latentLanes ?? Array.from({ length: r }, (_, i) => i)
    if (lanes.length !== r) {
      throw new Error(`a rank-${r} code keeps ${lanes.length} lanes: the two must agree`)
    }
    const uK = matrix(r, kvDim)
    const dK = matrix(kvDim, r)
    const uV = matrix(r, kvDim)
    const dV = matrix(kvDim, r)
    for (let i = 0; i < r; i++) {
      const lane = lanes[i]
      uK.data[i * kvDim + lane] = 1
      dK.data[lane * r + i] = 1
      uV.data[i * kvDim + lane] = 1
      dV.data[lane * r + i] = 1
    }
    W.latent = { uK, dK, uV, dV, rank: r }
  }
  return W
}

export function newAttentionCache() {
  return { kRows: [], vRows: [], absBase: 0 }
}

/**
 * One pass of the organ over T positions, continuing from `cache`.
 *
 * A prefill of many tokens and a decode step of one are the same code path, and
 * a position's absolute index comes from the cache rather than the loop, which
 * is why the incremental result equals the full one (asserted in the tests).
 */
export function attentionForward(x, T, d, W, cfg, cache) {
  const c = windowConfig({ ...cfg, dModel: d })
  const qDim = c.heads * c.headDim
  const kvDim = c.kvHeads * c.headDim
  const group = Math.max(1, Math.floor(c.heads / c.kvHeads))
  const out = zeros(T * d)
  const q = zeros(T * qDim)
  const k = zeros(T * kvDim)
  const v = zeros(T * kvDim)

  for (let t = 0; t < T; t++) {
    project(W.wq, x, t * d, null, q, t * qDim)
    project(W.wk, x, t * d, null, k, t * kvDim)
    project(W.wv, x, t * d, null, v, t * kvDim)
  }

  // Normalise, gain, then compress: the latent code codes a direction, which is
  // what the up-projection at read time expects.
  const kRows = new Array(T)
  const vRows = new Array(T)
  for (let t = 0; t < T; t++) {
    for (let h = 0; h < c.kvHeads; h++) {
      const off = t * kvDim + h * c.headDim
      if (c.qkNorm) {
        l2Normalize(k, off, c.headDim)
        for (let i = 0; i < c.headDim; i++) k[off + i] *= W.kGain[h * c.headDim + i]
      }
      // Value-norm: the other half of a scale-free interface. Without it an
      // organ's voice is multiplied by whatever the residual stream's norm
      // happens to be, so two organs cannot be given comparable gains and a
      // constructed answer's magnitude is a function of its neighbours instead
      // of its own weight.
      if (c.vNorm) l2Normalize(v, off, c.headDim)
    }
    for (let h = 0; h < c.heads; h++) {
      const off = t * qDim + h * c.headDim
      if (c.qkNorm) l2Normalize(q, off, c.headDim)
      for (let i = 0; i < c.headDim; i++) q[off + i] *= W.qGain[h * c.headDim + i]
    }
    if (W.latent) {
      const kLat = zeros(W.latent.rank)
      const vLat = zeros(W.latent.rank)
      for (let r = 0; r < W.latent.rank; r++) {
        let sk = 0
        let sv = 0
        for (let i = 0; i < kvDim; i++) {
          sk += W.latent.uK.data[r * kvDim + i] * k[t * kvDim + i]
          sv += W.latent.uV.data[r * kvDim + i] * v[t * kvDim + i]
        }
        kLat[r] = sk
        vLat[r] = sv
      }
      kRows[t] = kLat
      vRows[t] = vLat
    } else {
      kRows[t] = k.slice(t * kvDim, (t + 1) * kvDim)
      vRows[t] = v.slice(t * kvDim, (t + 1) * kvDim)
    }
  }

  const posStart = cache.absBase + cache.kRows.length
  for (let t = 0; t < T; t++) {
    cache.kRows.push(kRows[t])
    cache.vRows.push(vRows[t])
  }

  const scores = zeros(Math.max(1, Math.min(T + cache.kRows.length, c.window)))
  const probs = new Float64Array(scores.length)
  const kFull = zeros(kvDim)
  const vFull = zeros(kvDim)
  const headOut = new Float64Array(c.headDim)
  const qRow = new Float64Array(c.headDim)

  for (let t = 0; t < T; t++) {
    const p = posStart + t
    for (let h = 0; h < c.heads; h++) {
      const kvHead = Math.floor(h / group)
      let lo = Math.max(0, p - c.window + 1, cache.absBase)
      const hi = p
      const n = hi - lo + 1

      for (let i = 0; i < c.headDim; i++) qRow[i] = q[t * qDim + h * c.headDim + i]
      if (c.rotaryDim > 0) ropeInPlace(qRow, 0, c.headDim, p, c.rotaryDim, c.ropeBase)

      for (let j = lo; j <= hi; j++) {
        const idx = j - cache.absBase
        materialiseK(kFull, cache.kRows[idx], W, kvDim)
        if (c.rotaryDim > 0) ropeInPlace(kFull, kvHead * c.headDim, c.headDim, j, c.rotaryDim, c.ropeBase)
        let score = dot(qRow, 0, kFull, kvHead * c.headDim, c.headDim) * c.qkGain
        if (c.softcap > 0) score = c.softcap * Math.tanh(score / c.softcap)
        scores[j - lo] = score
      }
      softmaxRowWithSink(scores, 0, n, W.sinkLogit[h], probs)

      headOut.fill(0)
      for (let j = lo; j <= hi; j++) {
        const pj = probs[j - lo]
        if (pj === 0) continue
        const idx = j - cache.absBase
        materialiseV(vFull, cache.vRows[idx], W, kvDim)
        const base = kvHead * c.headDim
        for (let i = 0; i < c.headDim; i++) headOut[i] += pj * vFull[base + i]
      }
      for (let i = 0; i < c.headDim; i++) {
        const col = h * c.headDim + i
        const value = headOut[i]
        if (value === 0) continue
        for (let o = 0; o < d; o++) {
          const w = W.wo.data[o * qDim + col]
          if (w !== 0) out[t * d + o] += w * value
        }
      }
    }
  }

  const keep = Math.max(c.window, 1)
  if (cache.kRows.length > keep) {
    const drop = cache.kRows.length - keep
    cache.kRows.splice(0, drop)
    cache.vRows.splice(0, drop)
    cache.absBase += drop
  }
  return out
}

function materialiseK(target, row, W, kvDim) {
  if (!W.latent) {
    target.set(row)
    return target
  }
  const r = W.latent.rank
  for (let i = 0; i < kvDim; i++) {
    let s = 0
    for (let k = 0; k < r; k++) s += W.latent.dK.data[i * r + k] * row[k]
    target[i] = s
  }
  return target
}

function materialiseV(target, row, W, kvDim) {
  if (!W.latent) {
    target.set(row)
    return target
  }
  const r = W.latent.rank
  for (let i = 0; i < kvDim; i++) {
    let s = 0
    for (let k = 0; k < r; k++) s += W.latent.dV.data[i * r + k] * row[k]
    target[i] = s
  }
  return target
}

export function attentionParams(W) {
  let n = W.wq.data.length + W.wk.data.length + W.wv.data.length + W.wo.data.length
  n += W.qGain.length + W.kGain.length + W.sinkLogit.length
  if (W.latent) n += W.latent.uK.data.length + W.latent.dK.data.length + W.latent.uV.data.length + W.latent.dV.data.length
  return n
}

/** Bytes the organ's cache needs per stored token, at the given precision. */
export function attentionCacheBytesPerToken(W, cfg, bytesPerElement = 4) {
  const c = windowConfig(cfg)
  const kvDim = c.kvHeads * c.headDim
  const stored = W.latent ? W.latent.rank * 2 : kvDim * 2
  return stored * bytesPerElement
}
