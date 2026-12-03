/**
 * The surgery: transplanting a circuit into another family's geometry, and
 * measuring exactly which interface refuses it — at four residual widths.
 *
 * The premise, stated before anything is measured:
 *
 *     dModel is the ABI. Head width, KV group, window, rotation, softcap and
 *     sink are the transplant's variables.
 *
 * Two checkpoints of different widths cannot share a residual stream, so a
 * transplant across widths is a projection and a different question. Every host
 * is therefore built at each *tested* width with the same head width and the same
 * group — the two things a family publishes as constants — and its head count is
 * derived from the width (`heads = round(width / headDim)`), which is what a
 * family does when it scales a model up or down.
 *
 * The rule this study tests has no width term at all:
 *
 *     rotaryDim + register_width ≤ headDim
 *
 * A rule about a head should not care how wide the residual stream is, and that
 * is the prediction. Four widths — 128, 200, 384, 512 — are here to try to break
 * it, and 200 is deliberately not a multiple of any host's head width, so the
 * head set over- or under-covers the residual stream and the projection is not
 * square.
 *
 * Five plantings per host, four of them the original matrix:
 *
 * - **copy** — the donor's matrices resliced lane by lane, output columns as the
 *   donor wrote them. A shape operation with no knowledge of the circuit.
 * - **replant@0** — the circuit written again in the host's geometry, register at
 *   lane 0.
 * - **replant@R** — register at lane `rotaryDim`, the first lane the rotation
 *   leaves alone. Null when the head has no such lane.
 * - **replant@best** — the best window the head offers at all: lane `rotaryDim`
 *   where that fits, otherwise the last legal window (`headDim − 31`), which
 *   overlaps the rotation. This is what makes a closed host a *number* rather
 *   than an `n/a`: it says how much accuracy a host gets back by moving the
 *   register as far as its head allows.
 * - **ceiling** — the same host with its rotation off. Not a proposal for the
 *   family; a control that separates "this head is too narrow" from "this head is
 *   rotated".
 *
 * No weights of any real model are used. The donor is a constructed induction
 * circuit (`synth.mjs`); the hosts are the *ratios* each family publishes, scaled
 * to each width. A ratio is a design fact; a checkpoint is not in this repository
 * and may not be.
 */

import { matrix } from './linalg.mjs'
import { V, makeModel, registerFor, run } from './model.mjs'
import { neutralAttention, circuitAttention, windowConfig } from './organs/attention.mjs'
import { shiftBlock, oneHotEmbed } from './synth.mjs'
import * as A from './accounting.mjs'
import { measure, creditReuse } from './guard.mjs'
import { automatonSequences, evaluateInduction } from './bench/tasks.mjs'

/** The widths the sweep tests. 200 is not a multiple of any host's head width. */
export const SURGERY_WIDTHS = [128, 200, 384, 512]

/** The width the family page and the prose quote. */
export const PRIMARY_WIDTH = 384

/**
 * The canonical task instance. Every headline figure in the docs is stated on
 * this one: 3 sequences × 32 tokens over a 26-letter alphabet, seed 1, digest
 * `f830c40c`. It is a constant so that "the canonical instance" is a fact the
 * code holds rather than a sentence the prose remembers, and `test/figures.mjs`
 * fails if the newest full-matrix artifact was run on anything else.
 *
 * The lane sweep uses it too, so a lane figure and a matrix figure are the same
 * measurement at different lanes rather than two different tasks. The schedule
 * study declares its own probe, because its figures are accounting over a shape
 * and only its signal column reads a sequence at all.
 */
export const CANONICAL_TASK = Object.freeze({ sequences: 3, length: 32, alphabet: 26, seed: 1 })

/**
 * A stable fingerprint of a task instance: FNV-1a over the token ids.
 *
 * The study's scores depend on the sequences it scored, and nothing in a score
 * says which sequences those were. v0.4 compared two runs at different task
 * sizes — 6 × 40 against 3 × 32 — read the difference as nondeterminism, and
 * wrote a caveat into the docs that was wrong. A digest makes the task part of
 * the cell's identity: two numbers are comparable iff this hex matches, and
 * `assertSameTask` refuses the comparison when it does not.
 */
export function fingerprint(cases) {
  let h = 0x811c9dc5
  for (const tokens of cases) {
    h ^= tokens.length
    h = Math.imul(h, 0x01000193)
    for (const token of tokens) {
      h ^= token
      h = Math.imul(h, 0x01000193)
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** The identity of a task instance, small enough to print beside a score. */
export function taskSignature({ cases, alphabet = 26, seed = 1 }) {
  return { alphabet, seed, sequences: cases.length, length: cases[0].length, digest: fingerprint(cases) }
}

/**
 * Refuse to compare two studies that did not measure the same task.
 *
 * This is the guard the v0.4 mistake needed: it compares the signature, not the
 * prose, so a reader cannot accidentally quote 68.7% beside 58.6% and call the
difference drift.
 */
export function assertSameTask(a, b, { aName = 'study A', bName = 'study B' } = {}) {
  const keys = ['alphabet', 'seed', 'sequences', 'length', 'digest']
  const differing = keys.filter((key) => a?.[key] !== b?.[key])
  if (differing.length > 0) {
    const detail = differing.map((key) => `${key} ${a?.[key]} vs ${b?.[key]}`).join(', ')
    throw new Error(`${aName} and ${bName} measured different tasks (${detail}): their scores are not comparable`)
  }
  return true
}

/**
 * True when a study measured the canonical instance — the only instance a digest
 * is pinned on. A different task is a different measurement: it has its own
 * digest and nothing to compare it against.
 */
export function isCanonicalTask(study) {
  return (
    study.sequences === CANONICAL_TASK.sequences &&
    study.length === CANONICAL_TASK.length &&
    study.alphabet === CANONICAL_TASK.alphabet &&
    study.task.seed === CANONICAL_TASK.seed
  )
}

/**
 * Eight hosts. Six are the families whose mechanism is in the stack; two are a
 * bracket around the 31-lane threshold — one head that leaves exactly 32 lanes
 * outside its rotation and one that leaves 30 — so the rule is tested at its
 * boundary and not only at its extremes.
 *
 * `rotaryDim` is a property of the head, not of the residual width, so it is the
 * same at every width: full rotation for four families, half for Phi, and the two
 * boundary hosts at 32 and 34 lanes of a 64-lane head.
 */
export const SURGERY_HOSTS = [
  {
    id: 'mosaic',
    family: 'MOSAIC',
    headDim: 32,
    group: 4,
    rotaryDim: 0,
    window: 24,
    softcap: 0,
    sink: false,
    note: 'the control: the geometry the circuit was written in',
  },
  {
    id: 'qwen',
    family: 'Qwen3',
    headDim: 128,
    group: 3,
    rotaryDim: 128,
    window: 512,
    softcap: 0,
    sink: false,
    note: 'wide head, 3:1 group, full rotation: four times the register and no lane to give',
  },
  {
    id: 'llama',
    family: 'Llama 3',
    headDim: 64,
    group: 3,
    rotaryDim: 64,
    window: 512,
    softcap: 0,
    sink: false,
    note: 'narrow head, 3:1 group, full rotation',
  },
  {
    id: 'phi',
    family: 'Phi-4',
    headDim: 96,
    group: 1,
    rotaryDim: 48,
    window: 512,
    softcap: 0,
    sink: false,
    note: 'MHA, half the head rotated: the content channel',
  },
  {
    id: 'gemma',
    family: 'Gemma 3',
    headDim: 256,
    group: 2,
    rotaryDim: 256,
    window: 128,
    softcap: 50,
    sink: false,
    note: 'the widest head, 2:1 group, softcapped logits, full rotation',
  },
  {
    id: 'gptoss',
    family: 'gpt-oss',
    headDim: 64,
    group: 3,
    rotaryDim: 64,
    window: 512,
    softcap: 0,
    sink: true,
    note: 'a sink in the denominator, 3:1 group, full rotation',
  },
  {
    id: 'stablelm',
    family: 'StableLM',
    headDim: 64,
    group: 2,
    rotaryDim: 32,
    window: 512,
    softcap: 0,
    sink: false,
    note: 'the bracket above: 32 lanes outside the rotation, one more than the register needs',
  },
  {
    id: 'internlm',
    family: 'InternLM',
    headDim: 64,
    group: 1,
    rotaryDim: 34,
    window: 512,
    softcap: 0,
    sink: false,
    note: 'the bracket below: 30 lanes outside the rotation, one fewer than the register needs',
  },
]

/**
 * Phase D's two geometries, appended rather than folded into the eight above.
 *
 * The eight are the **published matrix**: every artifact, every spend and every
 * headline figure in the docs is measured on exactly those, and
 * `src/bench/published.mjs` holds a fresh run to `run19`–`run21` to the FLOP.
 * Adding a host to that set would move all three spends and every count quoted
 * from them, which is a different pass and a bigger one. So the portability sweep
 * is its own host set over the same machinery, the same canonical task and the
 * same four widths: ten geometries, one digest.
 *
 * What each one changes is an axis the eight cannot. MLA publishes a 192-lane qk
 * head of which only 64 are rotated — a lane ratio no host has (Phi and StableLM
 * are both half-rotated) — and one shared latent KV head instead of one per
 * group. Gemma 2 publishes a 4,096-token window, which is *wider* than the
 * 512-token canvas, so at this size its attention is not local at all: the window
 * is a scheme whose effect here is a bigger cache, and its bill has to say so.
 */
export const PORTABILITY_HOSTS = [
  ...SURGERY_HOSTS,
  {
    id: 'mla',
    family: 'DeepSeek V3 (MLA)',
    headDim: 192,
    // Every query head shares the latent: `kvHeads` comes out 1 at every width.
    group: 128,
    rotaryDim: 64,
    window: 512,
    softcap: 0,
    sink: false,
    note: '192-lane qk heads, 128 of them position-free, over a single shared latent KV head',
  },
  {
    id: 'gemma2',
    family: 'Gemma 2 (sliding window)',
    headDim: 256,
    group: 2,
    rotaryDim: 256,
    window: 4096,
    softcap: 50,
    sink: false,
    note: 'a 4,096-token window on a 512-token canvas: full attention here, and 4× the cache of the same head under Gemma 3\'s 128-token window',
  },
]

/**
 * The hosts in the order the study will visit them, validated.
 *
 * Duplicates are refused rather than silently measured twice: a cell that is
 * visited twice in one pass would make a "reversed order gives the same answer"
 * check pass while measuring half the matrix.
 */
export function resolveHostOrder(hostOrder = null, hostSet = SURGERY_HOSTS) {
  if (hostOrder === null) return hostSet
  const seen = new Set()
  const hosts = hostOrder.map((id) => {
    const host = hostSet.find((spec) => spec.id === id)
    if (!host) throw new Error(`unknown host ${id}: this matrix knows ${hostSet.map((h) => h.id).join(', ')}`)
    if (seen.has(id)) throw new Error(`host ${id} appears twice in the host order`)
    seen.add(id)
    return host
  })
  if (hosts.length !== hostSet.length) {
    throw new Error(`the host order has ${hosts.length} of ${hostSet.length} hosts: an order is a permutation of the matrix`)
  }
  return hosts
}

/** Lanes a head actually rotates: the pairing in `ropeInPlace` rounds up to even. */
export function rotaryLanes(host) {
  return Math.min(host.headDim, 2 * Math.ceil(host.rotaryDim / 2))
}

/** Lanes of a head the positional scheme leaves alone. Width-independent. */
export function registerLanes(host) {
  return host.headDim - rotaryLanes(host)
}

/** Can this head hold the token register outside its rotation? */
export function canHostRegister(host) {
  return registerLanes(host) >= V
}

/** The lane the register is best placed at: outside the rotation, or as far as it goes. */
export function bestLaneOffset(host) {
  return canHostRegister(host) ? rotaryLanes(host) : Math.max(0, host.headDim - V)
}

/**
 * A host resolved at a width. The family's constants are the head width and the
 * query/KV group; the head count is what scales, and `tiling` is the leftover —
 * positive when the head set reaches past the residual width, negative when it
 * stops short of it.
 */
export function hostAt(host, width) {
  const heads = Math.max(1, Math.round(width / host.headDim))
  // The KV count has to divide the query count, or there is no grouping: the
  // organ's mapping is `floor(h / (heads / kvHeads))`. Rounding `heads / group`
  // alone produced 8 query heads over 3 KV heads at width 512, which read past the
  // KV buffer and scored 0% with the rotation *off* — a host-set bug that looked
  // exactly like a counterexample to the rule. The derivation now walks down to a
  // divisor, which is what a family does: it picks 8/2 rather than invent 8/3.
  let kvHeads = Math.max(1, Math.min(heads, Math.round(heads / host.group)))
  while (kvHeads > 1 && heads % kvHeads !== 0) kvHeads--
  const qDim = heads * host.headDim
  return {
    ...host,
    width,
    heads,
    kvHeads,
    qDim,
    tiling: qDim - width,
    partialTiling: width % host.headDim !== 0,
  }
}

function hostConfig(host, width, overrides = {}) {
  return {
    name: `${host.family}@${width}`,
    dModel: width,
    layers: 3,
    heads: host.heads,
    kvHeads: host.kvHeads,
    headDim: host.headDim,
    window: host.window,
    rotaryDim: host.rotaryDim,
    ropeBase: 10000,
    dFf: 1024,
    moeExperts: 8,
    moeTopK: 2,
    contextLength: 512,
    qkGain: 12,
    qkNorm: true,
    latentRank: 0,
    softcap: host.softcap,
    ...overrides,
  }
}

/** The readout that turns the answer register into a next-token vote. */
function readoutFor(d, register, gain = 32) {
  const R = matrix(d, d)
  for (let i = 0; i < V; i++) R.data[i * d + (register.answer + i)] = gain
  return R
}

/**
 * A two-block model in the host's geometry: the shift, then the window organ.
 * The shift is the same organ in every host — a conv on the register, about which
 * no family has an opinion — so the accuracy column is about the window organ.
 */
function modelFor(cfg, W) {
  const register = registerFor(cfg)
  const ones = new Float64Array(cfg.dModel).fill(1)
  return makeModel({
    cfg,
    blocks: [shiftBlock(cfg, register), { organ: 'window', role: 'induce', W, normGain: ones }],
    embed: oneHotEmbed(cfg.dModel),
    finalGain: ones,
    readout: readoutFor(cfg.dModel, register),
  })
}

/** Plant the induction circuit in the host's own geometry, at a chosen lane. */
export function replant(hostSpec, { width = PRIMARY_WIDTH, laneOffset = 0, rotaryDim } = {}) {
  const host = hostAt(hostSpec, width)
  const overrides = rotaryDim === undefined ? {} : { rotaryDim }
  const cfg = hostConfig(host, width, overrides)
  const register = registerFor(cfg)
  const W = circuitAttention(cfg, width, register, {
    qBlock: register.token,
    kBlock: register.shifted,
    vBlock: register.token,
    outBlock: register.answer,
    gain: 32,
    sinkLogit: host.sink ? -6 : -Infinity,
    laneOffset,
  })
  return modelFor(cfg, W)
}

/**
 * The surgeon's knife: copy the donor organ into the host's shapes, lane by lane,
 * with no knowledge of what the weights mean.
 *
 * `mode: 'copy'` writes the output projection at the column it had in the donor,
 * which is what a naive weight merge does. `mode: 'remap'` recomputes the column
 * from `(head, lane)` in the host's layout — a coordinate change, and the only
 * repair available to a copy. Neither can move the register out of a rotation;
 * that is the re-plant's job.
 */
export function transplantAttention(donor, from, to, register, mode = 'copy') {
  // `windowConfig` describes geometry, not width: the residual width is the
  // register's own `bias + 1`, which is the ABI and is the same in every host.
  // Reading it off the config was the first version's bug, and it produced a copy
  // of nothing — every matrix came out empty and the transplant scored 0% for the
  // one host whose geometry it was supposed to match exactly.
  const d = to.dModel ?? register.bias + 1
  const host = neutralAttention({ ...to, dModel: d }, d)
  const lanes = Math.min(from.headDim, to.headDim)
  const groupFrom = Math.max(1, Math.floor(from.heads / from.kvHeads))
  const groupTo = Math.max(1, Math.floor(to.heads / to.kvHeads))
  const qDimTo = to.heads * to.headDim
  const qDimFrom = from.heads * from.headDim
  const width = Math.min(register.tokenWidth, lanes)
  let written = 0
  let dropped = 0

  for (let h = 0; h < to.heads; h++) {
    const hd = h % from.heads
    const kvd = Math.floor(h / groupFrom)
    const kvh = Math.floor(h / groupTo)
    for (let i = 0; i < lanes; i++) {
      const srcRow = (hd * from.headDim + i) * d
      const dstRow = (h * to.headDim + i) * d
      for (let j = 0; j < d; j++) host.wq.data[dstRow + j] = donor.wq.data[srcRow + j]
      host.qGain[h * to.headDim + i] = donor.qGain[hd * from.headDim + i]
      // One write per KV head: every query head in the group shares it.
      if (h % groupTo === 0) {
        const srcKv = (kvd * from.headDim + i) * d
        const dstKv = (kvh * to.headDim + i) * d
        for (let j = 0; j < d; j++) {
          host.wk.data[dstKv + j] = donor.wk.data[srcKv + j]
          host.wv.data[dstKv + j] = donor.wv.data[srcKv + j]
        }
        host.kGain[kvh * to.headDim + i] = donor.kGain[kvd * from.headDim + i]
      }
    }
    // The output projection is where geometry is *written*: the answer register
    // is a row, and the column is `(head, lane)`. A copy keeps the donor's column,
    // which is right only if the two layouts agree on it.
    for (let i = 0; i < width; i++) {
      const outRow = register.answer + i
      const srcCol = hd * from.headDim + i
      const dstCol = mode === 'remap' ? h * to.headDim + i : srcCol
      if (dstCol >= qDimTo || srcCol >= qDimFrom) {
        dropped++
        continue
      }
      host.wo.data[outRow * qDimTo + dstCol] = donor.wo.data[outRow * qDimFrom + srcCol]
      written++
    }
  }
  if (donor.latent) {
    const fromKv = from.kvHeads * from.headDim
    const kvDim = to.kvHeads * to.headDim
    const r = Math.min(donor.latent.rank, kvDim)
    const uK = matrix(r, kvDim)
    const dK = matrix(kvDim, r)
    const uV = matrix(r, kvDim)
    const dV = matrix(kvDim, r)
    for (let i = 0; i < r; i++) {
      for (let j = 0; j < Math.min(kvDim, fromKv); j++) {
        uK.data[i * kvDim + j] = donor.latent.uK.data[i * fromKv + j]
        uV.data[i * kvDim + j] = donor.latent.uV.data[i * fromKv + j]
        dK.data[j * r + i] = donor.latent.dK.data[j * from.latent.rank + i]
        dV.data[j * r + i] = donor.latent.dV.data[j * from.latent.rank + i]
      }
    }
    host.latent = { uK, dK, uV, dV, rank: r }
  }
  if (host.sinkLogit) for (let h = 0; h < to.heads; h++) host.sinkLogit[h] = donor.sinkLogit[h % from.heads]
  return { W: host, ledger: { written, dropped } }
}

/** The donor: the circuit in MOSAIC's own geometry, at a width. */
export function donorOrgan(width = PRIMARY_WIDTH) {
  const spec = SURGERY_HOSTS[0]
  const host = hostAt(spec, width)
  const cfg = hostConfig(host, width)
  const register = registerFor(cfg)
  const W = circuitAttention(cfg, width, register, {
    qBlock: register.token,
    kBlock: register.shifted,
    vBlock: register.token,
    outBlock: register.answer,
    gain: 32,
    laneOffset: 0,
  })
  return { W, cfg: windowConfig({ ...cfg, dModel: width }), register, spec, host }
}

/**
 * A fingerprint of everything a prefix run reads: the residual geometry, the
 * embed, and the blocks up to the cut.
 *
 * The key is deliberately the *minimum* set — not the whole model and not the
 * config — because the cells of a host differ in exactly the parts the key leaves
 * out (their window organ, their rotation), and it is those parts the group exists
 * to vary. A key that included them would miss every reuse; a key that omitted
 * anything the prefix actually reads would reuse the wrong prefix. So it includes
 * precisely `dModel`, the register offsets, the embed and the cut blocks.
 */
/**
 * True when every block up to the cut is a convolution, which reads no config at
 * all (`convForward` takes `cfg` and never looks at it). That is what lets the
 * ceiling cell — the same host with its rotation switched off — resume from the
 * same prefix as the rotated one: the rotation is a config field, and a conv does
 * not read config. For any other organ the config goes into the key, because a
 * window block does read it.
 */
function prefixIsCfgFree(model, blocks) {
  for (let b = 0; b < blocks; b++) if (model.blocks[b].organ !== 'conv') return false
  return true
}

/** The fingerprint of a whole cell: every block and the whole config. */
export function cellFingerprint(model) {
  return prefixFingerprint(model, model.blocks.length, true)
}

export function prefixFingerprint(model, blocks = 1, includeCfg = false) {
  let h = 0x811c9dc5
  const bytes = (view) => {
    const u8 = new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
    for (let i = 0; i < u8.length; i++) {
      h = (h ^ u8[i]) >>> 0
      h = Math.imul(h, 0x01000193) >>> 0
    }
  }
  const scalar = (x) => bytes(new Float64Array([x]))
  const walk = (value) => {
    if (value === null || value === undefined) return
    if (typeof value === 'number') return scalar(value)
    if (typeof value === 'string') {
      for (let i = 0; i < value.length; i++) {
        h = (h ^ value.charCodeAt(i)) >>> 0
        h = Math.imul(h, 0x01000193) >>> 0
      }
      return
    }
    if (ArrayBuffer.isView(value)) return bytes(value)
    if (Array.isArray(value)) {
      for (const item of value) walk(item)
      return
    }
    if (typeof value === 'object') {
      for (const key of Object.keys(value).sort()) {
        walk(key)
        walk(value[key])
      }
    }
  }
  scalar(model.cfg.dModel)
  if (includeCfg) walk(model.cfg)
  walk(model.register)
  walk(model.embed)
  for (let b = 0; b < blocks; b++) walk(model.blocks[b])
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * Score a group of cells that differ only after their first `prefixBlocks` blocks.
 *
 * This is the suite's one cost measurement that is about *arithmetic not done*.
 * The surgery's cells for a host all sit on the same shift block — same embed,
 * same conv weights, same residual geometry — and only the window organ and its
 * rotation differ. Running that prefix once and resuming each cell from a copy of
 * its residual stream is the same computation the cell would have done itself, so
 * the answers are bit-identical; it just does not happen five times. Each cell is
 * charged for the blocks it actually runs, the prefix is charged once, and the
 * difference is credited to the ledger as `avoided`.
 *
 * It is **off by default**. The published artifacts were measured without it, and
 * a spend the docs quote has to be the spend the code produces (correction 37):
 * leaving it on by default made every quoted cost unreproducible. `reuse: true`
 * turns the saving on at the call site; `reuse: false` runs every cell whole and
 * is what the equivalence test runs beside it, because the two paths must return
 * the same numbers.
 */
/**
 * Cells already scored in this process, by the exact weights and task that
 * produced them.
 *
 * Two studies visit the same cell more than once — the lane sweep at offset 0 is
 * the matrix's `replant@0` at 384, and the matrix visits its own control host's
 * three plantings that are the same weights — and a repeat is not a second
 * measurement of anything. It is keyed on the *whole* model, so a hit means the
 * same weights on the same tokens; the score is a pure function of those, so the
 * answer is the same bits, not a similar number.
 */
const resultCache = new Map()

/** Forget every cached score. Only the equivalence test needs this. */
export function clearResultCache() {
  resultCache.clear()
}

export function scoreGroup(cells, cases, labelPrefix, { reuse = false, prefixBlocks = 1, alphabet = 26 } = {}) {
  const length = cases[0].length
  const digest = taskSignature({ cases, alphabet }).digest
  const kept = cells.map((cell) => {
    const perToken = A.flopsPerToken(cell.model, length)
    const prefix = A.flopsOfBlocks(cell.model, length, 0, prefixBlocks)
    return {
      full: perToken.total * cases.length * length,
      after: (perToken.total - prefix) * cases.length * length,
      prefix: prefix * cases.length * length,
    }
  })

  const cacheKey = (model) => `${cellFingerprint(model)}:${digest}:${alphabet}`
  const prefixKey = (model) => prefixFingerprint(model, prefixBlocks, !prefixIsCfgFree(model, prefixBlocks))
  const prefixes = new Map()
  if (reuse) {
    for (let i = 0; i < cells.length; i++) {
      if (resultCache.has(cacheKey(cells[i].model))) continue
      const key = prefixKey(cells[i].model)
      if (!prefixes.has(key)) prefixes.set(key, { cells: [], model: cells[i].model, flops: kept[i].prefix })
      prefixes.get(key).cells.push(i)
    }
    for (const [key, group] of prefixes) {
      const truncated = { ...group.model, blocks: group.model.blocks.slice(0, prefixBlocks), readoutActive: false }
      const { value } = measure(`${labelPrefix}:prefix:${key}`, group.flops, () =>
        cases.map((tokens) => ({ startBlock: 0, residual: run(truncated, tokens).residual })),
      )
      group.residuals = value
    }
  }

  return cells.map((cell, i) => {
    const key = reuse ? prefixKey(cell.model) : null
    const group = key === null ? null : prefixes.get(key)
    const fullKey = cacheKey(cell.model)
    if (reuse && resultCache.has(fullKey)) {
      // The same weights on the same task, already measured: nothing is computed,
      // so nothing is charged, and the skip is credited like any other reuse.
      const hit = resultCache.get(fullKey)
      creditReuse(cell.label, kept[i].full)
      return { ...hit, seconds: 0 }
    }
    const flops = reuse ? kept[i].after : kept[i].full
    const { value, seconds } = measure(cell.label, flops, () =>
      evaluateInduction(cell.model, cases, alphabet, reuse ? { prefix: group.residuals } : {}),
    )
    if (reuse) creditReuse(cell.label, kept[i].full - flops)
    const row = { accuracy: value.overall.model, ruleOracle: value.overall.rule, chance: value.overall.chance, seconds }
    resultCache.set(fullKey, row)
    return row
  })
}

/**
 * The study: for every width and every host, the five plantings and the bill.
 *
 * Rows carry `width` and `host`, so the same row type is a cell of a matrix or a
 * row of a table; `surgeryMatrix()` pivots them for reading.
 */
export function surgeryStudy({
  widths = SURGERY_WIDTHS,
  sequences = CANONICAL_TASK.sequences,
  length = CANONICAL_TASK.length,
  alphabet = CANONICAL_TASK.alphabet,
  seed = CANONICAL_TASK.seed,
  hostOrder = null,
  hostSet = SURGERY_HOSTS,
  label = 'surgery',
  prefixReuse = false,
} = {}) {
  const cases = automatonSequences({ n: sequences, length, alphabet, seed })
  const task = taskSignature({ cases, alphabet, seed })
  // Host order is an argument so that order-independence can be *tested* rather
  // than assumed: the same cells in a different sequence must produce the same
  // numbers, because nothing in a cell reads anything another cell wrote.
  const specs = resolveHostOrder(hostOrder, hostSet)
  const rows = []
  for (const width of widths) {
    const donor = donorOrgan(width)
    for (const spec of specs) {
      const host = hostAt(spec, width)
      const lanes = registerLanes(spec)
      const canHost = canHostRegister(spec)
      const sameGeometry =
        host.heads === donor.cfg.heads &&
        host.headDim === donor.cfg.headDim &&
        host.kvHeads === donor.cfg.kvHeads &&
        rotaryLanes(spec) === 0

      const to = windowConfig({ ...hostConfig(host, width), dModel: width })
      const transplanted = transplantAttention(donor.W, donor.cfg, to, donor.register, 'copy')
      const ceilingModel = replant(spec, { width, laneOffset: 0, rotaryDim: 0 })
      // The host's four plantings, built before any of them is scored so that,
      // when `prefixReuse` is on, the shift block they share can be run once
      // (correction 37). Only the fourth differs by lane and rotation; the first
      // three share a prefix with it too.
      const cells = [
        { label: `surgery:copy:${width}:${spec.id}`, model: modelFor(hostConfig(host, width), transplanted.W) },
        { label: `surgery:replant0:${width}:${spec.id}`, model: replant(spec, { width, laneOffset: 0 }) },
        { label: `surgery:ceiling:${width}:${spec.id}`, model: ceilingModel },
        canHost
          ? { label: `surgery:replantR:${width}:${spec.id}`, model: replant(spec, { width, laneOffset: rotaryLanes(spec) }) }
          : { label: `surgery:replantBest:${width}:${spec.id}`, model: replant(spec, { width, laneOffset: bestLaneOffset(spec) }) },
      ]
      const [copy, atZero, ceiling, placeable] = scoreGroup(cells, cases, `surgery:${width}:${spec.id}`, {
        reuse: prefixReuse,
      })

      let atRotation = { accuracy: null, reason: null }
      let atBest
      if (canHost) {
        atRotation = placeable
        atBest = { ...atRotation, laneOffset: rotaryLanes(spec), reusesRotation: true }
      } else {
        atRotation = {
          accuracy: null,
          reason: `${lanes} lanes outside a rotation of ${rotaryLanes(spec)}; the register needs ${V}`,
        }
        atBest = { ...placeable, laneOffset: bestLaneOffset(spec), reusesRotation: false }
      }
      const breakdown = A.paramBreakdown(ceilingModel)
      const bill = A.flopsPerToken(ceilingModel, 512)

      const interfaces = []
      if (!sameGeometry) interfaces.push('geometry')
      if (rotaryLanes(spec) > 0) interfaces.push('rotation')
      const scheme = []
      if (host.window < 512) scheme.push('window')
      if (host.softcap > 0) scheme.push('softcap')
      if (host.sink) scheme.push('sink')

      rows.push({
        width,
        host: spec.id,
        family: spec.family,
        note: spec.note,
        heads: host.heads,
        kvHeads: host.kvHeads,
        headDim: host.headDim,
        qDim: host.qDim,
        tiling: host.tiling,
        partialTiling: host.partialTiling,
        rotaryDim: host.rotaryDim,
        rotaryLanes: rotaryLanes(spec),
        window: host.window,
        softcap: host.softcap,
        sink: host.sink,
        registerLanes: lanes,
        canHost,
        bestLaneOffset: bestLaneOffset(spec),
        params: breakdown.total,
        activeParams: breakdown.active,
        flopsPerToken: bill.total,
        cacheAt512: A.cacheBytes(ceilingModel, 512).total,
        accuracy: {
          copy: copy.accuracy,
          replantAtZero: atZero.accuracy,
          replantAtRotation: atRotation.accuracy,
          replantAtBest: atBest.accuracy,
          ceiling: ceiling.accuracy,
        },
        bestReusesRotation: atBest.reusesRotation,
        cannotHost: atRotation.reason,
        interfaces,
        scheme,
        chance: copy.chance,
        ruleOracle: copy.ruleOracle,
      })
    }
  }
  return {
    label,
    widths,
    registerWidth: V,
    sequences: cases.length,
    length,
    alphabet,
    task,
    hostOrder: specs.map((host) => host.id),
    donor: { headDim: SURGERY_HOSTS[0].headDim, group: SURGERY_HOSTS[0].group, rotaryDim: 0 },
    hosts: hostSet.map((spec) => ({
      ...spec,
      registerLanes: registerLanes(spec),
      canHost: canHostRegister(spec),
      bestLaneOffset: bestLaneOffset(spec),
    })),
    rows,
  }
}

/**
 * One digest over a whole matrix, at full precision.
 *
 * Cells are put in a canonical order first, so the digest cannot depend on the
 * order they were visited in; then every column the study reports is hashed. A
 * digest that matches means the matrix matches — not that its accuracies are
 * close. `src/bench/verify.mjs` prints this and `test/portability.test.mjs` pins
 * it, so the function the check runs is the function the test holds.
 */
export function matrixDigest(study) {
  const rows = study.rows
    .slice()
    .sort((a, b) => a.width - b.width || (a.host < b.host ? -1 : a.host > b.host ? 1 : 0))
  const line = (row) =>
    [
      row.width,
      row.host,
      row.accuracy.copy,
      row.accuracy.replantAtZero,
      row.accuracy.replantAtRotation,
      row.accuracy.replantAtBest,
      row.accuracy.ceiling,
      row.params,
      row.flopsPerToken,
      row.cacheAt512,
    ].join('|')
  const text = rows.map(line).join('\n')
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * Phase D's digest, pinned.
 *
 * A digest nobody compares against anything is a log line. The eight-host matrix
 * avoids that in a different way: it is re-run by the suite, so its figures are
 * checked through the newest artifact (`test/figures.test.mjs`). The ten-host sweep
 * is not on the suite's default path — 2.27 × 10¹⁰ FLOP and 160 measures — so the
 * number `HISTORY.md` quotes for it could drift with nothing to notice.
 *
 * This constant is the pin. The canonical pass (`portabilityStudy()` with no
 * arguments) must produce exactly these facts — the digest, the cell count, the
 * shape, the task and the bill — and `assertPinnedDigest` refuses the study when it
 * does not. Re-recording a pin is a deliberate act rather than a test edit: the
 * error names the command that prints the new number, and moving it has to be said
 * in HISTORY.
 */
export const PORTABILITY_PIN = Object.freeze({
  digest: '446d2ae3',
  cells: 40,
  hosts: 10,
  widths: 4,
  task: 'f830c40c',
  flops: 22697041920,
  measurements: 160,
})

/**
 * The two Phase D geometries, as measured at the width the pages quote.
 *
 * The pin above is the sweep's fingerprint; this is the part of it a live page
 * prints, and a page is not a measurement. The record lives here, next to the pin,
 * and `test/portability.test.mjs` holds every field to the canonical run: the page
 * can only go stale if the sweep moved, and then the test fails before
 * `families --check` would.
 */
export const PORTABILITY_MEASURED = Object.freeze({
  width: PRIMARY_WIDTH,
  adaptation: Object.freeze({ cells: 40, exactAtRotation: 16, exactAtBest: 40, closed: 24, rate: 1, ceilingsBelowOne: 0 }),
  cells: Object.freeze({
    mla: Object.freeze({
      accuracy: Object.freeze({
        copy: 0.41379310344827586,
        replantAtZero: 0.41379310344827586,
        replantAtRotation: 1,
        replantAtBest: 1,
        ceiling: 1,
      }),
      bestLaneOffset: 64,
      params: 899906,
      flopsPerToken: 2188800,
      cacheAt512: 789504,
    }),
    gemma2: Object.freeze({
      accuracy: Object.freeze({
        copy: 0.46551724137931033,
        replantAtZero: 0.4827586206896552,
        replantAtRotation: null,
        replantAtBest: 1,
        ceiling: 1,
      }),
      bestLaneOffset: 225,
      params: 1047554,
      flopsPerToken: 2614784,
      cacheAt512: 1051648,
    }),
  }),
})

/**
 * Assert that a study reproduces the pinned digest, or say exactly what moved.
 *
 * Every field is checked, not only the digest, because a digest can stay put while
 * a count moves: a study that silently visited nine hosts would still hash to the
 * number it hashed to if the missing cells never entered the text. The bill is not
 * checked here because it lives in the guard's ledger rather than in the study; the
 * callers that measure hold it to `PORTABILITY_PIN.flops` and
 * `PORTABILITY_PIN.measurements` beside this call.
 */
export function assertPinnedDigest(study, pin = PORTABILITY_PIN) {
  const actual = {
    digest: matrixDigest(study),
    cells: study.rows.length,
    hosts: study.hosts.length,
    widths: study.widths.length,
    task: study.task.digest,
  }
  const moved = Object.keys(actual).filter((key) => actual[key] !== pin[key])
  if (moved.length > 0) {
    const detail = moved.map((key) => `${key} ${actual[key]} against ${pin[key]}`).join(', ')
    throw new Error(
      `the ten-host sweep no longer reproduces its pinned digest (${detail}). If the move is intended, re-record PORTABILITY_PIN from \`node src/bench/verify.mjs --one --hosts=portability\` and say in HISTORY what changed.`,
    )
  }
  return actual
}

/**
 * Lane adaptation, as a rate rather than a footnote.
 *
 * `exactAtRotation` counts the cells where the rule's first branch applies (the
 * head leaves a lane at or above its rotation); `exactAtBest` counts the cells
 * that carry the register at *some* lane, which is every cell of every host so
 * far. The pair is what says "the rule is sufficient, and the second branch
 * covers the cases it excludes" in one number each, instead of a sentence a
 * reader has to reconstruct from the table.
 */
export function laneAdaptation(study) {
  const cells = study.rows.length
  const exactAtRotation = study.rows.filter((row) => row.accuracy.replantAtRotation === 1).length
  const exactAtBest = study.rows.filter((row) => row.accuracy.replantAtBest === 1).length
  const closed = study.rows.filter((row) => !row.canHost).length
  return {
    cells,
    exactAtRotation,
    exactAtBest,
    closed,
    /** The second branch is the rule, not a recovery statistic. */
    rate: cells === 0 ? 0 : exactAtBest / cells,
    ceilingsBelowOne: study.rows.filter((row) => row.accuracy.ceiling < 1).length,
  }
}

/**
 * Phase D: the same sweep over the ten geometries, four widths, one digest.
 *
 * A thin wrapper, deliberately: the cells are built by the same `surgeryStudy`
 * that produces the published matrix, so a host cannot mean one thing in the
 * eight-host table and another here. The eight published hosts' cells must come
 * out identical to their published values — the same weights on the same task —
 * and `test/portability.test.mjs` asserts that on the cheap instance.
 */
export function portabilityStudy(options = {}) {
  return surgeryStudy({ ...options, hostSet: PORTABILITY_HOSTS, label: 'portability' })
}

/**
 * The lane sweep: where in a head does a register stop being position-free?
 *
 * The rule `rotaryDim + 31 ≤ headDim` is a guarantee, and the width sweep showed
 * hosts that break it recovering to 100% anyway — which means the rule is
 * sufficient and not necessary, and the reason has to be measured rather than
 * explained. RoPE rotates lane `i` at `base^(-2i/headDim)` radians per token, so
 * the rotation is not uniform across a head: it decays geometrically, and at the
 * top of a 128-lane head it is about a thousandth of a radian per token. Over a
 * 32-token task that is 0.03 radians, which a cosine cannot resolve.
 *
 * This walks the register up a head one lane offset at a time and reports the
 * accuracy beside the two numbers that should predict it: the per-token rotation
 * at that offset, and its accumulation across the task.
 */
export function laneSweepStudy({
  width = PRIMARY_WIDTH,
  hosts = SURGERY_HOSTS,
  sequences = CANONICAL_TASK.sequences,
  length = CANONICAL_TASK.length,
  alphabet = CANONICAL_TASK.alphabet,
  seed = CANONICAL_TASK.seed,
  prefixReuse = false,
} = {}) {
  const cases = automatonSequences({ n: sequences, length, alphabet, seed })
  const task = taskSignature({ cases, alphabet, seed })
  const rows = []
  for (const spec of hosts) {
    const host = hostAt(spec, width)
    const last = Math.max(0, spec.headDim - V)
    const offsets = [...new Set([0, 8, 16, 24, rotaryLanes(spec), last].filter((o) => o <= last))].sort((a, b) => a - b)
    // One host's lanes differ only in where the register sits, so they share the
    // shift block and are scored as one group.
    const scored = scoreGroup(
      offsets.map((laneOffset) => ({ label: `surgery:lane:${width}:${spec.id}:${laneOffset}`, model: replant(spec, { width, laneOffset }) })),
      cases,
      `surgery:lanes:${width}:${spec.id}`,
      { reuse: prefixReuse },
    )
    for (let i = 0; i < offsets.length; i++) {
      const laneOffset = offsets[i]
      const result = scored[i]
      const theta = Math.pow(10000, (-2 * laneOffset) / spec.headDim)
      rows.push({
        width,
        host: spec.id,
        family: spec.family,
        headDim: spec.headDim,
        rotaryDim: spec.rotaryDim,
        laneOffset,
        lastLane: last,
        thetaPerToken: theta,
        thetaAcrossTask: theta * (length - 1),
        exactPredicted: laneOffset >= rotaryLanes(spec),
        accuracy: result.accuracy,
      })
    }
  }
  return { width, length, sequences: cases.length, alphabet, task, registerWidth: V, rows }
}
