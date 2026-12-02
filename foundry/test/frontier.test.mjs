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
import { chainSequences, ambiguousSequences, evaluateChain } from '../src/bench/tasks.mjs'
import { buildChainModel } from '../src/synth.mjs'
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
  const cases = chainSequences({ n: 6 })
  assert.equal(cases.length, 6)
  for (const c of cases) {
    // `hops` edges, `hops` reads: the answer is the value of the last edge, not a
    // third value written after it (correction 41).
    assert.equal(c.chain.length, 3, 'a two-hop chain has three keys')
    assert.equal(c.answer, c.chain[2])
    assert.equal(c.firstHop, c.chain[1])
    for (let h = 0; h + 1 < c.chain.length; h++) {
      const write = followerOf(c.tokens, c.chain[h])
      assert.ok(write, `the chain writes no edge from ${c.chain[h]}`)
      assert.equal(write.next, c.chain[h + 1], 'an edge does not follow its own key')
    }
    // And the query is the head, at the position the evaluator scores.
    assert.equal(c.tokens[c.tokens.length - 1], c.chain[0], 'the query is not the chain head')
    assert.notEqual(c.firstHop, c.answer, 'a one-hop answer would be the answer, so the task measures nothing')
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
  assert.throws(() => buildChainModel({ presetName: 'nano', hops: 2 }), /too narrow/, 'nano has no second answer register, and the builder should say so')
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
  // Six rows: the chain with one read and with two, the two memory rows, one length
  // and one alphabet. The chain pair earns both rows because the two differ; more
  // would restate a claim rather than test another one.
  assert.equal(study.rows.length, 6, 'the frontier gained or lost a row without a reason')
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
