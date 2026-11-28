/**
 * The circuits, as regression floors.
 *
 * Every threshold here is a number this repository measured before the test was
 * written (run 2026-11-27-run11, `docs/DISCOVERIES.md`); the test exists to stop
 * a later edit from quietly taking the capability away. A floor set below what
 * the construction achieves is a regression alarm, not a target.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { answerSignatures, buildInductionModel, buildDepthModel, oneHotEmbed, plantAnswerExperts, plantClassRouter, plantPairRouter } from '../src/synth.mjs'
import { run, V, TOKEN, makeModel, preset, registerFor, withDispatchMask } from '../src/model.mjs'
import { matrix } from '../src/linalg.mjs'
import { paramBreakdown } from '../src/accounting.mjs'
import {
  automatonSequences,
  collisionSequences,
  evaluateCollision,
  evaluateDepth,
  evaluateInduction,
  evaluateMoe,
  capacityDrops,
  globalCapacityDrops,
  evaluateRetrieval,
  evaluateTrap,
  inductionSequences,
  parenSequences,
  retrievalSequences,
  trapSequences,
} from '../src/bench/tasks.mjs'
import { moeStudy } from '../src/bench/suite.mjs'

test('the shift plus one retrieval organ implements induction, and nothing else does', () => {
  const sequences = automatonSequences({ n: 8, length: 72, alphabet: 26, seed: 1 })
  const hybrid = buildInductionModel({ organs: ['conv', 'linear', 'window'] })
  const result = evaluateInduction(hybrid, sequences, 26)
  assert.equal(result.overall.rule, 1, 'the task itself must be predictable from the rule')
  assert.ok(result.overall.model >= 0.99, `hybrid induction accuracy ${result.overall.model}`)

  const neutral = buildInductionModel({ organs: [] })
  const bare = evaluateInduction(neutral, sequences, 26)
  assert.ok(bare.overall.model <= 0.05, `a model with no circuit should not solve the task, got ${bare.overall.model}`)

  const noShift = buildInductionModel({ organs: ['linear', 'window'] })
  const broken = evaluateInduction(noShift, sequences, 26)
  assert.ok(broken.overall.model <= 0.05, `without the shift the keys cannot match, got ${broken.overall.model}`)
})

test('the delta rule remembers the last occurrence and the additive memory does not', () => {
  const cases = trapSequences({ n: 4, repeats: 8, filler: 40, seed: 7 })
  const additive = buildInductionModel({ organs: ['conv', 'linear'], delta: false })
  const delta = buildInductionModel({ organs: ['conv', 'linear'], delta: true })
  const a = evaluateTrap(additive, cases)
  const d = evaluateTrap(delta, cases)
  assert.ok(d.accuracy >= 0.99, `delta rule should answer the last occurrence, got ${d.accuracy}`)
  assert.ok(a.accuracy <= 0.02, `the additive memory should answer the frequent bigram, got ${a.accuracy}`)
  assert.ok(a.choseFrequentBigram >= 0.99, `the additive memory should pick the frequent bigram, got ${a.choseFrequentBigram}`)
})

test('an accumulator counts to arbitrary depth, and a window cannot', () => {
  const sequences = parenSequences({ n: 2, length: 96, openBias: 0.55, seed: 3 })
  const exact = buildDepthModel({ organs: ['linear'], gateBias: 20 })
  const report = evaluateDepth(exact, sequences, exact.register, { window: 24 })
  assert.ok(report.exactRate >= 0.99, `exact depth rate ${report.exactRate}`)
  assert.ok(report.maxError < 0.01, `max depth error ${report.maxError}`)
  assert.ok(report.analyticWindowAccuracy < 0.5, 'the window bound should be far below the accumulator')

  const forgetful = buildDepthModel({ organs: ['linear'], gateBias: Math.log(0.98 / 0.02) })
  const decayed = evaluateDepth(forgetful, sequences, forgetful.register, { window: 24 })
  assert.ok(decayed.exactRate < 0.6, `a decaying state should lose the count, got ${decayed.exactRate}`)
})

test('the window forgets beyond its width and the accumulator does not', () => {
  const cases = retrievalSequences({ n: 10, pairs: 9, seed: 2 })
  const linear = buildInductionModel({ organs: ['conv', 'linear'] })
  const windowed = buildInductionModel({ organs: ['conv', 'window'], overrides: { window: 8 } })
  const wide = buildInductionModel({ organs: ['conv', 'window'], overrides: { window: 24 } })

  const l = evaluateRetrieval(linear, cases)
  const w = evaluateRetrieval(windowed, cases)
  const y = evaluateRetrieval(wide, cases)
  assert.ok(l.accuracy >= 0.99, `accumulator retrieval ${l.accuracy}`)
  assert.ok(w.accuracy <= 0.6, `a window of 8 must fail at 18 tokens of distance, got ${w.accuracy}`)
  assert.ok(y.accuracy >= 0.99, `a window wide enough should succeed, got ${y.accuracy}`)
})

test('rotary position embeddings on the content registers cost accuracy', () => {
  const cases = retrievalSequences({ n: 10, pairs: 6, seed: 2 })
  const plain = buildInductionModel({ organs: ['conv', 'window'], overrides: { window: 24 } })
  const rotated = buildInductionModel({ organs: ['conv', 'window'], overrides: { window: 24, rotaryDim: 4 } })
  const a = evaluateRetrieval(plain, cases).accuracy
  const b = evaluateRetrieval(rotated, cases).accuracy
  assert.ok(b < a, `RoPE on the token register should cost something: ${b} vs ${a}`)
})

test('the router routes, and the ablation costs parameters rather than function', () => {
  const study = moeStudy('nano')
  assert.ok(study.purity >= 0.99, `routing purity ${study.purity}`)
  assert.ok(study.gateSumError < 1e-9, `gate mass error ${study.gateSumError}`)
  assert.ok(study.imbalance > 1, 'a real token distribution is imbalanced, and the report must say so')

  const full = buildInductionModel({ organs: ['conv', 'linear', 'window'] })
  const none = buildInductionModel({ organs: [] })
  assert.equal(paramBreakdown(full).total, paramBreakdown(none).total)
  assert.ok(paramBreakdown(full).active > paramBreakdown(none).active)
})

test('capacity drops exactly the overflow, and nothing once the bucket covers it', () => {
  const assignments = Int32Array.from([0, 0, 0, 1, 1, 0])
  const gates = Float64Array.from([0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
  const tight = capacityDrops(assignments, gates, 6, 2, 1, 1) // ceil(6 / 2) = 3 per expert
  assert.equal(tight.capacity, 3)
  assert.deepEqual(tight.byExpert, [1, 0], 'expert 0 holds four and overflows by one')
  assert.equal(tight.assignmentsDropped, 1)
  assert.equal(tight.tokensDropped, 1)
  assert.deepEqual(Array.from(tight.dropped), [0, 0, 0, 0, 0, 1])
  assert.equal(tight.massDropped, gates[5])

  const wide = capacityDrops(assignments, gates, 6, 2, 1, 1.34) // ceil(4.02) = 5
  assert.equal(wide.assignmentsDropped, 0)
  assert.equal(wide.tokensDropped, 0)
  assert.equal(wide.massDropped, 0)
})

test('the dispatch study reports drops, and its lossless factor really is lossless', () => {
  const study = moeStudy('nano')
  const rows = study.dispatch.rows
  assert.ok(rows[0].tokensDropped > 0, 'a tight bucket must drop something, or the imbalance is fake')
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].tokensDropped <= rows[i - 1].tokensDropped, 'a wider bucket cannot drop more tokens')
  }
  const lossless = rows.find((r) => r.factor === study.dispatch.losslessFactor)
  assert.equal(lossless.tokensDropped, 0, 'the reported lossless factor must drop nothing')
  assert.ok(
    rows.some((r) => r.factor < study.dispatch.losslessFactor && r.tokensDropped > 0),
    'and it must be the smallest such factor',
  )
  const one = rows.find((r) => r.factor === 1)
  const biggest = one.byClass.reduce((a, b) => (a.share >= b.share ? a : b))
  const smallest = one.byClass.reduce((a, b) => (a.share < b.share ? a : b))
  assert.ok(biggest.dropped > 0 && smallest.dropped < biggest.dropped, 'the drop belongs to the overflow, not to the router')

  // A bucket wider than the widest expert load cannot differ from the lossless
  // one, so the table stops there instead of printing the same row twice.
  assert.equal(rows[rows.length - 1].factor, study.dispatch.losslessFactor)
  assert.ok(rows.every((r) => r.factor <= study.dispatch.losslessFactor), 'no factor above the lossless one is tabulated')
  assert.equal(study.dispatch.factors.length, rows.length)
  assert.equal(one.byExpert.length, study.experts, 'one drop counter per expert')
})

test('the per-expert drop counts follow the expert count, not the class list', () => {
  const cfg = { ...preset('nano'), latentRank: 0 }
  const register = registerFor(cfg)
  const classes = [
    ['a', 'e', 'i', 'o', 'u'],
    ['b', 'c', 'd', 'f'],
  ] // two classes, four experts: the lengths must not be assumed equal
  const W = plantClassRouter(cfg, register, classes)
  const ones = new Float64Array(cfg.dModel).fill(1)
  const model = makeModel({
    cfg,
    blocks: [{ organ: 'moe', role: 'dispatch', W, normGain: ones }],
    embed: oneHotEmbed(cfg.dModel),
    finalGain: ones,
    readout: matrix(cfg.dModel, cfg.dModel),
  })
  const sequences = inductionSequences({ n: 2, length: 32, alphabet: 26, seed: 5 })
  const study = evaluateMoe(model, sequences, classes)
  assert.equal(study.experts, cfg.moeExperts)
  for (const row of study.dispatch.rows) {
    assert.equal(row.byExpert.length, cfg.moeExperts, 'again: one counter per expert')
    assert.equal(row.byExpert.reduce((a, b) => a + b, 0), row.assignmentsDropped, 'and the counters account for every drop')
  }
})

/** The four-class roster the dispatch studies plant, and the model around a pair plant. */
function pairPlantModel() {
  const cfg = { ...preset('micro'), latentRank: 0 }
  const classes = [
    ['a', 'e', 'i', 'o', 'u'],
    ['b', 'c', 'd', 'f', 'g', 'h', 'j', 'k'],
    ['l', 'm', 'n', 'p', 'q', 'r', 's', 't'],
    ['v', 'w', 'x', 'y', 'z'],
  ]
  const register = registerFor(cfg)
  const { W, primary, secondary } = plantPairRouter(cfg, register, classes)
  const answers = answerSignatures(primary, cfg.moeExperts)
  const readout = plantAnswerExperts(cfg, register, W, answers)
  const ones = new Float64Array(cfg.dModel).fill(1)
  const model = makeModel({
    cfg,
    blocks: [{ organ: 'moe', role: 'dispatch', W, normGain: ones }],
    embed: oneHotEmbed(cfg.dModel),
    finalGain: ones,
    readout,
  })
  const answerOf = (id) => (primary[id] >= 0 ? answers[primary[id]] : -1)
  return { cfg, classes, model, primary, secondary, answers, answerOf }
}

function argmax(logits, t) {
  const off = t * V
  let best = 0
  for (let v = 1; v < V; v++) if (logits[off + v] > logits[off + best]) best = v
  return best
}

test('the pair plant gives every token two experts of its own', () => {
  const { cfg, model, primary, secondary } = pairPlantModel()
  const pairs = new Set()
  let planted = 0
  for (let id = 0; id < V; id++) {
    if (primary[id] < 0) continue
    planted++
    assert.notEqual(primary[id], secondary[id], 'a pair is two experts, not one twice')
    pairs.add(`${primary[id]}:${secondary[id]}`)
  }
  assert.equal(planted, 26, 'every letter in the rosters has a pair')
  assert.equal(pairs.size, cfg.moeExperts, 'each expert is some token\'s first, and the pairs are not per class')

  // The forward pass must choose exactly the planted pair, and the two gates must
  // be unequal: that inequality is the whole reason a mass column can exist.
  const sequence = inductionSequences({ n: 1, length: 32, alphabet: 26, seed: 3 })[0]
  const report = run(model, sequence).routing.find((r) => r.organ === 'moe')
  assert.equal(report.topK, 2)
  for (let t = 0; t < sequence.length; t++) {
    const id = sequence[t]
    const chosen = [report.assignment[t * 2], report.assignment[t * 2 + 1]].sort((a, b) => a - b)
    assert.deepEqual(chosen, [primary[id], secondary[id]].sort((a, b) => a - b))
    const gates = [report.gates[t * 2], report.gates[t * 2 + 1]]
    assert.ok(Math.abs(gates[0] + gates[1] - 1) < 1e-12, 'a token normalises its gates over its own pair')
    assert.ok(gates[0] > 0.5 && gates[0] < 0.9, `primary share ${gates[0]}`)
    assert.ok(gates[1] > 0.1, `partner share ${gates[1]}`)
  }
})

test('at top-2 the gate mass a bucket drops is not the assignment count', () => {
  const { classes, model, primary, secondary } = pairPlantModel()
  const sequences = inductionSequences({ n: 4, length: 48, alphabet: 26, seed: 3 })
  const study = evaluateMoe(model, sequences, classes, { primary, secondary })
  assert.equal(study.topK, 2)
  assert.equal(study.pairRate, 1, 'every assignment pair is the planted one')
  assert.ok(study.gateSumError < 1e-9, 'the mass fractions sum to one per token, not to k')
  assert.ok(study.primaryGateShare.min > 0.5 && study.primaryGateShare.max < 1)

  const rows = study.dispatch.rows
  for (const row of rows) {
    assert.equal(row.byExpert.reduce((a, b) => a + b, 0), row.assignmentsDropped)
    assert.ok(row.massDropped <= row.assignmentsDropped + 1e-12, 'a dropped assignment costs at most one gate')
    assert.ok(row.tokensDropped + row.tokensPartial <= study.routedTokens)
  }
  const dropping = rows.filter((r) => r.assignmentsDropped > 0)
  assert.ok(dropping.length > 0, 'this imbalance must overflow at some factor')

  // The same bucket filled by the other rule: the count is the dispatch's, the
  // gate mass is the rule's. Keeping the heavier assignment first keeps at least
  // as much gate mass in every expert, so it can only lose less.
  assert.ok(study.dispatch.heaviest, 'at top-2 both drop rules are measured')
  const heaviest = study.dispatch.heaviest.rows
  assert.equal(heaviest.length, rows.length, 'one row per factor, for comparison')
  for (const fifo of rows) {
    const heavy = heaviest.find((h) => h.factor === fifo.factor)
    assert.equal(heavy.assignmentsDropped, fifo.assignmentsDropped, 'the bucket sheds the same count under either rule')
    assert.ok(heavy.massDropped <= fifo.massDropped + 1e-12, 'keeping the heavier assignment cannot lose more gate mass')
  }
  assert.ok(
    dropping.some((r) => r.massDropRate - heaviest.find((h) => h.factor === r.factor).massDropRate > 0.01),
    'the gate-mass column reports something the assignment count cannot',
  )
  assert.ok(rows.some((r) => r.tokensPartial > 0), 'a token can lose one of two experts')
})

test('the answer readout sits on the dispatch: losing the heavier assignment loses the answer', () => {
  const { model, secondary, answers, primary, answerOf } = pairPlantModel()
  const sequence = inductionSequences({ n: 1, length: 24, alphabet: 26, seed: 3 })[0]
  const intact = run(model, sequence).logits
  for (let t = 0; t < sequence.length; t++) {
    assert.equal(argmax(intact, t), answerOf(sequence[t]), 'the intact model answers its primary expert')
  }

  // Remove the heavier assignment everywhere and nothing else: the answer is the
  // partner's token at every position, and it is not the correct one.
  const drop = new Uint8Array(sequence.length * 2)
  for (let t = 0; t < sequence.length; t++) drop[t * 2] = 1
  const cut = run(withDispatchMask(model, drop), sequence).logits
  for (let t = 0; t < sequence.length; t++) {
    const partner = answers[secondary[sequence[t]]]
    assert.notEqual(partner, answerOf(sequence[t]))
    assert.equal(argmax(cut, t), partner, 'with the primary gone the partner is the only routed vote')
  }
  assert.equal(run(model, sequence).routing[0].assignment[0], primary[sequence[0]], 'slot 0 is the primary')
  for (let id = 0; id < V; id++) {
    if (primary[id] < 0) continue
    assert.notEqual(answerOf(id), id, 'no token is its own answer, or a full drop would look free')
  }
})

/**
 * Replay one bucket row and count what the model then answers.
 *
 * This is the measurement the study's `positionsLostPrimary` column is derived
 * from, kept here because running it per row in the suite bought a restatement:
 * the review that removed it found the accuracy was one minus that rate at every
 * factor and rule, so the replay's job is to check the identity once, at every
 * row, rather than to produce a table.
 */
function replayRow(model, sequences, plant, answerOf, factor, rule) {
  const cells = { n: 0, correct: 0, lostPrimary: 0, correctWhileLost: 0, keptPrimaryWrong: 0 }
  for (const sequence of sequences) {
    const report = run(model, sequence).routing.find((r) => r.organ === 'moe')
    const drops = capacityDrops(report.assignment, report.gates, sequence.length, report.experts, report.topK, factor, rule)
    const { logits } = run(withDispatchMask(model, drops.assignmentDropped), sequence)
    for (let t = 0; t < sequence.length; t++) {
      const truth = answerOf(sequence[t])
      const off = t * V
      let best = 0
      for (let v = 1; v < V; v++) if (logits[off + v] > logits[off + best]) best = v
      const correct = best === truth
      const p = plant.primary[sequence[t]]
      let lost = false
      for (let s = 0; s < report.topK; s++) {
        if (report.assignment[t * report.topK + s] === p && drops.assignmentDropped[t * report.topK + s]) lost = true
      }
      cells.n++
      if (correct) cells.correct++
      if (lost) {
        cells.lostPrimary++
        if (correct) cells.correctWhileLost++
      } else if (!correct) cells.keptPrimaryWrong++
    }
  }
  return cells
}

test('the answer column is the heavy assignment, and the model agrees at every row', () => {
  const { classes, model, primary, secondary, answerOf } = pairPlantModel()
  const sequences = inductionSequences({ n: 4, length: 48, alphabet: 26, seed: 3 })

  // An empty bucket must leave the pass bit-identical, or an unreplayed row could
  // not be called lossless.
  const empty = new Uint8Array(48 * 2)
  const intact = run(model, sequences[0]).logits
  const untouched = run(withDispatchMask(model, empty), sequences[0]).logits
  let maxDiff = 0
  for (let i = 0; i < intact.length; i++) maxDiff = Math.max(maxDiff, Math.abs(intact[i] - untouched[i]))
  assert.equal(maxDiff, 0, 'an empty mask cannot change a logit')

  const study = evaluateMoe(model, sequences, classes, { primary, secondary }, { answerOf })
  assert.equal(study.answerReadout.accuracy, 1, 'the intact model answers the rule it was planted with')
  assert.ok(study.answerReadout.chance < 0.05, 'against a vocabulary worth guessing in')

  let rowsChecked = 0
  let partnerOnlyRows = 0
  for (const [rule, rows] of [['fifo', study.dispatch.rows], ['heaviest', study.dispatch.heaviest.rows]]) {
    for (const row of rows) {
      const replayed = replayRow(model, sequences, { primary }, answerOf, row.factor, rule)
      const where = `${rule}:${row.factor.toFixed(2)}`
      assert.equal(replayed.lostPrimary, row.positionsLostPrimary, `${where} counts the tokens the mask does`)
      assert.equal(replayed.correct, replayed.n - row.positionsLostPrimary, `${where}: accuracy is one minus that rate`)
      assert.equal(replayed.correctWhileLost, 0, `${where}: no token that loses its heavy assignment keeps the answer`)
      assert.equal(replayed.keptPrimaryWrong, 0, `${where}: no token that keeps it loses the answer`)
      rowsChecked++
      // The partner is not part of the answer: a row that sheds assignments and
      // takes no heavy one must still answer everything.
      if (row.assignmentsDropped > 0 && row.positionsLostPrimary === 0) {
        assert.equal(replayed.correct, replayed.n, `${where}: dropping a partner costs no answer`)
        partnerOnlyRows++
      }
    }
  }
  assert.ok(rowsChecked >= 6, `every tabulated row is checked, got ${rowsChecked}`)
  assert.ok(partnerOnlyRows > 0, 'and at least one row sheds a partner without a primary')

  const tight = study.dispatch.rows[0]
  assert.ok(tight.positionsLostPrimary > 0, 'a tight bucket must take some heavier assignment')
  assert.ok(tight.answerLossRate > 0.1, `a bucket this tight must cost more than a rounding, got ${tight.answerLossRate}`)
})

test('keeping each token\'s heavy assignment is the same rule as heaviest-first', () => {
  // Two tokens, two experts, one slot each: arrival order serves the light one
  // that came first, and the token rule serves the other token's heavy one.
  const assignments = new Uint8Array([0, 1, 0, 1])
  const gates = new Float64Array([0.1, 0.9, 0.8, 0.2])
  const fifo = capacityDrops(assignments, gates, 2, 2, 2, 0.5, 'fifo')
  const token = capacityDrops(assignments, gates, 2, 2, 2, 0.5, 'token')
  const heaviest = capacityDrops(assignments, gates, 2, 2, 2, 0.5, 'heaviest')
  assert.equal(fifo.capacity, 1)
  assert.equal(fifo.heavyDropped, 1, 'arrival order spends the slot on a light assignment')
  assert.equal(fifo.heavyDropFloor, 0, 'and no slot was forced to drop a heavy one')
  assert.equal(token.heavyDropped, 0, 'the token rule keeps both heavy assignments')
  assert.deepEqual(Array.from(token.assignmentDropped), [1, 0, 0, 1])
  assert.deepEqual(Array.from(token.assignmentDropped), Array.from(heaviest.assignmentDropped))

  // On a planted top-2 dispatch, the two rules cannot disagree at any factor: a
  // token's gates sum to 1, so its heavy assignment carries at least half.
  const { classes, model, primary, secondary, answerOf } = pairPlantModel()
  const sequences = inductionSequences({ n: 4, length: 48, alphabet: 26, seed: 3 })
  const study = evaluateMoe(model, sequences, classes, { primary, secondary }, { answerOf })
  assert.ok(study.dispatch.token, 'the study reports the token rule')
  for (const [i, row] of study.dispatch.token.rows.entries()) {
    const heavy = study.dispatch.heaviest.rows[i]
    const where = `token:${row.factor.toFixed(2)}`
    assert.equal(row.heavyDropped, heavy.heavyDropped, `${where} sheds the same heavy assignments`)
    assert.equal(row.assignmentsDropped, heavy.assignmentsDropped, `${where} sheds the same count`)
    assert.equal(row.positionsLostPrimary, heavy.positionsLostPrimary, `${where} costs the same answers`)
    // It is also the floor: no ordering of this bucket can lose fewer.
    assert.equal(row.heavyDropped, row.heavyDropFloor, `${where} attains the floor`)
  }
  const tightest = study.dispatch.rows[0]
  assert.ok(tightest.heavyDropped > tightest.heavyDropFloor, 'arrival order wastes heavy assignments above the floor')
})

test('a global token budget saves the heavy assignments a per-expert bucket must shed', () => {
  const { classes, model, primary, secondary, answerOf } = pairPlantModel()
  const sequences = inductionSequences({ n: 4, length: 48, alphabet: 26, seed: 3 })
  const study = evaluateMoe(model, sequences, classes, { primary, secondary }, { answerOf })
  const global = study.dispatch.global
  assert.ok(global, 'the study reports the global budget')
  const tight = global.rows[0]
  const perExpert = study.dispatch.heaviest.rows[0]
  assert.equal(tight.factor, perExpert.factor)
  // The same factor's worth of assignments, no per-expert bucket: nothing heavy
  // has to go, so no answer does either.
  assert.equal(tight.heavyDropped, 0, 'the budget has room for every heavy assignment')
  assert.equal(tight.positionsLostPrimary, 0, 'so no answer is lost at the tightest factor')
  assert.ok(perExpert.positionsLostPrimary > 0, 'which the per-expert bucket at that factor cannot manage')
  // The price is the payload one expert must hold.
  assert.ok(tight.peakBucket > tight.bucket, `peak ${tight.peakBucket} must exceed the reserved cap ${tight.bucket}`)
  assert.equal(perExpert.peakBucket, perExpert.bucket, 'the per-expert rule never exceeds its bucket')
  // And the FLOPs at which each rule keeps every answer: the budget needs less.
  const noLoss = global.rows.find((r) => r.positionsLostPrimary === 0)
  const perExpertNoLoss = study.dispatch.heaviest.rows.find((r) => r.positionsLostPrimary === 0)
  assert.ok(noLoss.factor < perExpertNoLoss.factor, 'the budget reaches answer-lossless at a smaller factor')
  // Every table stops at the factor above which it can only repeat itself: a
  // row that drops nothing a lossless row already showed is not a measurement.
  assert.equal(global.rows.at(-1).factor, global.losslessFactor, 'the global rows stop at their lossless factor')
  assert.equal(study.dispatch.rows.at(-1).factor, study.dispatch.losslessFactor, 'and so do the bucket rows')
  assert.equal(
    globalCapacityDrops(new Uint8Array([0, 1, 0, 1]), new Float64Array([0.1, 0.9, 0.8, 0.2]), 2, 2, 2, 0.5).heavyDropped,
    0,
  )
})

test('a compiled model is mostly zeros, and the accounting says so', () => {
  const model = buildInductionModel({ organs: ['conv', 'linear', 'window'] })
  const breakdown = paramBreakdown(model)
  assert.ok(breakdown.active < breakdown.total / 10, `active ${breakdown.active} of ${breakdown.total}`)
  assert.ok(breakdown.active > 500, 'the circuit itself must be non-trivial')
  const { logits } = run(model, automatonSequences({ n: 1, length: 24, seed: 2 })[0])
  for (const value of logits) assert.ok(Number.isFinite(value))
})

test('a fused pair holds the same parameters as the same pair in two blocks', () => {
  const fused = buildInductionModel({ organs: ['conv', 'hybrid'] })
  const apart = buildInductionModel({ organs: ['conv', 'linear', 'window'] })
  assert.equal(paramBreakdown(fused).total, paramBreakdown(apart).total)
  assert.equal(fused.blocks.length + 1, apart.blocks.length)
  assert.deepEqual(fused.blocks.map((b) => b.organ), ['conv', 'hybrid'])
})

test('where the two organs disagree, the policy follows the decisive one', () => {
  const cases = collisionSequences({ n: 6, copies: 6, layout: 'in-window', seed: 13 })
  const policy = evaluateCollision(buildInductionModel({ organs: ['conv', 'hybrid'], mode: 'policy' }), cases)
  const sum = evaluateCollision(buildInductionModel({ organs: ['conv', 'hybrid'], mode: 'sum' }), cases)
  assert.ok(policy.disagreement >= 0.99, `the organs must disagree on this data, got ${policy.disagreement}`)
  assert.ok(policy.linearAccuracy >= 0.99, `the delta memory keeps the last write, got ${policy.linearAccuracy}`)
  assert.ok(policy.windowAccuracy <= 0.05, `the window's plurality is the old follower, got ${policy.windowAccuracy}`)
  assert.ok(policy.accuracy >= 0.99, `the policy must answer the last write, got ${policy.accuracy}`)
  assert.ok(
    policy.purityWhenDisagreed > sum.purityWhenDisagreed,
    `the policy must keep more of its vote on the answer: ${policy.purityWhenDisagreed} vs ${sum.purityWhenDisagreed}`,
  )
})

test('the collision measures no disagreement when the window cannot see the copies', () => {
  const cases = collisionSequences({ n: 6, copies: 6, layout: 'out-of-window', seed: 13 })
  const report = evaluateCollision(buildInductionModel({ organs: ['conv', 'hybrid'] }), cases)
  assert.equal(report.disagreement, 0, 'the window sees only the last write, so the organs agree')
  assert.ok(report.accuracy >= 0.99, `accuracy ${report.accuracy}`)
})

test('the policy is invariant to the organ gains and the sum is not', () => {
  const cases = collisionSequences({ n: 6, copies: 6, layout: 'in-window', seed: 13 })
  for (const windowGain of [0.25, 4]) {
    const report = evaluateCollision(buildInductionModel({ organs: ['conv', 'hybrid'], mode: 'policy', windowGain }), cases)
    assert.ok(report.accuracy >= 0.99, `policy at window gain ${windowGain}: ${report.accuracy}`)
  }
  const loud = evaluateCollision(buildInductionModel({ organs: ['conv', 'hybrid'], mode: 'sum', windowGain: 4 }), cases)
  assert.ok(loud.accuracy <= 0.05, `a loud window outvotes the memory in the sum, got ${loud.accuracy}`)
})
