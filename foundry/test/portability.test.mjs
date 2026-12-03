/**
 * Phase D: the portability sweep. Ten geometries, four widths, one digest.
 *
 * The prediction, written before the sweep ran:
 *
 * 1. **MLA does not refuse the register.** Its published head is 192 lanes of
 *    which 64 are rotated, so 128 are position-free — four times what the
 *    register needs. `replant@R` at lane 64 is exact at all four widths, and the
 *    copy stays wrong at all four, because a copy cannot move a register.
 * 2. **The sliding-window host is closed, like Gemma 3.** A 256-lane head with a
 *    full rotation has no lane outside it, so `replant@R` is null at every width
 *    and the last legal lane (225, which overlaps the rotation) carries the
 *    circuit at every width — the second branch, at a third fully-rotated host.
 * 3. **The window cannot bite at this canvas.** 4,096 tokens against a 32-token
 *    task: every accuracy column equals the same host under a 128-token window,
 *    and the one column that moves is the cache, 4× larger at a 512-token
 *    context — a window wider than the context is full attention, not a saving.
 * 4. **Neither new host is a capacity failure**: both ceilings are exact at every
 *    width.
 * 5. **The eight published hosts' cells do not move** by being measured in a
 *    ten-host pass, and the digest is one number under any host order.
 *
 * A falsifier for each is below. Most of the file runs a small instance (2 × 24) so
 * the suite stays cheap; the canonical 3 × 32 sweep is the one expensive test, run
 * once as the *pin*: `446d2ae3` over 40 cells is a claim about what the code
 * computes, so it is recomputed rather than read back out of a file, and
 * `PORTABILITY_PIN` is the number it must produce.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  SURGERY_HOSTS,
  PORTABILITY_HOSTS,
  SURGERY_WIDTHS,
  surgeryStudy,
  portabilityStudy,
  matrixDigest,
  laneAdaptation,
  registerLanes,
  canHostRegister,
  rotaryLanes,
  hostAt,
  assertSameTask,
  assertPinnedDigest,
  PORTABILITY_PIN,
  PORTABILITY_MEASURED,
  replant,
} from '../src/surgery.mjs'
import { ledgerSnapshot } from '../src/guard.mjs'
import { V } from '../src/model.mjs'
import { windowConfig } from '../src/organs/attention.mjs'
import { cacheBytes } from '../src/accounting.mjs'

const CHEAP = { sequences: 2, length: 24 }

/**
 * The cheap sweep, built once.
 *
 * Three tests read the same 2 × 24 matrix over all four widths, and the study is a
 * pure function of its arguments: nothing here mutates a row, so one build is the
 * same measurement as three at a third of the cost. The result cache in
 * `surgery.mjs` does not help — it is only consulted when reuse is on, and reuse is
 * off by default for the reason correction 37 gives.
 */
const cheap = portabilityStudy({ ...CHEAP, hostSet: PORTABILITY_HOSTS })

const host = (id) => PORTABILITY_HOSTS.find((spec) => spec.id === id)

test('the published matrix is eight hosts, and the portability pass is ten around it', () => {
  assert.equal(SURGERY_HOSTS.length, 8, 'the published matrix must stay the eight every figure is stated on')
  assert.equal(PORTABILITY_HOSTS.length, 10)
  // The eight are the same objects in the same order, so a portability cell and a
  // published cell are the same measurement rather than two similar ones.
  assert.deepEqual(PORTABILITY_HOSTS.slice(0, 8).map((h) => h.id), SURGERY_HOSTS.map((h) => h.id))
  assert.deepEqual(PORTABILITY_HOSTS.slice(8).map((h) => h.id), ['mla', 'gemma2'])
})

test('every host in the ten is a layout at every width', () => {
  for (const width of SURGERY_WIDTHS) {
    for (const spec of PORTABILITY_HOSTS) {
      const resolved = hostAt(spec, width)
      assert.ok(resolved.heads >= 1, `${spec.id}@${width}: no query heads`)
      assert.ok(
        resolved.heads % resolved.kvHeads === 0,
        `${spec.id}@${width}: ${resolved.heads} query heads over ${resolved.kvHeads} KV heads is not a grouping`,
      )
      assert.doesNotThrow(() =>
        windowConfig({ dModel: width, heads: resolved.heads, kvHeads: resolved.kvHeads, headDim: spec.headDim, window: spec.window }),
      )
    }
  }
  // MLA shares one latent KV head at every width, which is what makes it MLA's
  // geometry rather than a 192-lane head with an ordinary group.
  for (const width of SURGERY_WIDTHS) assert.equal(hostAt(host('mla'), width).kvHeads, 1)
})

test('MLA leaves a lane window four times the register, and is exact at its rotation', () => {
  const spec = host('mla')
  assert.equal(registerLanes(spec), 128)
  assert.equal(canHostRegister(spec), true)
  const study = cheap
  const cells = study.rows.filter((row) => row.host === 'mla')
  assert.equal(cells.length, SURGERY_WIDTHS.length)
  for (const row of cells) {
    const at = `mla@${row.width}`
    assert.equal(row.ruleOracle, 1, `${at}: the task's own rule must be exact`)
    assert.equal(row.accuracy.replantAtRotation, 1, `${at}: 128 lanes outside the rotation is four times the register, so lane 64 must be exact`)
    assert.equal(row.accuracy.replantAtBest, 1, `${at}: the best lane must be exact too`)
    assert.equal(row.accuracy.ceiling, 1, `${at}: MLA is not a capacity failure`)
    assert.ok(row.accuracy.copy < 1, `${at}: a copy cannot move the register out of a rotated head`)
    assert.equal(row.canHost, true)
  }
})

test('the sliding-window host is closed, and recovers at the last legal lane', () => {
  const spec = host('gemma2')
  // A 256-lane head with a full rotation: the same closure as Gemma 3, at a
  // window four times wider than the canvas.
  assert.equal(rotaryLanes(spec), spec.headDim)
  assert.equal(registerLanes(spec), 0)
  assert.equal(canHostRegister(spec), false)
  const study = cheap
  const cells = study.rows.filter((row) => row.host === 'gemma2')
  for (const row of cells) {
    const at = `gemma2@${row.width}`
    assert.equal(row.accuracy.replantAtRotation, null, `${at}: there is no lane outside the rotation`)
    assert.match(row.cannotHost, /lanes outside a rotation/)
    assert.equal(row.bestLaneOffset, spec.headDim - V, `${at}: the last legal window is the only one left`)
    assert.equal(row.accuracy.replantAtBest, 1, `${at}: the slow end of a fully-rotated head carries the circuit`)
    assert.equal(row.accuracy.ceiling, 1, `${at}: the window is not a capacity failure either`)
  }
})

test('a window wider than the canvas is full attention, and costs four times the cache', () => {
  // The twin: Gemma 2's head with Gemma 3's 128-token window and nothing else
  // changed. If the window could bite at a 32-token task, the two would differ in
  // accuracy; if it is a scheme, only the bill moves.
  const narrow = { ...host('gemma2'), id: 'gemma2-narrow', window: 128 }
  // One host each, through the study function itself, so both cells are built by
  // the same code as the matrix and differ only in the window.
  const wide = surgeryStudy({ ...CHEAP, widths: [384], hostSet: [host('gemma2')] })
  const local = surgeryStudy({ ...CHEAP, widths: [384], hostSet: [narrow] })
  assertSameTask(wide.task, local.task, { aName: 'the 4,096-token window', bName: 'the 128-token window' })
  const a = wide.rows[0]
  const b = local.rows[0]
  for (const key of ['copy', 'replantAtZero', 'replantAtRotation', 'replantAtBest', 'ceiling']) {
    assert.equal(a.accuracy[key], b.accuracy[key], `${key}: the window changed an answer at a 32-token task, which it should not`)
  }
  // And it is not free: at this canvas the wide window stores four times as many
  // positions, so its cache — and its score term — are four times larger. The
  // 4× is the *organ's*: the whole-model ratio is 3.965, because the shift block's
  // 3 KiB cache is shared by both twins and dilutes it. That distinction was not
  // in the prediction as written and is recorded as a correction in HISTORY v0.18.
  assert.equal(a.window, 4096)
  assert.equal(b.window, 128)
  const organ = (model) => cacheBytes(model, 512).rows.find((row) => row.organ === 'window').bytes
  const shift = (model) => cacheBytes(model, 512).rows.find((row) => row.organ === 'conv').bytes
  const wideModel = replant(host('gemma2'), { width: 384, laneOffset: host('gemma2').headDim - V })
  const narrowModel = replant(narrow, { width: 384, laneOffset: narrow.headDim - V })
  assert.equal(organ(wideModel) / organ(narrowModel), 4, 'the window organ stores four times as many positions')
  assert.equal(shift(wideModel), shift(narrowModel), 'the shift block is the same cache in both')
  // The whole-model ratio is exactly the organ ratio diluted by the shared block.
  const expected = (a.cacheAt512) / (b.cacheAt512)
  assert.equal(
    expected,
    (4 * organ(narrowModel) + shift(narrowModel)) / (organ(narrowModel) + shift(narrowModel)),
  )
  assert.ok(expected > 3.96 && expected < 4, `the whole-model cache ratio is ${expected.toFixed(4)}, not 4, because of the shared block`)
  assert.ok(a.flopsPerToken > b.flopsPerToken, 'a window wider than the context is full attention, and costs like it')
})

test('lane adaptation is a rate: every host-width cell carries the register', () => {
  const study = cheap
  const adaptation = laneAdaptation(study)
  assert.equal(study.rows.length, 40)
  assert.equal(adaptation.cells, 40)
  // Four hosts leave a lane outside the rotation (MOSAIC, Phi, StableLM, MLA) and
  // six do not; every one of the six recovers at the last legal lane.
  assert.equal(adaptation.exactAtRotation, 16)
  assert.equal(adaptation.closed, 24)
  assert.equal(adaptation.exactAtBest, 40)
  assert.equal(adaptation.rate, 1)
  assert.equal(adaptation.ceilingsBelowOne, 0)
})

test('the digest is one number under any host order', () => {
  const ids = PORTABILITY_HOSTS.map((spec) => spec.id)
  const options = { sequences: 1, length: 12, widths: [128] }
  const natural = portabilityStudy({ ...options, hostOrder: ids })
  const reversed = portabilityStudy({ ...options, hostOrder: [...ids].reverse() })
  assertSameTask(natural.task, reversed.task, { aName: 'natural order', bName: 'reversed order' })
  assert.equal(natural.label, 'portability')
  assert.equal(matrixDigest(natural), matrixDigest(reversed), 'the sweep depends on the host order')
  // A permutation is still a permutation of the set it is given, and a short one
  // is refused rather than silently measuring fewer hosts.
  assert.throws(() => portabilityStudy({ ...options, hostOrder: ids.slice(0, 9) }), /9 of 10 hosts/)
  assert.throws(() => portabilityStudy({ ...options, hostOrder: [...ids.slice(0, 9), 'mla'] }), /appears twice/)
})

test('the canonical digest is pinned, and the sweep reproduces it', () => {
  // The pass HISTORY v0.18 quotes: 3 × 32 at ten hosts and four widths. It is the
  // one expensive test in this file — 2.27 × 10¹⁰ FLOP, 160 measures, about twenty
  // seconds — and it is expensive on purpose: a pin that is read back from a file
  // checks the file, not the code.
  const before = ledgerSnapshot()
  const study = portabilityStudy()
  const after = ledgerSnapshot()

  assertPinnedDigest(study)
  assert.equal(matrixDigest(study), '446d2ae3')
  assert.equal(PORTABILITY_PIN.digest, '446d2ae3')
  assert.equal(study.rows.length, 40)
  assert.equal(study.hosts.length, 10)
  assert.deepEqual(study.widths, SURGERY_WIDTHS)
  assert.deepEqual(study.task, { alphabet: 26, seed: 1, sequences: 3, length: 32, digest: 'f830c40c' })

  // The bill is part of the pin: a sweep that answered the same and charged more
  // would still be a different experiment, and the ceilings are what make it cheap
  // enough to keep in the suite at all.
  assert.equal(after.flops - before.flops, PORTABILITY_PIN.flops, 'the canonical pass charged a different bill')
  assert.equal(after.measurements - before.measurements, PORTABILITY_PIN.measurements)
  assert.equal(after.avoided.flops - before.avoided.flops, 0, 'reuse must be off, or the bill above is not the bill the code runs')
  assert.deepEqual(after.refusals, [])

  // And the figures HISTORY quotes are this instance's, not the cheap one's.
  const adaptation = laneAdaptation(study)
  assert.equal(adaptation.exactAtRotation, 16)
  assert.equal(adaptation.closed, 24)
  assert.equal(adaptation.exactAtBest, 40)
  assert.equal(adaptation.ceilingsBelowOne, 0)
  const at = (host) => study.rows.find((row) => row.host === host && row.width === 384)
  assert.equal((at('mla').accuracy.replantAtZero * 100).toFixed(1), '41.4')
  assert.equal(at('mla').accuracy.replantAtRotation, 1)
  assert.equal((at('gemma2').accuracy.replantAtZero * 100).toFixed(1), '48.3')
  assert.equal(at('gemma2').accuracy.replantAtBest, 1)
  assert.equal(at('gemma2').bestLaneOffset, 225)

  // What the two live pages print is `PORTABILITY_MEASURED`, and this is the run:
  // the page is generated, so `families --check` holds its text, and this holds
  // the numbers the text is made of.
  assert.deepEqual(laneAdaptation(study), PORTABILITY_MEASURED.adaptation)
  for (const [id, recorded] of Object.entries(PORTABILITY_MEASURED.cells)) {
    const row = study.rows.find((cell) => cell.host === id && cell.width === PORTABILITY_MEASURED.width)
    assert.ok(row, `${id}@${PORTABILITY_MEASURED.width} is not a cell of the sweep`)
    assert.deepEqual({ ...row.accuracy }, recorded.accuracy, `${id}: a lane verdict moved`)
    for (const key of ['bestLaneOffset', 'params', 'flopsPerToken', 'cacheAt512']) {
      assert.equal(row[key], recorded[key], `${id}: ${key} moved`)
    }
  }
})

test('the two live pages quote the pinned sweep', async () => {
  // The generated page is held by `renderFamilies`, but `docs/SURGERY.md` is
  // written by hand, and its section on these two hosts is the one place a
  // re-recorded pin could leave a stale number behind.
  for (const page of ['docs/SURGERY.md', 'docs/FAMILIES.md']) {
    const text = await readFile(new URL(`../${page}`, import.meta.url), 'utf8')
    for (const needle of [PORTABILITY_PIN.digest, '41.4', '48.3', '225']) {
      assert.ok(text.includes(needle), `${page} no longer quotes \`${needle}\`, which the pinned sweep produces`)
    }
  }
})

test('the two new geometries build by the same knife as the published ones', () => {
  // A re-plant is a property of the host, not of the study: the same function
  // that plants Phi plants MLA, and the model it returns is in the host's shape.
  const mla = replant(host('mla'), { width: 384, laneOffset: rotaryLanes(host('mla')) })
  assert.equal(mla.cfg.headDim, 192)
  assert.equal(mla.cfg.rotaryDim, 64)
  assert.equal(mla.cfg.kvHeads, 1)
  const sliding = replant(host('gemma2'), { width: 384, laneOffset: host('gemma2').headDim - V })
  assert.equal(sliding.cfg.window, 4096)
  assert.equal(sliding.cfg.softcap, 50)
  assert.equal(sliding.cfg.headDim, 256)
})
