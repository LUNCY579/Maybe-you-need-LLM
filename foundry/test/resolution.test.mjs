/**
 * Phase A: the resolution page is computed, and draw 1 is the published grid.
 *
 * `docs/RESOLUTION.md` states what the matched grid can distinguish, per study.
 * That claim is only worth the evidence behind it, so this file holds two things:
 *
 * 1. the page is the rendered study, byte for byte, so a hand-typed number cannot
 *    survive a test run — the `sizes --check` discipline; and
 * 2. draw 1 reproduces `run19`'s rows exactly, because it uses each study's
 *    published seed. Without this, the resolution could be measured on a grid the
 *    published rows were never run on, and the page would bound something else.
 *
 * The study is run once for the whole file: it is 8 draws of four studies, and
 * every assertion below reads the same object.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  resolutionStudy,
  renderResolution,
  retrievalBound,
  RESOLUTION_DRAWS,
  RESOLUTION_PRESET,
} from '../src/bench/resolution.mjs'
import { inductionStudy, retrievalStudy, depthStudy, arbitrationStudy, MATCHED_GRID } from '../src/bench/suite.mjs'
import { BUDGET } from '../src/guard.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

const study = resolutionStudy()
const artifact = JSON.parse(readFileSync(path.join(root, 'results/2026-11-28-run19.json'), 'utf8'))

test('the resolution is measured per study, and every row is a real spread', () => {
  assert.equal(study.preset, RESOLUTION_PRESET)
  assert.equal(study.draws, RESOLUTION_DRAWS)
  assert.equal(study.studies.length, 4, 'the page must cover the four accuracy studies')
  for (const s of study.studies) {
    assert.equal(s.seeds.length, study.draws, `${s.id}: a seed per draw`)
    assert.ok(s.rows.length > 0, `${s.id}: no rows`)
    for (const row of s.rows) {
      assert.equal(row.values.length, study.draws, `${s.id}/${row.key}: not one value per draw`)
      assert.equal(row.min, Math.min(...row.values), `${s.id}/${row.key}: min is not the minimum`)
      assert.equal(row.max, Math.max(...row.values), `${s.id}/${row.key}: max is not the maximum`)
      assert.equal(row.range, row.max - row.min, `${s.id}/${row.key}: range is not max − min`)
    }
    const widest = Math.max(...s.rows.map((row) => row.range))
    assert.equal(s.resolution, widest, `${s.id}: the study's resolution is not its widest row`)
    assert.ok(s.rows.some((row) => row.key === s.widestRow), `${s.id}: the widest row is not one of its own rows`)
  }
  // The headline is the worst study, not a row in another one.
  const binding = Math.max(...study.studies.map((s) => s.resolution))
  assert.equal(study.resolution, binding)
  assert.equal(study.bindingStudy, study.studies.find((s) => s.resolution === binding).id)
  assert.deepEqual(study.exact, study.studies.filter((s) => s.resolution === 0).map((s) => s.id))
})

test('draw 1 is the published grid: every study reproduces run19 to the digit', () => {
  const induction = inductionStudy(RESOLUTION_PRESET, { ...MATCHED_GRID.induction, seed: 1 })
  assert.deepEqual(
    induction.rows.map((row) => row.accuracy),
    artifact.induction.rows.map((row) => row.accuracy),
  )

  const retrieval = retrievalStudy(RESOLUTION_PRESET, { ...MATCHED_GRID.retrieval, seed: 2 })
  assert.deepEqual(
    retrieval.rows.map((row) => row.byPairs.map((p) => p.accuracy)),
    artifact.retrieval.rows.map((row) => row.byPairs.map((p) => p.accuracy)),
  )

  const depth = depthStudy(RESOLUTION_PRESET, { ...MATCHED_GRID.depth, seed: 3 })
  assert.deepEqual(
    depth.rows.map((row) => row.exactRate),
    artifact.depth.rows.map((row) => row.exactRate),
  )

  const arbitration = arbitrationStudy(RESOLUTION_PRESET, { ...MATCHED_GRID.arbitration, seed: 13 })
  assert.deepEqual(
    arbitration.rows.map((row) => row.accuracy),
    artifact.arbitration.rows.map((row) => row.accuracy),
  )
  assert.deepEqual(
    arbitration.sweep.map((row) => [row.sum, row.policy]),
    artifact.arbitration.sweep.map((row) => [row.sum, row.policy]),
  )
})

test('docs/RESOLUTION.md is generated from the study, not typed', () => {
  const page = readFileSync(path.join(root, 'docs/RESOLUTION.md'), 'utf8')
  assert.equal(page, renderResolution(study), 'docs/RESOLUTION.md is stale: run `node src/resolution.mjs --write`')
  assert.ok(!page.includes('undefined'), 'docs/RESOLUTION.md has an undefined in it')
  // The number on the page is the object's number, not a coincidence of format.
  assert.ok(page.includes(`**${(study.resolution * 100).toFixed(1)} points**`), 'the headline is not the measured resolution')
  assert.ok(page.includes(study.bindingRow), 'the page does not name the row that sets the resolution')
  assert.ok(page.includes(`**${study.draws} task draws**`), 'the page does not state how many draws it used')
})

test('every live document that quotes the 6-case figure carries the generated bound', () => {
  const bound = retrievalBound(study)
  // A document that puts the 6-case number in front of a reader has to put the
  // bound beside it, and the bound is the study's sentence rather than a copy of
  // it: if the draws move, this test demands the new sentence everywhere.
  const docs = ['README.md', 'docs/BENCHMARKS.md', 'docs/DISCOVERIES.md', 'docs/SIZES.md', 'docs/RESOLUTION.md']
  let checked = 0
  for (const rel of docs) {
    const text = readFileSync(path.join(root, rel), 'utf8')
    if (!/33\.3%/.test(text) || !/6 pairs/.test(text)) continue
    checked++
    assert.ok(text.includes(bound), `${rel} quotes the 6-case retrieval figure without the generated bound`)
  }
  assert.ok(checked >= 2, 'the scan found no document quoting the 6-case figure, so it is not testing anything')
})

test('the resolution study stays inside the budget it declares', () => {
  assert.deepEqual(study.budget.refusals, [], 'the resolution study hit the guard')
  assert.ok(study.budget.flops < BUDGET.maxFlopsPerRun, 'the resolution study spent past the per-run ceiling')
  assert.ok(study.budget.measurements > 0)
})
