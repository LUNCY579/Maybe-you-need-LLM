/**
 * Organ 4: the SwiGLU feed-forward, and Organ 5: the fine-grained mixture of
 * experts that replaces it where the stack wants capacity without FLOPs.
 *
 * SwiGLU (Llama, PaLM, every modern open-weight family):
 *
 *     y = W_down ( silu(W_gate x) (.) (W_up x) )
 *
 * The elementwise product is the whole point: it makes the block a *bilinear*
 * map of its input, so it can multiply two features rather than only add them.
 * A stack of linear maps is a linear map; the product is where the model's
 * expressive power actually enters.
 *
 * The mixture of experts (Shazeer; GShard; DeepSeek-MoE's fine-grained experts
 * with a shared expert; DeepSeek-V3's sigmoid router with a bias that corrects
 * the load) keeps a large parameter count and a small active count:
 *
 *     y = shared(x) + sum_{e in top-k} g_e * expert_e(x)
 *
 * with `g` normalised over the selection. The shared expert is always on, so a
 * token never gets zero computation; the bias is corrected by hand here, because
 * nothing is trained.
 */

import { matrix, zeros, project, silu, sigmoid } from '../linalg.mjs'

export function neutralFfn(cfg, dModel, dFf) {
  return {
    wGate: matrix(dFf, dModel),
    wUp: matrix(dFf, dModel),
    wDown: matrix(dModel, dFf),
  }
}

export function ffnForward(x, T, d, W, dFf) {
  const out = zeros(T * d)
  const gate = zeros(dFf)
  const up = zeros(dFf)
  for (let t = 0; t < T; t++) {
    project(W.wGate, x, t * d, null, gate)
    project(W.wUp, x, t * d, null, up)
    for (let i = 0; i < dFf; i++) gate[i] = silu(gate[i]) * up[i]
    project(W.wDown, gate, 0, null, out, t * d)
  }
  return out
}

export function ffnParams(W) {
  return W.wGate.data.length + W.wUp.data.length + W.wDown.data.length
}

export function neutralMoe(cfg, dModel, dFfExpert, experts = 4) {
  return {
    router: matrix(experts, dModel),
    routerBias: zeros(experts),
    shared: neutralFfn(cfg, dModel, dFfExpert),
    experts: Array.from({ length: experts }, () => neutralFfn(cfg, dModel, dFfExpert)),
    sharedScale: 1,
  }
}

/**
 * The mixture, and its routing report.
 *
 * Returns the block's output plus what the router did: the load per expert, the
 * gate mass per expert, the gate each assignment carried, and the number of
 * tokens that had no routed mass at all. Those numbers are the whole of the
 * MoE argument, and they are measured rather than assumed.
 *
 * No capacity is imposed here. A ragged bucket is what the organ computes; a
 * capacity factor is a *deployment* decision, and applying it silently would
 * hide the cost of that decision in the output. The study applies the policy
 * afterwards to the assignments this returns, so the drop count is reported
 * next to the answer it would have changed.
 *
 * `drop`, when given, is that deployment made explicit: one flag per assignment
 * (`T * topK` of them, in the same order as `assignment`), and a flagged
 * assignment contributes nothing — its expert is not run and its gate mass is
 * lost, not redistributed. With it the pass is the model the bucket actually
 * deploys, which is how the answer a drop costs is measured instead of argued.
 * The router still reports the choice it made, and the load it reports is the
 * load it served.
 */
export function moeForward(x, T, d, W, cfg, drop = null) {
  const E = W.experts.length
  const topK = Math.min(cfg.moeTopK ?? 1, E)
  const dFf = W.experts[0].wGate.rows
  const out = zeros(T * d)
  const logits = zeros(E)
  const probs = zeros(E)
  const gate = zeros(dFf)
  const up = zeros(dFf)
  const expertOut = zeros(d)
  const load = new Float64Array(E)
  const mass = new Float64Array(E)
  const assignment = new Int32Array(T * topK).fill(-1)
  const gateAt = new Float64Array(T * topK)
  let inactive = 0

  for (let t = 0; t < T; t++) {
    for (let e = 0; e < E; e++) {
      let s = W.routerBias[e]
      for (let j = 0; j < d; j++) s += W.router.data[e * d + j] * x[t * d + j]
      logits[e] = s
      probs[e] = sigmoid(s)
    }
    // top-k by probability, with the index as the tie-break so a tie is not a
    // source of nondeterminism.
    const order = Array.from({ length: E }, (_, e) => e).sort((a, b) => probs[b] - probs[a] || a - b)
    const chosen = order.slice(0, topK)
    let denom = 0
    for (const e of chosen) denom += probs[e]
    if (denom <= 0) denom = 1
    for (let s = 0; s < topK; s++) {
      assignment[t * topK + s] = chosen[s]
      gateAt[t * topK + s] = probs[chosen[s]] / denom
    }

    const shared = ffnForward(x, 1, d, W.shared, dFf)
    for (let j = 0; j < d; j++) out[t * d + j] = W.sharedScale * shared[j]

    for (let s = 0; s < topK; s++) {
      const e = chosen[s]
      const g = gateAt[t * topK + s]
      if (drop && drop[t * topK + s]) continue
      load[e] += 1
      mass[e] += g
      project(W.experts[e].wGate, x, t * d, null, gate)
      project(W.experts[e].wUp, x, t * d, null, up)
      for (let i = 0; i < dFf; i++) gate[i] = silu(gate[i]) * up[i]
      project(W.experts[e].wDown, gate, 0, null, expertOut)
      for (let j = 0; j < d; j++) out[t * d + j] += g * expertOut[j]
    }
    if (topK < E) {
      // A token whose top-k mass is small still gets the shared expert; count
      // the tokens that had almost no routed mass at all.
      let total = 0
      for (let e = 0; e < E; e++) total += probs[e]
      if (total < 1e-6) inactive++
    }
  }
  const loadFraction = Array.from(load, (v) => v / Math.max(T, 1))
  const massFraction = Array.from(mass, (v) => v / Math.max(T, 1))
  return {
    out,
    routing: { load: loadFraction, mass: massFraction, inactive, topK, experts: E, assignment, gates: gateAt },
  }
}

export function moeParams(W) {
  let n = W.router.data.length + W.routerBias.length + ffnParams(W.shared)
  for (const e of W.experts) n += ffnParams(e)
  return n
}

