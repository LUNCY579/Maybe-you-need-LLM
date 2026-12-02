/**
 * The assembled model: MOSAIC.
 *
 * A stack of blocks, each one organ and one residual add, with a documented
 * *register map* for the residual stream. The register map is the surgery's
 * ABI: it is what lets one organ's output be a legal input to another's query,
 * and it is why a hand-built circuit survives the trip through the stack.
 *
 *     dims [0, V)        token identity            (the embedding's one-hot)
 *     dims [V, 2V)       shifted token identity    (written by the conv organ)
 *     dims [2V, 3V)      the answer register       (written by a retrieval organ)
 *     dims [3V, 4V), …   the link registers        (the kth read's answer; as many as
 *                                                   the residual has room for)
 *     dim d-2            the depth register        (written by the accumulator)
 *     dim d-1            the constant-1 channel    (never written after the embed)
 *
 * Nothing is trained. `run` is a forward pass over whatever weights it is
 * given, and every number it returns is arithmetic.
 */

import { matrix, zeros, project, rmsNormInto, dot, rankOfTarget } from './linalg.mjs'
import { attentionForward, attentionParams, attentionCacheBytesPerToken, newAttentionCache, windowConfig } from './organs/attention.mjs'
import { linearForward, linearParams, linearCacheBytes, newLinearCache, linearConfig } from './organs/linear.mjs'
import { convForward, convParams, newConvCache } from './organs/conv.mjs'
import { moeForward, moeParams } from './organs/ffn.mjs'
import { hybridForward, hybridParams, newHybridCache } from './organs/hybrid.mjs'

export const VOCAB = ['<pad>', ...'abcdefghijklmnopqrstuvwxyz', '(', ')', '?', '.']
export const V = VOCAB.length
export const TOKEN = Object.fromEntries(VOCAB.map((name, i) => [name, i]))

/**
 * The size ladder. Every preset keeps a head width of 32, which is also the
 * widest register a one-hot token identity needs: the surgery's head must be
 * able to hold the token block in one head, or no circuit can be planted.
 *
 * `layers` is a multiple of the motif's three stages (shift, pair, mixture), so
 * a preset is a whole number of motifs and no organ is left without its pair or
 * without its shift.
 */
export const PRESETS = {
  nano: {
    name: 'MOSAIC-nano',
    dModel: 96,
    layers: 3,
    heads: 3,
    kvHeads: 1,
    headDim: 32,
    window: 24,
    rotaryDim: 4,
    ropeBase: 10000,
    dFf: 192,
    moeExperts: 4,
    moeTopK: 1,
    contextLength: 96,
    qkGain: 12,
    qkNorm: true,
    latentRank: 0,
  },
  micro: {
    name: 'MOSAIC-micro',
    dModel: 160,
    layers: 6,
    heads: 5,
    kvHeads: 1,
    headDim: 32,
    window: 32,
    rotaryDim: 8,
    ropeBase: 10000,
    dFf: 320,
    moeExperts: 8,
    moeTopK: 2,
    contextLength: 128,
    qkGain: 12,
    qkNorm: true,
    latentRank: 8,
  },
  milli: {
    name: 'MOSAIC-milli',
    dModel: 320,
    layers: 9,
    heads: 10,
    kvHeads: 2,
    headDim: 32,
    window: 48,
    rotaryDim: 8,
    ropeBase: 10000,
    dFf: 640,
    moeExperts: 8,
    moeTopK: 2,
    contextLength: 256,
    qkGain: 12,
    qkNorm: true,
    latentRank: 8,
  },
}

export function preset(name) {
  const p = PRESETS[name]
  if (!p) throw new Error(`no preset named ${name}`)
  return { ...p }
}

/** The register map for a config. */
export function registerFor(cfg) {
  const d = cfg.dModel
  const register = {
    token: 0,
    tokenWidth: V,
    shifted: V,
    answer: 2 * V,
    depth: d - 2,
    bias: d - 1,
    free: 3 * V,
  }
  if (3 * V > d - 2) {
    throw new Error(`dModel ${d} is too narrow for the register map: needs ${3 * V + 2}`)
  }
  // Answer registers for composed reads: `hop[k]` holds the answer of the (k + 1)th
  // read, so one hop's value survives in the residual while the next read writes its
  // own. A read that added to the register it just read would leave both hops in the
  // logits as an exact tie, and since correction 40 a tie is a miss on both.
  //
  // Each costs V dims and a model gets as many as its residual has room for: nano has
  // none (one dim free), micro two, milli four. `buildChainModel` refuses a chain
  // longer than they hold rather than aliasing a register.
  register.hop = []
  for (let at = 3 * V; at + V + 2 <= d; at += V) register.hop.push(at)
  register.free = 3 * V + V * register.hop.length
  return register
}

/**
 * A model is a config, a register map, an embedding, and blocks. The blocks are
 * given in order, and each one names its organ and owns that organ's weights.
 */
export function makeModel({ cfg, blocks, embed, finalGain, readout }) {
  const model = {
    cfg,
    register: registerFor(cfg),
    embed,
    blocks,
    finalGain: finalGain ?? zeros(cfg.dModel).fill(1),
    readout: readout ?? matrix(cfg.dModel, cfg.dModel),
  }
  model.readoutActive = model.readout.data.some((x) => x !== 0)
  return model
}

/**
 * The same weights with a capacity mask on the mixture's assignments.
 *
 * A bucket's effect on the answer cannot be read off the routing report: the
 * report says which assignments the policy would remove, not what the model then
 * says. This returns a model that differs from the given one in one array — the
 * mixture skips the flagged assignments — so the counterfactual is a real
 * forward pass through the same code and not a re-derivation inside a study.
 */
export function withDispatchMask(model, drop) {
  return {
    ...model,
    blocks: model.blocks.map((block) => (block.organ === 'moe' ? { ...block, drop } : block)),
  }
}

export function newCaches(model) {
  return model.blocks.map((block) => {
    switch (block.organ) {
      case 'window':
        return newAttentionCache()
      case 'linear':
        return newLinearCache(model.cfg, model.cfg.dModel)
      case 'conv':
        return newConvCache()
      case 'hybrid':
        return newHybridCache(model.cfg, model.cfg.dModel)
      default:
        return {}
    }
  })
}

function organForward(block, h, T, d, cfg, cache, register) {
  switch (block.organ) {
    case 'window':
      return { out: attentionForward(h, T, d, block.W, cfg, cache), routing: null }
    case 'linear':
      return { out: linearForward(h, T, d, block.W, cfg, cache), routing: null }
    case 'conv':
      return { out: convForward(h, T, d, block.W, cfg, cache), routing: null }
    case 'moe': {
      const result = moeForward(h, T, d, block.W, cfg, block.drop ?? null)
      return { out: result.out, routing: result.routing }
    }
    case 'hybrid':
      return hybridForward(h, T, d, block.W, cfg, cache, register)
    default:
      throw new Error(`unknown organ ${block.organ}`)
  }
}

/**
 * The forward pass.
 *
 * `caches`, if given, is carried across calls: passing one token with the cache
 * of a prefix is a decode step, passing the whole sequence with fresh caches is
 * a prefill. Both take this same path, which is the only honest way to claim
 * that a cached decode equals a full pass.
 */
export function run(model, tokens, caches, prefix = null) {
  const { cfg, register } = model
  const d = cfg.dModel
  const T = tokens.length
  // `prefix`, when given, is the residual stream after `startBlock` blocks — the
  // embed plus the blocks before it — computed once and handed to every cell that
  // shares those weights. Copying it is what makes the reuse exact: the cells then
  // execute the same ops in the same order on the same bits they would have
  // produced themselves. Nothing about a cell's answer can change; only the
  // arithmetic that produced the prefix is not repeated (correction 37).
  const startBlock = prefix ? prefix.startBlock : 0
  const x = prefix ? Float64Array.from(prefix.residual) : new Float64Array(T * d)
  if (!prefix) {
    for (let t = 0; t < T; t++) {
      const row = tokens[t]
      const base = row * d
      for (let j = 0; j < d; j++) x[t * d + j] = model.embed.data[base + j]
      x[t * d + register.bias] = 1
    }
  }

  const C = caches ?? newCaches(model)
  const routing = []
  for (let b = startBlock; b < model.blocks.length; b++) {
    const block = model.blocks[b]
    // A fused block normalises its own input twice, once per organ, so that the
    // two votes being arbitrated are votes on the same stream. Every other block
    // is normalised here, by the one gain it owns.
    let input = x
    if (block.organ !== 'hybrid') {
      input = new Float64Array(T * d)
      for (let t = 0; t < T; t++) rmsNormInto(x, t * d, block.normGain, input.subarray(t * d, (t + 1) * d), d)
    }
    const { out, routing: r } = organForward(block, input, T, d, cfg, C[b], register)
    if (r) routing.push({ block: b, organ: block.organ, ...r })
    for (let i = 0; i < T * d; i++) x[i] += out[i]
  }

  if (model.readoutActive) {
    const y = new Float64Array(T * d)
    for (let t = 0; t < T; t++) project(model.readout, x, t * d, null, y, t * d)
    for (let i = 0; i < T * d; i++) x[i] += y[i]
  }

  const residual = x
  const z = new Float64Array(T * d)
  for (let t = 0; t < T; t++) rmsNormInto(residual, t * d, model.finalGain, z.subarray(t * d, (t + 1) * d), d)

  const logits = new Float64Array(T * V)
  const row = new Float64Array(d)
  for (let t = 0; t < T; t++) {
    for (let v = 0; v < V; v++) {
      for (let j = 0; j < d; j++) row[j] = model.embed.data[v * d + j]
      logits[t * V + v] = dot(z, t * d, row, 0, d)
    }
  }
  return { logits, residual, routing }
}

/** A full pass and a cached token-at-a-time pass, for the equivalence test. */
export function decodeTokenByToken(model, tokens) {
  const caches = newCaches(model)
  const logits = new Float64Array(tokens.length * V)
  const residuals = new Float64Array(tokens.length * model.cfg.dModel)
  for (let t = 0; t < tokens.length; t++) {
    const one = run(model, [tokens[t]], caches)
    logits.set(one.logits, t * V)
    residuals.set(one.residual, t * model.cfg.dModel)
  }
  return { logits, residuals }
}

/** Next-token accuracy and the mean reciprocal rank of the true token. */
export function scorePositions(logits, positions, targets) {
  let correct = 0
  let mrr = 0
  for (let i = 0; i < positions.length; i++) {
    const off = positions[i] * V
    const rank = rankOfTarget(logits, off, V, targets[i])
    if (rank === 1) correct++
    mrr += 1 / rank
  }
  return {
    n: positions.length,
    accuracy: positions.length === 0 ? 0 : correct / positions.length,
    mrr: positions.length === 0 ? 0 : mrr / positions.length,
  }
}

/** The organ's own parameter count, dispatched by kind, plus the block's norm. */
export function blockParams(block) {
  let n = 0
  switch (block.organ) {
    case 'window':
      n = attentionParams(block.W)
      break
    case 'linear':
      n = linearParams(block.W)
      break
    case 'conv':
      n = convParams(block.W)
      break
    case 'moe':
      n = moeParams(block.W)
      break
    case 'hybrid':
      n = hybridParams(block.W)
      break
    default:
      n = 0
  }
  // The block's RMS gain is a parameter array like any other. A fused block
  // keeps its two inside the organ instead, because its organs normalise
  // themselves, and `hybridParams` counts them there.
  return n + (block.normGain ? block.normGain.length : 0)
}

/**
 * Cache bytes this block needs to decode `context` tokens.
 *
 * The scaling is the point, and it is per organ rather than per block: a window
 * organ's cache grows with the window, a linear organ's state does not grow at
 * all, and a fused block holds one of each — so a per-token figure multiplied by
 * the context would have charged the linear state 8,192 times over.
 */
export function blockCacheBytes(block, cfg, context, bytesPerElement = 4) {
  const span = Math.min(cfg.window ?? context, context)
  switch (block.organ) {
    case 'window':
      return attentionCacheBytesPerToken(block.W, cfg, bytesPerElement) * span
    case 'linear':
      return linearCacheBytes(block.W, bytesPerElement)
    case 'conv':
      return (block.W.taps.length - 1) * cfg.dModel * bytesPerElement
    case 'hybrid':
      return (
        attentionCacheBytesPerToken(block.W.window, cfg, bytesPerElement) * span +
        linearCacheBytes(block.W.linear, bytesPerElement)
      )
    default:
      return 0
  }
}

/** FLOPs one token costs through this block, at the given context length. */
export function blockFlops(block, cfg, context = 1) {
  const d = cfg.dModel
  switch (block.organ) {
    case 'window': {
      const c = windowConfig(cfg)
      const qDim = c.heads * c.headDim
      const kvDim = c.kvHeads * c.headDim
      const proj = 2 * (d * qDim + 2 * d * kvDim)
      const span = Math.min(c.window, context)
      const scores = 2 * c.heads * span * c.headDim
      const outProj = 2 * qDim * d
      const latent = W_latentFlops(block, d, c) * (1 + span)
      return proj + scores + outProj + latent
    }
    case 'linear': {
      const c = linearConfig({ ...cfg, dModel: d })
      const dim = c.heads * c.headDim
      const proj = 2 * 4 * d * dim
      const update = 4 * c.heads * c.headDim * c.headDim
      return proj + update
    }
    case 'conv': {
      const taps = block.W.taps.length
      return 2 * taps * d + 2 * d * d + 2 * d * d
    }
    case 'moe': {
      const E = block.W.experts.length
      const topK = cfg.moeTopK ?? 1
      const dFf = block.W.experts[0].wGate.rows
      return 2 * d * E + (1 + topK) * 3 * 2 * d * dFf
    }
    case 'hybrid':
      // The two organs run side by side and the policy adds one comparison per
      // position over the answer register; the trace costs nothing at decode.
      return (
        blockFlops({ organ: 'window', W: block.W.window }, cfg, context) +
        blockFlops({ organ: 'linear', W: block.W.linear }, cfg, context) +
        4 * V
      )
    default:
      return 0
  }
}

function W_latentFlops(block, d, c) {
  if (!block.W.latent) return 0
  const kvDim = c.kvHeads * c.headDim
  return 2 * kvDim * block.W.latent.rank
}

export { project }
