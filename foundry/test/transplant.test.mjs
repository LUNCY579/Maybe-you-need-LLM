/**
 * The surgery, at four residual widths.
 *
 * These are floors, not reports. What is asserted here is the shape of the claim:
 * a copy into the geometry it was built in is exact at every width, the lane rule
 * predicts exactly which hosts are exact at lane R and no width changes that, the
 * rotation-off ceiling is exact everywhere, the second branch of the rule (a slow
 * lane inside a rotation) is real, and a head narrower than the register refuses
 * it instead of producing nonsense.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { FAMILIES, VERDICTS, renderFamilies, verdictCounts } from '../src/families.mjs'
import {
  SURGERY_HOSTS,
  SURGERY_WIDTHS,
  surgeryStudy,
  laneSweepStudy,
  transplantAttention,
  replant,
  donorOrgan,
  registerLanes,
  rotaryLanes,
  canHostRegister,
  hostAt,
} from '../src/surgery.mjs'
import { V, preset, registerFor } from '../src/model.mjs'
import { circuitAttention, windowConfig } from '../src/organs/attention.mjs'
import { hybridForward, newHybridCache } from '../src/organs/hybrid.mjs'
import { retrievalPair } from '../src/synth.mjs'
import { pairFusedEpilogue } from '../src/kernels/reference.mjs'
import { automatonSequences, evaluateInduction, inductionSequences } from '../src/bench/tasks.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const docPath = path.resolve(here, '../docs/FAMILIES.md')

test('the family ledger is generated, and the page is the ledger', async () => {
  const page = await readFile(docPath, 'utf8')
  assert.equal(page, renderFamilies(), 'docs/FAMILIES.md is stale: node src/families.mjs --write')
})

test('every family states a mechanism as reads, writes and cost', () => {
  const ids = new Set()
  for (const family of FAMILIES) {
    assert.ok(!ids.has(family.id), `duplicate family id ${family.id}`)
    ids.add(family.id)
    assert.ok(VERDICTS.includes(family.verdict), `${family.family}: unknown verdict ${family.verdict}`)
    assert.ok(family.mechanisms.length > 0, `${family.family}: no mechanism stated`)
    for (const mechanism of family.mechanisms) {
      for (const field of ['name', 'reads', 'writes', 'cost']) {
        assert.ok(
          typeof mechanism[field] === 'string' && mechanism[field].length > 0,
          `${family.family}: a mechanism has no ${field}`,
        )
      }
    }
    if (family.host) {
      assert.ok(
        SURGERY_HOSTS.some((host) => host.id === family.host),
        `${family.family} names host ${family.host}, which surgery.mjs does not build`,
      )
    }
  }
  assert.equal(FAMILIES.length, 26)
  const counts = verdictCounts()
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), FAMILIES.length)
})

test('the register needs a lane window the rotation leaves alone', () => {
  for (const host of SURGERY_HOSTS) {
    assert.equal(registerLanes(host), host.headDim - rotaryLanes(host))
    assert.equal(canHostRegister(host), registerLanes(host) >= V)
  }
  // Five of eight published schemes rotate the whole head: Qwen's is 128 lanes
  // wide and still has none to give. Three leave room, and the bracket pair sits
  // either side of the threshold by exactly one lane.
  const closed = SURGERY_HOSTS.filter((host) => !canHostRegister(host)).map((host) => host.id).sort()
  assert.deepEqual(closed, ['gemma', 'gptoss', 'internlm', 'llama', 'qwen'])
  assert.equal(registerLanes(SURGERY_HOSTS.find((h) => h.id === 'stablelm')), V + 1)
  assert.equal(registerLanes(SURGERY_HOSTS.find((h) => h.id === 'internlm')), V - 1)
})

test('the sweep tests four widths and one of them is not a multiple of any head width', () => {
  assert.ok(SURGERY_WIDTHS.length >= 4)
  assert.ok(SURGERY_WIDTHS.some((w) => w < 384))
  assert.ok(SURGERY_WIDTHS.some((w) => w > 384))
  const odd = SURGERY_WIDTHS.filter((w) => SURGERY_HOSTS.every((h) => w % h.headDim !== 0))
  assert.ok(odd.length >= 1, 'a width that is not a multiple of any head width is what exercises partial tiling')
  const allTilings = []
  for (const width of SURGERY_WIDTHS) {
    const resolved = SURGERY_HOSTS.map((h) => hostAt(h, width))
    for (const host of resolved) {
      assert.ok(host.heads >= 1)
      assert.ok(host.kvHeads >= 1 && host.heads % host.kvHeads === 0, `${host.family}@${width}: ${host.heads}/${host.kvHeads} is not a layout`)
    }
    // At every width some host's head set does not cover the residual stream
    // exactly; across the sweep the overshoot happens in both directions.
    const tilings = resolved.map((h) => h.tiling)
    assert.ok(tilings.some((t) => t !== 0), `width ${width} tiles every host exactly`)
    allTilings.push(...tilings)
  }
  assert.ok(allTilings.some((t) => t > 0) && allTilings.some((t) => t < 0), 'the sweep must overshoot and undershoot')
})

test('a copy into the geometry it was built in is exact at every width', () => {
  for (const width of SURGERY_WIDTHS) {
    const donor = donorOrgan(width)
    const { W, ledger } = transplantAttention(donor.W, donor.cfg, donor.cfg, donor.register, 'copy')
    assert.ok(ledger.written > 0, `width ${width}: the copy wrote nothing`)
    assert.equal(ledger.dropped, 0)
    const planted = replant(SURGERY_HOSTS[0], { width, laneOffset: 0 })
    for (const key of ['wq', 'wk', 'wv', 'wo']) {
      const a = W[key].data
      const b = planted.blocks[1].W[key].data
      assert.equal(a.length, b.length)
      for (let i = 0; i < a.length; i++) assert.equal(a[i], b[i], `width ${width} ${key}[${i}] differs from the re-plant`)
    }
    const cases = automatonSequences({ n: 2, length: 24, alphabet: 26, seed: 1 })
    const model = { ...planted, blocks: [planted.blocks[0], { ...planted.blocks[1], W }] }
    assert.equal(evaluateInduction(model, cases, 26).overall.model, 1, `width ${width}: the control must be exact`)
  }
})

test('the rotation, not the width, decides — at all four widths', () => {
  const study = surgeryStudy({ sequences: 2, length: 24 })
  assert.deepEqual(study.widths, SURGERY_WIDTHS)
  assert.equal(study.rows.length, SURGERY_WIDTHS.length * SURGERY_HOSTS.length)
  for (const row of study.rows) {
    const at = `${row.family}@${row.width}`
    assert.equal(row.ruleOracle, 1, `${at}: the task's own rule must be exact`)
    // No width turns this into a capacity failure.
    assert.equal(row.accuracy.ceiling, 1, `${at}: the rotation-off ceiling must be exact`)
    if (row.canHost) {
      assert.equal(row.accuracy.replantAtRotation, 1, `${at}: the rule predicts exact at lane R`)
    } else {
      assert.equal(row.accuracy.replantAtRotation, null, `${at}: there is no lane outside the rotation`)
      assert.match(row.cannotHost, /lanes outside a rotation/)
    }
    // The second branch: wherever the head has no lane outside its rotation, the
    // slow end of the head still holds the register — measured at every width.
    assert.equal(row.accuracy.replantAtBest, 1, `${at}: the best available lane must recover the circuit`)
    assert.ok(row.params > 0 && row.flopsPerToken > 0 && row.cacheAt512 > 0, `${at}: the bill must be real`)
  }
  // And the bill is not flat: the geometry moves parameters, FLOPs and cache.
  const caches = study.rows.map((r) => r.cacheAt512)
  assert.ok(Math.max(...caches) / Math.min(...caches) > 5, 'the cache spread across hosts is what makes the geometry a bill')
})

test('inside a rotated head, accuracy rises monotonically with the lane', () => {
  const sweep = laneSweepStudy({ width: 384, sequences: 2, length: 24 })
  const byHost = new Map()
  for (const row of sweep.rows) {
    if (!byHost.has(row.host)) byHost.set(row.host, [])
    byHost.get(row.host).push(row)
  }
  for (const [host, rows] of byHost) {
    rows.sort((a, b) => a.laneOffset - b.laneOffset)
    for (let i = 1; i < rows.length; i++) {
      assert.ok(
        rows[i].accuracy >= rows[i - 1].accuracy,
        `${host}: lane ${rows[i].laneOffset} is worse than lane ${rows[i - 1].laneOffset}`,
      )
    }
    for (const row of rows) {
      if (row.exactPredicted) assert.equal(row.accuracy, 1, `${host} lane ${row.laneOffset}: outside the rotation must be exact`)
      if (row.thetaAcrossTask <= 0.75) assert.equal(row.accuracy, 1, `${host} lane ${row.laneOffset}: slow enough to be exact`)
    }
  }
  // The fastest lane is inexact on every rotated host, which is the failure the
  // rule is about; the head with no rotation is exact at lane 0 by definition.
  for (const [host, rows] of byHost) {
    const laneZero = rows.find((r) => r.laneOffset === 0)
    const rotated = rows.some((r) => r.rotaryDim > 0)
    if (rotated) assert.ok(laneZero.accuracy < 1, `${host}: lane 0 inside a rotation must lose accuracy`)
    else assert.equal(laneZero.accuracy, 1)
  }
})

test('a head narrower than the register refuses it, loudly', () => {
  const cfg = { ...preset('nano'), headDim: 16 }
  const register = registerFor(cfg)
  assert.throws(
    () => circuitAttention(cfg, cfg.dModel, register, { qBlock: register.token, kBlock: register.shifted, vBlock: register.token, outBlock: register.answer }),
    /the register needs 31 lanes/,
  )
})

test('a cache rank and the lanes it keeps have to agree', () => {
  const cfg = { ...preset('nano'), latentRank: 26 }
  const register = registerFor(cfg)
  const kvDim = cfg.kvHeads * cfg.headDim
  // One lane short of the rank: the code would index a lane the list does not have,
  // which as a plain array index is a silent NaN, not a shape error.
  assert.throws(
    () => circuitAttention(cfg, cfg.dModel, register, { latentLanes: Array.from({ length: 25 }, (_, i) => i + 1) }),
    /a rank-26 code keeps 25 lanes/,
  )
  // The rank and its lane list in agreement build, and 26 is a rank only because
  // the head is wider than it.
  assert.ok(kvDim > 26, 'the head is narrower than the rank the check is about')
  assert.doesNotThrow(() =>
    circuitAttention(cfg, cfg.dModel, register, { latentLanes: Array.from({ length: 26 }, (_, i) => i + 1) }),
  )
})

test('a KV count that does not divide the query count is refused, not read past', () => {
  assert.throws(() => windowConfig({ dModel: 512, heads: 8, kvHeads: 3, headDim: 64 }), /does not divide heads/)
  // And the derivation never produces one: every host at every width is a layout.
  for (const width of SURGERY_WIDTHS) {
    for (const spec of SURGERY_HOSTS) {
      const host = hostAt(spec, width)
      assert.doesNotThrow(() => windowConfig({ dModel: width, heads: host.heads, kvHeads: host.kvHeads, headDim: host.headDim, window: host.window }))
    }
  }
})

test('the fused epilogue is a function of the two votes, and nothing else', () => {
  const cfg = { ...preset('nano'), rotaryDim: 0, latentRank: 0 }
  const register = registerFor(cfg)
  const d = cfg.dModel
  const W = retrievalPair(cfg, register, { mode: 'policy' }).W
  const tokens = inductionSequences({ n: 1, length: 24, seed: 5 })[0]
  const x = new Float64Array(tokens.length * d)
  for (let t = 0; t < tokens.length; t++) {
    x[t * d + tokens[t]] = 1
    x[t * d + register.bias] = 1
  }
  const organ = hybridForward(x, tokens.length, d, W, cfg, newHybridCache(cfg, d), register)
  const fused = pairFusedEpilogue(organ.routing.voteWindow, organ.routing.voteLinear, tokens.length, d, register, W.beta)
  for (let i = 0; i < organ.out.length; i++) {
    assert.ok(Math.abs(fused.out[i] - organ.out[i]) < 1e-12, `out[${i}]: ${fused.out[i]} vs ${organ.out[i]}`)
  }
  for (let t = 0; t < tokens.length; t++) {
    assert.ok(Math.abs(fused.alpha[t] - organ.routing.alpha[t]) < 1e-12, `alpha[${t}]`)
  }
  const boosted = organ.routing.voteWindow.map((v) => v * 7)
  const again = pairFusedEpilogue(boosted, organ.routing.voteLinear, tokens.length, d, register, W.beta)
  for (let t = 0; t < tokens.length; t++) assert.ok(Math.abs(again.alpha[t] - fused.alpha[t]) < 1e-12)
})
