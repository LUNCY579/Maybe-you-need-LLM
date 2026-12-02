/**
 * Reproducibility: a cell is a pure function of (host, width, planting, task,
 * seed), and a score without its task is not a measurement.
 *
 * This file exists because v0.4 got it wrong in the most ordinary way: two runs
 * of the same matrix were compared, the numbers differed, and the difference was
 * written down as nondeterminism. It was not. run07 scored 6 × 40-token
 * sequences and run08 scored 3 × 32-token ones. Phi at lane 0 is 0.68711656… on
 * the first and 0.58620689… on the second — reproducibly, to the last digit,
 * which is what these tests assert.
 *
 * So the tests are two kinds: the forward pass does not depend on what ran
 * before it, and a study states which task it measured so that a comparison
 * cannot be made by accident.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import {
  SURGERY_HOSTS,
  surgeryStudy,
  laneSweepStudy,
  replant,
  resolveHostOrder,
  taskSignature,
  fingerprint,
  assertSameTask,
  clearResultCache,
} from '../src/surgery.mjs'
import { automatonSequences, evaluateInduction } from '../src/bench/tasks.mjs'
import { assertPublishedSpend } from '../src/bench/published.mjs'
import { ledgerSnapshot } from '../src/guard.mjs'

const HOST_IDS = SURGERY_HOSTS.map((host) => host.id)
const SHUFFLED = ['gemma', 'mosaic', 'phi', 'internlm', 'qwen', 'stablelm', 'llama', 'gptoss']

const byHost = (study) => new Map(study.rows.map((row) => [`${row.width}:${row.host}`, row.accuracy]))

test('a cell is a pure function of its arguments: scored twice, it is identical', () => {
  const options = { widths: [384], sequences: 1, length: 12 }
  const first = surgeryStudy(options)
  const second = surgeryStudy(options)
  assertSameTask(first.task, second.task)
  assert.equal(first.rows.length, SURGERY_HOSTS.length)
  const a = byHost(first)
  const b = byHost(second)
  for (const [key, accuracy] of a) {
    assert.deepEqual(b.get(key), accuracy, `${key}: the same cell moved between two studies`)
  }
})

test('the host order does not move a cell, forward or shuffled', () => {
  const options = { widths: [384], sequences: 1, length: 12 }
  const natural = byHost(surgeryStudy(options))
  for (const order of [[...HOST_IDS].reverse(), SHUFFLED]) {
    const study = surgeryStudy({ ...options, hostOrder: order })
    assert.deepEqual(study.hostOrder, order)
    const cells = byHost(study)
    for (const [key, accuracy] of natural) {
      assert.deepEqual(cells.get(key), accuracy, `${key}: order ${order.join(',')} moved the score`)
    }
  }
})

test('the width order does not move a cell either', () => {
  const forward = byHost(surgeryStudy({ widths: [128, 512], sequences: 1, length: 12 }))
  const backward = byHost(surgeryStudy({ widths: [512, 128], sequences: 1, length: 12 }))
  assert.equal(forward.size, SURGERY_HOSTS.length * 2)
  for (const [key, accuracy] of forward) assert.deepEqual(backward.get(key), accuracy, key)
})

test('scoring leaves the task alone', () => {
  const cases = automatonSequences({ n: 2, length: 16, alphabet: 26, seed: 3 })
  const before = JSON.stringify(cases)
  evaluateInduction(replant(SURGERY_HOSTS.find((h) => h.id === 'phi'), { width: 384, laneOffset: 0 }), cases, 26)
  assert.equal(JSON.stringify(cases), before)
})

test('the task is part of a study’s identity, and the two runs that were misread drift are refused', () => {
  const short = surgeryStudy({ widths: [384], sequences: 1, length: 12 })
  const long = surgeryStudy({ widths: [384], sequences: 2, length: 12 })
  assert.equal(short.task.sequences, 1)
  assert.equal(long.task.sequences, 2)
  assert.throws(() => assertSameTask(short.task, long.task), /different tasks.*not comparable/s)
  // The exact pair v0.4 compared: 3 × 32 against 6 × 40.
  const a = taskSignature({ cases: automatonSequences({ n: 3, length: 32, alphabet: 26, seed: 1 }) })
  const b = taskSignature({ cases: automatonSequences({ n: 6, length: 40, alphabet: 26, seed: 1 }) })
  assert.throws(() => assertSameTask(a, b), /sequences 3 vs 6, length 32 vs 40/)
  assert.equal(assertSameTask(a, a), true)
})

test('the fingerprint separates tasks that differ by one token and is stable otherwise', () => {
  const cases = automatonSequences({ n: 2, length: 16, alphabet: 26, seed: 1 })
  assert.equal(fingerprint(cases), fingerprint(cases.map((tokens) => tokens.slice())))
  const moved = cases.map((tokens) => tokens.slice())
  moved[0][5] = (moved[0][5] + 1) % 26
  assert.notEqual(fingerprint(moved), fingerprint(cases))
  // A different seed is a different task even at the same size.
  const other = automatonSequences({ n: 2, length: 16, alphabet: 26, seed: 2 })
  assert.notEqual(fingerprint(other), fingerprint(cases))
})

test('the lane sweep carries the same identity, and its rows do not depend on order', () => {
  const options = { width: 384, sequences: 1, length: 12 }
  const a = laneSweepStudy(options)
  const b = laneSweepStudy({ ...options, hosts: [...SURGERY_HOSTS].reverse() })
  assertSameTask(a.task, b.task)
  const cells = (study) => new Map(study.rows.map((row) => [`${row.host}:${row.laneOffset}`, row.accuracy]))
  const left = cells(a)
  for (const [key, accuracy] of cells(b)) assert.deepEqual(left.get(key), accuracy, key)
})

test('every result file is in the ledger: no orphan artifacts', async () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../results')
  const files = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort()
  const ledger = await readFile(path.join(dir, 'ledger.md'), 'utf8')
  const orphans = files.filter((name) => !ledger.includes(name.replace('.json', '')))
  assert.deepEqual(orphans, [], `result files with no ledger row: ${orphans.join(', ')}`)
  assert.ok(files.length > 30, 'the results directory should still hold the run history')
})

test('the published spend is the spend the code produces, and reuse is opt-in', async () => {
  // The docs quote one bill per class. If the suite's defaults change what it
  // charges, every quoted cost becomes a claim about a program that no longer
  // exists (correction 37). `micro` and `milli` are pinned the same way in
  // `spend-micro.test.mjs` and `spend-milli.test.mjs`, which exist as separate
  // files because the guard's ceiling is per process and all three suites
  // together pass it.
  await assertPublishedSpend('nano')
})

test('prefix reuse changes the bill, not the cells: on and off agree to the digit', () => {
  const options = { widths: [384], sequences: 1, length: 12 }
  const beforeWhole = ledgerSnapshot()
  const whole = surgeryStudy(options)
  const wholeSpent = ledgerSnapshot().flops - beforeWhole.flops

  // `scoreGroup` records every score it makes, reused or not, so a study that ran
  // with reuse off leaves hits behind. Clearing is what makes this a comparison
  // of the two paths on equal terms rather than a reuse run fed by the first.
  clearResultCache()
  const beforeReuse = ledgerSnapshot()
  const reused = surgeryStudy({ ...options, prefixReuse: true })
  const after = ledgerSnapshot()
  const spent = after.flops - beforeReuse.flops
  const avoided = after.avoided.flops - beforeReuse.avoided.flops

  assertSameTask(whole.task, reused.task)
  const cells = (study) => new Map(study.rows.map((row) => [`${row.width}:${row.host}`, row.accuracy]))
  const a = cells(whole)
  const b = cells(reused)
  assert.equal(a.size, SURGERY_HOSTS.length)
  assert.equal(b.size, a.size)
  for (const [key, accuracy] of a) {
    assert.deepEqual(b.get(key), accuracy, `${key}: prefix reuse moved a cell`)
  }

  // The saving is real, and it is the prefix arithmetic the cells skipped — less
  // the one prefix each group still ran and was charged for, which is why the
  // credit (one prefix per cell) is larger than the saving (one per group).
  const saving = wholeSpent - spent
  const reuses = after.avoided.reuses - beforeReuse.avoided.reuses
  assert.equal(reuses, whole.rows.length * 4, 'every cell must take the reuse path')
  assert.ok(avoided > 0, 'reuse should credit the prefix it skipped')
  assert.ok(saving > 0, 'reuse must lower the bill')
  assert.ok(saving < avoided, 'the prefix each group ran once is still charged, so the credit exceeds the saving')
})

test('an order is a permutation, not a list', () => {
  assert.equal(resolveHostOrder().length, SURGERY_HOSTS.length)
  assert.throws(() => resolveHostOrder(['qwen', 'nope']), /unknown host nope/)
  assert.throws(() => resolveHostOrder(['qwen', 'qwen']), /appears twice/)
  assert.throws(() => resolveHostOrder(['qwen']), /1 of 8 hosts/)
})
