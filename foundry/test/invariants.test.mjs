/**
 * The invariants: the claims the architecture rests on, asserted rather than
 * believed. These run in Node with no browser, no GPU and no dependency.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  attentionOnline,
  attentionNaive,
  matrix,
} from '../src/linalg.mjs'
import { streamFor, randn } from '../src/rng.mjs'
import { run, decodeTokenByToken, V, preset, registerFor, makeModel, blockParams } from '../src/model.mjs'
import { attentionForward, newAttentionCache, neutralAttention, circuitAttention } from '../src/organs/attention.mjs'
import { buildInductionModel, buildSpectralModel, oneHotEmbed } from '../src/synth.mjs'
import { paramBreakdown, cacheBytes } from '../src/accounting.mjs'
import { inductionSequences } from '../src/bench/tasks.mjs'
import { BUDGET, BudgetError, checkForward, assertCpuOnly } from '../src/guard.mjs'

function randomRows(T, D, seed) {
  const rng = streamFor(seed, 1)
  return Array.from({ length: T }, () => {
    const row = new Float64Array(D)
    for (let i = 0; i < D; i++) row[i] = randn(rng)
    return row
  })
}

test('the tiled online softmax equals the naive softmax, sink included', () => {
  const T = 17
  const D = 5
  const q = randomRows(T, D, 11)
  const k = randomRows(T, D, 12)
  const v = randomRows(T, D, 13)
  for (const window of [1, 4, 17, Infinity]) {
    for (const sink of [-Infinity, -2, 0]) {
      for (const blockSize of [1, 3, 8]) {
        const online = attentionOnline(q, k, v, { window, sink, blockSize, scale: 0.7 })
        const naive = attentionNaive(q, k, v, { window, sink, scale: 0.7 })
        for (let t = 0; t < T; t++) {
          for (let d = 0; d < D; d++) {
            assert.ok(
              Math.abs(online[t][d] - naive[t][d]) < 1e-12,
              `window=${window} sink=${sink} block=${blockSize} t=${t} d=${d}: ${online[t][d]} vs ${naive[t][d]}`,
            )
          }
        }
      }
    }
  }
})

test('a cached decode is the same forward pass as a prefill', () => {
  const model = buildInductionModel({ presetName: 'nano' })
  const tokens = inductionSequences({ n: 1, length: 40, seed: 5 })[0]
  const full = run(model, tokens)
  const incremental = decodeTokenByToken(model, tokens)
  let maxDiff = 0
  for (let i = 0; i < full.logits.length; i++) {
    maxDiff = Math.max(maxDiff, Math.abs(full.logits[i] - incremental.logits[i]))
  }
  assert.ok(maxDiff < 1e-9, `cached decode differs from prefill by ${maxDiff}`)
})

test('the model is causal: a future token cannot change an earlier logit', () => {
  const model = buildInductionModel({ presetName: 'nano' })
  const tokens = inductionSequences({ n: 1, length: 32, seed: 6 })[0]
  const extended = [...tokens, 3, 7, 9, 11]
  const short = run(model, tokens)
  const long = run(model, extended)
  let maxDiff = 0
  for (let t = 0; t < tokens.length; t++) {
    for (let v = 0; v < V; v++) {
      maxDiff = Math.max(maxDiff, Math.abs(short.logits[t * V + v] - long.logits[t * V + v]))
    }
  }
  assert.ok(maxDiff < 1e-12, `causality broken by ${maxDiff}`)
})

test('an ablation removes function, not parameters', () => {
  const full = buildInductionModel({ organs: ['conv', 'linear', 'window'] })
  const none = buildInductionModel({ organs: [] })
  assert.equal(paramBreakdown(full).total, paramBreakdown(none).total)
  assert.equal(full.blocks.length, none.blocks.length)
})

test('latent KV at full rank is exactly the un-compressed cache', () => {
  const cfg = { ...preset('nano'), latentRank: 0 }
  const register = registerFor(cfg)
  const d = cfg.dModel
  const seq = inductionSequences({ n: 1, length: 24, seed: 8 })[0]
  const x = new Float64Array(seq.length * d)
  for (let t = 0; t < seq.length; t++) {
    x[t * d + seq[t]] = 1
    x[t * d + register.bias] = 1
  }
  const plain = circuitAttention(cfg, d, register, { gain: 8 })
  const rank = cfg.kvHeads * cfg.headDim
  const latentCfg = { ...cfg, latentRank: rank }
  const latent = circuitAttention(latentCfg, d, register, { gain: 8 })
  const a = attentionForward(x, seq.length, d, plain, cfg, newAttentionCache())
  const b = attentionForward(x, seq.length, d, latent, latentCfg, newAttentionCache())
  let maxDiff = 0
  for (let i = 0; i < a.length; i++) maxDiff = Math.max(maxDiff, Math.abs(a[i] - b[i]))
  assert.ok(maxDiff < 1e-12, `latent KV at full rank differs by ${maxDiff}`)
})

test('a cached decode through the fused pair equals the prefill', () => {
  const model = buildInductionModel({ organs: ['conv', 'hybrid'] })
  const tokens = inductionSequences({ n: 1, length: 40, seed: 12 })[0]
  const full = run(model, tokens)
  const incremental = decodeTokenByToken(model, tokens)
  let maxDiff = 0
  for (let i = 0; i < full.logits.length; i++) {
    maxDiff = Math.max(maxDiff, Math.abs(full.logits[i] - incremental.logits[i]))
  }
  assert.ok(maxDiff < 1e-9, `the fused pair's cache does not reproduce the prefill: ${maxDiff}`)
})

test('the cache is flat in context where the organs are flat', () => {
  const motif = buildSpectralModel({ presetName: 'nano' })
  const short = cacheBytes(motif, 8192).total
  const long = cacheBytes(motif, 32768).total
  assert.ok(short > 0, 'the model must cache something')
  assert.equal(short, long, 'a window of 24 and a d×d state do not grow with the context')

  const states = buildInductionModel({ organs: ['conv', 'hybrid'] })
  assert.equal(cacheBytes(states, 8192).total, cacheBytes(states, 32768).total)
})

test('the spectral model is finite everywhere', () => {
  const model = buildSpectralModel({ presetName: 'nano', seed: 3 })
  const tokens = inductionSequences({ n: 1, length: 32, seed: 10 })[0]
  const { logits, residual } = run(model, tokens)
  for (const value of logits) assert.ok(Number.isFinite(value))
  for (const value of residual) assert.ok(Number.isFinite(value))
})

test('the register map refuses a model too narrow to hold it', () => {
  assert.throws(() => registerFor({ dModel: 64 }), /too narrow/)
})

test('the budget refuses work it did not authorise', () => {
  assert.equal(assertCpuOnly(), true)
  assert.throws(() => checkForward(BUDGET.maxFlopsPerForward * 2, 'oversized'), BudgetError)
  assert.equal(checkForward(1e6, 'small'), 1e6)
})
