/**
 * Layer-wise width schedules: OpenELM's mechanism, priced.
 *
 * OpenELM's published non-uniformity is a width schedule — a different
 * feed-forward width in every layer rather than one width for the whole stack.
 * It is the only mechanism in the 26-family ledger that is *ABI-compatible* with
 * this architecture: it changes the mixture's inner width, which no register in
 * the residual stream indexes, so it cannot break the register map. That is why
 * it is worth measuring rather than refusing.
 *
 * What the schedules are. Three shapes over `layers` mixtures, normalised to mean
 * 1 and multiplied by a base width:
 *
 * - **uniform** — the motif as it already is, one `dFf` everywhere.
 * - **front-loaded** — 1.75× at the first mixture, decaying geometrically to
 *   0.55× at the last.
 * - **back-loaded** — the mirror image.
 *
 * The two non-uniform shapes are *instantiations* of the mechanism, not claims
 * about OpenELM's own numbers, which are not present here and are not guessed.
 *
 * What the study can and cannot say. A mixture's cost is `(E+1) · 3 · d · dFf`
 * parameters and `(1+topK) · 6 · d · dFf` FLOPs per token, so a schedule at a
 * fixed *total* parameter budget has exactly the same FLOPs as the uniform one —
 * that identity is arithmetic, and `test/schedule.test.mjs` asserts it. What a
 * schedule can move is the *distribution*: which layer gets the 1.75× and which
 * pays for it with 0.55×. Whether that distribution is worth anything is a
 * question about quality, and this foundry has no training run; the honest
 * answer is that the accounting prices the shape and cannot price the benefit.
 */

import { accountShape } from './accounting.mjs'

const GRANULARITY = 128
const FLOOR = 128

/** A geometric shape from `first` to `last`, normalised so its mean is 1. */
export function geometricWeights(layers, first, last) {
  if (layers <= 0) return []
  if (layers === 1) return [1]
  const weights = []
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1)
    weights.push(first * Math.pow(last / first, t))
  }
  const mean = weights.reduce((a, b) => a + b, 0) / weights.length
  return weights.map((w) => w / mean)
}

export const SCHEDULES = [
  { id: 'uniform', label: 'uniform', describe: 'every mixture the same width', weights: (layers) => Array(layers).fill(1) },
  {
    id: 'front',
    label: 'front-loaded',
    describe: '1.75× at the first mixture, 0.55× at the last',
    weights: (layers) => geometricWeights(layers, 1.75, 0.55),
  },
  {
    id: 'back',
    label: 'back-loaded',
    describe: '0.55× at the first mixture, 1.75× at the last',
    weights: (layers) => geometricWeights(layers, 0.55, 1.75),
  },
]

/** Widths for a set of weights, rounded to the architecture's own granularity. */
export function widthsFor(baseDff, weights, { granularity = GRANULARITY, floor = FLOOR } = {}) {
  return weights.map((w) => Math.max(floor, Math.round((baseDff * w) / granularity) * granularity))
}

/**
 * Force a schedule to spend exactly the budget a uniform stack spends.
 *
 * A mixture costs `(E+1) · 3 · d · dFf` parameters and `(1+topK) · 6 · d · dFf`
 * FLOPs per token, both linear in `dFf` and nothing else. So equal total width is
 * equal parameters *and* equal active FLOPs *and* equal cache — an identity, not
 * a measurement, and `test/schedule.test.mjs` holds it. Rounding to 128 breaks it
 * by a few hundred parameters, so the deficit is paid to the widest layer rather
 * than hidden.
 */
export function balanceToBudget(widths, targetSum, { granularity = GRANULARITY, floor = FLOOR } = {}) {
  const out = widths.slice()
  let deficit = targetSum - out.reduce((a, b) => a + b, 0)
  let guard = 0
  while (deficit !== 0 && guard++ < 100) {
    const widest = out.indexOf(Math.max(...out))
    const step = Math.sign(deficit) * granularity
    const next = out[widest] + step
    if (next < floor) {
      // The widest layer is at the floor: the budget cannot be met at this
      // granularity, and the caller reports the achieved total rather than a lie.
      break
    }
    out[widest] = next
    deficit -= step
  }
  return out
}
