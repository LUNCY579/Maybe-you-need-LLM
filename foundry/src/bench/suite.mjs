/**
 * The suite: every measurement in `docs/DISCOVERIES.md` comes from here.
 *
 * Each study returns plain JSON, and each row is a measurement of a real
 * forward pass plus the accounting of the model that produced it. Nothing in
 * this file asserts a result; the numbers either come back or the run fails.
 */

import { assertCpuOnly, measure, ledgerSnapshot } from '../guard.mjs'
import { matrix, logit } from '../linalg.mjs'
import { V, VOCAB, run, decodeTokenByToken, makeModel, preset, registerFor, newCaches } from '../model.mjs'
import * as S from '../synth.mjs'
import * as T from './tasks.mjs'
import * as A from '../accounting.mjs'
import { surgeryStudy, laneSweepStudy, taskSignature } from '../surgery.mjs'
import { SCHEDULES, widthsFor, balanceToBudget } from '../schedule.mjs'

function rmsOf(x) {
  let s = 0
  for (let i = 0; i < x.length; i++) s += x[i] * x[i]
  return Math.sqrt(s / Math.max(1, x.length))
}

function prefillFlops(model, tokens) {
  return A.flopsPerToken(model, tokens).total * tokens
}

/**
 * The measure grid: one grid, matched across every size class.
 *
 * v0.9 let each class run its own grid — `nano` the full one, `micro` and `milli`
 * reduced ones — which made every cross-class difference smaller than the largest
 * grid difference unmeasurable, and left rows labelled "moves with width" that were
 * as likely to be grid artefacts. v0.10 retires that: all three classes run
 * **the same case counts**, declared once here, so a difference between classes is
 * a difference between widths.
 *
 * The shared grid is the one `milli` can afford, because `milli` is the binding
 * class: a forward pass at d = 320 costs (320/96)² ≈ 11× what it costs at `nano`,
 * and `milli` must also carry the preset-independent sections (the four-width
 * surgery matrix, the lane sweep) that every run carries at full size.  What each
 * class gives up, stated plainly:
 *
 *   - `nano` gives up the most: the full grid's 24 induction sequences become 2,
 *     its 20 retrieval cases become 6, its 4 pair counts become 2, its 12
 *     arbitration cases become 2, its 8 depth sequences become 2, its 8 × 96 motif
 *     study becomes 2 × 32. Its full-grid numbers remain in `run15` — superseded as
 *     canonical, never deleted.
 *   - `micro` gives up 8 of 10 induction sequences, 4 of 10 retrieval cases, 4 of 6
 *     arbitration cases, half its motifs (and 96 → 32 tokens); depth it keeps at 2
 *     here where it ran 8 before.
 *   - `milli` keeps exactly what `run17` ran, because the shared grid *is* its grid.
 *
 * The reductions are all over *cases*, never over the task: sequence length,
 * alphabet and seed are untouched, so the three classes still answer the same
 * question about the same data with the same number of draws of it.
 *
 * `runAll` copies this table into the artifact twice — `declared` and `effective` —
 * and `test/sizes.test.mjs` asserts that all three classes ran byte-identical
 * grids and that the grid equals what the studies actually executed.
 */
/**
 * The grid every study runs when a class declares nothing. `PRESET_GRID` overrides
 * it per class, and `docs/SIZES.md` prints the effective grid by merging the two —
 * so the page shows the case counts a number actually came from rather than the
 * word "default". `test/sizes.test.mjs` checks this table against what the nano
 * studies really run, which is what keeps it from drifting.
 */
export const BASE_GRID = Object.freeze({
  induction: { sequences: 24, trapCases: 8 },
  retrieval: { cases: 20, pairCounts: [3, 6, 9, 12] },
  arbitration: { cases: 12 },
  depth: { sequences: 8 },
  motifs: { sequences: 8, length: 96 },
})

/**
 * The matched grid. Every class runs this and only this, so the size axis is
 * measured rather than inferred: the largest class sets the case counts, because
 * it is the one whose budget binds, and `nano` inherits them at 1/11 the cost.
 */
export const MATCHED_GRID = Object.freeze({
  induction: { sequences: 2, trapCases: 2 },
  retrieval: { cases: 6, pairCounts: [3, 6] },
  arbitration: { cases: 2 },
  depth: { sequences: 2 },
  motifs: { sequences: 2, length: 32 },
})

/** Every class declares the same grid. The table exists so a class cannot quietly keep its own. */
export const PRESET_GRID = Object.freeze({
  nano: MATCHED_GRID,
  micro: MATCHED_GRID,
  milli: MATCHED_GRID,
})

/** The headline study: which organ buys which part of the induction task. */
export function inductionStudy(presetName = 'nano', options = {}) {
  const sequences = T.automatonSequences({ n: options.sequences ?? 24, length: options.length ?? 96, alphabet: 26, seed: options.seed ?? 1 })
  const variants = [
    { label: 'neutral · no circuit', organs: [], delta: false },
    { label: 'shift only', organs: ['conv'], delta: false },
    { label: 'linear, no shift', organs: ['linear'], delta: true },
    { label: 'shift + linear (gated, additive)', organs: ['conv', 'linear'], delta: false },
    { label: 'shift + linear (delta rule)', organs: ['conv', 'linear'], delta: true },
    { label: 'shift + window', organs: ['conv', 'window'], delta: false },
    { label: 'MOSAIC pair, side by side and added', organs: ['conv', 'linear', 'window'], delta: true },
    { label: 'MOSAIC pair, fused and summed', organs: ['conv', 'hybrid'], delta: true, mode: 'sum' },
    { label: 'MOSAIC pair, fused and arbitrated', organs: ['conv', 'hybrid'], delta: true, mode: 'policy' },
  ]
  const rows = []
  for (const variant of variants) {
    const model = S.buildInductionModel({ presetName, organs: variant.organs, delta: variant.delta, mode: variant.mode })
    const breakdown = A.paramBreakdown(model)
    const params = breakdown.total
    const flops = prefillFlops(model, sequences[0].length) * sequences.length
    const { value, seconds } = measure(`induction:${variant.label}`, flops, () => T.evaluateInduction(model, sequences, 26))
    rows.push({
      label: variant.label,
      organs: variant.organs,
      params,
      activeParams: breakdown.active,
      accuracy: value.overall.model,
      ruleOracle: value.overall.rule,
      chance: value.overall.chance,
      buckets: value.table,
      seconds,
    })
  }
  // The frequency trap: the same circuit, on data built to tell the two
  // memories apart.
  const traps = []
  for (const repeats of [1, 2, 4, 8]) {
    const cases = T.trapSequences({ n: options.trapCases ?? 8, repeats, filler: 40, seed: 7 })
    const row = { repeats }
    for (const [label, delta] of [['additive', false], ['delta', true]]) {
      const model = S.buildInductionModel({ presetName, organs: ['conv', 'linear'], delta })
      const flops = prefillFlops(model, cases[0].tokens.length - 1) * cases.length
      const { value } = measure(`trap:${label}:${repeats}`, flops, () => T.evaluateTrap(model, cases))
      row[label] = value.accuracy
    }
    traps.push(row)
  }
  return { preset: presetName, sequences: sequences.length, length: sequences[0].length, rows, traps }
}

/**
 * Distance study: the same circuit with the window widened and narrowed, so the
 * crossover between a window and an accumulator is visible rather than argued.
 */
export function retrievalStudy(presetName = 'nano', options = {}) {
  const pairCounts = options.pairCounts ?? [3, 6, 9, 12]
  const variants = [
    { label: 'linear, delta rule (W n/a)', organs: ['conv', 'linear'], overrides: {} },
    { label: 'window only (W=8)', organs: ['conv', 'window'], overrides: { window: 8 } },
    { label: 'window only (W=24)', organs: ['conv', 'window'], overrides: { window: 24 } },
    { label: 'window only (W=24) + RoPE(4)', organs: ['conv', 'window'], overrides: { window: 24, rotaryDim: 4 } },
    { label: 'MOSAIC hybrid (W=24)', organs: ['conv', 'linear', 'window'], overrides: {} },
  ]
  const rows = []
  for (const variant of variants) {
    const model = S.buildInductionModel({ presetName, organs: variant.organs, overrides: variant.overrides })
    const byPairs = []
    for (const pairs of pairCounts) {
      const cases = T.retrievalSequences({ n: options.cases ?? 20, pairs, seed: options.seed ?? 2 })
      const flops = prefillFlops(model, cases[0].tokens.length) * cases.length
      const { value } = measure(`retrieval:${variant.label}:${pairs}`, flops, () => T.evaluateRetrieval(model, cases))
      byPairs.push({ pairs, accuracy: value.accuracy, mrr: value.mrr, tokens: cases[0].tokens.length })
    }
    rows.push({ label: variant.label, organs: variant.organs, overrides: variant.overrides, byPairs, params: A.paramBreakdown(model).total })
  }
  return { preset: presetName, chance: 1 / 13, rows }
}

/** Depth study: exact counting, with and without a memory, against the window bound. */
export function depthStudy(presetName = 'nano', options = {}) {
  const sequences = T.parenSequences({ n: options.sequences ?? 8, length: 128, openBias: 0.55, seed: options.seed ?? 3 })
  const variants = [
    { label: 'accumulator (γ = 1 − 2e−9)', organs: ['linear'], gateBias: 20 },
    { label: 'forgetting (γ = 0.98)', organs: ['linear'], gateBias: logit(0.98) },
    { label: 'neutral · no accumulator', organs: [], gateBias: 20 },
  ]
  const rows = []
  for (const variant of variants) {
    const model = S.buildDepthModel({ presetName, organs: variant.organs, gateBias: variant.gateBias })
    const flops = prefillFlops(model, sequences[0].tokens.length) * sequences.length
    const { value } = measure(`depth:${variant.label}`, flops, () => T.evaluateDepth(model, sequences, model.register, { window: 24 }))
    rows.push({
      label: variant.label,
      exactRate: value.exactRate,
      maxError: value.maxError,
      byDepth: value.byDepth,
      analyticWindowAccuracy: value.analyticWindowAccuracy,
      params: A.paramBreakdown(model).total,
    })
  }
  return { preset: presetName, sequences: sequences.length, length: sequences[0].tokens.length, rows }
}

/**
 * Sparse dispatch: does the router route, and what does selectivity cost?
 *
 * Pinned to `nano` (top-1) and not to the run's preset: the plant gives each
 * class one expert and leaves every other router row at zero, which under a
 * sigmoid is probability 0.5, not 0. At top-1 the planted expert's logit of 12
 * wins outright and that does not matter; at top-2 the second slot is a seven-
 * way tie broken by expert index, so a top-2 run of *this* plant measures the
 * tie-break rather than the router. The place for a top-2 table is
 * `moeTop2Study` below, which plants a pair per token.
 */
const DISPATCH_CLASSES = [
  ['a', 'e', 'i', 'o', 'u'],
  ['b', 'c', 'd', 'f', 'g', 'h', 'j', 'k'],
  ['l', 'm', 'n', 'p', 'q', 'r', 's', 't'],
  ['v', 'w', 'x', 'y', 'z', '(', ')'],
]

export function moeStudy(presetName = 'nano') {
  const cfg = { ...preset(presetName), latentRank: 0 }
  const register = registerFor(cfg)
  const classes = DISPATCH_CLASSES
  if (classes.length !== cfg.moeExperts) {
    throw new Error(`the dispatch study plants one class per expert: ${classes.length} classes, ${cfg.moeExperts} experts`)
  }
  const W = S.plantClassRouter(cfg, register, classes)
  const ones = new Float64Array(cfg.dModel).fill(1)
  const model = makeModel({
    cfg,
    blocks: [{ organ: 'moe', role: 'dispatch', W, normGain: ones }],
    embed: S.oneHotEmbed(cfg.dModel),
    finalGain: ones,
    readout: matrix(cfg.dModel, cfg.dModel),
  })
  const sequences = T.inductionSequences({ n: 12, length: 64, alphabet: 26, seed: 21 })
  const flops = prefillFlops(model, 64) * sequences.length
  const { value } = measure('moe:dispatch', flops, () => T.evaluateMoe(model, sequences, classes))
  return {
    preset: presetName,
    experts: cfg.moeExperts,
    topK: cfg.moeTopK,
    classes: classes.map((c) => c.join('')),
    ...value,
    denseFlopsPerToken: A.flopsPerToken(model, 64).total,
    params: A.paramBreakdown(model).total,
  }
}

/**
 * Sparse dispatch at top-2, on a plant that gives each token two experts.
 *
 * The top-1 study above cannot say anything about gate mass, because at top-1
 * every gate normalises to 1. This one runs at `micro` — the preset the ladder
 * gives top-2 — on the pair plant: four classes of two experts each, every token
 * routed to its own expert and to the same half of the next class round the
 * ring, with the two logits a property of the token (see
 * `synth.plantPairRouter`). The measure then has three different drop counts to
 * report — assignments, the gate mass they carried, and tokens — instead of one,
 * and the gate-mass column is the one only top-2 can produce.
 *
 * Pinned to `micro` for the same reason the other study is pinned to `nano`: the
 * plant and the preset have to agree about the expert count, and a run of a
 * top-2 plant on a top-1 preset would silently measure the selection rule.
 *
 * The second half of the study is what a bucket costs the *answer*, and it is
 * deliberately thin. `synth.plantAnswerExperts` gives each expert a signature
 * token in the answer register, so the mixture's expert outputs are a next-token
 * vote and the intact accuracy is a real number (100.0% of 768 against 3.2%
 * chance). Each row then reports `positionsLostPrimary`: the tokens whose heavier
 * assignment the bucket removed.
 *
 * That column is arithmetic over the mask, and it is here only because the
 * readout established which assignment the answer needs. A review of the first
 * version of this — which replayed every row inside the forward pass and printed
 * accuracy, MRR and a kept/dropped split — found that all three were exact
 * functions of the same two survival bits: accuracy was one minus the
 * primary-loss rate at every factor and rule, and MRR took three values decided
 * by which of the two assignments survived. Replaying six rows to restate a
 * count cost a quarter of the suite, so the replays moved into the floors, which
 * check the identity against the model's own logits on the same plant.
 */
export function moeTop2Study(presetName = 'micro') {
  const cfg = { ...preset(presetName), latentRank: 0 }
  const register = registerFor(cfg)
  const classes = DISPATCH_CLASSES
  if (cfg.moeTopK !== 2) {
    throw new Error(`the pair plant is a top-2 study: ${presetName} selects ${cfg.moeTopK}`)
  }
  const { W, primary, secondary } = S.plantPairRouter(cfg, register, classes)
  const answers = S.answerSignatures(primary, cfg.moeExperts)
  const readout = S.plantAnswerExperts(cfg, register, W, answers)
  const ones = new Float64Array(cfg.dModel).fill(1)
  const model = makeModel({
    cfg,
    blocks: [{ organ: 'moe', role: 'dispatch', W, normGain: ones }],
    embed: S.oneHotEmbed(cfg.dModel),
    finalGain: ones,
    readout,
  })
  const sequences = T.inductionSequences({ n: 12, length: 64, alphabet: 26, seed: 21 })
  // The rule the model is answering: a token's successor is the token its heavier
  // expert says. Twelve letter sequences, so every position is one the plant
  // covers.
  const answerOf = (id) => (primary[id] >= 0 ? answers[primary[id]] : -1)
  const perSequence = prefillFlops(model, 64)
  const { value } = measure('moe:top2', perSequence * sequences.length, () =>
    T.evaluateMoe(model, sequences, classes, { primary, secondary }, { answerOf }),
  )
  return {
    preset: presetName,
    experts: cfg.moeExperts,
    topK: cfg.moeTopK,
    classes: classes.map((c) => c.join('')),
    answers: answers.map((id) => VOCAB[id]),
    answerRule: "a token's successor is its primary expert's signature token; the answer cost of a bucket is the tokens whose heavier assignment went",
    ...value,
    denseFlopsPerToken: A.flopsPerToken(model, 64).total,
    params: A.paramBreakdown(model).total,
  }
}

/**
 * The measured presets' motif stacks, in full: parameters, non-zero parameters,
 * registers, and the cache at two contexts.
 *
 * This is accounting, not benchmarking — no forward pass — and it is the table
 * `ARCHITECTURE.md` quotes. It lives in the suite rather than in a shell because a
 * documented number that no run records is a number nobody can check: the size
 * table carried three presets' figures for a while and only one of them was in a
 * results file.
 */
export function presetStudy() {
  return ['nano', 'micro', 'milli'].map((presetName) => {
    const model = S.buildSpectralModel({ presetName })
    const breakdown = A.paramBreakdown(model)
    return {
      preset: presetName,
      dModel: model.cfg.dModel,
      blocks: model.blocks.length,
      params: breakdown.total,
      active: breakdown.active,
      cacheAt8k: A.cacheBytes(model, 8192).total,
      cacheAt32k: A.cacheBytes(model, 32768).total,
    }
  })
}

/** The size ladder, accounted and not run. */
export function sizeStudy() {
  return { rows: A.ladderReport(), presets: presetStudy() }
}

/**
 * The same circuit at three widths: the parameters, the accuracy, and what the
 * forward pass actually cost on this machine. Accuracy is not expected to move
 * — a constructed circuit does not improve with width — and the point of
 * measuring is to be able to say that with a number instead of a shrug.
 */
export function sweepStudy() {
  const sequences = T.automatonSequences({ n: 12, length: 96, alphabet: 26, seed: 1 })
  const rows = []
  for (const presetName of ['nano', 'micro', 'milli']) {
    const model = S.buildInductionModel({ presetName, organs: ['conv', 'linear', 'window'] })
    const flops = prefillFlops(model, 96) * sequences.length
    const { value, seconds } = measure(`sweep:${presetName}`, flops, () => T.evaluateInduction(model, sequences, 26))
    const breakdown = A.paramBreakdown(model)
    rows.push({
      preset: presetName,
      dModel: model.cfg.dModel,
      blocks: model.blocks.length,
      params: breakdown.total,
      activeParams: breakdown.active,
      accuracy: value.overall.model,
      seconds,
      flops,
      tokensPerSecond: (sequences.length * 96) / Math.max(seconds, 1e-6),
    })
  }
  return { rows, sequences: sequences.length, length: 96 }
}

/**
 * Systems: does a cached decode equal a full pass, how much cache does a long
 * context need, and does the stack preserve or destroy the signal it carries?
 */
export function systemStudy(presetName = 'nano') {
  const model = S.buildInductionModel({ presetName })
  const tokens = T.inductionSequences({ n: 1, length: 48, seed: 9 })[0]
  const prefill = run(model, tokens)
  const incremental = decodeTokenByToken(model, tokens)
  let maxLogitDiff = 0
  for (let i = 0; i < prefill.logits.length; i++) {
    maxLogitDiff = Math.max(maxLogitDiff, Math.abs(prefill.logits[i] - incremental.logits[i]))
  }
  let maxResidualDiff = 0
  for (let i = 0; i < prefill.residual.length; i++) {
    maxResidualDiff = Math.max(maxResidualDiff, Math.abs(prefill.residual[i] - incremental.residuals[i]))
  }

  // The cache and the intensity are measured on the full motif model, not on the
  // stripped circuit: the circuit is a deployment of three organs, and quoting
  // its cache would flatter the architecture it is meant to describe.
  const motifModel = S.buildSpectralModel({ presetName })
  const decodeAt8k = A.decodeIntensity(motifModel, 8192)
  const decodeAt32k = A.decodeIntensity(motifModel, 32768)
  const motifParams = A.paramBreakdown(motifModel)

  // Signal preservation: the residual norm after each prefix of the stack.
  const spectral = motifModel
  const short = T.inductionSequences({ n: 1, length: 32, seed: 4 })[0]
  const norms = []
  for (let k = 0; k <= spectral.blocks.length; k++) {
    const truncated = { ...spectral, blocks: spectral.blocks.slice(0, k), readoutActive: false }
    const { residual } = run(truncated, short)
    let total = 0
    for (let t = 0; t < short.length; t++) {
      total += rmsOf(residual.subarray(t * spectral.cfg.dModel, (t + 1) * spectral.cfg.dModel))
    }
    norms.push({ depth: k, rms: total / short.length })
  }

  // The organ ledger for the compiled model: where the parameters went.
  const breakdown = A.paramBreakdown(model)
  return {
    decodeEquivalence: { maxLogitDiff, maxResidualDiff, tokens: tokens.length },
    cache: {
      at8k: { bytes: decodeAt8k.cacheBytes, intensity: decodeAt8k.intensity, flopsPerToken: decodeAt8k.flopsPerToken },
      at32k: { bytes: decodeAt32k.cacheBytes, intensity: decodeAt32k.intensity, flopsPerToken: decodeAt32k.flopsPerToken },
      balance: decodeAt8k.balance,
      motifParams: motifParams.total,
      motifByOrgan: motifParams.byOrgan,
    },
    signal: norms,
    params: breakdown,
    budget: ledgerSnapshot(),
  }
}

/**
 * Arbitration: the window organ and the linear organ, on data where they
 * nominate different tokens.
 *
 * Two models, one pair of organs, one set of weights: `mode` decides only how
 * the two votes are combined, which is what makes this a comparison of rules
 * and not of weights. The gain sweep is the other half of the argument: the
 * sum's answer is set by the ratio of the two organs' gains, and the policy's
 * is not.
 */
export function arbitrationStudy(presetName = 'nano', options = {}) {
  const casesPer = options.cases ?? 12
  const layouts = [
    { label: 'copies inside the window', copies: 6, layout: 'in-window' },
    { label: 'copies behind the filler', copies: 6, layout: 'out-of-window' },
  ]
  const rows = []
  for (const spec of layouts) {
    const cases = T.collisionSequences({ n: casesPer, copies: spec.copies, layout: spec.layout, seed: options.seed ?? 13 })
    for (const mode of ['sum', 'policy']) {
      const model = S.buildInductionModel({ presetName, organs: ['conv', 'hybrid'], mode })
      const flops = prefillFlops(model, cases[0].tokens.length) * cases.length
      const { value } = measure(`arbitration:${mode}:${spec.layout}`, flops, () => T.evaluateCollision(model, cases))
      rows.push({ layout: spec.label, mode, ...value, params: A.paramBreakdown(model).total })
    }
  }

  const cases = T.collisionSequences({ n: casesPer, copies: 6, layout: 'in-window', seed: options.seed ?? 13 })
  const sweep = []
  for (const windowGain of [0.25, 0.5, 1, 2, 4]) {
    const row = { windowGain }
    for (const mode of ['sum', 'policy']) {
      const model = S.buildInductionModel({ presetName, organs: ['conv', 'hybrid'], mode, windowGain })
      const flops = prefillFlops(model, cases[0].tokens.length) * cases.length
      const { value } = measure(`arbitration:gain:${mode}:${windowGain}`, flops, () => T.evaluateCollision(model, cases))
      row[mode] = value.accuracy
      row[`${mode}Purity`] = value.purityWhenDisagreed
    }
    sweep.push(row)
  }
  return { preset: presetName, tokens: cases[0].tokens.length, rows, sweep }
}

/**
 * Depth, with the width held fixed.
 *
 * The width sweep says a constructed circuit does not improve with width (100%
 * at d = 96, 160 and 320): accuracy is a property of the wiring. This asks the
 * complementary question, which nobody had measured: does the wiring survive
 * being stacked? The register map is what should make it survive — a register is
 * a fixed block of the residual stream, so a second motif reads the same block a
 * first one wrote — and the cache is the thing that should pay, because a second
 * motif brings a second window.
 */
export function motifStudy(presetName = 'nano', options = {}) {
  const length = options.length ?? 96
  const sequences = T.automatonSequences({ n: options.sequences ?? 8, length, alphabet: 26, seed: 1 })
  const rows = []
  for (const motifs of [1, 2, 3]) {
    const model = S.buildInductionModel({ presetName, organs: ['conv', 'hybrid'], motifs })
    const flops = prefillFlops(model, length) * sequences.length
    const { value, seconds } = measure(`motifs:${motifs}`, flops, () => T.evaluateInduction(model, sequences, 26))
    const breakdown = A.paramBreakdown(model)
    rows.push({
      motifs,
      blocks: model.blocks.length,
      params: breakdown.total,
      activeParams: breakdown.active,
      accuracy: value.overall.model,
      ruleOracle: value.overall.rule,
      cacheAt512: A.cacheBytes(model, 512).total,
      seconds,
    })
  }
  return { preset: presetName, sequences: sequences.length, length, rows }
}

/**
 * OpenELM's mechanism, priced: a different feed-forward width in every layer.
 *
 * It is the one mechanism in the family ledger that is *ABI-compatible* with this
 * architecture — it changes the mixture's inner width, which no register indexes,
 * so it cannot break the register map. At an equal total budget the three
 * schedules are arithmetically identical in parameters, FLOPs and cache, because
 * a mixture's cost is linear in `dFf`: what a schedule moves is the
 * *distribution*, not the bill. So the only thing left to measure is whether the
 * distribution changes the signal the stack carries, and that is what the
 * residual RMS by depth reports.
 *
 * It cannot measure quality. Whether spending the width early is worth more than
 * spending it late is a question about training, and this foundry may not train.
 * The table prices the shape and says so.
 */
export function widthScheduleStudy(presetName = 'micro', { motifs = 4 } = {}) {
  const p = preset(presetName)
  // Four mixtures, so a schedule has somewhere to go: at one motif the
  // front-loaded and back-loaded shapes are single numbers and measure nothing.
  const layers = motifs * 3
  const mixtures = motifs
  const budget = mixtures * p.dFf
  // The schedule's bill is accounting over a shape and reads no task at all; only
  // its signal column runs a forward pass, and that one sequence is declared so
  // the 1.3% is traceable to what produced it.
  const probeCases = T.inductionSequences({ n: 1, length: 32, seed: 4 })
  const short = probeCases[0]
  const rows = []
  for (const schedule of SCHEDULES) {
    const weights = schedule.weights(mixtures)
    const widths = balanceToBudget(widthsFor(p.dFf, weights), budget)
    const model = S.buildSpectralModel({ presetName, dFfPerLayer: widths, layers, randomiseRect: true })
    const breakdown = A.paramBreakdown(model)
    const flops = A.flopsPerToken(model, 512).total
    const norms = []
    for (let k = 0; k <= model.blocks.length; k++) {
      const truncated = { ...model, blocks: model.blocks.slice(0, k), readoutActive: false }
      const { residual } = run(truncated, short)
      let total = 0
      for (let t = 0; t < short.length; t++) {
        total += rmsOf(residual.subarray(t * model.cfg.dModel, (t + 1) * model.cfg.dModel))
      }
      norms.push(total / short.length)
    }
    const first = norms[0]
    const last = norms[norms.length - 1]
    rows.push({
      id: schedule.id,
      label: schedule.label,
      describe: schedule.describe,
      widths,
      minWidth: Math.min(...widths),
      maxWidth: Math.max(...widths),
      meanWidth: widths.reduce((a, b) => a + b, 0) / widths.length,
      params: breakdown.total,
      activeParams: breakdown.active,
      flopsPerToken: flops,
      cacheAt8192: A.cacheBytes(model, 8192).total,
      rms: norms.map((x) => Number(x.toFixed(6))),
      finalRms: last,
      rmsDrift: first === 0 ? 0 : (last - first) / first,
    })
  }
  // The identity, stated as the spread the table actually shows.
  const paramSpread = (Math.max(...rows.map((r) => r.params)) - Math.min(...rows.map((r) => r.params))) / Math.max(...rows.map((r) => r.params))
  const flopSpread = (Math.max(...rows.map((r) => r.flopsPerToken)) - Math.min(...rows.map((r) => r.flopsPerToken))) / Math.max(...rows.map((r) => r.flopsPerToken))
  // What the schedule can move, once the bill is fixed: the residual signal at
  // the output, measured against the uniform stack's own final RMS.
  const uniformFinal = rows.find((r) => r.id === 'uniform').finalRms
  for (const row of rows) row.finalRmsVsUniform = uniformFinal === 0 ? 0 : (row.finalRms - uniformFinal) / uniformFinal
  const signalSpread = Math.max(...rows.map((r) => Math.abs(r.finalRmsVsUniform)))
  return {
    preset: presetName,
    motifs,
    layers,
    mixtures,
    budget,
    dFf: p.dFf,
    probe: taskSignature({ cases: probeCases, alphabet: 10, seed: 4 }),
    paramSpread,
    flopSpread,
    signalSpread,
    rows,
  }
}

/**
 * The same matrix at the size class's own residual width.
 *
 * The four-width sweep is deliberately preset-independent — it builds its own
 * hosts at 128, 200, 384 and 512, which is what lets one artifact compare widths
 * without re-running the suite four times. The consequence is that a `milli` run
 * would otherwise contain no milli-width surgery at all. This calls the same
 * study with one width, the class's own `dModel` (320 for `milli`): same eight
 * host geometries, same canonical task and digest, same five plantings, same
 * `measure` accounting. Only the label differs, and the artifact carries it, so a
 * reader knows which class the width belongs to.
 */
export function sizeClassStudy(presetName = 'milli') {
  const p = preset(presetName)
  const study = surgeryStudy({ widths: [p.dModel] })
  return { preset: presetName, dModel: p.dModel, ...study }
}

/** Everything, in one object, for the results file. */
export function runAll(presetName = 'nano') {
  assertCpuOnly()
  const grid = PRESET_GRID[presetName] ?? {}
  const effective = Object.fromEntries(
    Object.keys(BASE_GRID).map((study) => [study, { ...BASE_GRID[study], ...(grid[study] ?? {}) }]),
  )
  const reduced = Object.keys(grid).length > 0
  return {
    generatedAt: new Date().toISOString(),
    preset: presetName,
    grid: {
      declared: grid,
      effective,
      reduced,
      note: reduced
        ? `the ${presetName} class runs the matched grid shared by all three classes (recorded here, not lifted from the guard): fewer cases per study than the full grid, over the same tasks, lengths, alphabets and seeds`
        : 'the default grid: nothing was reduced for this class',
    },
    induction: inductionStudy(presetName, grid.induction),
    arbitration: arbitrationStudy(presetName, grid.arbitration),
    retrieval: retrievalStudy(presetName, grid.retrieval),
    depth: depthStudy(presetName, grid.depth),
    moe: moeStudy(),
    moeTop2: moeTop2Study(),
    sweep: sweepStudy(),
    motifs: motifStudy(presetName, grid.motifs),
    surgery: surgeryStudy(),
    sizeClass: sizeClassStudy(presetName),
    lanes: laneSweepStudy(),
    schedule: widthScheduleStudy(),
    sizes: sizeStudy(),
    systems: systemStudy(presetName),
    budget: ledgerSnapshot(),
  }
}
