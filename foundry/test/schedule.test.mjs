/**
 * The width schedule: the identity, and the only signal the foundry can see.
 *
 * The claim under test is narrow and has to be exact. At an equal total width the
 * three schedules cost the same parameters, the same FLOPs and the same cache —
 * to the byte, not approximately — because a mixture's bill is linear in `dFf`
 * and nothing else. What a schedule can move is the residual signal, and the test
 * asserts the measurement is real (the schedules differ) while the bill is not.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { SCHEDULES, widthsFor, geometricWeights, balanceToBudget } from '../src/schedule.mjs'
import { accountShape } from '../src/accounting.mjs'
import { preset } from '../src/model.mjs'
import { widthScheduleStudy } from '../src/bench/suite.mjs'

test('the schedules are the three shapes OpenELM names', () => {
  assert.deepEqual(SCHEDULES.map((s) => s.id), ['uniform', 'front', 'back'])
  for (const schedule of SCHEDULES) {
    const weights = schedule.weights(4)
    assert.equal(weights.length, 4)
    assert.ok(weights.every((w) => w > 0))
    if (schedule.id === 'uniform') assert.deepEqual(weights, [1, 1, 1, 1])
    if (schedule.id === 'front') assert.ok(weights[0] > weights[3])
    if (schedule.id === 'back') assert.ok(weights[0] < weights[3])
  }
  // Geometric at ratio 1 is uniform, which is what ties the two shapes together.
  assert.deepEqual(geometricWeights(4, 1, 1), [1, 1, 1, 1])
  // And the two non-uniform shapes are mirrors of each other.
  const front = geometricWeights(5, 1.75, 0.55)
  const back = geometricWeights(5, 0.55, 1.75)
  for (let i = 0; i < 5; i++) assert.ok(Math.abs(front[i] - back[4 - i]) < 1e-12)
})

test('widths scale with the weights and spend the budget exactly', () => {
  const weights = [2, 1, 1, 2]
  const widths = widthsFor(512, weights)
  assert.equal(widths.length, 4)
  assert.ok(widths[0] > widths[1], `a doubled weight must be a wider layer: ${widths.join('/')}`)
  assert.equal(widths[0], widths[3])
  for (const total of [512, 1024, 1280]) {
    const balanced = balanceToBudget(widthsFor(100, weights), total)
    assert.equal(balanced.reduce((a, b) => a + b, 0), total, `budget ${total} must be spent exactly`)
    assert.ok(balanced.every((w) => w >= 1))
  }
})

test('at an equal budget the schedule is free in parameters, FLOPs and cache', () => {
  const study = widthScheduleStudy('micro')
  assert.equal(study.rows.length, 3)
  const [first] = study.rows
  for (const row of study.rows) {
    assert.equal(row.params, first.params, `${row.label}: parameters must not depend on the schedule`)
    assert.equal(row.flopsPerToken, first.flopsPerToken, `${row.label}: FLOPs must not depend on the schedule`)
    assert.equal(row.cacheAt8192, first.cacheAt8192, `${row.label}: cache must not depend on the schedule`)
    assert.equal(row.widths.reduce((a, b) => a + b, 0), study.budget)
    assert.equal(row.widths.length, study.mixtures)
  }
  assert.equal(study.paramSpread, 0)
  assert.equal(study.flopSpread, 0)
  // And the measurement is not vacuous: the shapes really are different.
  const uniform = study.rows.find((r) => r.id === 'uniform')
  const front = study.rows.find((r) => r.id === 'front')
  const back = study.rows.find((r) => r.id === 'back')
  assert.ok(front.widths[0] > back.widths[0], 'the front-loaded stack is widest first')
  assert.ok(front.widths.at(-1) < back.widths.at(-1), 'the back-loaded stack is widest last')
  assert.equal(front.widths[0], back.widths.at(-1), 'the two shapes are mirrors at an equal budget')
  // The signal is what moves, and it moves by a small, measured amount.
  assert.ok(study.signalSpread > 0, 'the mixture must act, or the schedule measures nothing')
  assert.ok(study.signalSpread < 0.1, `the residual should move by less than 10%, saw ${study.signalSpread}`)
  assert.ok(Math.abs(uniform.finalRmsVsUniform) < 1e-12)
})

test('the per-layer width is a branch, not a rewrite: the uniform path is unchanged', () => {
  const cfg = preset('micro')
  // Eight layers, so the motif's single mixture appears twice and a schedule has
  // two numbers to spend: at one mixture a per-layer width cannot move.
  const shape = {
    name: 'uniform-check',
    dModel: cfg.dModel,
    layers: 8,
    heads: cfg.heads,
    headDim: cfg.headDim,
    kvHeads: cfg.kvHeads,
    window: cfg.window,
    latentRank: cfg.latentRank ?? 0,
    contextLength: cfg.contextLength ?? 512,
    dFf: cfg.dFf,
    moeExperts: cfg.moeExperts,
    moeTopK: cfg.moeTopK,
    vocab: 260,
  }
  const flat = accountShape(shape)
  const perLayer = accountShape({ ...shape, dFfPerLayer: [cfg.dFf, cfg.dFf] })
  assert.equal(perLayer.params, flat.params)
  assert.equal(perLayer.active, flat.active)
  const mixed = accountShape({ ...shape, dFfPerLayer: [cfg.dFf * 3, cfg.dFf] })
  assert.ok(mixed.params > flat.params, 'a wider mixture must cost more')
  assert.ok(mixed.dFfPerLayer, 'the per-layer widths are reported, not swallowed')
})
