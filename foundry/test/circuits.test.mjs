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

import { buildInductionModel, buildDepthModel, oneHotEmbed, plantClassRouter } from '../src/synth.mjs'
import { run, V, makeModel, preset, registerFor } from '../src/model.mjs'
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
