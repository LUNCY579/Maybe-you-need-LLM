/**
 * Organ 5: the fused retrieval pair — windowed attention and gated linear
 * attention running side by side, with an **arbitration policy** between them.
 *
 * The two organs answer the same question in different ways. The window's vote
 * is a softmax over the keys it can see, so it is a *plurality* over its span
 * and it carries no memory of anything older. The linear organ's vote is its
 * state read, so it is the *last write* to that key over the whole sequence and
 * it carries no normalisation. When they agree, adding them double-counts the
 * same answer; when they disagree, the sum's answer is whichever organ happens
 * to be louder, which is a number nobody chose for a reason. That is the defect
 * this organ exists to remove.
 *
 * The policy is
 *
 *     share_o = max(vote_o) / sum(max(vote_o, 0))        over the answer register
 *     a       = sigmoid(beta * (share_window - share_linear))
 *     out     = a * vote_window / max(vote_window)
 *             + (1 - a) * vote_linear / max(vote_linear)
 *
 * A second rule, `mode: 'age'`, replaces the share difference with the difference
 * of the two nominees' freshness:
 *
 *     fresh_o = 1 - (t - last_o) / t                   for the nominee's token
 *     a       = sigmoid(beta * (fresh_window - fresh_linear))
 *
 * where `last_o` is the last position before `t` at which that token appeared. It
 * is read from the input's token register, which every block in this architecture
 * already sees, so the rule costs no cache and no state — the age of the evidence
 * is a fact about the sequence, not about an organ's memory. Whether it can ever
 * disagree with the share rule is a measurement, not a design claim: `arbitrate:*`
 * in `docs/FRONTIER.md` built the case that was supposed to separate them and
 * found that a full-overwrite memory makes the freshest write the purest one too.
 *
 * A share is a probability-like quantity in [0, 1] and is invariant to the
 * organ's gain, so the arbitration is a comparison of *shape*, not of loudness:
 * a head that has one clean match reports 1, a head that is averaging seven
 * candidates reports 1/7. The winner's vote is then normalised to top-1 mass 1,
 * which is why the policy is invariant to the gain ratio: the sum's answer moves
 * when the gains move, and this one does not. `docs/BENCHMARKS.md` measures that
 * on the collision task.
 *
 * Two design consequences worth stating rather than discovering later:
 *
 * - **The organs run in parallel, not in series.** For a comparison of two
 *   votes to mean anything they must be votes on the same input, so each organ
 *   gets its own RMS norm over the *same* residual stream. Fusing therefore
 *   saves one residual add; it does not save the norm (each organ keeps its own,
 *   so the fused block holds exactly the parameters of the two separate ones).
 * - **Fusion is a sealed choice.** The organs no longer see each other's
 *   answer registers, so a stack of two fused pairs is not the same function as
 *   a stack of four separate organs. `SURGERY.md` lists this in the failure log.
 *
 * Nothing is trained. `beta` is a constructed constant, like the QK gain: it
 * sets how decisive a share gap has to be, and its value is stated here rather
 * than fitted.
 */

import { zeros, sigmoid, rmsNormInto } from '../linalg.mjs'
import { attentionForward, attentionParams, neutralAttention, newAttentionCache } from './attention.mjs'
import { linearForward, linearParams, neutralLinear, newLinearCache } from './linear.mjs'

const DEFAULT_BETA = 12

const ones = (n) => new Float64Array(n).fill(1)

/**
 * Both organs present with every weight at zero, each with its own norm: a
 * block that costs what the pair costs and does nothing, so an ablation can
 * compare function at equal parameters.
 */
export function neutralHybrid(cfg, dModel, options = {}) {
  return {
    window: neutralAttention(cfg, dModel),
    linear: neutralLinear(cfg, dModel),
    normGainWindow: ones(dModel),
    normGainLinear: ones(dModel),
    /** 'sum' adds the two votes; anything else arbitrates between them. */
    mode: options.mode ?? 'policy',
    beta: options.beta ?? DEFAULT_BETA,
  }
}

/** A vote's peak over a register block: its mass, its share of the positive mass, its nominee. */
function peak(v, off, width) {
  let max = 0
  let total = 0
  let nom = -1
  for (let i = 0; i < width; i++) {
    const x = v[off + i]
    if (x > max) {
      max = x
      nom = i
    }
    if (x > 0) total += x
  }
  return { max, share: total > 0 ? max / total : 0, nom }
}

/**
 * One pass of the pair over T positions.
 *
 * `register` names the answer block the votes are compared in. The routing
 * report carries the per-position trace — each organ's nominee and the weight the
 * policy gave the window — because a claim about arbitration has to be checkable
 * position by position, not just in aggregate.
 */
export function hybridForward(x, T, d, W, cfg, cache, register) {
  const out = zeros(T * d)
  const forWindow = zeros(T * d)
  const forLinear = zeros(T * d)
  for (let t = 0; t < T; t++) {
    const base = t * d
    rmsNormInto(x, base, W.normGainWindow, forWindow.subarray(base, base + d), d)
    rmsNormInto(x, base, W.normGainLinear, forLinear.subarray(base, base + d), d)
  }

  const oWin = attentionForward(forWindow, T, d, W.window, cfg, cache.window)
  const oLin = linearForward(forLinear, T, d, W.linear, cfg, cache.linear)

  const start = register.answer
  const end = start + register.tokenWidth
  const byAge = W.mode === 'age'
  const arbiter = W.mode === 'policy' || byAge
  // The age rule's table: when each token last appeared before the position being
  // decided. `-1` means it has not appeared yet, which is 0 freshness; so does a
  // nominee of `-1`, which is what a silent organ reports.
  const lastSeen = new Int32Array(register.tokenWidth).fill(-1)
  const fresh = (nom, t) =>
    nom < 0 || lastSeen[nom] < 0 ? 0 : 1 - (t - lastSeen[nom]) / Math.max(1, t)
  const alpha = new Float64Array(T)
  const winNom = new Int32Array(T).fill(-1)
  const linNom = new Int32Array(T).fill(-1)

  for (let t = 0; t < T; t++) {
    const base = t * d
    const pw = peak(oWin, base + start, end - start)
    const pl = peak(oLin, base + start, end - start)
    winNom[t] = pw.nom
    linNom[t] = pl.nom

    if (!arbiter) {
      alpha[t] = 1
      for (let j = 0; j < d; j++) out[base + j] = oWin[base + j] + oLin[base + j]
      continue
    }

    const a = byAge ? sigmoid(W.beta * (fresh(pw.nom, t) - fresh(pl.nom, t))) : sigmoid(W.beta * (pw.share - pl.share))
    alpha[t] = a
    for (let j = 0; j < d; j++) out[base + j] = a * oWin[base + j] + (1 - a) * oLin[base + j]
    // Inside the answer register each vote is normalised to top-1 mass 1, so the
    // answer's magnitude cannot depend on which organ was louder. A silent organ
    // normalises to 0, which is what keeps a neutral block a no-op.
    const kw = pw.max > 0 ? a / pw.max : 0
    const kl = pl.max > 0 ? (1 - a) / pl.max : 0
    for (let j = start; j < end; j++) out[base + j] = kw * oWin[base + j] + kl * oLin[base + j]
    if (byAge) {
      // This position's own token becomes evidence for the next one, so update the
      // table after the decision, never before it. The token register is one-hot at
      // `register.token`; a threshold of 0.5 reads it without touching the rest.
      let best = -1
      let bestVal = 0.5
      for (let i = 0; i < register.tokenWidth; i++) {
        const v = x[base + register.token + i]
        if (v > bestVal) {
          bestVal = v
          best = i
        }
      }
      if (best >= 0) lastSeen[best] = t
    }
  }

  // The two raw votes are returned beside the trace, not instead of it: the
  // kernel's epilogue is a function of exactly these two vectors, so a test can
  // check the fused form against them without re-running either organ. They are
  // only in the in-memory report; the suite's JSON never holds them.
  return { out, routing: { mode: W.mode, alpha, winNom, linNom, voteWindow: oWin, voteLinear: oLin } }
}

export function newHybridCache(cfg, dModel) {
  return { window: newAttentionCache(), linear: newLinearCache(cfg, dModel) }
}

export function hybridParams(W) {
  return (
    attentionParams(W.window) +
    linearParams(W.linear) +
    W.normGainWindow.length +
    W.normGainLinear.length
  )
}
