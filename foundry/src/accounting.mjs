/**
 * What the model costs: parameters, FLOPs, cache bytes, arithmetic intensity.
 *
 * Every parameter figure here is counted from the arrays that actually exist,
 * not from a formula; every FLOP figure is a formula over the config, and the
 * formula is the same one `docs/BENCHMARKS.md` quotes. The distinction matters:
 * an ablation that removes an organ removes its parameters, and the table has
 * to show that.
 */

import {
  V,
  blockParams,
  blockCacheBytes,
  blockFlops,
} from './model.mjs'

const QUOTED_BALANCE = {
  'laptop cpu, 8 cores, fp32': { peakFlops: 1.0e11, bandwidth: 4.0e10, note: 'order of magnitude, quoted' },
  'h100 sxm, fp16 tensor': { peakFlops: 9.9e14, bandwidth: 3.35e12, note: 'quoted vendor figure' },
}

/**
 * Every array element in a weight tree that is not zero.
 *
 * Plain numbers and strings inside a weight tree are configuration, not
 * parameters — the gate mode, the arbitration temperature, a head count. Counting
 * them (a `beta` of 12 is not twelve weights) is how a non-zero total starts
 * disagreeing with the arrays it claims to count.
 */
function nonZero(value) {
  if (value instanceof Float64Array || value instanceof Int32Array) {
    let n = 0
    for (let i = 0; i < value.length; i++) if (value[i] !== 0) n++
    return n
  }
  if (Array.isArray(value)) return value.reduce((n, v) => n + nonZero(v), 0)
  if (value && typeof value === 'object') {
    if (value.data) return nonZero(value.data)
    return Object.values(value).reduce((n, v) => n + nonZero(v), 0)
  }
  return 0
}

/**
 * Parameters, grouped by where they live.
 *
 * Two totals, not one. `total` is what the model holds, and `active` is how much
 * of it is not zero — in a constructed model those are very different numbers,
 * because the ablation table is built from equal shapes with unequal fill. A
 * table that reported only the first would flatter the circuit by a factor of
 * ten, and a table that reported only the second would hide what the ablation
 * costs.
 */
export function paramBreakdown(model) {
  const groups = new Map()
  const add = (key, n) => groups.set(key, (groups.get(key) ?? 0) + n)
  add('embedding (tied head)', model.embed.data.length)
  add('final norm', model.finalGain.length)
  add('readout', model.readout.data.length)
  model.blocks.forEach((block, index) => {
    add(`${block.organ} · block ${index}${block.role ? ` (${block.role})` : ''}`, blockParams(block))
  })
  let total = 0
  for (const n of groups.values()) total += n
  const byOrgan = new Map()
  for (const block of model.blocks) {
    byOrgan.set(block.organ, (byOrgan.get(block.organ) ?? 0) + blockParams(block))
  }
  // Every block's norm gain counts wherever it lives: a fused block keeps its two
  // inside the organ's weight tree, a plain block keeps one beside it. Counting
  // one layout and not the other is how a table of "equal parameters" stops being
  // equal, and the ablation table is built entirely on that equality.
  let active = nonZero(model.embed) + nonZero(model.finalGain) + nonZero(model.readout)
  for (const block of model.blocks) active += nonZero(block.W) + nonZero(block.normGain)
  return { total, active, groups: Object.fromEntries(groups), byOrgan: Object.fromEntries(byOrgan) }
}

/** FLOPs for one token, per block, at the given context length. */
export function flopsPerToken(model, context = 1) {
  const rows = model.blocks.map((block, index) => ({
    index,
    organ: block.organ,
    role: block.role ?? null,
    flops: blockFlops(block, model.cfg, context),
  }))
  const head = 2 * V * model.cfg.dModel
  const readout = model.readoutActive ? 2 * model.cfg.dModel * model.cfg.dModel : 0
  const total = rows.reduce((n, r) => n + r.flops, head + readout)
  return { rows, head, readout, total }
}

/**
 * The FLOPs of a contiguous block range, at a context, with no head and no
 * readout.
 *
 * A prefix run recomputes the embed and the blocks before the cut and nothing
 * else, so that is exactly what it must be charged for; a cell that resumes from
 * the prefix pays the remaining blocks (plus, conservatively, the head, which the
 * copy does not actually cost). Charging either side more than it computes would
 * make the measurement a discount rather than a saving.
 */
export function flopsOfBlocks(model, context = 1, from = 0, to = model.blocks.length) {
  const { rows } = flopsPerToken(model, context)
  return rows.filter((r) => r.index >= from && r.index < to).reduce((n, r) => n + r.flops, 0)
}

/** Cache bytes this model needs for one sequence of `context` tokens. */export function cacheBytes(model, context, bytesPerElement = 4) {
  const rows = model.blocks.map((block, index) => ({
    index,
    organ: block.organ,
    bytes: blockCacheBytes(block, model.cfg, context, bytesPerElement),
  }))
  const total = rows.reduce((n, r) => n + r.bytes, 0)
  return { rows, total, bytesPerElement }
}

/**
 * Arithmetic intensity of one decode step: FLOPs per byte that has to move.
 * The comparison is against a quoted balance point, because a memory-bound
 * kernel and a compute-bound one want different optimisations and the only way
 * to know which one you have is to divide.
 */
export function decodeIntensity(model, context) {
  const flops = flopsPerToken(model, context).total
  const cache = cacheBytes(model, context).total
  const params = paramBreakdown(model).total
  const bytes = cache + params * 4
  return {
    flopsPerToken: flops,
    cacheBytes: cache,
    paramsBytes: params * 4,
    bytesMoved: bytes,
    intensity: bytes === 0 ? 0 : flops / bytes,
    balance: Object.fromEntries(
      Object.entries(QUOTED_BALANCE).map(([k, v]) => [k, v.peakFlops / v.bandwidth]),
    ),
  }
}

/**
 * The ladder: five rungs at the consumer sizes this design is meant to sit in.
 *
 * Each rung names a *target* total parameter count, and the feed-forward width
 * is derived to hit it rather than written down and hoped for. The derived
 * width is reported beside the total it actually produces, so a reader can see
 * that the shape hits its target instead of taking it on trust. Nothing here
 * allocates a weight: these are the same formulas the small models use,
 * evaluated at shapes that would not fit in this laptop, and they are printed
 * as *accounted*, never as measured.
 */
export const LADDER_TARGETS = [
  { name: 'MOSAIC-0.5B', target: 0.5e9, dModel: 1024, motifs: 6, heads: 16, kvHeads: 4, headDim: 64, window: 512, experts: 8, topK: 2, vocab: 49152, contextLength: 32768, latentRank: 64 },
  { name: 'MOSAIC-1.7B', target: 1.7e9, dModel: 2048, motifs: 6, heads: 16, kvHeads: 4, headDim: 128, window: 1024, experts: 10, topK: 2, vocab: 65536, contextLength: 32768, latentRank: 128 },
  { name: 'MOSAIC-4B', target: 4e9, dModel: 2560, motifs: 8, heads: 20, kvHeads: 4, headDim: 128, window: 1024, experts: 10, topK: 2, vocab: 65536, contextLength: 65536, latentRank: 160 },
  { name: 'MOSAIC-9B', target: 9e9, dModel: 4096, motifs: 10, heads: 32, kvHeads: 8, headDim: 128, window: 2048, experts: 16, topK: 4, vocab: 131072, contextLength: 131072, latentRank: 256 },
  { name: 'MOSAIC-27B', target: 27e9, dModel: 5120, motifs: 14, heads: 40, kvHeads: 8, headDim: 128, window: 2048, experts: 16, topK: 4, vocab: 131072, contextLength: 262144, latentRank: 320 },
]

/** Solve the feed-forward width that makes a rung hit its target total. */
export function deriveShape(spec) {
  const d = spec.dModel
  const layers = spec.motifs * 4
  const qDim = spec.heads * spec.headDim
  const kvDim = spec.kvHeads * spec.headDim
  const windowParams = d * qDim + 2 * d * kvDim + qDim * d + (spec.latentRank ? 4 * spec.latentRank * kvDim : 0)
  const fixedPerMotif = 5 * d * d + windowParams + 2 * d * d + 3 * d + d * spec.experts + 8 * d
  const moePerUnitDff = (spec.experts + 1) * 3 * d
  const base = spec.vocab * d + 2 * d + spec.motifs * fixedPerMotif
  const raw = (spec.target - base) / (spec.motifs * moePerUnitDff)
  const dFf = Math.max(256, Math.round(raw / 128) * 128)
  return {
    name: spec.name,
    target: spec.target,
    dModel: d,
    layers,
    motifs: spec.motifs,
    heads: spec.heads,
    kvHeads: spec.kvHeads,
    headDim: spec.headDim,
    window: spec.window,
    dFf,
    moeExperts: spec.experts,
    moeTopK: spec.topK,
    vocab: spec.vocab,
    contextLength: spec.contextLength,
    latentRank: spec.latentRank,
  }
}

/**
 * The accounting for a shape with no weights: the same per-block formulas, with
 * the motif the design uses — one linear organ, one window organ, one conv
 * organ, and a mixture of experts.
 */
export function accountShape(input) {
  const shape = input.dFf || input.dFfPerLayer ? input : deriveShape(input)
  const d = shape.dModel
  const layers = shape.layers
  const vocab = shape.vocab ?? V
  const motif = ['linear', 'window', 'conv', 'moe']
  const qDim = shape.heads * shape.headDim
  const kvDim = shape.kvHeads * shape.headDim
  // A layer-wise schedule (OpenELM) gives every mixture its own width; at
  // `dFfPerLayer` absent this is exactly the uniform shape it always was.
  const widths = shape.dFfPerLayer ?? null
  let moeOrdinal = 0
  const widthOf = (organ) => (organ === 'moe' && widths ? widths[moeOrdinal++] : shape.dFf)
  const paramsFor = (organ, dFf) => {
    switch (organ) {
      case 'linear':
        return 5 * d * d + d
      case 'window':
        return d * qDim + 2 * d * kvDim + qDim * d + (shape.latentRank ? 4 * shape.latentRank * kvDim : 0)
      case 'conv':
        return 3 * d + 2 * d * d + d
      case 'moe':
        return (shape.moeExperts + 1) * 3 * d * dFf + shape.moeExperts * d
      default:
        return 0
    }
  }
  const flopsFor = (organ, dFf) => {
    switch (organ) {
      case 'linear':
        return 2 * 4 * d * d + 8 * d * d
      case 'window':
        return 2 * (d * qDim + 2 * d * kvDim + qDim * d) + 2 * shape.heads * Math.min(shape.window, shape.contextLength) * shape.headDim
      case 'conv':
        return 2 * 3 * d + 4 * d * d
      case 'moe':
        return 2 * d * shape.moeExperts + (1 + shape.moeTopK) * 6 * d * dFf
      default:
        return 0
    }
  }
  let params = vocab * d + 2 * d
  let flops = 2 * vocab * d
  let moeParams = 0
  let moeActive = 0
  const perLayer = { params: {}, flops: {} }
  for (let l = 0; l < layers; l++) {
    const organ = motif[l % motif.length]
    const dFf = widthOf(organ)
    const organParams = paramsFor(organ, dFf)
    const organFlops = flopsFor(organ, dFf)
    params += organParams + 2 * d
    flops += organFlops
    if (organ === 'moe') {
      const all = shape.moeExperts * 3 * d * dFf
      moeParams += all
      moeActive += shape.moeTopK * 3 * d * dFf
    }
    perLayer.params[organ] = (perLayer.params[organ] ?? 0) + organParams
    perLayer.flops[organ] = (perLayer.flops[organ] ?? 0) + organFlops
  }
  const storedPerToken = shape.latentRank > 0 ? 2 * shape.latentRank * 4 : 2 * kvDim * 4
  const motifs = Math.ceil(layers / motif.length)
  const windowedBytes = storedPerToken * Math.min(shape.window, shape.contextLength) * motifs
  const linearBytes = motifs * d * d * 4
  const cacheAtContext = windowedBytes + linearBytes
  return {
    name: shape.name,
    target: shape.target ?? params,
    params,
    activeParamsPerToken: params - moeParams + moeActive,
    flopsPerToken: flops,
    cacheAtContext,
    cachePerToken: storedPerToken,
    intensity: flops / (cacheAtContext || 1),
    layers,
    dFf: shape.dFf,
    dFfPerLayer: widths ? widths.slice() : null,
    context: shape.contextLength,
    vocab,
    perLayer,
    accounted: true,
  }
}

export function ladderReport() {
  return LADDER_TARGETS.map((spec) => accountShape(deriveShape(spec)))
}
