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

function rmsOf(x) {
  let s = 0
  for (let i = 0; i < x.length; i++) s += x[i] * x[i]
  return Math.sqrt(s / Math.max(1, x.length))
}

function prefillFlops(model, tokens) {
  return A.flopsPerToken(model, tokens).total * tokens
}

/** The headline study: which organ buys which part of the induction task. */
export function inductionStudy(presetName = 'nano', options = {}) {
  const sequences = T.automatonSequences({ n: options.sequences ?? 24, length: options.length ?? 96, alphabet: 26, seed: 1 })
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
    const cases = T.trapSequences({ n: 8, repeats, filler: 40, seed: 7 })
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
export function retrievalStudy(presetName = 'nano') {
  const pairCounts = [3, 6, 9, 12]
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
      const cases = T.retrievalSequences({ n: 20, pairs, seed: 2 })
      const flops = prefillFlops(model, cases[0].tokens.length) * cases.length
      const { value } = measure(`retrieval:${variant.label}:${pairs}`, flops, () => T.evaluateRetrieval(model, cases))
      byPairs.push({ pairs, accuracy: value.accuracy, mrr: value.mrr, tokens: cases[0].tokens.length })
    }
    rows.push({ label: variant.label, organs: variant.organs, overrides: variant.overrides, byPairs, params: A.paramBreakdown(model).total })
  }
  return { preset: presetName, chance: 1 / 13, rows }
}

/** Depth study: exact counting, with and without a memory, against the window bound. */
export function depthStudy(presetName = 'nano') {
  const sequences = T.parenSequences({ n: 8, length: 128, openBias: 0.55, seed: 3 })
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
 * The second half of the study is what a bucket costs the *answer*. The routing
 * report says which assignments a policy removes; it cannot say what the model
 * then says, and no reading of the gate mass can settle it. So the experts are
 * given something to say — `synth.plantAnswerExperts` makes expert `e` answer
 * with its signature token — and the model's logits are read as a next-token
 * answer. Every row of the dispatch table that sheds anything is then replayed
 * as a real forward pass with that row's mask applied inside the mixture, and the
 * accuracy is measured. Rows that shed nothing are not replayed: their mask is
 * empty, and a floor asserts the empty mask reproduces the intact logits exactly,
 * so the identity is checked rather than assumed.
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
    T.evaluateMoe(model, sequences, classes, { primary, secondary }, { answerOf, collectMasks: true }),
  )
  const { masks, ...evaluated } = value

  const replayKeys = []
  const collect = (rule, rows) => {
    for (const row of rows) if (row.assignmentsDropped > 0) replayKeys.push(`${rule}:${row.factor}`)
  }
  collect('fifo', evaluated.dispatch.rows)
  if (evaluated.dispatch.heaviest) collect('heaviest', evaluated.dispatch.heaviest.rows)
  const replay = replayKeys.length
    ? measure('moe:top2:answer', perSequence * sequences.length * replayKeys.length, () =>
        T.scoreMoeAnswers(model, sequences, { primary }, answerOf, replayKeys, masks),
      )
    : { value: new Map(), seconds: 0 }
  const attach = (rule, rows) => rows.map((row) => ({ ...row, answer: replay.value.get(`${rule}:${row.factor}`) ?? null }))
  evaluated.dispatch.rows = attach('fifo', evaluated.dispatch.rows)
  if (evaluated.dispatch.heaviest) {
    evaluated.dispatch.heaviest.rows = attach('heaviest', evaluated.dispatch.heaviest.rows)
  }

  return {
    preset: presetName,
    experts: cfg.moeExperts,
    topK: cfg.moeTopK,
    classes: classes.map((c) => c.join('')),
    answers: answers.map((id) => VOCAB[id]),
    answerRule: "a token's successor is its primary expert's signature token",
    ...evaluated,
    answeredRows: replayKeys.length,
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
export function arbitrationStudy(presetName = 'nano') {
  const layouts = [
    { label: 'copies inside the window', copies: 6, layout: 'in-window' },
    { label: 'copies behind the filler', copies: 6, layout: 'out-of-window' },
  ]
  const rows = []
  for (const spec of layouts) {
    const cases = T.collisionSequences({ n: 12, copies: spec.copies, layout: spec.layout, seed: 13 })
    for (const mode of ['sum', 'policy']) {
      const model = S.buildInductionModel({ presetName, organs: ['conv', 'hybrid'], mode })
      const flops = prefillFlops(model, cases[0].tokens.length) * cases.length
      const { value } = measure(`arbitration:${mode}:${spec.layout}`, flops, () => T.evaluateCollision(model, cases))
      rows.push({ layout: spec.label, mode, ...value, params: A.paramBreakdown(model).total })
    }
  }

  const cases = T.collisionSequences({ n: 12, copies: 6, layout: 'in-window', seed: 13 })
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

/** Everything, in one object, for the results file. */
export function runAll(presetName = 'nano') {
  assertCpuOnly()
  return {
    generatedAt: new Date().toISOString(),
    preset: presetName,
    induction: inductionStudy(presetName),
    arbitration: arbitrationStudy(presetName),
    retrieval: retrievalStudy(presetName),
    depth: depthStudy(presetName),
    moe: moeStudy(),
    moeTop2: moeTop2Study(),
    sweep: sweepStudy(),
    sizes: sizeStudy(),
    systems: systemStudy(presetName),
    budget: ledgerSnapshot(),
  }
}
