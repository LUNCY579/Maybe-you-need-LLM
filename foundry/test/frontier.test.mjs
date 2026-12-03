/**
 * Phase B: the frontier's oracles hold, and its verdicts are computed.
 *
 * A frontier is only worth its predictions if two things are true: the tasks
 * really do have the answers the rows score against (an oracle that is wrong makes
 * a failure meaningless), and the verdicts are derived from the measurements rather
 * than written beside them. This file checks both, plus the page-equals-study rule
 * the other generated pages follow.
 *
 * The oracle checks read the sequences themselves: for the chain, the answer is the
 * token that followed the last write of the chain's final key; for the ambiguous
 * task, the answer is what followed the *last* write of the key and the earlier
 * value is what followed the first.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { frontierStudy, renderFrontier, casesFor, FRONTIER_TARGET_POINTS } from '../src/bench/frontier.mjs'
import {
  LETTERS,
  automatonSequences,
  chainSequences,
  ambiguousSequences,
  collisionSequences,
  evaluateChain,
  evaluateCollision,
  evaluateInduction,
} from '../src/bench/tasks.mjs'
import { buildChainModel, buildInductionModel } from '../src/synth.mjs'
import { flopsPerToken, cacheBytes } from '../src/accounting.mjs'
import { newCaches, run } from '../src/model.mjs'
import { BUDGET } from '../src/guard.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

const study = frontierStudy()

/** The token that follows the last occurrence of `key`, which is the rule a write installs. */
function followerOf(tokens, key) {
  for (let i = tokens.length - 2; i >= 0; i--) if (tokens[i] === key) return { at: i, next: tokens[i + 1] }
  return null
}

test('the chain oracle is what the sequence writes: every edge follows its key, and the query is the head', () => {
  for (const hops of [2, 3, 8]) {
    const cases = chainSequences({ n: 6, hops })
    assert.equal(cases.length, 6)
    for (const c of cases) {
      // `hops` edges, `hops` reads: the answer is the value of the last edge, not a
      // further value written after it (correction 41).
      assert.equal(c.chain.length, hops + 1, `a ${hops}-hop chain has ${hops + 1} keys`)
      assert.equal(c.answer, c.chain[hops])
      assert.equal(c.firstHop, c.chain[1])
      for (let h = 0; h + 1 < c.chain.length; h++) {
        const write = followerOf(c.tokens, c.chain[h])
        assert.ok(write, `the ${hops}-hop chain writes no edge from ${c.chain[h]}`)
        assert.equal(write.next, c.chain[h + 1], 'an edge does not follow its own key')
      }
      // And the query is the head, at the position the evaluator scores.
      assert.equal(c.tokens[c.tokens.length - 1], c.chain[0], 'the query is not the chain head')
      assert.notEqual(c.firstHop, c.answer, 'a one-hop answer would be the answer, so the task measures nothing')
    }
  }
})

test('the second read moves the chain row off zero, and the first hop stops being the answer', () => {
  const cases = chainSequences({ n: 10 })
  const single = buildChainModel({ presetName: 'micro', hops: 1 })
  const linked = buildChainModel({ presetName: 'micro', hops: 2 })
  const one = evaluateChain(single, cases)
  const two = evaluateChain(linked, cases)
  // The control: one read answers the hop it can see, and cannot reach the end.
  assert.equal(one.firstHopAccuracy, 1, 'the one-read control does not answer the first hop')
  assert.equal(one.accuracy, 0, 'the one-read control reached the chain end, so the task does not need a second read')
  // The organ: the same task, one block later, answered at the end.
  assert.equal(two.accuracy, 1, 'the second read did not answer the chain end')
  assert.equal(two.firstHopAccuracy, 0, 'the linked model still answers the first hop')
  // The pair differs by one block and by where the readout points, which is what
  // makes this a measurement of the read and not of two different circuits.
  assert.equal(linked.blocks.length, single.blocks.length + 1)
  assert.throws(() => buildChainModel({ presetName: 'nano', hops: 2 }), /link registers/, 'nano has no answer register, and the builder should say so')
})

test('the link composes twice: each read buys exactly one hop on a three-hop chain', () => {
  const cases = chainSequences({ n: 10, hops: 3 })
  const one = buildChainModel({ presetName: 'micro', hops: 1 })
  const two = buildChainModel({ presetName: 'micro', hops: 2 })
  const three = buildChainModel({ presetName: 'micro', hops: 3 })
  const r1 = evaluateChain(one, cases)
  const r2 = evaluateChain(two, cases)
  const r3 = evaluateChain(three, cases)
  // Each model is exact on the hop it can reach, and exactly one hop short above it.
  assert.equal(r1.firstHopAccuracy, 1, 'the one-read model does not answer the first hop')
  assert.equal(r1.accuracy, 0, 'one read reached a two-hop answer')
  assert.equal(r2.accuracy, 0, 'two reads reached the three-hop answer, so a link buys more than one hop')
  assert.equal(r2.firstHopAccuracy, 0, 'two reads still answer the first hop')
  assert.equal(r3.accuracy, 1, 'three reads did not answer the chain end')
  assert.equal(r3.firstHopAccuracy, 0, 'three reads still answer the first hop')
  // Two compositions are two blocks and two registers, and the map holds exactly two.
  assert.equal(three.blocks.length, one.blocks.length + 2)
  assert.throws(() => buildChainModel({ presetName: 'micro', hops: 4 }), /link registers/)
})

test('the chain compounds to the deepest map milli holds, and one read shorter is one hop short', () => {
  const eight = chainSequences({ n: 6, hops: 8 })
  const eightReads = buildChainModel({ presetName: 'milli', hops: 8 })
  const deep = evaluateChain(eightReads, eight)
  assert.equal(deep.accuracy, 1, 'the deepest chain milli can build is not exact')
  assert.equal(deep.firstHopAccuracy, 0, 'eight reads still answer the first hop')
  // The control: the same chain, one read fewer, lands one hop short, and that model
  // is exact on a chain of its own length.
  const sevenReads = buildChainModel({ presetName: 'milli', hops: 7 })
  assert.equal(evaluateChain(sevenReads, eight).accuracy, 0, 'seven reads reached the eight-hop answer, so the row is not measuring depth')
  assert.equal(evaluateChain(sevenReads, chainSequences({ n: 6, hops: 7 })).accuracy, 1)
  assert.throws(() => buildChainModel({ presetName: 'milli', hops: 9 }), /link registers/)
})

test('the latent cache is exact at the rank the register needs, and a prefix of that rank is not', () => {
  const alphabet = 26
  const cases = automatonSequences({ n: 6, length: 32, alphabet, seed: 1 })
  // The lanes the circuit writes: the letters' own tokens, which start at 1 because
  // token 0 is `<pad>`. The code keeps those lanes and nothing else.
  const lanes = LETTERS.slice(0, alphabet)
  const build = (latentRank = 0, latentLanes = null) =>
    buildInductionModel({ organs: ['conv', 'window'], overrides: { window: 32 }, latentRank, latentLanes })
  const plain = build()
  const coded = build(lanes.length, lanes)
  const prefix = build(lanes.length)
  const prefixOneMore = build(lanes.length + 1)
  // The oracle: the automaton writes the same successor after every occurrence of a
  // letter, so the rule the sequence installs answers every scored position.
  const uncompressed = evaluateInduction(plain, cases, alphabet)
  assert.equal(uncompressed.overall.rule, 1, 'the oracle rule does not answer the automaton')
  assert.equal(uncompressed.overall.model, 1, 'the uncompressed window is not exact, so the row measures the window')
  // The organ: the same circuit through a rank-26 code built on those lanes.
  assert.equal(evaluateInduction(coded, cases, alphabet).overall.model, 1, 'the register-basis code changed an answer')
  // The control: the same rank as a prefix drops the last letter, and one lane more
  // than the letters is enough — so the boundary is a lane, not a count.
  assert.ok(
    evaluateInduction(prefix, cases, alphabet).overall.model < 1,
    'the first-26-lanes code answered every position, so the basis is doing nothing',
  )
  assert.equal(
    evaluateInduction(prefixOneMore, cases, alphabet).overall.model,
    1,
    '27 lanes are not enough for a prefix code, so "one lane more" is not the boundary it is said to be',
  )
  // "Exact" is the logits, not just the argmax.
  let codedDiff = 0
  let prefixDiff = 0
  for (const tokens of cases) {
    const a = run(plain, tokens).logits
    const b = run(coded, tokens).logits
    const c = run(prefix, tokens).logits
    for (let i = 0; i < a.length; i++) {
      codedDiff = Math.max(codedDiff, Math.abs(a[i] - b[i]))
      prefixDiff = Math.max(prefixDiff, Math.abs(a[i] - c[i]))
    }
  }
  assert.ok(codedDiff < 1e-12, `the register-basis code differs by ${codedDiff}`)
  assert.ok(prefixDiff > 1e-9, 'the prefix code at the same rank changed nothing')
})

test('a fresher-evidence rule names what the share rule names, because the last write is also the purest', () => {
  const cases = collisionSequences({ n: 6, copies: 20, seed: 13 })
  // The oracle: the key is written many times with one follower and once, last, with
  // another — so the plurality and the last write are different tokens, and only the
  // second is the answer.
  for (const c of cases) {
    const key = c.tokens[0]
    const writes = []
    for (let i = 0; i + 1 < c.tokens.length; i++) if (c.tokens[i] === key) writes.push(c.tokens[i + 1])
    assert.equal(writes[writes.length - 1], c.answer, 'the answer is not the last write')
    assert.notEqual(c.answer, c.frequent, 'the stale plurality is the answer, so nothing is being arbitrated')
    assert.equal(writes.filter((w) => w === c.frequent).length, writes.length - 1, 'the stale value is not the plurality')
    assert.equal(c.tokens[c.tokens.length - 1], key, 'the query is not the key')
  }
  const build = (mode) => buildInductionModel({ organs: ['conv', 'hybrid'], mode, overrides: { window: 32 } })
  const share = evaluateCollision(build('policy'), cases)
  const age = evaluateCollision(build('age'), cases)
  // The window is confidently wrong: its own nominee is the stale plurality, and it
  // is the only organ that is wrong.
  assert.equal(share.disagreement, 1, 'the organs nominate the same token, so no rule is being exercised')
  assert.equal(share.windowAccuracy, 0, 'the window is right, so the case does not make it wrong')
  // The share rule is not degenerate: the window keeps a real vote and loses on it.
  assert.ok(
    share.meanWindowWeight > 0.1 && share.meanWindowWeight < 0.5,
    `the window's share weight is ${share.meanWindowWeight}, so the contest is not being decided`,
  )
  // The organ: both rules answer the last write, and they answer the same token.
  assert.equal(share.accuracy, 1, 'the peak-share policy lost a case')
  assert.equal(age.accuracy, 1, 'the age rule lost a case')
  assert.deepEqual(age.answers, share.answers, 'the two rules named different tokens')
  // The second signal is a different number, not the same one — and not even always
  // a smaller one: at 20 copies the stale write is two tokens old, so freshness
  // leaves the window slightly *more* weight than share does (36% against 32%) and
  // the memory still wins; over the longer gaps it leaves it almost none. That is
  // the whole of what the second signal does here: a different number, the same
  // nominee.
  assert.notEqual(
    Math.round(age.meanWindowWeight * 1000),
    Math.round(share.meanWindowWeight * 1000),
    'the two rules computed the same weight, so the second signal is not being read',
  )
  assert.ok(age.meanWindowWeight < 0.5, `the age rule gave the window the majority: ${age.meanWindowWeight}`)
  assert.ok(!Number.isNaN(age.meanWindowWeight), 'a silent nominee made the age weight NaN')
})

test('the state update is flat in context, and the memory is the expensive organ at a 32-token span', () => {
  const lengths = [1024, 8192, 32768]
  const memory = buildInductionModel({ organs: ['conv', 'linear'] })
  const window = buildInductionModel({ organs: ['conv', 'window'], overrides: { window: 32 } })
  const cost = (model, organ, length) => ({
    flops: flopsPerToken(model, length).rows.find((r) => r.organ === organ).flops,
    bytes: cacheBytes(model, length).rows.find((r) => r.organ === organ).bytes,
  })
  const m = lengths.map((length) => cost(memory, 'linear', length))
  const w = lengths.map((length) => cost(window, 'window', length))
  // Flat is the claim: the same per-token arithmetic and the same cache at 32k as
  // at 1k, for both organs. A context term in either figure breaks this.
  for (const [i, length] of lengths.entries()) {
    assert.deepEqual(m[i], m[0], `the memory's per-token cost moved at ${length}`)
    assert.deepEqual(w[i], w[0], `the window's per-token cost moved at ${length}`)
  }
  // The ratios the row states: twice the arithmetic, and 9/2 the cache.
  assert.equal(m[0].flops, 2 * w[0].flops, 'the memory is not twice the window per token')
  assert.equal(m[0].bytes * 2, w[0].bytes * 9, 'the memory state is not 4.5 times the window cache')
  // Compared at equal accuracy, which needs the key to be inside the span at every
  // scored position: it is, so the window's exactness at 32k is not a concession.
  const [tokens] = automatonSequences({ n: 1, length: 32768, alphabet: 3, seed: 1 })
  const lastSeen = new Map()
  const missed = []
  for (let t = 0; t < tokens.length; t++) {
    const key = tokens[t]
    if (lastSeen.has(key) && t - lastSeen.get(key) > 32) missed.push(t)
    lastSeen.set(key, t)
  }
  assert.deepEqual(missed, [], 'a key fell out of the 32-token span, so the two organs are not at equal accuracy')
  // And the memory is exact over the whole 32k sequence, which is the row's number.
  const full = evaluateInduction(memory, [tokens], 3)
  assert.equal(full.overall.model, 1, 'the state update lost an answer at 32k')
  // The row runs that sequence in cache-carrying chunks, because one 32k forward is
  // over the guard's per-forward ceiling. Chunked and whole must be the same logits,
  // or the row would be measuring a different pass than it reports.
  const short = automatonSequences({ n: 1, length: 2048, alphabet: 3, seed: 1 })[0]
  const whole = run(memory, short).logits
  const caches = newCaches(memory)
  let split = 0
  for (let from = 0; from < short.length; from += 1024) {
    const piece = run(memory, short.slice(from, from + 1024), caches).logits
    for (let i = 0; i < piece.length; i++) split = Math.max(split, Math.abs(piece[i] - whole[from * 31 + i]))
  }
  assert.ok(split < 1e-12, `a chunked pass differs from the whole by ${split}`)
})

test('the ambiguous oracle is the last write, and the earlier value is the first', () => {
  const cases = ambiguousSequences({ n: 6 })
  assert.equal(cases.length, 6)
  for (const c of cases) {
    const key = c.tokens[0]
    const writes = []
    for (let i = 0; i < c.tokens.length - 1; i++) if (c.tokens[i] === key) writes.push(c.tokens[i + 1])
    assert.equal(writes.length, 2, 'the key must be written exactly twice')
    assert.equal(writes[0], c.earlier)
    assert.equal(writes[1], c.answer, 'the answer is not the last write')
    assert.equal(c.tokens[c.tokens.length - 1], key, 'the query is not the key')
  }
})

test('every verdict is computed from its own measurement and the grid step', () => {
  assert.equal(study.cases, casesFor(FRONTIER_TARGET_POINTS))
  assert.equal(study.resolution, 1 / study.cases)
  // Eleven rows: the chain at one, two and three reads, the depth ladder at milli,
  // the compressed cache, the two memory rows, the arbitration of two rules, the
  // state update's cost at length, one length and one alphabet. Each chain row
  // differs from the others — the second read moves the answer, the third shows a
  // link buys one hop, the fourth asks how far the map lets it go — the cache row
  // asks what a rank costs the answers, the arbitration row asks whether a second
  // signal separates the two rules, and the cost row asks what a token costs at 32k,
  // so none restates a claim.
  assert.equal(study.rows.length, 11, 'the frontier gained or lost a row without a reason')
  for (const row of study.rows) {
    const tolerance = 1 / study.cases
    const expected =
      row.expectation === 'holds'
        ? row.measured >= row.reference - tolerance
        : row.measured <= row.reference + tolerance
    assert.equal(row.verdict, expected ? 'confirmed' : 'refuted', `${row.id}: the verdict is not its own numbers`)
    assert.ok(row.measured >= 0 && row.measured <= 1, `${row.id}: a rate outside [0, 1]`)
  }
  assert.equal(study.confirmed, study.rows.filter((r) => r.verdict === 'confirmed').length)
  assert.equal(study.refuted, study.rows.filter((r) => r.verdict === 'refuted').length)
})

test('docs/FRONTIER.md is generated from the study, not typed', () => {
  const page = readFileSync(path.join(root, 'docs/FRONTIER.md'), 'utf8')
  assert.equal(page, renderFrontier(study), 'docs/FRONTIER.md is stale: run `node src/frontier.mjs --write`')
  assert.ok(!page.includes('undefined'), 'docs/FRONTIER.md has an undefined in it')
  assert.ok(page.includes(`**${study.cases} cases**`), 'the page does not state the case count it was sized to')
  assert.ok(page.includes(`${study.rows.length} rows`) || page.includes(`of ${study.rows.length} predictions`), 'the page does not count its rows')
  for (const row of study.rows) assert.ok(page.includes(`\`${row.id}\``), `${row.id} is missing from the page`)
})

test('the frontier study stays inside the budget it declares', () => {
  assert.deepEqual(study.budget.refusals, [], 'the frontier study hit the guard')
  assert.ok(study.budget.flops < BUDGET.maxFlopsPerRun)
  assert.ok(study.budget.measurements >= study.rows.length)
})
