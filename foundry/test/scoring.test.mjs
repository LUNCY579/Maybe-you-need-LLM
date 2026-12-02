/**
 * Does rank-1 tie handling flatter a published number?
 *
 * `scorePositions` ranks every token that shares the top logit as rank 1, so a
 * position whose answer is *tied* with another token counts as correct there — and
 * so does the other token. That is how the frontier's ambiguous-key row first read
 * 100% right and 100% "chose the earlier write" at once (correction 39).
 *
 * The published task rows score single positions with `scorePositions`
 * (`evaluateRetrieval`, `evaluateTrap`) or find the top token themselves
 * (`evaluateCollision`, `evaluateInduction`). This file asks the question the tie
 * bug raises: are any of those positions actually ties? It recomputes the top of
 * every position the published studies score and fails if two tokens share the
 * maximum — because on such a position the accuracy column would be counting a
 * tie as a win, and the fix would have to be a change to `scorePositions` and a
 * re-run of the artifacts, not a footnote.
 *
 * It also pins the negative plainly: with no ties, rank-1 scoring is exact at
 * every published position, so correction 39 is a frontier-only defect and no
 * published collision, retrieval or trap number is affected.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { run, V, scorePositions } from '../src/model.mjs'
import { buildInductionModel } from '../src/synth.mjs'
import { retrievalSequences, trapSequences, collisionSequences, ambiguousSequences } from '../src/bench/tasks.mjs'

/** How many tokens share the highest logit at `position`, and which ones. */
function topOf(logits, position) {
  const off = position * V
  let max = -Infinity
  for (let v = 0; v < V; v++) if (logits[off + v] > max) max = logits[off + v]
  const ids = []
  for (let v = 0; v < V; v++) if (logits[off + v] === max) ids.push(v)
  return ids
}

const delta = () => buildInductionModel({ presetName: 'nano', organs: ['conv', 'linear'], delta: true })
const additive = () => buildInductionModel({ presetName: 'nano', organs: ['conv', 'linear'], delta: false })
const windowModel = () => buildInductionModel({ presetName: 'nano', organs: ['conv', 'window'], overrides: { window: 8 } })
const fused = (mode) => buildInductionModel({ presetName: 'nano', organs: ['conv', 'hybrid'], mode })

test('no published retrieval position is a tie: rank-1 scoring is exact there', () => {
  const model = delta()
  let positions = 0
  for (const pairs of [3, 6]) {
    for (const { tokens, answer } of retrievalSequences({ n: 6, pairs, seed: 2 })) {
      const { logits } = run(model, tokens)
      const ids = topOf(logits, tokens.length - 1)
      positions++
      assert.equal(ids.length, 1, `retrieval @ ${pairs} pairs: ${ids.length} tokens share the top logit`)
      assert.equal(ids[0], answer, `retrieval @ ${pairs} pairs: the unique top is not the answer`)
    }
  }
  assert.ok(positions > 0)
})

test('no published trap position is a tie, additive or delta', () => {
  for (const [label, build] of [['additive', additive], ['delta', delta]]) {
    const model = build()
    for (const repeats of [1, 2, 4, 8]) {
      for (const { tokens } of trapSequences({ n: 2, repeats, filler: 40, seed: 7 })) {
        const { logits } = run(model, tokens)
        const ids = topOf(logits, tokens.length - 1)
        assert.equal(ids.length, 1, `${label} trap at ${repeats} repeats: ${ids.length} tokens share the top logit`)
      }
    }
  }
})

test('no published collision position is a tie, under either combination rule', () => {
  // `evaluateCollision` finds the top token itself, so a tie there would already
  // have been broken by index rather than counted twice — but the row is a
  // published number, and the check is cheap.
  for (const mode of ['sum', 'policy']) {
    const model = fused(mode)
    for (const layout of ['in-window', 'out-of-window']) {
      for (const { tokens } of collisionSequences({ n: 2, copies: 6, layout, seed: 13 })) {
        const { logits } = run(model, tokens)
        const ids = topOf(logits, tokens.length - 1)
        assert.equal(ids.length, 1, `${mode} collision, ${layout}: ${ids.length} tokens share the top logit`)
      }
    }
  }
})

test('the window organ does tie on the ambiguous task, which is why that row has its own measure', () => {
  // The positive control: the same probe finds a tie exactly where the frontier
  // predicts one, so the clean results above are a fact about the published tasks
  // and not a blind spot in the check.
  const model = windowModel()
  const cases = ambiguousSequences({ n: 4, seed: 31 })
  for (const { tokens, answer, earlier } of cases) {
    const { logits } = run(model, tokens)
    const ids = topOf(logits, tokens.length - 1)
    assert.deepEqual(ids.slice().sort((a, b) => a - b), [earlier, answer].sort((a, b) => a - b))
  }

  // And since correction 40 the shared top is a miss on both candidates, not a win
  // on each: scorePositions is checked here against a tie it can actually see.
  const { logits } = run(model, cases[0].tokens)
  const last = cases[0].tokens.length - 1
  for (const target of [cases[0].answer, cases[0].earlier]) {
    const score = scorePositions(logits, [last], [target])
    assert.equal(score.accuracy, 0, 'a tie counts as correct')
    assert.equal(score.mrr, 0.5, 'a tie should rank below a strict top')
  }
})
