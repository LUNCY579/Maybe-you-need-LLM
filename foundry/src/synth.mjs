/**
 * The synthesiser: weights that are *constructed*, not trained.
 *
 * There is no gradient anywhere in this directory. A model is given a capability
 * by planting a circuit in it: the organ's projections are set to the identity
 * on a named register block, the gate is set to the decay the circuit needs, and
 * the output projection is set to the gain that makes the organ's voice louder
 * than the identity path. What comes out is a real forward pass whose accuracy
 * on a task can be measured, and whose failure modes are the failure modes of
 * the construction rather than those of an optimiser.
 *
 * Three circuit families are built here:
 *
 * **Induction.** Conv organ shifts the token identity one step to the right
 * (so position j's key-block holds token(j-1)). A retrieval organ then has
 *     q_i = e(token_i),  k_j = e(token_{j-1}),  v_j = e(token_j)
 * so q_i·k_j = 1 exactly when token(j-1) = token(i), and the value carried is
 * the token that followed that earlier occurrence — the in-context prediction.
 * With a decaying gate the *most recent* occurrence dominates, which is the
 * right answer; with an open gate the organ averages over every occurrence,
 * which is what an accumulator should do and an induction head should not.
 *
 * **Accumulation.** A linear organ with q and k on the constant channel and a
 * value that is +1 for '(' and -1 for ')' has a state whose diagonal entry is
 * the exact running depth, for ever: no window, no decay, no depth ceiling.
 *
 * **Retrieval as a pair.** The induction circuit is planted twice — once in a
 * window organ, once in a linear organ — inside one fused block
 * (`organs/hybrid.mjs`), and the block arbitrates between the two votes instead
 * of adding them. That pair is what the architecture ships; the separate
 * two-block layout is kept because it is the thing the policy is measured
 * against.
 */

import { matrix, logit, orthogonal, rmsNormInto, silu } from './linalg.mjs'
import { V, TOKEN, preset, registerFor, makeModel } from './model.mjs'
import { neutralLinear } from './organs/linear.mjs'
import { neutralAttention, circuitAttention } from './organs/attention.mjs'
import { neutralConv, shiftConv } from './organs/conv.mjs'
import { neutralMoe } from './organs/ffn.mjs'
import { neutralHybrid } from './organs/hybrid.mjs'
import { streamFor, randn } from './rng.mjs'

/**
 * The motif, as the stack actually lays it out: the shift first, because every
 * retrieval key is a function of the previous token; then the retrieval pair,
 * arbitrated; then the mixture. Three stages, four organs.
 */
const MOTIF = ['conv', 'hybrid', 'moe']

/** An organ present in the stack with every weight at zero: it costs, it does not act. */
export function neutralBlock(cfg, organ) {
  const d = cfg.dModel
  const normGain = ones(d)
  switch (organ) {
    case 'window':
      return { organ, W: neutralAttention(cfg, d), normGain }
    case 'linear':
      return { organ, W: neutralLinear(cfg, d), normGain }
    case 'conv':
      return { organ, W: neutralConv(cfg, d), normGain }
    case 'moe':
      return { organ, W: neutralMoe(cfg, d, cfg.dFf, cfg.moeExperts), normGain }
    case 'hybrid':
      // No block-level gain: a fused block normalises once per organ, and those
      // two gains live in the organ's weight tree.
      return { organ, W: neutralHybrid(cfg, d), normGain: null }
    default:
      throw new Error(`no neutral builder for ${organ}`)
  }
}

/** The token block, one row per vocabulary entry. */
export function oneHotEmbed(d) {
  const E = matrix(V, d)
  for (let v = 0; v < V; v++) E.data[v * d + v] = 1
  return E
}

/**
 * The shift block: token(j) -> shifted(j+1). This is the organ that makes a key
 * at position j a function of the token before it, and by doing so turns a
 * similarity match into a prediction.
 */
export function shiftBlock(cfg, register) {
  return { organ: 'conv', role: 'shift', W: shiftConv(cfg, cfg.dModel, register.token, register.shifted, V), normGain: ones(cfg.dModel) }
}

/** The induction circuit, planted in a linear organ. */
export function inductionLinear(cfg, register, options = {}) {
  const d = cfg.dModel
  const W = neutralLinear(cfg, d)
  const gain = options.gain ?? 32
  const decay = options.decay ?? 0.97
  for (let i = 0; i < V; i++) {
    W.wq.data[i * d + (register.token + i)] = 1
    W.wk.data[i * d + (register.shifted + i)] = 1
    W.wv.data[i * d + (register.token + i)] = 1
    W.wo.data[(register.answer + i) * d + i] = gain
  }
  for (let h = 0; h < W.heads; h++) W.gateBias[h] = logit(decay)
  W.delta = options.delta ? 1 : 0
  return { organ: 'linear', role: 'induce', W, normGain: ones(d) }
}

/**
 * The second read: a retrieval organ whose *query* is another organ's answer.
 *
 * The induction circuit above asks "what followed this token?" — its query is the
 * token register. This one asks the same question of the answer register, so the
 * value the first read produced becomes the next read's key. Keys, values and the
 * delta rule are unchanged: a write is still keyed by the token before it.
 *
 * The output goes to a register of its own. The register it read is still holding
 * the hop, and a read that added to it would leave both hops in the logits as an
 * exact tie — which, since correction 40, is a miss on both, not a win on either.
 * `to` names which link register to write: `to: 0` reads the answer register and
 * writes the first link register, `to: 1` reads that and writes the second. That is
 * the composition — each read's query is the previous read's answer, one register
 * later — and it is why the map carries more than one.
 */
export function linkLinear(cfg, register, options = {}) {
  const { to } = options
  const out = register.hop[to]
  const qFrom = to === 0 ? register.answer : register.hop[to - 1]
  const d = cfg.dModel
  const W = neutralLinear(cfg, d)
  const gain = options.gain ?? 32
  for (let i = 0; i < V; i++) {
    W.wq.data[i * d + (qFrom + i)] = 1
    W.wk.data[i * d + (register.shifted + i)] = 1
    W.wv.data[i * d + (register.token + i)] = 1
    W.wo.data[(out + i) * d + i] = gain
  }
  for (let h = 0; h < W.heads; h++) W.gateBias[h] = logit(options.decay ?? 0.97)
  W.delta = 1
  return { organ: 'linear', role: 'link', W, normGain: ones(d) }
}

/** The same circuit, planted in a window of softmax attention. */
export function inductionWindow(cfg, register, options = {}) {
  const d = cfg.dModel
  const W = circuitAttention(cfg, d, register, {
    qBlock: register.token,
    kBlock: register.shifted,
    vBlock: register.token,
    outBlock: register.answer,
    gain: options.gain ?? 32,
    sinkLogit: options.sinkLogit ?? -Infinity,
    latentLanes: options.latentLanes,
  })
  return { organ: 'window', role: 'induce', W, normGain: ones(d) }
}

/**
 * The fused retrieval pair: both induction circuits planted side by side, with
 * the arbitration policy between them. `mode` selects the combination rule —
 * 'policy' arbitrates, 'sum' adds — so the two can be compared at identical
 * weights, which is the only comparison that says anything about the rule.
 *
 * `windowGain` and `linearGain` scale one organ's vote against the other's. The
 * sum needs those gains to be chosen; the policy's answer does not depend on
 * them, and `suite.arbitrationStudy` measures exactly that.
 */
export function retrievalPair(cfg, register, options = {}) {
  const d = cfg.dModel
  const W = neutralHybrid(cfg, d, { mode: options.mode, beta: options.beta })
  const gain = options.gain ?? 32
  W.window = inductionWindow(cfg, register, { gain: gain * (options.windowGain ?? 1) }).W
  W.linear = inductionLinear(cfg, register, {
    decay: options.decay ?? 0.97,
    gain: gain * (options.linearGain ?? 1),
    delta: options.delta ?? true,
  }).W
  return { organ: 'hybrid', role: 'retrieve', W }
}

/**
 * The accumulator: depth of nested parentheses as an exact integer.
 *
 * q and k sit on the constant channel, so the read is always the same cell of
 * the state; the value projection is +1 for '(' and -1 for ')'. The gate bias
 * is 20, which makes the decay 1 - 2e-9: a perfect accumulator to within the
 * rounding of the sum, and the depth task measures that claim rather than
 * asserting it.
 */
export function depthLinear(cfg, register, options = {}) {
  const d = cfg.dModel
  const W = neutralLinear(cfg, d)
  const gain = options.gain ?? 1
  W.wq.data[register.depth * d + register.bias] = 1
  W.wk.data[register.depth * d + register.bias] = 1
  W.wv.data[register.depth * d + TOKEN['(']] = 1
  W.wv.data[register.depth * d + TOKEN[')']] = -1
  W.wo.data[register.depth * d + register.depth] = gain
  W.gateBias.fill(options.gateBias ?? 20)
  return { organ: 'linear', role: 'accumulate', W, normGain: ones(d) }
}

function ones(n) {
  return new Float64Array(n).fill(1)
}

function readoutAnswerToToken(d, register, gain) {
  const R = matrix(d, d)
  for (let i = 0; i < V; i++) R.data[i * d + (register.answer + i)] = gain
  return R
}

/**
 * The compiled induction model.
 *
 * `organs` says which organs carry a circuit; the rest are present with zero
 * weights, so every variant in the ablation has the same parameter count and
 * the same cache shape, and only the function differs. That is the only way an
 * ablation table means anything.
 *
 * `organs: ['conv', 'hybrid']` is the architecture: the retrieval pair fused
 * and arbitrated. `organs: ['conv', 'linear', 'window']` is the same pair in two
 * blocks, added — the layout the policy replaces, kept so the comparison is a
 * comparison of rules and not of weights.
 */
export function buildInductionModel({
  presetName = 'nano',
  organs = ['conv', 'linear', 'window'],
  motifs = 1,
  decay = 0.97,
  gain = 32,
  delta = true,
  mode = 'policy',
  beta,
  windowGain = 1,
  linearGain = 1,
  latentRank = 0,
  latentLanes = null,
  overrides = {},
} = {}) {
  // rotaryDim is 0 by default for a constructed model: partial RoPE rotates the
  // first `rotaryDim` entries of every head, and those entries are where this
  // model's token register lives. A trained model can learn to keep content out
  // of the rotated subspace; a constructed one has to be told. The ablation in
  // `docs/DISCOVERIES.md` measures what turning it back on costs.
  //
  // `latentRank` is 0 unless a caller asks for a compressed cache, and it is named
  // after `overrides` so no ablation can turn it on by accident: a compressed organ
  // answers a different question — what survives the code — and every earlier
  // measurement was taken uncompressed.
  const cfg = { ...preset(presetName), rotaryDim: 0, ...overrides, latentRank }
  const register = registerFor(cfg)
  const d = cfg.dModel
  const blocks = []
  const has = (name) => organs.includes(name)
  // A motif is `shift → pair → mixture`. `motifs > 1` stacks whole motifs, with
  // the mixture present and neutral between them, so the depth study measures
  // the same circuits at a depth the presets cannot express (the presets are one
  // to three motifs; this is *the same* preset at 1, 2 and 3, which isolates
  // depth from width). At `motifs = 1` the block list is exactly what it was
  // before this option existed, so every measurement taken earlier still holds.
  for (let m = 0; m < motifs; m++) {
    blocks.push(has('conv') ? shiftBlock(cfg, register) : neutralBlock(cfg, 'conv'))
    if (has('hybrid')) {
      blocks.push(retrievalPair(cfg, register, { mode, beta, decay, gain, delta, windowGain, linearGain }))
    } else {
      blocks.push(has('linear') ? inductionLinear(cfg, register, { decay, gain, delta }) : neutralBlock(cfg, 'linear'))
      blocks.push(has('window') ? inductionWindow(cfg, register, { gain, latentLanes }) : neutralBlock(cfg, 'window'))
    }
    if (motifs > 1) blocks.push(neutralBlock(cfg, 'moe'))
  }
  return makeModel({
    cfg,
    blocks,
    embed: oneHotEmbed(d),
    finalGain: ones(d),
    readout: readoutAnswerToToken(d, register, gain),
  })
}

/**
 * A chain of memory reads: one shift, then `hops` retrieval organs, each asking its
 * question of the previous one's answer.
 *
 * `hops: 1` is the induction circuit — the control that answers a two-hop chain's
 * first hop and not its end. `hops: 2` adds the second read and moves the readout
 * onto the register that read writes. The two models differ by one block and by
 * where the readout points, so the pair measures the read rather than two unrelated
 * circuits.
 *
 * Each read after the first needs an answer register of its own, so the chain's
 * length is bounded by the residual: `hops - 1` link registers, `(hops + 2)V + 2`
 * dims in all. That is why this builder defaults to `micro` — `nano` holds none and
 * is refused by name rather than aliasing a register — and why `hops` is checked
 * against the map instead of against a constant.
 */
export function buildChainModel({ presetName = 'micro', hops = 2, decay = 0.97, gain = 32, overrides = {} } = {}) {
  if (!Number.isInteger(hops) || hops < 1) {
    throw new Error(`a chain of ${hops} reads is not built: hops must be a whole number of reads, at least 1`)
  }
  const cfg = { ...preset(presetName), rotaryDim: 0, ...overrides, latentRank: 0 }
  const register = registerFor(cfg)
  if (hops - 1 > register.hop.length) {
    throw new Error(
      `a chain of ${hops} reads needs ${hops - 1} link registers and dModel ${cfg.dModel} holds ${register.hop.length}: it needs ${(hops + 2) * V + 2} dims`,
    )
  }
  const blocks = [shiftBlock(cfg, register), inductionLinear(cfg, register, { decay, gain, delta: true })]
  for (let to = 0; to < hops - 1; to++) blocks.push(linkLinear(cfg, register, { decay, gain, to }))
  const answer = hops > 1 ? register.hop[hops - 2] : register.answer
  return makeModel({
    cfg,
    blocks,
    embed: oneHotEmbed(cfg.dModel),
    finalGain: ones(cfg.dModel),
    readout: readoutAnswerToToken(cfg.dModel, { answer }, gain),
  })
}

/** The compiled accumulator model, with an optional finite memory. */
export function buildDepthModel({ presetName = 'nano', organs = ['linear'], gateBias = 20 } = {}) {
  const cfg = { ...preset(presetName), latentRank: 0 }
  const register = registerFor(cfg)
  const d = cfg.dModel
  const blocks = [neutralBlock(cfg, 'conv')]
  blocks.push(organs.includes('linear') ? depthLinear(cfg, register, { gateBias }) : neutralBlock(cfg, 'linear'))
  return makeModel({ cfg, blocks, embed: oneHotEmbed(d), finalGain: ones(d), readout: matrix(d, d) })
}

/**
 * Replace every square mixing operator in a weight tree by a product of
 * Householder reflections at 1/sqrt(fan-in), and zero every gate bias. The point
 * is condition number 1: a Gaussian draw leaves singular values near zero, and a
 * randomly-initialised stack with a near-zero singular value destroys the signal
 * it carries, which would make "the untrained model does nothing" a claim about
 * the draw rather than about the architecture.
 */
function randomise(value, rng, options = {}) {
  if (!value || typeof value !== 'object') return
  if (value.data && value.rows === value.cols) {
    const Q = orthogonal(value.rows, rng, Math.max(2, Math.floor(value.rows / 4)))
    const scale = 1 / Math.sqrt(value.rows)
    for (let i = 0; i < Q.data.length; i++) value.data[i] = Q.data[i] * scale
    return
  }
  // A rectangular operator — the mixture's projections — has no orthogonal
  // square to reuse. `randomiseRect` fills it at `1/sqrt(fan-in)`, which is the
  // init that keeps a layer's output variance at 1 for any inner width; without
  // it the mixture stays all zeros and a width schedule would measure nothing.
  if (options.rect && value.data && typeof value.rows === 'number' && typeof value.cols === 'number') {
    const fanIn = 1 / Math.sqrt(value.cols)
    for (let i = 0; i < value.data.length; i++) value.data[i] = randn(rng) * fanIn
    return
  }
  if (value instanceof Float64Array) return
  if (Array.isArray(value)) {
    for (const item of value) randomise(item, rng, options)
    return
  }
  for (const [key, child] of Object.entries(value)) {
    if ((key === 'gateBias' || key === 'sinkLogit') && child instanceof Float64Array) {
      child.fill(key === 'sinkLogit' ? -6 : 0)
      continue
    }
    randomise(child, rng, options)
  }
}

/**
 * A model with no circuit at all: well-conditioned random mixing.
 *
 * This is the model the "untrained" figures in `docs/DISCOVERIES.md` are
 * measured on — it is the motif stack with no capability, which is the honest
 * baseline for "what does the architecture alone do".
 */
export function buildSpectralModel({ presetName = 'nano', seed = 7, dFfPerLayer = null, layers = null, randomiseRect = false } = {}) {
  const cfg = { ...preset(presetName), ...(layers ? { layers } : {}) }
  if (cfg.layers % MOTIF.length !== 0) {
    throw new Error(`${cfg.layers} layers is not a whole number of ${MOTIF.length}-stage motifs`)
  }
  const d = cfg.dModel
  const rng = streamFor(seed, 99)
  const blocks = []
  let mixture = 0
  for (let l = 0; l < cfg.layers; l++) {
    const organ = MOTIF[l % MOTIF.length]
    // A layer-wise width schedule (OpenELM) changes only the mixture's inner
    // width. Every other organ's shape is a function of `dModel`, which the
    // register map fixes, so this is the one width that can vary per layer.
    const dFf = organ === 'moe' && dFfPerLayer ? dFfPerLayer[mixture++] : cfg.dFf
    const block = organ === 'moe' ? { organ, W: neutralMoe(cfg, d, dFf, cfg.moeExperts), normGain: ones(d) } : neutralBlock(cfg, organ)
    randomise(block.W, rng, { rect: randomiseRect })
    blocks.push(block)
  }
  const E = matrix(V, d)
  for (let i = 0; i < E.data.length; i++) E.data[i] = randn(rng) / Math.sqrt(d)
  return makeModel({ cfg, blocks, embed: E, finalGain: ones(d), readout: matrix(d, d) })
}

/** The router a MoE dispatch experiment is measured on: expert chosen by token class. */
export function plantClassRouter(cfg, register, classes) {
  const d = cfg.dModel
  const W = neutralMoe(cfg, d, cfg.dFf, cfg.moeExperts)
  const big = 12
  classes.forEach((members, expert) => {
    for (const tokenName of members) {
      const id = TOKEN[tokenName]
      if (id === undefined) continue
      W.router.data[expert * d + (register.token + id)] = big
    }
    W.routerBias[expert] = 0
  })
  return W
}

/**
 * The pair router: a top-2 plant in which every token owns two experts.
 *
 * The class plant above gives a token one expert and leaves every other router
 * row at zero, which under a sigmoid is probability 0.5. At top-1 that costs
 * nothing; at top-2 the second slot is a tie among the unchosen experts, broken
 * by index, so a study of *that* plant would measure the tie-break. This plant
 * exists to remove the tie and to make the gate a quantity rather than a
 * constant.
 *
 * Each class `c` owns two experts, `2c` and `2c+1`: its roster split alternately
 * into two halves. A token in class `c`, half `h`, routes to `2c + h` — its own
 * expert — and to `2c' + h`, where `c'` is the next class round the ring: the
 * same half of its neighbour. Both are functions of the token alone, and the
 * second is not the same expert as the first. Every other row for that token is
 * demoted to -8, so both chosen experts beat the field strictly.
 *
 * The two logits belong to the token, not to the dispatch:
 *
 *     primary    = 6 + (id mod 4)         sigmoid .9975 .. .9999
 *     secondary  = -1.5 + (id mod 3)      sigmoid .18 .. .62
 *
 * so the primary carries roughly six to eight tenths of the token's routed gate
 * mass and the partner the rest. A bucket that drops a primary drops most of a
 * token's routed weight; one that drops a partner drops a little. That is the
 * difference the gate-mass column reports and the assignment count cannot.
 *
 * One correction keeps those logits off the sigmoid's rails. The router reads
 * the RMS-normalised residual, and a one-hot token arrives there at `sqrt(d/2)`
 * — about 8.9 at d = 160 — because the residual carries the constant-1 bias
 * channel beside the identity, which would saturate every sigmoid in the table
 * above. The weights are therefore written at `logit * sqrt(1/d + eps)`: the
 * inverse of the normaliser's eps-free part, a factor of √2 short of the gain it
 * actually applies, so the logits the router compares are the ones named here
 * over √2. That is enough to keep the planted pair strictly ahead of the demoted
 * field, and the shares this table predicts for that effective pair — 62.7% to
 * 79.5% of a token's routed weight — are the shares a run measures.
 *
 * Returns the weights and the per-token expectation, so the study checks the
 * forward pass against the plant instead of against its own arithmetic.
 */
export function plantPairRouter(cfg, register, classes) {
  const d = cfg.dModel
  const E = cfg.moeExperts
  if (E !== 2 * classes.length) {
    throw new Error(`the pair plant gives each class two experts: ${classes.length} classes, ${E} experts`)
  }
  const W = neutralMoe(cfg, d, cfg.dFf, E)
  const primary = new Int32Array(V).fill(-1)
  const secondary = new Int32Array(V).fill(-1)
  const demoted = -8
  // The inverse of `rmsNormInto` for a one-hot input (linalg.mjs), eps included.
  const scale = Math.sqrt(1 / d + 1e-8)
  classes.forEach((members, c) => {
    members.forEach((tokenName, k) => {
      const id = TOKEN[tokenName]
      if (id === undefined) return
      const half = k % 2
      const p = 2 * c + half
      const s = 2 * ((c + 1) % classes.length) + half
      if (p === s) throw new Error(`token ${tokenName} would get the same expert twice`)
      for (let e = 0; e < E; e++) W.router.data[e * d + (register.token + id)] = demoted * scale
      W.router.data[p * d + (register.token + id)] = (6 + (id % 4)) * scale
      W.router.data[s * d + (register.token + id)] = (-1.5 + (id % 3)) * scale
      primary[id] = p
      secondary[id] = s
    })
  })
  return { W, primary, secondary }
}

/**
 * One signature token per expert, and no token is its own answer.
 *
 * The second condition is not a refinement, it is what makes the accuracy a
 * measurement. A token whose bucket drops both assignments keeps only its own
 * one-hot in the residual, so the model answers the token itself; if that token
 * were the answer its signature expert names, the drop would look free for
 * exactly those tokens. Choosing the signatures away from their own owner
 * removes the accident, and the first pool entry that satisfies both conditions
 * is taken so the choice is a rule and not a search.
 */
export function answerSignatures(primary, experts) {
  const pool = 'abcdefghijklmnopqrstuvwxyz'.split('').map((name) => TOKEN[name])
  const used = new Set()
  const answers = []
  for (let e = 0; e < experts; e++) {
    const pick = pool.find((id) => primary[id] !== e && !used.has(id))
    if (pick === undefined) throw new Error(`no signature token left for expert ${e}`)
    used.add(pick)
    answers.push(pick)
  }
  return answers
}

/**
 * The answer readout: make the mixture's expert outputs a next-token vote.
 *
 * The router studies above can say which expert a token went to and how much
 * gate mass it carried there. They cannot say what the model *answered*, because
 * the experts were left neutral and the readout empty — the routing report was
 * the whole output. This plants an answer: expert `e` writes a unit into the
 * answer register at `answers[e]`, and a readout copies the answer register into
 * the token block at `gain`, where the logits are read. A token served by its
 * pair therefore answers its primary expert's token, weighted by the two gates,
 * and the answer is a function of which experts ran — which is what a capacity
 * bucket removes.
 *
 * The FFN has no bias, so the output is a product: `silu(W_gate x) (.) (W_up x)`.
 * One row per vocabulary entry makes both factors 20 and 1 for that entry and 0
 * for every other, and the down row carries `1 / silu(20)`, so the product is the
 * constant 1 in one dimension and 0 everywhere else — exactly, up to rounding,
 * and independent of how far the preset's width pushes the normaliser.
 *
 * That gain is *measured* here rather than assumed: the probe is a one-hot with
 * the constant-1 bias channel set, normalised by the same function the block
 * uses. The router plant above writes its divisor as a constant and inherits a
 * factor of √2 from the bias channel; this one reads the gain off the normaliser
 * so the answer register does not inherit anything.
 *
 * Returns the readout matrix, so the caller cannot pair these experts with a
 * readout that points somewhere else.
 */
export function plantAnswerExperts(cfg, register, W, answers, gain = 32) {
  const d = cfg.dModel
  const E = W.experts.length
  if (answers.length !== E) {
    throw new Error(`one answer per expert: ${answers.length} answers, ${E} experts`)
  }
  const dFf = W.experts[0].wGate.rows
  if (V > dFf) throw new Error(`the answer plant needs ${V} rows per expert, and dFf is ${dFf}`)
  const distinct = new Set(answers)
  if (distinct.size !== answers.length) throw new Error('two experts answer with the same token')

  const probe = new Float64Array(d)
  probe[register.token] = 1
  probe[register.bias] = 1
  const normed = new Float64Array(d)
  rmsNormInto(probe, 0, ones(d), normed, d)
  const at = normed[register.token]

  const gateWeight = 20 / at
  const upWeight = 1 / at
  const downWeight = 1 / silu(20)
  answers.forEach((answer, e) => {
    const ffn = W.experts[e]
    for (let v = 0; v < V; v++) {
      ffn.wGate.data[v * d + (register.token + v)] = gateWeight
      ffn.wUp.data[v * d + (register.token + v)] = upWeight
      ffn.wDown.data[(register.answer + answer) * dFf + v] = downWeight
    }
  })
  return readoutAnswerToToken(d, register, gain)
}
