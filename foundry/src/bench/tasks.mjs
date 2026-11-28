/**
 * The capability suite: four tasks, each one chosen because an organ is
 * supposed to own it, and each one scored against a rule oracle as well as
 * against chance.
 *
 * The distinction between "the model got it right" and "the rule the model is
 * built to implement got it right" is the whole point of these tasks. A model
 * whose accuracy tracks its rule oracle is a model whose circuit is working and
 * whose rule is sometimes wrong; a model whose accuracy sits at chance has no
 * circuit at all, however large it is. Averaging those two numbers into one
 * would hide exactly the thing worth knowing.
 */

import { TOKEN, V, run, newCaches, scorePositions, withDispatchMask } from '../model.mjs'
import { streamFor, shuffled } from '../rng.mjs'

export const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => TOKEN[c])

/**
 * Sequences from a deterministic next-token function: the token after any
 * occurrence of x is always f(x). This is the task induction is *for*, because
 * "copy what followed the last x" is then the correct rule and not a guess —
 * on i.i.d. letters the rule is at chance, which is a property of the data and
 * not of the model. A small reset rate keeps the sequence from collapsing into
 * a short cycle, and it is what makes a fraction of the rules wrong.
 */
export function automatonSequences({ n = 24, length = 96, alphabet = 26, seed = 1 } = {}) {
  const rng = streamFor(seed, 17)
  const pool = LETTERS.slice(0, alphabet)
  const sequences = []
  for (let i = 0; i < n; i++) {
    // A derangement, not an arbitrary function: with an arbitrary function the
    // walk lands on a fixed point about once per map and then repeats one token
    // for ever, which makes a third of the positions free and the task useless.
    let perm
    do {
      perm = shuffled(pool, rng)
    } while (perm.some((token, k) => token === pool[k]))
    const next = new Map(pool.map((token, k) => [token, perm[k]]))
    const tokens = []
    let current = pool[Math.floor(rng() * pool.length)]
    for (let t = 0; t < length; t++) {
      tokens.push(current)
      current = next.get(current)
    }
    sequences.push(tokens)
  }
  return sequences
}

/** Random sequences over a small alphabet, so an earlier occurrence exists often. */
export function inductionSequences({ n = 24, length = 96, alphabet = 10, seed = 1 } = {}) {
  const rng = streamFor(seed, 11)
  const pool = LETTERS.slice(0, alphabet)
  const sequences = []
  for (let i = 0; i < n; i++) {
    const tokens = new Array(length)
    for (let t = 0; t < length; t++) tokens[t] = pool[Math.floor(rng() * pool.length)]
    sequences.push(tokens)
  }
  return sequences
}

export function distanceBucket(distance) {
  if (distance <= 8) return '1–8'
  if (distance <= 16) return '9–16'
  if (distance <= 24) return '17–24'
  if (distance <= 48) return '25–48'
  return '49+'
}

/**
 * Induction: predict the token that followed the most recent earlier occurrence
 * of the current token. Bucketed by the distance to that occurrence, because
 * the whole claim about a decaying accumulator is a claim about distance.
 */
export function evaluateInduction(model, sequences, alphabet = 10) {
  const buckets = new Map()
  const rows = []
  for (const tokens of sequences) {
    const { logits } = run(model, tokens)
    for (let i = 1; i < tokens.length - 1; i++) {
      let previous = -1
      for (let j = i - 1; j >= 0; j--) {
        if (tokens[j] === tokens[i]) {
          previous = j
          break
        }
      }
      if (previous < 0 || previous + 1 >= tokens.length) continue
      const rule = tokens[previous + 1]
      const truth = tokens[i + 1]
      const distance = i - previous
      const off = i * V
      let best = 0
      let bestValue = -Infinity
      for (let v = 0; v < V; v++) {
        if (logits[off + v] > bestValue) {
          bestValue = logits[off + v]
          best = v
        }
      }
      const bucket = distanceBucket(distance)
      if (!buckets.has(bucket)) buckets.set(bucket, { n: 0, model: 0, rule: 0, modelRightWhenRuleRight: 0, ruleRight: 0 })
      const b = buckets.get(bucket)
      b.n++
      if (best === truth) b.model++
      if (rule === truth) b.rule++
      if (rule === truth) {
        b.ruleRight++
        if (best === truth) b.modelRightWhenRuleRight++
      }
      rows.push({ distance, modelCorrect: best === truth, ruleCorrect: rule === truth })
    }
  }
  const table = [...buckets.entries()].map(([bucket, b]) => ({
    bucket,
    n: b.n,
    model: b.n ? b.model / b.n : 0,
    rule: b.n ? b.rule / b.n : 0,
    fidelity: b.ruleRight ? b.modelRightWhenRuleRight / b.ruleRight : 0,
  }))
  const totals = rows.reduce(
    (acc, r) => ({ n: acc.n + 1, model: acc.model + (r.modelCorrect ? 1 : 0), rule: acc.rule + (r.ruleCorrect ? 1 : 0) }),
    { n: 0, model: 0, rule: 0 },
  )
  return {
    table,
    overall: {
      n: totals.n,
      model: totals.n ? totals.model / totals.n : 0,
      rule: totals.n ? totals.rule / totals.n : 0,
      chance: 1 / alphabet,
    },
  }
}

/**
 * The frequency trap: a bigram (x, y) repeated k times, then a long filler,
 * then (x, z) once, and the question is what follows x *now*.
 *
 * An accumulator adds: it has seen y after x k times and z once, so it answers
 * y. A delta-rule memory overwrites: x was last followed by z, so it answers z.
 * This is a two-line task and it separates the two memories completely, which
 * is why it is in the suite rather than in a footnote.
 */
export function trapSequences({ n = 8, repeats = 4, filler = 40, seed = 7 } = {}) {
  const rng = streamFor(seed, 41)
  const X = TOKEN['a']
  const Y = TOKEN['b']
  const Z = TOKEN['c']
  const noise = 'defgh'.split('').map((c) => TOKEN[c])
  const cases = []
  for (let i = 0; i < n; i++) {
    const tokens = []
    for (let r = 0; r < repeats; r++) tokens.push(X, Y)
    for (let f = 0; f < filler; f++) tokens.push(noise[Math.floor(rng() * noise.length)])
    tokens.push(X, Z)
    // The trigger: a fresh x whose most recent occurrence is the (x, z) pair.
    // The prediction is made *at* this token, which is why the answer is the
    // token that followed x last rather than the token that follows x now.
    tokens.push(X)
    cases.push({ tokens, answer: Z, target: Z })
  }
  return cases
}

export function evaluateTrap(model, cases) {
  let correct = 0
  let choseFrequent = 0
  for (const { tokens, answer } of cases) {
    const { logits } = run(model, tokens)
    const last = tokens.length - 1
    const score = scorePositions(logits, [last], [answer])
    correct += score.accuracy
    const want = scorePositions(logits, [last], [TOKEN['b']])
    choseFrequent += want.accuracy
  }
  return {
    n: cases.length,
    accuracy: cases.length ? correct / cases.length : 0,
    choseFrequentBigram: cases.length ? choseFrequent / cases.length : 0,
  }
}

/**
 * Retrieval: a list of (key, value) pairs, then the query key; the answer is the
 * value that followed that key. Keys and values are drawn from disjoint halves
 * of the alphabet so that a query key occurs exactly once, which makes the task
 * unambiguous and makes the rule oracle exact.
 */
export function retrievalSequences({ n = 20, pairs = 6, seed = 2 } = {}) {
  const rng = streamFor(seed, 12)
  const sequences = []
  const maxPairs = 12
  const count = Math.min(pairs, maxPairs)
  for (let i = 0; i < n; i++) {
    const keys = shuffled(LETTERS.slice(0, 13), rng).slice(0, count)
    const values = shuffled(LETTERS.slice(13), rng).slice(0, count)
    const tokens = []
    for (let p = 0; p < count; p++) tokens.push(keys[p], values[p])
    const query = keys[Math.floor(rng() * count)]
    tokens.push(query)
    sequences.push({ tokens, answer: values[keys.indexOf(query)], query })
  }
  return sequences
}

export function evaluateRetrieval(model, cases) {
  let correct = 0
  let mrr = 0
  const byPairs = new Map()
  for (const { tokens, answer } of cases) {
    const { logits } = run(model, tokens)
    const last = tokens.length - 1
    const score = scorePositions(logits, [last], [answer])
    correct += score.accuracy
    mrr += score.mrr
    const key = Math.floor((tokens.length - 1) / 2)
    if (!byPairs.has(key)) byPairs.set(key, { n: 0, correct: 0 })
    const b = byPairs.get(key)
    b.n++
    b.correct += score.accuracy
  }
  return {
    n: cases.length,
    accuracy: cases.length ? correct / cases.length : 0,
    mrr: cases.length ? mrr / cases.length : 0,
    chance: 1 / 13,
    byPairs: [...byPairs.entries()].sort((a, b) => a[0] - b[0]).map(([pairs, v]) => ({ pairs, accuracy: v.correct / v.n, n: v.n })),
  }
}

/** Parens at random, with a bias so the depth wanders rather than hovering at 0. */
export function parenSequences({ n = 8, length = 128, openBias = 0.55, seed = 3 } = {}) {
  const rng = streamFor(seed, 13)
  const sequences = []
  for (let i = 0; i < n; i++) {
    const tokens = []
    let depth = 0
    const depths = []
    for (let t = 0; t < length; t++) {
      const open = rng() < openBias || depth === 0
      if (open) {
        tokens.push(TOKEN['('])
        depth++
      } else {
        tokens.push(TOKEN[')'])
        depth--
      }
      depths.push(depth)
    }
    sequences.push({ tokens, depths })
  }
  return sequences
}

/**
 * The depth readout: the exact integer the accumulator holds, recovered by a
 * probe on the depth register. `analyticWindow` is computed from the sequence
 * and not from a model: it is the fraction of positions whose depth is fully
 * accounted for by the last `window` tokens, which is the ceiling any
 * window-bounded organ could reach on this task.
 */
export function evaluateDepth(model, sequences, register, options = {}) {
  const window = options.window ?? 24
  let total = 0
  let exact = 0
  let maxError = 0
  const byDepth = new Map()
  const windowed = []
  for (const { tokens, depths } of sequences) {
    const { residual } = run(model, tokens)
    const d = model.cfg.dModel
    let running = 0
    for (let t = 0; t < tokens.length; t++) {
      const truth = depths[t]
      const probe = residual[t * d + register.depth]
      const guess = Math.round(probe)
      total++
      if (guess === truth) exact++
      maxError = Math.max(maxError, Math.abs(probe - truth))
      const bucket = truth <= 8 ? '1–8' : truth <= 24 ? '9–24' : '25+'
      if (!byDepth.has(bucket)) byDepth.set(bucket, { n: 0, exact: 0 })
      const b = byDepth.get(bucket)
      b.n++
      if (guess === truth) b.exact++

      // The analytic counterfactual: could a window of this size have known?
      running += tokens[t] === TOKEN['('] ? 1 : -1
      let within = 0
      for (let j = Math.max(0, t - window + 1); j <= t; j++) within += tokens[j] === TOKEN['('] ? 1 : -1
      windowed.push({ within, truth: running })
    }
  }
  const windowable = windowed.filter((r) => r.within === r.truth).length
  return {
    n: total,
    exactRate: total ? exact / total : 0,
    maxError,
    byDepth: [...byDepth.entries()].map(([bucket, b]) => ({ bucket, n: b.n, exact: b.exact / b.n })),
    analyticWindowAccuracy: windowed.length ? windowable / windowed.length : 0,
    window,
  }
}

/**
 * Capacity: what a bucket of a fixed size would have dropped.
 *
 * The GShard rule — `capacity = ceil(factor * tokens * topK / experts)` per
 * expert, first-come-first-served — applied after the fact to the assignments
 * the organ actually made. It is a policy over a real dispatch and not a change
 * to the forward pass: the model's answer is the one it computed, and what a
 * capacity factor would have cost is reported beside it.
 *
 * A dropped assignment loses its gate's contribution; a token whose every
 * assignment is dropped loses the routed path entirely and keeps only the shared
 * expert, and a token that keeps one of two loses part of its routed path. All
 * three counts matter. At top-1 every gate is normalised to 1, so the mass a
 * bucket drops is the assignment count again and the study reports only the
 * count. At top-2 the two assignments carry unequal gate mass, and `massDropped`
 * is the column that separates them — but only if the rule that fills the bucket
 * can see the gate at all, which is what `order` is for.
 *
 * `order: 'fifo'` is GShard's rule: the first `capacity` arrivals to an expert
 * are served. `order: 'heaviest'` serves the assignments with the largest gate
 * first and drops the rest. The bucket size and the number of dropped
 * assignments are identical under both — each expert sheds exactly
 * `max(0, load - capacity)` — so the two rules differ only in *which*
 * assignments go. That is the comparison the gate mass is for: every token's
 * two gates sum to 1, so a rule that drops without looking at the gate drops
 * mass in proportion to the count (two dropped assignments of one token carry
 * 1, and half a token's mass per assignment on average). A rule that prefers the
 * heavy slot does not, and the difference is what a bucket costs the answer.
 *
 * `assignmentDropped` is the mask the deployer would apply — one flag per
 * assignment, in the order `assignment` holds it — so a study can re-run the
 * forward pass with the bucket in place and read what the answer became, instead
 * of inferring it from the gate mass that went missing.
 */
export function capacityDrops(assignments, gates, tokens, experts, topK, factor, order = 'fifo') {
  const capacity = Math.ceil((factor * tokens * topK) / experts)
  const byExpert = new Int32Array(experts)
  const served = new Uint8Array(tokens)
  const lost = new Int32Array(tokens)
  let keep
  if (order === 'fifo') {
    const filled = new Int32Array(experts)
    keep = (i, e) => {
      if (filled[e] >= capacity) return false
      filled[e]++
      return true
    }
  } else if (order === 'heaviest') {
    const alive = new Uint8Array(assignments.length)
    for (let e = 0; e < experts; e++) {
      const bucket = []
      for (let i = 0; i < assignments.length; i++) if (assignments[i] === e) bucket.push(i)
      bucket.sort((a, b) => gates[b] - gates[a] || a - b)
      for (let k = 0; k < Math.min(capacity, bucket.length); k++) alive[bucket[k]] = 1
    }
    keep = (i) => alive[i] === 1
  } else {
    throw new Error(`no capacity order named ${order}`)
  }
  let assignmentsDropped = 0
  let massDropped = 0
  let massTotal = 0
  const assignmentDropped = new Uint8Array(assignments.length)
  for (let i = 0; i < assignments.length; i++) {
    const e = assignments[i]
    massTotal += gates[i]
    if (keep(i, e)) {
      served[(i / topK) | 0] = 1
    } else {
      assignmentsDropped++
      assignmentDropped[i] = 1
      byExpert[e]++
      massDropped += gates[i]
      lost[(i / topK) | 0]++
    }
  }
  let tokensDropped = 0
  let tokensPartial = 0
  for (let t = 0; t < tokens; t++) {
    if (!served[t]) tokensDropped++
    else if (lost[t] > 0) tokensPartial++
  }
  return {
    capacity,
    assignmentsDropped,
    tokensDropped,
    tokensPartial,
    byExpert: Array.from(byExpert),
    massDropped,
    massTotal,
    // which single assignments the bucket removes, in `assignment` order
    assignmentDropped,
    // token t lost every routed assignment
    dropped: Uint8Array.from(served, (s) => (s ? 0 : 1)),
  }
}

/**
 * The capacity factors the dispatch study tries. 1.0 is the local one; the
 * study reports every factor up to the smallest lossless one and nothing above
 * it, because a bucket wider than the widest expert load cannot drop anything
 * and a row that repeats the lossless row to every decimal is not a measurement.
 */
export const CAPACITY_FACTORS = [0.75, 1, 1.25, 1.5, 2, 4]

/**
 * Sparse dispatch: is the router doing what it was built to do, and what does
 * the selectivity buy? Load imbalance, routing purity and capacity drops are all
 * measured on the routing report the organ returns.
 *
 * `plant` is the expectation to check the forward pass against: `{ primary,
 * secondary }`, one expert index per token id. Without it the expectation is the
 * class rule the top-1 study plants — the token's class is its expert — and the
 * pair columns are not reported, because there is no pair to compare with.
 *
 * `options.answerOf`, when given, is the rule the model is answering — a token id
 * to a token id — and it makes this a study of what a bucket costs the *answer*
 * and not only the dispatch. Two things follow: the intact accuracy is scored
 * here, from the logits of the same forward pass that produced the routing, and
 * `options.collectMasks` keeps each row's `assignmentDropped` mask so that a
 * replay can re-run the forward pass with the bucket in place (see
 * `scoreMoeAnswers`). Nothing is applied inside this pass: the organ's own
 * answer is the ragged one, and every scored answer is a separate, named
 * counterfactual.
 */
export function evaluateMoe(model, sequences, classes, plant = null, options = {}) {
  const primaryOf = plant ? plant.primary : null
  const answerOf = options.answerOf ?? null
  const answerReadout = answerOf ? { n: 0, correct: 0, mrr: 0 } : null
  const masks = options.collectMasks ? new Map() : null
  const intended = new Map()
  classes.forEach((members, expert) => {
    for (const name of members) intended.set(TOKEN[name], expert)
  })
  const classTokens = new Float64Array(classes.length)
  const classDropped = new Map()
  // The drop accumulators are sized from the routing report — one counter per
  // *expert* — and not from the class list. The study plants one class per
  // expert so the two lengths agree, but a per-expert count held in an array
  // sized by a list of classes is a coincidence with a bound, not a shape.
  let capacity = null
  let experts = 0
  let topK = 0
  // Two drop rules are worth comparing only where the assignments carry
  // different gates; at top-1 every gate is 1 and the rules cannot differ.
  let rules = ['fifo']
  let tokens = 0
  let routed = 0
  let pure = 0
  let massSum = 0
  let observed = 0
  let paired = 0
  let shareMin = Infinity
  let shareMax = 0
  const loads = []
  for (const sequence of sequences) {
    const { routing, logits } = run(model, sequence)
    const report = routing.find((r) => r.organ === 'moe')
    if (!report) continue
    if (!capacity) {
      experts = report.experts
      topK = report.topK
      rules = topK > 1 ? ['fifo', 'heaviest'] : ['fifo']
      capacity = new Map()
      for (const rule of rules) {
        for (const factor of CAPACITY_FACTORS) {
          capacity.set(`${rule}:${factor}`, {
            assignmentsDropped: 0,
            tokensDropped: 0,
            tokensPartial: 0,
            massDropped: 0,
            massTotal: 0,
            byExpert: new Int32Array(experts),
            capacity: 0,
          })
          classDropped.set(`${rule}:${factor}`, new Float64Array(classes.length))
          if (masks) masks.set(`${rule}:${factor}`, [])
        }
      }
    }
    observed++
    routed += sequence.length
    loads.push(report.load)
    massSum += report.mass.reduce((n, x) => n + x, 0)
    if (answerReadout) {
      for (let t = 0; t < sequence.length; t++) {
        const truth = answerOf(sequence[t])
        // A token the plant gives no answer is not a position the rule covers;
        // it is skipped rather than scored against a guess.
        if (truth === undefined || truth < 0) continue
        const off = t * V
        let best = 0
        for (let v = 1; v < V; v++) if (logits[off + v] > logits[off + best]) best = v
        answerReadout.n++
        if (best === truth) answerReadout.correct++
        let rank = 1
        for (let v = 0; v < V; v++) if (v !== truth && logits[off + v] > logits[off + truth]) rank++
        answerReadout.mrr += 1 / rank
      }
    }
    for (let t = 0; t < sequence.length; t++) {
      const id = sequence[t]
      const want = intended.get(id)
      if (want === undefined) continue
      tokens++
      classTokens[want] += 1
      const chosen = report.assignment[t * report.topK]
      if (chosen === (primaryOf ? primaryOf[id] : want)) pure++
      if (primaryOf) {
        if (report.topK > 1) {
          const other = report.assignment[t * report.topK + 1]
          const p = primaryOf[id]
          const s = plant.secondary[id]
          if ((chosen === p && other === s) || (chosen === s && other === p)) paired++
        }
        // The primary is the higher probability, so slot 0 is its gate.
        const share = report.gates[t * report.topK]
        shareMin = Math.min(shareMin, share)
        shareMax = Math.max(shareMax, share)
      }
    }
    for (const rule of rules) {
      for (const factor of CAPACITY_FACTORS) {
        const key = `${rule}:${factor}`
        const row = capacityDrops(report.assignment, report.gates, sequence.length, report.experts, report.topK, factor, rule)
        if (masks) masks.get(key).push(row.assignmentDropped)
        const acc = capacity.get(key)
        acc.assignmentsDropped += row.assignmentsDropped
        acc.tokensDropped += row.tokensDropped
        acc.tokensPartial += row.tokensPartial
        acc.massDropped += row.massDropped
        acc.massTotal += row.massTotal
        acc.capacity = row.capacity
        row.byExpert.forEach((n, e) => (acc.byExpert[e] += n))
        // Which classes lose their tokens — the composition of the drop, not just
        // its size. Same mask the count came from, so the two cannot disagree.
        for (let t = 0; t < sequence.length; t++) {
          const want = intended.get(sequence[t])
          if (want !== undefined && row.dropped[t]) classDropped.get(key)[want] += 1
        }
      }
    }
  }
  const averageLoad = loads.length
    ? loads[0].map((_, e) => loads.reduce((n, row) => n + row[e], 0) / loads.length)
    : []
  const positive = averageLoad.filter((x) => x > 0)
  const rowsFor = (rule) => CAPACITY_FACTORS.map((factor) => {
    const key = `${rule}:${factor}`
    const acc = capacity.get(key)
    const served = routed ? 1 - acc.assignmentsDropped / (routed * topK) : 0
    return {
      factor,
      bucket: acc.capacity,
      assignmentsDropped: acc.assignmentsDropped,
      assignmentDropRate: routed ? acc.assignmentsDropped / (routed * topK) : 0,
      assignedFraction: served,
      tokensDropped: acc.tokensDropped,
      tokenDropRate: routed ? acc.tokensDropped / routed : 0,
      tokensPartial: acc.tokensPartial,
      massDropped: acc.massDropped,
      massDropRate: acc.massTotal ? acc.massDropped / acc.massTotal : 0,
      byExpert: Array.from(acc.byExpert),
      // What the capacity buys beside what it costs: the routed FLOPs that are
      // actually executed once the bucket has a ceiling.
      denseFlopsFraction: ((1 + topK) / (1 + experts)) * served,
      byClass: classes.map((members, e) => ({
        members: members.join(''),
        share: tokens ? classTokens[e] / tokens : 0,
        dropped: classTokens[e] ? classDropped.get(key)[e] / classTokens[e] : 0,
      })),
    }
  })
  const fifo = rowsFor('fifo')
  const exactCapacity = fifo.find((r) => r.tokensDropped === 0 && r.assignmentsDropped === 0)
  const reported = exactCapacity ? fifo.filter((r) => r.factor <= exactCapacity.factor) : fifo
  // The same factors for both rules, so a row can be compared with the row above
  // it: the bucket is the same and so is the number of assignments it sheds.
  const heaviest = rules.includes('heaviest')
    ? rowsFor('heaviest').filter((r) => reported.some((x) => x.factor === r.factor))
    : null
  return {
    sequences: observed,
    experts,
    topK,
    tokens,
    routedTokens: routed,
    purity: tokens ? pure / tokens : 0,
    pairRate: primaryOf && topK > 1 && tokens ? paired / tokens : null,
    primaryGateShare: primaryOf && tokens ? { min: shareMin, max: shareMax } : null,
    load: averageLoad,
    imbalance: positive.length ? Math.max(...positive) / Math.min(...positive) : Infinity,
    // Each token's gates are normalised over its own selection, so the mass
    // fractions over all experts sum to 1 per token however large top-k is —
    // the expected sum is the sequence count, not the sequence count times k.
    gateSumError: observed ? Math.abs(massSum - observed) : 0,
    activeFlopsFraction: experts ? (1 + topK) / (1 + experts) : 0,
    answerReadout: answerReadout
      ? {
          n: answerReadout.n,
          accuracy: answerReadout.n ? answerReadout.correct / answerReadout.n : 0,
          mrr: answerReadout.n ? answerReadout.mrr / answerReadout.n : 0,
          chance: 1 / V,
        }
      : null,
    dispatch: {
      rules,
      factors: reported.map((r) => r.factor),
      rows: reported,
      losslessFactor: exactCapacity ? exactCapacity.factor : null,
      heaviest: heaviest
        ? { rows: heaviest, losslessFactor: heaviest.find((r) => r.assignmentsDropped === 0)?.factor ?? null }
        : null,
    },
    ...(masks ? { masks } : {}),
  }
}

/**
 * What a bucket costs the answer, measured rather than inferred.
 *
 * Each key is one `rule:factor` row of the dispatch table, and its masks are the
 * assignments that row would drop — one mask per sequence, produced by
 * `capacityDrops` from the dispatch the organ actually computed. A replay is the
 * same weights, the same sequence, and that mask applied inside the forward pass
 * (`withDispatchMask`): the mixture skips the flagged assignments, the gate mass
 * they carried is lost rather than redistributed, and the logits that come out
 * are the answer the deployed model gives. So the accuracy below is not a
 * rescoring of the model's original answer and not an assumption that losing
 * mass must lose accuracy — it is a second forward pass.
 *
 * Two conditions are reported beside the accuracy, and they are the reason the
 * number can be read causally. `positionsLostPrimary` counts the tokens whose
 * heavier assignment did not survive; `accuracyWhenPrimaryKept` and
 * `accuracyWhenPrimaryDropped` split the answer by that. On this plant the split
 * is expected to be total — the answer is the primary's signature token — and
 * the table showing it is not a tautology but the check that the readout is on
 * the dispatch: if dropping the partner cost as much as dropping the primary,
 * the accuracy column would be measuring something other than the gate.
 */
export function scoreMoeAnswers(model, sequences, plant, answerOf, keys, masks) {
  const rows = new Map()
  for (const key of keys) {
    const perSequence = masks.get(key)
    if (!perSequence || perSequence.length !== sequences.length) {
      throw new Error(`the masks for ${key} do not cover every sequence`)
    }
    const acc = {
      n: 0,
      correct: 0,
      mrr: 0,
      positionsLostPrimary: 0,
      keptN: 0,
      keptCorrect: 0,
      droppedN: 0,
      droppedCorrect: 0,
    }
    sequences.forEach((sequence, i) => {
      const { logits, routing } = run(withDispatchMask(model, perSequence[i]), sequence)
      const report = routing.find((r) => r.organ === 'moe')
      if (!report) return
      for (let t = 0; t < sequence.length; t++) {
        const truth = answerOf(sequence[t])
        if (truth === undefined || truth < 0) continue
        const off = t * V
        let best = 0
        for (let v = 1; v < V; v++) if (logits[off + v] > logits[off + best]) best = v
        const correct = best === truth
        acc.n++
        if (correct) acc.correct++
        let rank = 1
        for (let v = 0; v < V; v++) if (v !== truth && logits[off + v] > logits[off + truth]) rank++
        acc.mrr += 1 / rank

        // Which slot the primary went to, read from the router's own report and
        // not assumed to be slot 0, so the split cannot drift from the plant.
        const primary = plant.primary[sequence[t]]
        let slot = -1
        for (let s = 0; s < report.topK; s++) {
          if (report.assignment[t * report.topK + s] === primary) slot = s
        }
        if (slot >= 0 && perSequence[i][t * report.topK + slot]) {
          acc.positionsLostPrimary++
          acc.droppedN++
          if (correct) acc.droppedCorrect++
        } else {
          acc.keptN++
          if (correct) acc.keptCorrect++
        }
      }
    })
    rows.set(key, {
      n: acc.n,
      accuracy: acc.n ? acc.correct / acc.n : 0,
      mrr: acc.n ? acc.mrr / acc.n : 0,
      positionsLostPrimary: acc.positionsLostPrimary,
      primaryDropRate: acc.n ? acc.positionsLostPrimary / acc.n : 0,
      accuracyWhenPrimaryKept: acc.keptN ? acc.keptCorrect / acc.keptN : 0,
      accuracyWhenPrimaryDropped: acc.droppedN ? acc.droppedCorrect / acc.droppedN : 0,
      keptN: acc.keptN,
      droppedN: acc.droppedN,
    })
  }
  return rows
}

/**
 * The collision: one key, `copies` times with follower y, then once with
 * follower z, and the question is what follows it now.
 *
 * With everything inside the window, the window organ sees every write and
 * turns them into a plurality vote, while the delta memory keeps only the last
 * one. The two organs then nominate *different* tokens at the same position,
 * which is the only kind of data on which arbitration can be measured at all.
 * Push the copies behind a filler longer than the window and the window sees
 * only the last write, so the organs agree and there is nothing to arbitrate —
 * which is why the task as originally queued (copies outside, last write
 * inside) measures agreement, not conflict. Both layouts are reported.
 */
export function collisionSequences({ n = 12, copies = 6, layout = 'in-window', gap = 40, tail = 0, seed = 13 } = {}) {
  const rng = streamFor(seed, 43)
  const X = TOKEN['a']
  const Y = TOKEN['b']
  const Z = TOKEN['c']
  const noise = 'defghijklmnopqrstuvwxyz'.split('').map((c) => TOKEN[c])
  const cases = []
  for (let i = 0; i < n; i++) {
    const tokens = []
    const filler = (k) => {
      for (let f = 0; f < k; f++) tokens.push(noise[Math.floor(rng() * noise.length)])
    }
    for (let r = 0; r < copies; r++) tokens.push(X, Y)
    if (layout === 'out-of-window') filler(gap)
    tokens.push(X, Z)
    filler(tail)
    tokens.push(X)
    cases.push({ tokens, answer: Z, frequent: Y })
  }
  return cases
}

/** The share of a logit row's positive mass that sits on its top token. */
function purityAt(logits, off) {
  let top = -Infinity
  let total = 0
  for (let v = 0; v < V; v++) {
    const s = logits[off + v]
    if (s > top) top = s
    if (s > 0) total += s
  }
  return total > 0 ? top / total : 0
}

/**
 * Score a collision, and attribute each answer to an organ.
 *
 * `accuracy` is the model's; `windowAccuracy` and `linearAccuracy` are the two
 * organs' own nominations from the same forward pass, read off the block's
 * trace. `disagreement` is the fraction of positions where those nominations
 * differ, and the two conditional columns say who was right when they did — the
 * numbers a policy has to beat.
 */
export function evaluateCollision(model, cases) {
  let n = 0
  let modelRight = 0
  let winRight = 0
  let linRight = 0
  let disagree = 0
  let winRightWhenDisagreed = 0
  let linRightWhenDisagreed = 0
  let purityWhenDisagreed = 0
  let alphaSum = 0
  let mode = null
  for (const { tokens, answer } of cases) {
    const { logits, routing } = run(model, tokens)
    const pair = routing.find((r) => r.organ === 'hybrid')
    if (!pair) throw new Error('the collision task needs a fused retrieval block to attribute an answer to')
    const last = tokens.length - 1
    const off = last * V
    let best = -1
    let first = -Infinity
    let second = -Infinity
    for (let v = 0; v < V; v++) {
      const s = logits[off + v]
      if (s > first) {
        second = first
        first = s
        best = v
      } else if (s > second) second = s
    }
    const w = pair.winNom[last]
    const l = pair.linNom[last]
    mode = pair.mode
    n++
    if (best === answer) modelRight++
    if (w === answer) winRight++
    if (l === answer) linRight++
    alphaSum += pair.alpha[last]
    if (w !== l) {
      disagree++
      if (w === answer) winRightWhenDisagreed++
      if (l === answer) linRightWhenDisagreed++
      purityWhenDisagreed += purityAt(logits, off)
    }
  }
  return {
    n,
    accuracy: n ? modelRight / n : 0,
    windowAccuracy: n ? winRight / n : 0,
    linearAccuracy: n ? linRight / n : 0,
    disagreement: n ? disagree / n : 0,
    windowRightWhenDisagreed: disagree ? winRightWhenDisagreed / disagree : 0,
    linearRightWhenDisagreed: disagree ? linRightWhenDisagreed / disagree : 0,
    // How much of the model's own positive vote mass sits on the token it
    // answered. A margin in raw logits would flatter whichever model shouts
    // louder; this is scale-free, so the sum and the policy can be compared.
    purityWhenDisagreed: disagree ? purityWhenDisagreed / disagree : 0,
    // How much weight the arbitration gave the window, averaged. The sum has no
    // such weight to report, so it reports nothing rather than a fiction.
    meanWindowWeight: mode === 'policy' && n > 0 ? alphaSum / n : null,
    tokens: cases[0]?.tokens.length ?? 0,
  }
}
