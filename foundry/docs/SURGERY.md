# The surgery protocol

How an organ is transplanted from an open-weight family into MOSAIC, what has to
be true before it is, and what each requirement costs. Every price below was
measured in this repository on 2026-11-27 and is reproducible with
`node src/bench/run.mjs`.

The metaphor is exact enough to be useful: a transplant is rejected at the
*interface*, not in the middle of the organ. Every failure in this directory was
an interface failure.

---

## 1. The seven steps

**Step 1 — Name the mechanism, not the model.**
"The window from Mistral" is not a mechanism. "A query may read only the last W
keys, which bounds per-token cost at O(W·d) and bounds recall at W" is. If the
mechanism cannot be stated in terms of what it reads, what it writes, and what it
costs, it is not ready to transplant.

**Step 2 — Write down the bill before the benefit.**
Parameters, FLOPs per token, cache bytes per token, and the arithmetic intensity
those imply (`src/accounting.mjs`). An organ whose cost is not in the table is an
organ nobody can compare.

**Step 3 — Find the register it reads and the register it writes.**
An organ is a function from named registers to named registers. The conv organ
reads `token` and writes `shifted`. The linear organ reads `shifted` (key),
`token` (query, value) and writes `answer`. An organ that reads "the residual
stream" reads *everything*, including other organs' answers, and will silently
compose with them.

**Step 4 — Make the interface scale-free.**
QK-norm on scores, v-norm on values (see §2). Without this step a transplant
appears to work and then changes its behaviour when a neighbour changes.

**Step 5 — Check the rotation.**
Partial RoPE rotates the first `rotaryDim` entries of every head. Any register
that must match across positions must live outside them (§2.3).

**Step 6 — Plant a circuit and measure it against a rule oracle.**
Not "does it run" — "does the token it predicts equal the token the rule
predicts". A neutral model with the organ's weights at zero is the baseline; the
same model with them constructed is the claim. Both are reported.

**Step 7 — Ablate with equal parameters.**
Every variant holds 93,060 parameters, in the same number of organs, with the same
shapes. Only the non-zero count changes (577 → 1,108). The moment a variant
shrinks, the table is measuring size. Two layouts that put the *same* organ pair
in one block or in two hold the same parameters *and* the same non-zero count:
that is what makes "sum versus policy" an ablation of the rule rather than of the
model.

---

## 2. The five invariants, and what each is worth

### 2.1 Scale-free scores: QK-norm

A head's score is `q·k`. With an unnormalised residual stream, `‖q‖` and `‖k‖`
are functions of everything else in the stream, so an organ's decision moves when
a *different* organ writes to a nearby register. This is not a
theoretical worry; it is why the first construction attempts produced correct
attention patterns with wrong logits.

QK-norm makes the score a cosine in `[−1, 1]`; the temperature (`qkGain`) is then
the only knob, and it is a constant, not a function of the data. **Price:** one
normalisation per head per token — 2·headDim FLOPs, and 2 extra parameter vectors
(the gains). **Benefit:** exact construction becomes possible at all.

### 2.2 Scale-free values: v-norm

Before v-norm, the same circuit's answer arrived with a magnitude of 27.5 at one
position, 30.1 at the next and 44.3 at a third, because `v` scaled with the
residual. Two organs then could not be given comparable gains, and an "answer" of
1.0 could lose to noise of 1.4.

After v-norm the output magnitude is exactly the gain. **Price:** one
normalisation per value head per token. **Benefit:** the ablation table compares
function rather than loudness, and the emitted answer is on a known scale.

### 2.3 Registers outside the rotation

Measured on retrieval, window 24, identical weights, only `rotaryDim` changed:

| Variant | 3 pairs | 6 pairs | 9 pairs | 12 pairs |
| --- | --- | --- | --- | --- |
| window (W=24), no rotation | 100% | 100% | 100% | 100% |
| window (W=24), RoPE(4) on the content register | 85% | 75% | 85% | 95% |

The rotation is applied to the first four entries of each head, and those
entries are the token identity. A key rotated by its own position cannot equal a
query rotated by another, so the head loses the ability to match content across
distances and falls back on position. **Price of the fix:** none — set
`rotaryDim = 0` for a constructed model, or, in a trained model, let the
optimiser keep content out of the rotated subspace (which is what trained models
do, and a constructed one cannot).

**This is the general lesson:** a learned model can absorb an interface cost by
moving its representations away from the conflict. A constructed model cannot, so
every conflict that an optimiser would hide is visible here. That is the
foundry's advantage as an instrument, and its limitation as a model.

### 2.4 An explicit shift, placed before its readers

Induction needs `key(j) = token(j−1)`. Two ways to buy it:

| Mechanism | Parameters | Where |
| --- | --- | --- |
| Depthwise conv, tap 1, output projection | 3d + d + d² for the organ | this foundry |
| A per-head distance bias on a previous-token head | 2 numbers per head | `mech-interp-lab/inductionModel.ts` |

Without either, the `shift only` and `linear, no shift` rows of the ablation are
both **0.0%**: the keys are the tokens themselves, and a token always matches
itself at distance zero, so there is nothing to retrieve. The conv organ is worth
its 18,816 parameters only when the stack also wants local feature mixing; as a
pure shift it is overpriced by three orders of magnitude.

The placement matters as much as the mechanism. A shift written *after* the
organs that read it is a shift they cannot use: every one-hot key would match the
query at distance zero, and the whole stack would read 0%. This document used to
draw the motif with the conv third and describe it as first — a contradiction
that survived because the constructed circuits happened to put it first. The
motif now says `shift → pair → mixture`, and `src/synth.mjs` builds that order.

### 2.5 Two votes compared on one stream

A fused pair is two organs whose answers are compared per position. For the
comparison to mean anything, both must answer *the same question*, which means
both must read the same input: the pair normalises the residual row twice, once
per organ, and runs them in parallel.

**Price:** the organs no longer see each other's answer registers, so a stack of
fused pairs is a different function from a stack of separate organs — measured,
not assumed, in `docs/BENCHMARKS.md` (the collision task is where the difference
bites). Some weight sharing is impossible that way, and a longer stack of pairs is
not the same model as the same organs interleaved. **Benefit:** the two votes are
commensurable, which is the precondition for the arbitration in
`src/organs/hybrid.mjs`; without it the policy would compare a vote taken on one
input with a vote taken on another and call the result a decision.

The *results* of the comparison are in `ARCHITECTURE.md` §5.

---

## 3. The failure log

Every failure below happened here, was diagnosed from a measurement, and is now
held by a test. They are recorded because a protocol that only reports its
successes is not a protocol.

| # | Symptom | Cause | Fix | Held by |
| --- | --- | --- | --- | --- |
| 1 | `TypeError: cannot read properties of undefined` at norm | a neutral block was built without a norm gain | neutral blocks carry an identity gain | `test/invariants.test.mjs` (every variant runs) |
| 2 | Induction accuracy pinned at ~chance while the circuit was perfect | the task's data was i.i.d., so the *rule itself* was at chance | generate from a deterministic automaton, and report the rule oracle beside the model | `circuits: the task itself must be predictable` |
| 3 | One third of positions free | the automaton was an arbitrary function, which lands on a fixed point and repeats one token for ever | use a derangement: no fixed points, one long cycle | same test, `rule oracle === 1` |
| 4 | Fidelity 75% with a correct circuit | partial RoPE rotating the token register | `rotaryDim = 0` for constructed models; the cost is measured in §2.3 | `rotary: embeddings on the content registers cost accuracy` |
| 5 | The trap answered the frequent bigram at k ≥ 4 | the gate was additive: the state summed every occurrence | the delta rule (`β = 1`): overwrite the key's row | `the delta rule remembers the last occurrence` |
| 6 | Answer magnitudes 27.5 / 30.1 / 44.3 for the same weight | unnormalised values | v-norm | the gain check in §2.2 |
| 7 | A 92,772-parameter model described as if dense | 99.1% of the weights were zero (824 / 92,772) | report held *and* non-zero | `a compiled model is mostly zeros` |
| 8 | The trap reported 100%/100% and meant nothing | the prediction was read at the wrong position (the answer token, not the trigger) | predict at the last trigger | `the delta rule remembers the last occurrence` |
| 9 | Cache at 8k quoted at 6.04 MiB, growing linearly to 24.04 MiB at 32k | the conv organ's two-row history was charged *per token* (768 B × 8,192); fusing the pair later charged the O(1) linear state the same way, giving 302 MiB | scale each organ's cache by what it actually spans: a window by its width, a state by nothing | `the cache is flat in context where the organs are flat` |
| 10 | The queued collision task measured *agreement* | with the copies outside the window and the last write inside, the window sees exactly what the delta memory keeps, so the two organs never disagree | put the copies inside the window: the window's vote becomes a plurality over all of them, the memory's stays the last write | `where the two organs disagree, the policy follows the decisive one` |
| 11 | Two rows of an "equal parameter" table differed by 285 non-zero weights | block norm gains were omitted from the total, and a fused block's two norms were counted in the non-zero figure where a plain block's one was not; a scalar config field was counted as a weight | count norm arrays wherever they live, and count arrays rather than scalars | `a fused pair holds the same parameters as the same pair in two blocks` |

---

## 4. A checklist for the next organ

- [ ] The mechanism is stated as reads → writes → cost.
- [ ] Parameters, FLOPs/token and cache/token are in `accounting.mjs`, and the
      cache is scaled by what the organ *spans*, not by the context.
- [ ] It reads named registers, not the whole stream.
- [ ] Its scores and values are normalised at the interface.
- [ ] Its registers are outside the rotated subspace, or `rotaryDim = 0`.
- [ ] A neutral version exists with the same shapes.
- [ ] If it is fused with another organ, both read the same input, and the
      fused block holds exactly the parameters of the separate ones.
- [ ] A circuit exists that exercises it, and a rule oracle scores it.
- [ ] A task exists on which it **disagrees** with its neighbour, or the pair's
      combination rule is untested.
- [ ] The ablation removes function, not parameters.
- [ ] If it needs a GPU kernel, the algorithm has a CPU reference and a test.
- [ ] Every number in its documentation is in `results/`.
