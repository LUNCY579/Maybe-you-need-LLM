/**
 * The frontier: the tasks the current organs are predicted to fail.
 *
 * Every study in `suite.mjs` passes. That is a fact about task choice, not about
 * the model: each task was written to be answered by an organ that exists. This
 * file writes the other kind — tasks chosen so that the organs this architecture
 * has should *not* be enough, each with a prediction stated before the run and a
 * verdict computed after it.
 *
 * The predictions are the point. A task that fails after you predicted it would
 * fail names a missing organ; a task that fails while you expected it to pass is
 * a bug in the circuit or in the story, and the two are not the same finding. So
 * each row carries `expectation` (`holds` or `fails`), a `reference` value, and a
 * verdict derived from the measurement and the grid's own one-case step — never
 * typed after the fact.
 *
 * **Sized by the resolution.** Phase A measured what the matched grid can
 * distinguish: at 6 retrieval cases one case is 16.7 points, which is why that
 * row is a direction. These tasks are sized *from* that: `casesFor(target)`
 * returns the case count at which one case is `target` points (10 by default), so
 * a predicted effect of 20 points is two cases clear of the grid and a single
 * flip cannot manufacture the verdict.
 */

import * as A from '../accounting.mjs'
import { BUDGET, measure, ledgerSnapshot } from '../guard.mjs'
import { V, newCaches, run } from '../model.mjs'
import { buildInductionModel, buildChainModel } from '../synth.mjs'
import { attentionCacheBytesPerToken } from '../organs/attention.mjs'
import {
  LETTERS,
  automatonSequences,
  chainSequences,
  ambiguousSequences,
  collisionSequences,
  evaluateChain,
  evaluateAmbiguous,
  evaluateCollision,
  evaluateInduction,
} from './tasks.mjs'

/** The class the frontier runs at: the cheapest, and the one every pass runs. */
export const FRONTIER_PRESET = 'nano'

/**
 * The class the chain pair runs at. A second read writes its answer into a second
 * answer register, dims [3V, 4V), and nano leaves one dim free — so the pair is
 * built at the next preset whose residual holds the map. Same circuits, one size
 * up; the cause is the register width and the page says so.
 */
export const CHAIN_PRESET = 'micro'

/**
 * The class the depth ladder runs at: seven answer registers, so eight reads. The
 * question here is not whether the organ composes but where it stops, and the map
 * is the only thing that can stop it, so the ladder runs at the widest preset whose
 * registers it can fill.
 */
export const DEPTH_PRESET = 'milli'
export const DEPTH_HOPS = 8

/** The resolution each row is sized to, in points: one case is this many. */
export const FRONTIER_TARGET_POINTS = 10

/**
 * Cases for a target resolution: `ceil(100 / points)`, floored at 6 so a row is
 * never decided by two flips, and capped at 24 so the page stays affordable.
 */
export function casesFor(points = FRONTIER_TARGET_POINTS) {
  return Math.min(24, Math.max(6, Math.ceil(100 / points)))
}

const pct = (x) => `${(x * 100).toFixed(1)}%`

/** The tolerance a verdict gets: one case, which is the grid's own step. */
function verdictFor({ expectation, measured, reference }, cases) {
  const tolerance = 1 / cases
  if (expectation === 'holds') return measured >= reference - tolerance ? 'confirmed' : 'refuted'
  return measured <= reference + tolerance ? 'confirmed' : 'refuted'
}

/**
 * Run the tasks and return the rows, each with its verdict computed from its own
 * measurement and case count.
 *
 * The two organ sets are the ones the published studies use: `['conv','linear']`
 * with the delta rule is the memory the suite calls "the delta rule", and
 * `['conv','window']` with W = 8 is the window organ the retrieval rows measure.
 */
export function frontierStudy({ preset = FRONTIER_PRESET, targetPoints = FRONTIER_TARGET_POINTS } = {}) {
  const cases = casesFor(targetPoints)
  const delta = buildInductionModel({ presetName: preset, organs: ['conv', 'linear'], delta: true })
  const window = buildInductionModel({ presetName: preset, organs: ['conv', 'window'], overrides: { window: 8 } })

  const spent = (model, length, count) => A.flopsPerToken(model, length).total * length * count
  const rows = []
  const add = (row) => rows.push({ ...row, cases, oneCase: 1 / cases, verdict: verdictFor(row, cases) })

  // 1 · Two hops, measured twice. The first row is what one memory read affords —
  // it answers the first hop, because the second hop needs the first read's value
  // as a key. The second row is that read, added as an organ: its query is the
  // answer register, so one hop's value is the next hop's key, and the readout
  // moves to the register it writes. Same task, same cases, one block apart.
  const chains = chainSequences({ n: cases })
  const single = buildChainModel({ presetName: CHAIN_PRESET, hops: 1 })
  const linked = buildChainModel({ presetName: CHAIN_PRESET, hops: 2 })
  const chainTokens = chains[0].tokens.length
  const oneRead = measure('frontier:multihop', spent(single, chainTokens, chains.length), () =>
    evaluateChain(single, chains),
  ).value
  const twoRead = measure('frontier:multihop:linked', spent(linked, chainTokens, chains.length), () =>
    evaluateChain(linked, chains),
  ).value
  add({
    id: 'multihop',
    label: 'two-hop chain (k₀→k₁→k₂), Δ memory, one read',
    prediction: 'answers the first hop, not the chain end',
    expectation: 'fails',
    reference: oneRead.chance,
    referenceLabel: 'chance 1/13',
    measured: oneRead.accuracy,
    detail: `first hop ${pct(oneRead.firstHopAccuracy)}`,
  })
  add({
    id: 'multihop:linked',
    label: 'two-hop chain, second read (the first read’s value is the next key)',
    prediction: 'the second read answers the chain end, and the first hop stops being the answer',
    expectation: 'holds',
    reference: 1,
    referenceLabel: '100%',
    measured: twoRead.accuracy,
    detail: `first hop ${pct(twoRead.firstHopAccuracy)}, one read ${pct(oneRead.accuracy)}`,
    closes: 'multihop',
  })
  // 1b · Three hops, so the link composes twice. The claim here is not that the
  // organ reaches a longer chain — that would be the row above written again — but
  // that each link buys exactly one hop: two reads land one short and three land on
  // the end, measured on the same chains.
  const chains3 = chainSequences({ n: cases, hops: 3 })
  const three = buildChainModel({ presetName: CHAIN_PRESET, hops: 3 })
  const chain3Tokens = chains3[0].tokens.length
  const twoOnThree = measure('frontier:multihop:two-reads', spent(linked, chain3Tokens, chains3.length), () =>
    evaluateChain(linked, chains3),
  ).value
  const threeRead = measure('frontier:multihop:linked-twice', spent(three, chain3Tokens, chains3.length), () =>
    evaluateChain(three, chains3),
  ).value
  add({
    id: 'multihop:linked-twice',
    label: 'three-hop chain (k₀→k₁→k₂→k₃), link composed twice',
    prediction: 'each link buys exactly one hop: two reads land one short, three reach the end',
    expectation: 'holds',
    reference: 1,
    referenceLabel: '100%',
    measured: threeRead.accuracy,
    detail: `two reads ${pct(twoOnThree.accuracy)}, first hop ${pct(threeRead.firstHopAccuracy)}`,
  })
  // 1c · Where compounding stops. The two rows above ask whether the read exists and
  // whether it composes; this asks how far, and `milli`'s seven registers are the
  // only ceiling the construction has. Every depth from one read to eight is
  // predicted exact, so eight rows would print the same number eight times and
  // restate rather than test; the row reports the **weakest** depth instead, and a
  // break at any hop moves the measured value off 100% and flips the verdict.
  const ladder = []
  for (let hops = 1; hops <= DEPTH_HOPS; hops++) {
    const depthCases = chainSequences({ n: cases, hops })
    const depth = buildChainModel({ presetName: DEPTH_PRESET, hops })
    const result = measure(
      `frontier:multihop:depth-${hops}`,
      spent(depth, depthCases[0].tokens.length, depthCases.length),
      () => evaluateChain(depth, depthCases),
    ).value
    ladder.push(result)
  }
  const deepest = ladder[ladder.length - 1]
  // The control: the deepest chain, answered by one read fewer. If seven reads
  // reached an eight-hop answer, the row above would not be measuring depth.
  const deepCases = chainSequences({ n: cases, hops: DEPTH_HOPS })
  const oneShortModel = buildChainModel({ presetName: DEPTH_PRESET, hops: DEPTH_HOPS - 1 })
  const oneShort = measure(
    'frontier:multihop:depth-one-short',
    spent(oneShortModel, deepCases[0].tokens.length, deepCases.length),
    () => evaluateChain(oneShortModel, deepCases),
  ).value
  add({
    id: 'multihop:depth',
    label: `eight-hop chain (k₀→…→k₈), the deepest the ${DEPTH_PRESET} map builds`,
    prediction: 'compounding does not stop before the map does: every depth from one read to eight is exact, and nine is refused',
    expectation: 'holds',
    reference: 1,
    referenceLabel: '100%',
    measured: Math.min(...ladder.map((r) => r.accuracy)),
    detail: `weakest of 8 depths, seven reads on eight hops ${pct(oneShort.accuracy)}, first hop ${pct(deepest.firstHopAccuracy)}`,
  })

  // 2 · One key, two writes, each once. The delta rule has a last write; a window
  // that sees both has a tie and no rule for breaking it.
  const ambiguous = ambiguousSequences({ n: cases })
  const deltaAnswer = measure('frontier:ambiguous:delta', spent(delta, ambiguous[0].tokens.length, ambiguous.length), () =>
    evaluateAmbiguous(delta, ambiguous),
  ).value
  add({
    id: 'ambiguous:delta',
    label: 'one key, two writes (Δ memory)',
    prediction: 'the last write, every time',
    expectation: 'holds',
    reference: 1,
    referenceLabel: '100%',
    measured: deltaAnswer.accuracy,
    detail: `earlier write ${pct(deltaAnswer.choseEarlier)}`,
  })
  const windowAnswer = measure('frontier:ambiguous:window', spent(window, ambiguous[0].tokens.length, ambiguous.length), () =>
    evaluateAmbiguous(window, ambiguous),
  ).value
  add({
    id: 'ambiguous:window',
    label: 'one key, two writes (window only, W=8)',
    prediction: 'both writes score identically: no rule for a tie',
    expectation: 'holds',
    reference: 1,
    referenceLabel: 'every case tied',
    measured: windowAnswer.tieRate,
    detail: `strict top-1 ${pct(windowAnswer.accuracy)}, chose earlier ${pct(windowAnswer.choseEarlier)}`,
  })

  // 3 · Length extrapolation. The shift block reads no position at all, so the
  // circuit should hold as the automaton gets longer; the register is the part
  // the prediction leaves open. One row, at the furthest length from the plant:
  // 32 and 64 measured the same 100% and would restate the claim rather than
  // extend it.
  for (const length of [128]) {
    const sequences = automatonSequences({ n: cases, length, alphabet: 26, seed: 1 })
    const result = measure(`frontier:length:${length}`, spent(delta, length, sequences.length), () =>
      evaluateInduction(delta, sequences, 26),
    ).value
    add({
      id: `length:${length}`,
      label: `automaton at ${length} tokens (planted at 32)`,
      prediction: 'the shift block is position-free, so the circuit holds',
      expectation: 'holds',
      reference: 0.9,
      referenceLabel: '90%',
      measured: result.overall.model,
      detail: `rule oracle ${pct(result.overall.rule)}`,
    })
  }

  // 4 · Alphabet. The register map is sized by the vocabulary, not by the
  // alphabet, so the circuit should not care how many letters the task uses —
  // which is the part of "is 31 special?" that can be asked without a second
  // VOCAB constant. One row, at the published alphabet: 10 and 18 also read 100%
  // and add a third restatement of the same claim.
  for (const alphabet of [26]) {
    const sequences = automatonSequences({ n: cases, length: 32, alphabet, seed: 1 })
    const result = measure(`frontier:alphabet:${alphabet}`, spent(delta, 32, sequences.length), () =>
      evaluateInduction(delta, sequences, alphabet),
    ).value
    add({
      id: `alphabet:${alphabet}`,
      label: `automaton over ${alphabet} letters`,
      prediction: 'induction does not depend on the alphabet above the register width',
      expectation: 'holds',
      reference: 0.9,
      referenceLabel: '90%',
      measured: result.overall.model,
      detail: `rule oracle ${pct(result.overall.rule)}, chance ${pct(result.overall.chance)}`,
    })
  }

  // 5 · The cache. Every row above runs its organ uncompressed, which is the gap
  // D11 left open: the code that ships keeps the *first* r lanes of a head, so a
  // rank below the head width drops whichever lanes come last. A constructed model
  // knows which lanes its circuit uses, so the rank can be asked as a property of
  // the register instead: the letters sit at lanes 1..26 of the 31-token block, so
  // a code built on exactly those lanes is exact at 26 of the head's 32, while the
  // same rank taken as the first 26 lanes loses `z` and needs 27. One row: the
  // claim is the basis, and the prefix ranks in the detail are the control.
  const alphabet = 26
  const letters = LETTERS.slice(0, alphabet)
  const latentCases = automatonSequences({ n: cases, length: 32, alphabet, seed: 1 })
  // A window that holds the whole sequence, so induction is bounded by the code and
  // not by the span; at the preset's own window this row would measure the window.
  const windowed = (latentRank = 0, latentLanes = null) =>
    buildInductionModel({
      presetName: preset,
      organs: ['conv', 'window'],
      overrides: { window: 32 },
      latentRank,
      latentLanes,
    })
  const plain = windowed()
  const coded = windowed(letters.length, letters)
  const prefix = windowed(letters.length)
  const prefixOneMore = windowed(letters.length + 1)
  const kvDim = coded.cfg.kvHeads * coded.cfg.headDim
  const codedResult = measure('frontier:cache:latent', spent(coded, 32, latentCases.length), () =>
    evaluateInduction(coded, latentCases, alphabet),
  ).value
  const prefixResult = measure('frontier:cache:latent-first-lanes', spent(prefix, 32, latentCases.length), () =>
    evaluateInduction(prefix, latentCases, alphabet),
  ).value
  const prefixOneResult = measure('frontier:cache:latent-first-lanes-one-more', spent(prefixOneMore, 32, latentCases.length), () =>
    evaluateInduction(prefixOneMore, latentCases, alphabet),
  ).value
  const windowOf = (model) => model.blocks.find((b) => b.organ === 'window').W
  const cacheFraction =
    attentionCacheBytesPerToken(windowOf(coded), coded.cfg) / attentionCacheBytesPerToken(windowOf(plain), plain.cfg)
  add({
    id: 'cache:latent',
    label: `automaton over ${alphabet} letters, window cache at rank ${letters.length} of ${kvDim}`,
    prediction: `the rank is the register's: the letters sit at lanes 1..${alphabet}, so a code built on those lanes is exact at ${letters.length} of ${kvDim}, while the same rank taken as the first ${letters.length} lanes drops \`z\` and needs ${letters.length + 1}`,
    expectation: 'holds',
    reference: 1,
    referenceLabel: '100%',
    measured: codedResult.overall.model,
    detail: `first ${letters.length} lanes ${pct(prefixResult.overall.model)}, first ${letters.length + 1} ${pct(prefixOneResult.overall.model)}, ${pct(cacheFraction)} of the cache`,
  })

  // 6 · The second arbitration signal. Queue #7 predicts that the peak-share
  // policy cannot see a confidently wrong organ and that the fix is the age of
  // each organ's evidence — which the queue expected to cost a write time in the
  // linear state. The window is the confidently wrong organ on this task: its span
  // holds many copies of one key with the plural follower plus one fresh write, so
  // its plurality is the stale value. The age rule reads freshness from the
  // input's token register, so it buys that signal with no state at all. The claim
  // is that the two rules never separate here: a full-overwrite memory reads back
  // its newest write *alone*, at full share, so the purer nominee and the newer one
  // are the same nominee. One case where the rules name different tokens refutes it.
  const COLLISION_WINDOW = 32
  const collisions = [
    { copies: 20, gap: 0 },
    { copies: 12, gap: 12 },
    { copies: 6, gap: 20 },
  ]
  const rule = (mode) =>
    buildInductionModel({
      presetName: preset,
      organs: ['conv', 'hybrid'],
      mode,
      overrides: { window: COLLISION_WINDOW },
    })
  const shareModel = rule('policy')
  const ageModel = rule('age')
  const share = { answers: [], right: 0, window: 0, weight: 0, n: 0 }
  const age = { answers: [], right: 0, weight: 0 }
  for (const spec of collisions) {
    const collisionCases = collisionSequences({
      n: cases,
      copies: spec.copies,
      layout: spec.gap > 0 ? 'gap-in-window' : 'in-window',
      gap: spec.gap,
      seed: 13,
    })
    const length = collisionCases[0].tokens.length
    const byShare = measure(
      `frontier:arbitrate:share:${spec.copies}`,
      spent(shareModel, length, collisionCases.length),
      () => evaluateCollision(shareModel, collisionCases),
    ).value
    const byAge = measure(
      `frontier:arbitrate:age:${spec.copies}`,
      spent(ageModel, length, collisionCases.length),
      () => evaluateCollision(ageModel, collisionCases),
    ).value
    share.answers.push(...byShare.answers)
    age.answers.push(...byAge.answers)
    share.right += byShare.accuracy * byShare.n
    share.window += byShare.windowAccuracy * byShare.n
    share.weight += byShare.meanWindowWeight * byShare.n
    age.right += byAge.accuracy * byAge.n
    age.weight += byAge.meanWindowWeight * byAge.n
    share.n += byShare.n
  }
  const agreed = share.answers.filter((token, i) => token === age.answers[i]).length
  add({
    id: 'arbitrate:freshness',
    label: `one key, ${collisions[0].copies} to ${collisions[collisions.length - 1].copies} stale copies and a fresh write inside a ${COLLISION_WINDOW}-token window`,
    prediction:
      'the two rules name the same token on every case: a full-overwrite memory reads back its newest write alone, at full share, so the freshest nominee is also the purest and age buys no answer',
    expectation: 'holds',
    reference: 1,
    referenceLabel: '100% agreement',
    measured: share.n ? agreed / share.n : 0,
    detail: `${agreed} of ${share.n} cases, share ${pct(share.right / share.n)} and age ${pct(age.right / share.n)} both right, window alone ${pct(share.window / share.n)}, window weight ${pct(share.weight / share.n)} (share) vs ${pct(age.weight / share.n)} (age)`,
  })

  // 7 · The state update, at length. Queue #4 / Phase C #3: "O(1) state" is a
  // notation until the cost per token is measured at 1k, 8k and 32k beside the
  // window that scores the same. The task is an automaton over three letters, whose
  // key sits inside the 32-token span at every scored position (checked in the
  // test), so "equal accuracy" is a measurement and not a concession made to the
  // window. The wall clock the plan also asks for cannot live on this page — it
  // moves with the machine, and a page generated from it would fail its own
  // reproducibility test — so it is measured once and written into HISTORY, and the
  // page carries the part that reproduces.
  const COST_LENGTHS = [1024, 8192, 32768]
  const COST_ALPHABET = 3
  const COST_WINDOW = 32
  const costModel = {
    memory: buildInductionModel({ presetName: preset, organs: ['conv', 'linear'] }),
    window: buildInductionModel({ presetName: preset, organs: ['conv', 'window'], overrides: { window: COST_WINDOW } }),
  }
  // A 32k sequence is longer than one forward the guard authorises at nano
  // (7.4 × 10⁹ FLOP against a 6 × 10⁹ ceiling), so each sequence is run in
  // cache-carrying chunks and every chunk is charged. A carried cache is the decode
  // path, and prefill + decode is the same pass (asserted in the tests), so the
  // answers are the full pass's; only the bill is split. The chunk is derived from
  // the ceiling the guard enforces, not typed.
  const chunkFor = (model) => Math.max(1, Math.floor((0.9 * BUDGET.maxFlopsPerForward) / spent(model, 1, 1)))
  const logitsOf = (label, model, tokens) => {
    const chunk = chunkFor(model)
    const logits = new Float64Array(tokens.length * V)
    const caches = newCaches(model)
    for (let from = 0; from < tokens.length; from += chunk) {
      const n = Math.min(chunk, tokens.length - from)
      const { value } = measure(`${label}:${from}`, spent(model, n, 1), () =>
        run(model, tokens.slice(from, from + n), caches),
      )
      logits.set(value.logits, from * V)
    }
    return logits
  }
  const costOf = (model, organ, length) => ({
    flops: A.flopsPerToken(model, length).rows.find((r) => r.organ === organ).flops,
    bytes: A.cacheBytes(model, length).rows.find((r) => r.organ === organ).bytes,
  })
  const costs = {
    memory: COST_LENGTHS.map((length) => costOf(costModel.memory, 'linear', length)),
    window: COST_LENGTHS.map((length) => costOf(costModel.window, 'window', length)),
  }
  const costAccuracy = {}
  for (const name of ['memory', 'window']) {
    const accuracies = []
    for (const length of COST_LENGTHS) {
      const sequences = automatonSequences({ n: 1, length, alphabet: COST_ALPHABET, seed: 1 })
      const logits = sequences.map((tokens) => logitsOf(`frontier:cost:${name}:${length}`, costModel[name], tokens))
      accuracies.push(evaluateInduction(costModel[name], sequences, COST_ALPHABET, { logits }).overall.model)
    }
    costAccuracy[name] = accuracies
  }
  // One figure per length, not one figure with "flat" beside it: the reader sees
  // whether it moved instead of being told that it did not.
  const showCost = (key, list, scale, unit) => `${list.map((x) => (x[key] / scale).toFixed(1)).join('/')} ${unit}`
  add({
    id: 'cost:state',
    label: `automaton over ${COST_ALPHABET} letters at 1k, 8k and 32k, beside the ${COST_WINDOW}-token window`,
    prediction:
      "the state update is flat in context and the two organs are equal at 32k: both answer every position, and the memory's cost per token at 32k is the one it had at 1k — twice the window's arithmetic and 4.5 times its cache at a 32-token span, so at this span the memory is the expensive organ, not the cheap one",
    expectation: 'holds',
    reference: 1,
    referenceLabel: '100%',
    measured: Math.min(...costAccuracy.memory),
    detail: `memory ${showCost('flops', costs.memory, 1000, 'kFLOP')}/token and ${showCost('bytes', costs.memory, 1024, 'KiB')} at 1k/8k/32k, window ${showCost('flops', costs.window, 1000, 'kFLOP')} and ${showCost('bytes', costs.window, 1024, 'KiB')}, window alone ${pct(Math.min(...costAccuracy.window))}`,
  })

  return {
    preset,
    chainPreset: CHAIN_PRESET,
    depthPreset: DEPTH_PRESET,
    depthHops: DEPTH_HOPS,
    targetPoints,
    cases,
    resolution: 1 / cases,
    rows,
    confirmed: rows.filter((r) => r.verdict === 'confirmed').length,
    refuted: rows.filter((r) => r.verdict === 'refuted').length,
    budget: ledgerSnapshot(),
  }
}

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |`
  return `${head}\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`
}

/** The page. Every figure comes from the study above; the verdicts are computed. */
export function renderFrontier(study = frontierStudy()) {
  const parts = []
  parts.push('# The frontier: where the organs stop')
  parts.push(
    `Generated from \`src/bench/frontier.mjs\` by \`node src/frontier.mjs --write\`; \`test/frontier.test.mjs\` fails if this page and the study disagree. ` +
      `The tasks the current organs should not be enough for, each with its prediction stated before the run, and the pair of rows that supplies the one organ they turn out to be missing.`,
  )
  parts.push('')
  parts.push(
    `**Sized by the resolution.** Each task runs **${study.cases} cases**, chosen by \`casesFor(${study.targetPoints})\` so that one case is **${(study.resolution * 100).toFixed(1)} points**: a predicted effect of twice that is two cases clear of the grid, and no verdict below can be produced by a single flip. Phase A's lesson is that a task run at 6 cases resolves 16.7 points; this is the same sizing rule, applied before the run instead of after it.`,
  )
  parts.push('')
  parts.push(
    `**The chain rows run above \`${study.preset}\`.** Each read after the first needs an answer register of its own (dims [3V, 4V), [4V, 5V), …), and \`${study.preset}\`'s map leaves one dim free — so the two- and three-read rows run at \`${study.chainPreset}\` (two registers) and the depth ladder at \`${study.depthPreset}\` (seven registers, ${study.depthHops} reads). The register width, not the organ, is what bounds a chain, which is why the depth row's ceiling is arithmetic rather than a measured failure. Every other row stays at \`${study.preset}\`.`,
  )
  parts.push('')
  parts.push(
    table(
      ['Task', 'Pre-registered prediction', 'Reference', 'Measured', 'Verdict'],
      study.rows.map((r) => [
        `\`${r.id}\` · ${r.label}`,
        r.prediction,
        r.referenceLabel,
        `${pct(r.measured)}${r.detail ? ` (${r.detail})` : ''}`,
        r.verdict === 'confirmed' ? '**confirmed**' : '**refuted**',
      ]),
    ),
  )
  const refuted = study.rows.filter((r) => r.verdict === 'refuted')
  const predictedHold = study.rows.filter((r) => r.expectation === 'holds')
  const predictedFail = study.rows.filter((r) => r.expectation === 'fails')
  const failedAsPredicted = predictedFail.filter((r) => r.verdict === 'confirmed')
  const head = `${study.confirmed} of ${study.rows.length} predictions hold at ${study.cases} cases and ${(study.resolution * 100).toFixed(1)} points per case.`
  // A prediction can be that the organs hold *or* that they fail. Counting both as
  // "confirmed" and stopping there would read as a page of passing tasks; the
  // failing prediction is the finding, so it gets its own sentence.
  const verdicts = refuted.length
    ? ` Refuted: ${refuted.map((r) => `\`${r.id}\` (predicted ${r.prediction.toLowerCase()}, measured ${pct(r.measured)})`).join('; ')}. A refutation here is the finding, not a failure of the run: it says the organ set does more than the story claims, and the table says where.`
    : ''
  const holdings = predictedFail.length
    ? ` ${predictedHold.length} of them predicted that the organs are enough; ${predictedFail.length} predicted that they are not` +
      (failedAsPredicted.length
        ? `, and that prediction held too — ${failedAsPredicted
            .map((r) => `\`${r.id}\` measured ${pct(r.measured)} against ${r.referenceLabel}${r.detail ? ` (${r.detail})` : ''}`)
            .join('; ')}. The organ that names is a second read, where the first read's value becomes the next key. The other ${predictedHold.length} rows are controls, and they say the organ set does what the story claims everywhere else.`
        : ', and that prediction was refuted: the organ set does more than the story claims, and the table says where.')
    : ' Every prediction was that the organs are enough — a page of those alone would not be a frontier.'
  // A row can name the row it closes, so a fix is reported as a movement on the
  // same task rather than as a new claim beside it.
  const closing = study.rows
    .filter((r) => r.closes)
    .map((r) => {
      const parent = study.rows.find((p) => p.id === r.closes)
      return r.verdict === 'confirmed'
        ? ` \`${r.id}\` supplies it: the same task moves from ${pct(parent.measured)} on one read to ${pct(r.measured)} on two.`
        : ` \`${r.id}\` was meant to supply it and did not: it measured ${pct(r.measured)} against \`${r.closes}\`'s ${pct(parent.measured)}.`
    })
    .join('')
  parts.push('')
  parts.push(head + verdicts + holdings + closing)
  parts.push('')
  parts.push('## What this does not say')
  parts.push('')
  parts.push(
    '- **Not about a trained model.** Every row is a constructed circuit of the organs this architecture ships; a failure names a missing organ, not a ceiling that training would lift.\n' +
      '- **Not the whole vocabulary question.** Row `alphabet:*` varies the *alphabet* over a fixed 31-token vocabulary. A second `V` changes the register map itself and is a model-construction change, so it is not measured here and is not claimed.\n' +
      '- **Not a wall-clock claim.** Row `cost:state` reports FLOPs per token and cache bytes at 1k, 8k and 32k, which reproduce; the median-of-five clock the plan also asked for is measured once and written into `HISTORY.md`, because a page generated from a clock would fail its own reproducibility test.\n' +
      '- **Not a general second signal.** Row `arbitrate:freshness` shows a freshness rule and the share rule agreeing on the cases built to separate them, because a full-overwrite memory reads back its newest write alone. Age would decide differently wherever the freshest token is not the answer — a plurality of old evidence, say — and that is not measured here.\n' +
      '- **Not a compression result for a trained model.** Row `cache:latent` gets its rank from the lanes a constructed circuit uses, which is knowable here and would have to be learned elsewhere; what it measures is that the code stops costing answers at the register\'s width, not that a model would find that width.\n' +
      '- **Not a ranking.** The rows fail or hold for different reasons and have different references; the table is a set of separate claims, not a score.',
  )
  return `${parts.join('\n')}\n`
}
