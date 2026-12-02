# Discoveries

Every entry is dated, states the claim, the method that produced it, the number,
and what would falsify it. Nothing here is quoted from a paper: these are
measurements of this foundry, on this laptop, reproducible with
`node src/bench/run.mjs`. Where a result matches the literature, that is noted —
and the note says "matches", not "confirms".

All numbers: preset `nano` unless stated; run `2026-11-28-run07`; `results/` holds
the JSON. D7, D15, D16 and D17 are the dispatch family: D7 is top-1 at `nano`, D15
is top-2 at `micro`, D16 scores the top-2 bucket in answers, D17 prices the rules
that fill it and finds the floor, and each says so in its method. D18–D21 are the
surgery family and are measured at one residual width (384) rather than at a
preset, because a transplant across widths is a different question: D18 isolates
the rotation, D19 the copy, D20 the geometry's bill, D21 the motif's depth.
Entries D1–D12 were first measured in `run11` and are re-measured in
every run since, which is why their tables now carry the numbers of the current
model rather than of the one they were written on. A run is now 261 measurements at
`nano` (4.014 × 10¹⁰ FLOP), 261 at `micro` (4.488 × 10¹⁰) and 251 at `milli`
(4.571 × 10¹⁰) — one class per run, since v0.9 — and D12's total is the run it was
written on.

---

## D1 · 2026-11-27 · Induction needs a shift before it needs a memory

**Claim.** In a stack whose query and value read the token identity, an induction
circuit exists only if the *key* is a function of the previous token. No amount of
memory capacity substitutes for the shift.

**Method.** Nine variants, identical shape (93,060 parameters), differing only in
which organs carry constructed weights; 24 sequences of 96 tokens on the default grid
(2 at the matched grid every class shares — D29) from a deterministic automaton over
26 letters; scored against the rule (the token that
followed the last occurrence) as well as the truth.

| Variant | non-zero params | Accuracy | Rule oracle |
| --- | --- | --- | --- |
| neutral (no circuit) | 577 | 0.0% | 100% |
| shift only | 735 | 0.0% | 100% |
| linear, no shift | 702 | 0.0% | 100% |
| shift + linear (additive) | 860 | 100.0% | 100% |
| shift + linear (delta rule) | 860 | 100.0% | 100% |
| shift + window | 983 | 100.0% | 100% |
| pair, side by side and added | 1,108 | 100.0% | 100% |
| pair, fused and summed | 1,108 | 100.0% | 100% |
| pair, fused and arbitrated | 1,108 | 100.0% | 100% |

The last three rows are the same organs three ways, and this task cannot separate
them: on a 26-token cycle the two memory organs agree at almost every position.
That is what the collision task of D13 is for.

**Read.** The two zero rows are the interesting ones: a memory organ with no
shift is as useless as no organ at all, because a token always matches itself at
distance zero. Chance is 3.8%.

**Falsified by.** Any configuration without a shift organ that reaches above
chance on this task.

---

## D2 · 2026-11-27 · An accumulator remembers frequency; only a delta rule remembers recency

**Claim.** Gated linear attention with a multiplicative gate (`S ← γS + kvᵀ`)
answers "what usually follows this key". A delta rule (`S ← γ(S − βkkᵀS) + βkvᵀ`)
answers "what followed it last". These are different memories, and the difference
is total once a key is written more than three times.

**Method.** The frequency trap: `(x,y)` repeated *k* times, 40 filler tokens,
then `(x,z)`, then a fresh `x`. The prediction is read at the trigger, so the
correct answer is *z* (last) and the tempting answer is *y* (frequent).

| Times the old bigram was seen | additive (β=0) | delta (β=1) |
| --- | --- | --- |
| 1 | 100% | 100% |
| 2 | 100% | 100% |
| 4 | **0%** | 100% |
| 8 | **0%** | 100% |

The additive memory does not merely lose — it answers *y* 100% of the time
(`choseFrequentBigram = 1.0`), which is a confident wrong answer of exactly the
kind a trained model would be punished for and a constructed one cannot hide.

**Read.** On the cycle task of D1 both memories score 100%, because a derangement
writes each key once per cycle. The delta rule is not needed for induction; it is
needed for induction *under repetition*. That is a narrower and more useful claim
than "the delta rule is better", and it matches why the family that ships the
organ ships the delta rule with it.

**Falsified by.** A frequency trap at k = 8 on which the additive memory answers
the last write.

---

## D3 · 2026-11-27 · Exact counting has no depth limit; a decay of 0.98 has one of about eight

**Claim.** With `γ = 1 − 2×10⁻⁹` the linear organ's state is an exact integer
accumulator: parenthesis depth is recovered exactly at every position of a
128-token sequence. A generous decay (0.98) destroys it, and a window cannot see
past its own width.

**Method.** 2 sequences of 128 tokens over `(` and `)`, at the matched grid every
class shares (v0.10; the 8-sequence grid this entry was first written on read 12.6%,
2.8% and a 21.6% window bound — a grid difference, not a width one, correction 35).
Depth is read by a fixed probe on the depth register and rounded; compared with
ground truth at every position. The window figure is *analytic*: the fraction of
positions whose depth is fully accounted for by the last 24 tokens, computed from
the sequences.

| Variant | exact | max error | depth 1–8 | 9–24 |
| --- | --- | --- | --- | --- |
| accumulator, γ = 1 − 2e−9 | **100.0%** | 0.000 | 100% | 100% |
| forgetting, γ = 0.98 | 10.5% | 16.860 | 26.0% | 0% |
| neutral | 1.2% | 24.000 | 2.9% | 0% |

Window bound (analytic, W = 24): **19.9%**.

**Read.** The accumulator is not approximately right; it is exactly right, and the
error that does exist (2×10⁻⁹ per step) is invisible at depth 31. The decayed
version is better than nothing up to depth ~8 and worthless after, which is the
shape of every "transformers cannot count" result in the literature, produced
here from a state update rather than from a depth limit.

**Falsified by.** A position deeper than 40 at which the γ=1 accumulator is off by
one.

---

## D4 · 2026-11-27 · The window's cliff is at its edge, and it is a cliff

**Claim.** A windowed attention organ is exact inside its window and useless
outside it; the transition is not gradual, so the window width *is* the recall
specification.

**Method.** Key→value lists with unique keys, query last, 20 cases per size on the
default grid (6 cases over 2 pair counts at the matched grid); accuracy of the final
prediction.

| Variant | 3 pairs (6 tok) | 6 (12) | 9 (18) | 12 (24) |
| --- | --- | --- | --- | --- |
| linear, delta rule | 100% | 100% | 100% | 100% |
| window, W = 8 | 100% | 50% | 45% | 40% |
| window, W = 24 | 100% | 100% | 100% | 100% |
| MOSAIC hybrid (W = 24) | 100% | 100% | 100% | 100% |

**Read.** W = 8 is perfect at distance 6 and 50% at distance 12: half the cases
have their match beyond the window. The residual 40% at 24 tokens is not decay,
it is the fraction whose match happens to fall inside. A hybrid is the union of
the two behaviours at no accuracy cost, which is the entire argument for the
motif.

**Falsified by.** A window of 8 scoring above 60% at 12 pairs.

---

## D5 · 2026-11-27 · Rotary position on a content register costs 5–25 points

**Claim.** Partial RoPE applied to the dimensions that carry content makes
cross-position matching impossible for a constructed circuit, because a key
rotated by its own position cannot equal a query rotated by another.

**Method.** The same retrieval task, the same weights, `rotaryDim` 0 → 4.

| Variant | 3 pairs | 6 | 9 | 12 |
| --- | --- | --- | --- | --- |
| window W=24, no rotation | 100% | 100% | 100% | 100% |
| window W=24, RoPE(4) | 85% | 75% | 85% | 95% |

**Read.** A trained model absorbs this by keeping content out of the rotated
subspace; a constructed model cannot, so the cost is visible here and invisible in
a paper. Every register that must match across positions must live outside the
rotation. This is the strongest argument in the foundry for the register map being
*positional* as well as *semantic*.

**Falsified by.** A constructed retrieval circuit with `rotaryDim = 4` reaching
100%.

---

## D6 · 2026-11-27 · Scale-free interfaces are the precondition for construction

**Claim.** QK-norm and v-norm are not performance tricks here; they are what makes
an organ's decision independent of its neighbours.

**Method.** Before normalisation, the same circuit's answer arrived as 27.5, 30.1
and 44.3 at consecutive positions for identical weights, and attention patterns
were correct while the logits were wrong. After normalisation the answer's
magnitude is exactly the gain (32), and the pattern and the logit agree.

**Read.** This is the effective-theory/preconditioning lesson from
`diffusion-lab/preconditioning.ts` applied to interfaces: a block that normalises
its inputs and outputs can be composed; a block that exposes its internal scale
cannot. It is also the reason the ablation table can compare organs at all.

**Falsified by.** Two organs with the same gain, one dominating the other purely
by residual magnitude.

---

## D7 · 2026-11-27 · Sparse dispatch is exact; its imbalance — and its drop rate — is the data's

**Claim.** A top-1-of-4 mixture with a shared expert routes with 100% fidelity to a
planted class rule, delivers 40% of the dense FLOPs at the same parameter count,
is imbalanced by 1.60× because the token classes are imbalanced, and loses 11.2%
of its tokens to a GShard capacity factor of 1.00 for the same reason — not because
the router is bad.

**Method.** Router rows planted on the token block (gain 12), one expert per letter
class; 12 sequences of 64 tokens over the full alphabet; the organ's own routing
report. Capacity is applied afterwards to the assignments the organ made
(`capacityDrops`): bucket = ⌈factor · tokens · top-k / experts⌉ per expert, filled
first-come-first-served, with one counter per expert rather than one per class.
The forward pass never drops, so the drops are counted against an answer that
exists. Factors above the smallest lossless one are not tabulated: a bucket
wider than the widest expert load cannot say anything the lossless row did not.

| Measure | Value |
| --- | --- |
| Routing purity against the planted rule | 100.0% |
| Load per expert | 0.203 · 0.296 · 0.309 · 0.193 |
| Imbalance (max/min) | 1.60× |
| Gate-mass error (Σ gates − top-k) | 0.00e+0 |
| Active FLOPs / dense FLOPs | 40.0% |
| Tokens dropped, capacity factor 1.00 | 11.2% (86 / 768) |
| Drop by class, factor 1.00 | 0.6% · 17.2% · 19.0% · 0.7% |
| FLOPs actually served, factor 1.00 | 35.5% of dense |
| Smallest lossless capacity factor | 2.00 |

**Read.** 0.203 and 0.309 are the sizes of the letter classes (5 vowels, 9
consonants of 26), so the imbalance is the data's. It is also not cosmetic: at
the capacity factor GShard uses, the two large classes lose 17.2% and 19.0% of
their tokens and the small ones lose 0.6%, so the imbalance converts directly into
a skewed drop rate — the cost lands on the tokens that already had the most
company. The lossless factor is 2.00, i.e. the 1.60× imbalance costs half again
the capacity in headroom. This is the case the auxiliary loss in
`systems-lab/moe.ts` exists to correct — and correcting it here would mean routing
*against* the classes, which is why this foundry reports the imbalance and the
drop rate instead of hiding either behind a loss it cannot train.

**Falsified by.** A planted class router whose purity is below 95% (a linear
router cannot separate one-hot classes, so this would mean a bug).

---

## D8 · 2026-11-27 · A well-conditioned stack preserves the signal it carries

**Claim.** With orthogonal (condition-1) projections at 1/√fan-in, the residual
stream neither explodes nor collapses across depth: it settles at the scale the
blocks write at, within a factor of three over three blocks. It is **not**
scale-preserving, and this entry used to say it was.

**Method.** The motif model at `nano` (shift, pair, mixture), residual RMS after
each prefix of the stack on a 32-token sequence.

`0.14 → 0.14 → 0.34 → 0.34`

**Correction.** An earlier version of this entry reported `0.14` at every depth
and called the stream flat. That was measured on a four-organ motif with one shift
per four blocks and the retrieval organs in series; the shipped motif has one
shift and one fused pair per three blocks, and the pair's contribution is at the
blocks' own scale (~1 in normalised units) rather than at the embedding's
(1/√d ≈ 0.10). The stream rises by 2.4× at the pair and then holds. The lesson
survives in weaker form: it holds instead of compounding, which is what the
orthogonal initialisation buys.

**Read.** "An untrained model outputs garbage" is a claim about the head, not the
stream. The stream survives — 2.4× over three blocks, not 10× per block — and
what is missing is a reason for it to point anywhere. That distinction is what
makes a constructed circuit possible at all, and it is the practical form of the
effective-theory result the `deep-learning-theory-explorer` teaches.

**Falsified by.** An orthogonal initialisation whose residual RMS drifts by more
than 10× across three blocks, in either direction.

---

## D9 · 2026-11-27 · A cached decode is the same function as a prefill

**Claim.** The incremental path (KV cache, linear state, conv history) computes
bit-identical logits to the full pass.

**Method.** A 48-token sequence, run once as a prefill and once token by token
with carried caches.

`max logit difference = 0.00e+0`, `max residual difference = 0.00e+0`.

**Read.** This is the contract a kernel must preserve, and it is asserted before
any kernel is written. A tiled or paged implementation that breaks it is a bug, not
an approximation.

**Falsified by.** Any non-zero difference.

---

## D10 · 2026-11-27 · Width does not buy accuracy for a constructed circuit

**Claim.** A circuit's accuracy is a property of its wiring, not of the model's
width. The same four-organ circuit scores identically at d = 96, 160 and 320.

| Preset | d | params (held / non-zero) | Accuracy | tokens/s |
| --- | --- | --- | --- | --- |
| nano | 96 | 93,060 / 1,108 | 100% | 5,958 |
| micro | 160 | 247,238 / 1,618 | 100% | 2,400 |
| milli | 320 | 975,755 / 2,987 | 100% | 640 |

The throughput column is run41's wall clock and moves with the machine; the
three parameter counts and the three accuracies do not, which is the claim.

**Read.** This is the foundry's sharpest limitation, stated as a result: width buys
*capacity*, and capacity is only worth something to a learner. A 10× wider model
here is 10× slower and no better. Any claim that a bigger MOSAIC is smarter would
have to be a claim about training, which this repository cannot make.

**Falsified by.** A preset at which the circuit fails — which would mean the
register map or the head width broke, and is checked by
`the register map refuses a model too narrow to hold it`.

---

## D11 · 2026-11-27 · Latent KV is exact at full rank and incompatible below register width

**Claim.** DeepSeek's latent cache (`k, v` stored as a rank-`r` code) reproduces
the uncompressed cache exactly when `r = kvDim`. Below the width of a one-hot
register it destroys addressing, because the code cannot distinguish the tokens it
drops.

**Method.** Two window organs with identical weights, one with `latentRank = 0`
and one with `latentRank = kvDim = 32`; outputs compared component-wise. Then
`latentRank = 8` against the same, which is what the `micro` preset ships.

**Read.** `max diff < 1e-12` at full rank (a test). At `r = 8` with a 31-wide token
register the compression is lossy *in the coordinate system the circuit uses*, so
the compiled models run with `latentRank = 0` and the accounting reports both. A
trained model would choose a code that preserves what it needs; a constructed one
cannot.

**Falsified by.** A rank-8 latent code that preserves a 31-way one-hot exactly.

---

## D12 · 2026-11-27 · The whole suite costs 10¹⁰ FLOP and no GPU

**Claim.** Six tasks, an ablation matrix, an arbitration study, a three-width
sweep and a five-rung ladder cost 1.27 × 10¹⁰ FLOP of CPU arithmetic in 59
measurements, zero GPU seconds and zero gradient steps.

**Read.** The constraint the request imposed — CPU only, no training, no crash —
is not a limitation that had to be worked around. It is the reason every claim
above is checkable by anyone who can run `node`.

---

## D13 · 2026-11-27 · A sum of two memories is a hyperparameter; an arbitration is a policy

**Claim.** When a window organ and a delta-rule linear organ both answer, adding
their votes makes the answer a function of the ratio of their gains. Comparing
their votes — by the share of each organ's own vote mass that sits on its top
candidate — makes the answer a function of which organ had a decisive vote, and
of nothing else.

**Method.** One fused block holding both induction circuits, run twice with the
same weights: once adding the votes, once arbitrating them. The collision task
(`docs/BENCHMARKS.md`, task 6) writes one key six times followed by `y` and once
followed by `z`, all inside the window, so the window's softmax is a 6/7 plurality
for `y` and the delta memory's last write is `z`. Twelve cases, final position.

| Combination | Accuracy | Purity of the answer | window gain 0.25 | 0.5 | 1 | 2 | 4 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| sum | 100% | 56.5% | 100% | 100% | 100% | **0%** | **0%** |
| policy | 100% | 82.6% | 100% | 100% | 100% | 100% | 100% |

The organs disagree on 100% of positions. The window is right on 0% of them and
the delta memory on 100%, so the disagreement is not a coin toss — it is the one
regime where a plurality vote is wrong by construction.

**Read.** Three things, in order of how much they cost to learn:

1. At the tuned ratio the sum is **right**, so a table of accuracies alone would
   report no difference between a policy and a sum. What separates them is the
   sweep: the sum inverts somewhere between a window gain of 1 and 2, and nobody
   chose 1 over 2 for a reason. The policy is flat across a 16× range.
2. Where they disagree the sum leaves 43% of its positive vote mass on the answer
   it did not give — the wrong organ's nomination is still in the competition.
   The policy leaves 17%. That is what the arbitration buys even when the answer
   is the same: the answer is *about* one thing.
3. Purity is not a criterion on its own. At gain 4 the sum is wrong **and** its
   purity climbs to 69%: a confident wrong answer. No comparison of vote shares
   can tell that from a confident right one, which is the honest limit of this
   construction and is stated in `ARCHITECTURE.md` §5.

**Falsified by.** A collision layout on which the two organs disagree and the
window's nomination is the correct one; or a sum whose accuracy is invariant to
the gain ratio.

---

## D14 · 2026-11-27 · The invoice was wrong in two places, and both flattered the design

**Claim.** The cache a MOSAIC stack needs does not grow with the context except
inside the window, and the parameter total must count the norms. Two published
figures did neither: the measured cache at 8k was quoted at **6.04 MiB** (growing
to 24.04 MiB at 32k) where the truth is **0.04 MiB at both**, and the ablation's
"equal parameters" differed between layouts by 285 non-zero weights.

**Method.** `blockCacheBytes` was multiplying a per-token figure by the context for
every organ that was not the linear one — which charged the conv organ's two-row
history 768 B × 8,192 = 6.0 MiB, and after the pair was fused charged the O(1)
linear state the same way, reaching 302 MiB. The fix scales each organ by what it
spans: a window by its width, a state by nothing. Separately, `blockParams`
ignored every block's norm gain (288 parameters at `nano`) and `nonZero` counted
scalar config fields as weights, while a fused block's two norms — which live
inside the organ's weight tree — were counted where a plain block's one was not.

| Figure | Before | After |
| --- | --- | --- |
| cache at 8k / 32k, motif model | 6.04 / 24.04 MiB | 43 KB / 43 KB |
| held parameters, 3-block circuit | 92,772 | 93,060 |
| non-zero, pair fused vs pair in two blocks | 1,016 vs 823 | 1,108 vs 1,108 |

**Read.** The cache error was in the direction that makes a design look like a
Transformer (linear growth) when the whole point of the organ mix is that it is
not. The parameter error was in the direction that makes an ablation table look
like an ablation. Both were found by asking a new organ to be counted: a fused
block's O(1) state and its two norms are exactly the cases a per-block formula
gets wrong. That is an argument for adding organs, made by a bookkeeping bug.

**Falsified by.** A cache figure that grows with the context in a stack with no
window, or a parameter total that disagrees with the arrays the model holds.

---

## D15 · 2026-11-27 · At top-2 the gate mass belongs to the drop rule, not to the count

**Claim.** A capacity bucket's cost is not one number. The assignments it sheds
are a property of the dispatch — every expert loses `max(0, load − capacity)`
whatever the rule — while the gate mass those assignments carry is a property of
the rule that fills it: at factor 1.00, 10.0% of the routed mass under arrival
order against 4.7% under heaviest-first, and 34 tokens left with no expert
against none. The mass column is *not* a restatement of the count unless the rule
ignores the gate: under arrival order, 27.6% of the assignments carry 27.7% of
the mass, because every token's two gates sum to 1.

**Method.** `synth.plantPairRouter` at `micro`: four classes, two experts each
(roster halves), a token routing to `2c + h` and to `2c' + h` — its own expert and
the same half of the next class round the ring — with the primary carrying 62.7%
to 79.5% of a token's routed weight. 12 sequences of 64 tokens over 26 letters;
`capacityDrops` applied after the fact to the organ's own assignments, under
`order: 'fifo'` and `order: 'heaviest'`. 1.91× imbalance, 33.3% of dense FLOPs.

| Factor | Rule | Assignments dropped | Gate mass dropped | Tokens with no expert |
| --- | --- | --- | --- | --- |
| 0.75 | fifo | 27.6% (424) | 27.7% | 135 whole · 154 partial |
| 0.75 | heaviest first | 27.6% (424) | 15.0% | 2 whole · 420 partial |
| 1.00 | fifo | 10.0% (153) | 10.0% | 34 whole · 85 partial |
| 1.00 | heaviest first | 10.0% (153) | 4.7% | 0 whole · 153 partial |
| 1.50 | either rule | 0 | 0.0% | 0 · 0 |

**Read.** Two measurements in one. The top-2 dispatch still overflows — 1.91×
imbalance, 153 of 1,536 assignments dropped at the factor GShard uses — and the
rule that fills the bucket decides half of the damage. It also settles the
question the top-1 table could not answer: the gate-mass column is real exactly
where the drop rule can see a gate, which is a comparison top-1 cannot have
because every gate there normalises to 1. What it could not say is what the lost
mass costs the answer — the readout of this study is the routing decision, not the
logits. That cost is measured in D16.

**Falsified by.** A rule that looks at the gate and still loses at least as much
mass as arrival order on the same assignments — or a dropped count that differs
between the two rules, which would mean the bucket, not the rule, was choosing.

---

## D16 · 2026-11-28 · A bucket costs the answer by taking the heavy assignment, and that is the whole of it

**Claim.** What a capacity factor costs is decided by whether the token's heavier
assignment survives, and neither the assignment count nor the gate mass is a
substitute for it. On the top-2 plant at factor 1.00, arrival order misanswers 79
of 768 tokens (10.3%) and heaviest-first misanswers none (0.0%) — although
heaviest-first still sheds 4.7% of the routed gate mass, because every assignment
it sheds is the partner's and the answer is the primary's. At 0.75 the same
comparison is 217 (28.3%) against 11 (1.4%), on the same 424 dropped assignments.

**Method.** `synth.plantPairRouter` at `micro` as in D15, plus
`synth.plantAnswerExperts`: expert `e` writes a signature token into the answer
register (signatures chosen so that no token is its own answer, since a token that
loses both assignments keeps only its own one-hot), and a readout copies the
register into the token block, where the logits are read. Intact, the model answers
a token's successor at 100.0% of 768 positions against 3.2% chance. Each row then
reports `positionsLostPrimary`: the tokens whose heavier assignment the bucket
removes. That is arithmetic over the mask, and the identity behind it — accuracy is
one minus this rate at every factor and every rule — is checked by replaying each
row inside the forward pass (`model.withDispatchMask`, `moeForward`'s `drop`) in
the floors, not in the suite. 59 measures.

| Factor | Rule | Answers still right | Tokens whose heavy assignment went | Assignments dropped | Gate mass dropped |
| --- | --- | --- | --- | --- | --- |
| 0.75 | fifo | 71.7% | 217 of 768 (28.3%) | 424 (27.6%) | 27.7% |
| 0.75 | heaviest first | 98.6% | 11 of 768 (1.4%) | 424 (27.6%) | 15.0% |
| 1.00 | fifo | 89.7% | 79 of 768 (10.3%) | 153 (10.0%) | 10.0% |
| 1.00 | heaviest first | 100.0% | 0 of 768 (0.0%) | 153 (10.0%) | 4.7% |
| 1.25 | fifo | 98.2% | 14 of 768 (1.8%) | 27 (1.8%) | 1.7% |
| 1.25 | heaviest first | 100.0% | 0 of 768 (0.0%) | 27 (1.8%) | 0.8% |

**Read.** The gate mass said 10.0% against 4.7% and could not say whether either
was worth a wrong answer; this column says one costs 10.3% of them and the other
nothing, so mass is a proxy for the count of *heavy* assignments and not for the
cost. What the readout buys is the attribution, not a second statistic: it is what
establishes that the answer is the heavy expert's, and therefore that
`positionsLostPrimary` — and not the whole-token count — is the cost. Reviewing
the first version of this entry settled the rest: the per-row replay of six buckets
returned the same statement in a longer form at every row — accuracy one minus
this rate, an MRR that took three values decided by which of the two assignments
survived, and a kept/dropped split of 100% against 0% — so the replay became a
floor over every row and the suite kept one derived column. The bucket is not
doing the choosing — both rules shed the same 153 assignments — so the column
prices the rule.

**Falsified by.** A token that loses its heavier assignment and still answers
correctly, or one that keeps it and does not: either would mean this column is not
the heavy assignment's survival rate.

---

## D17 · 2026-11-28 · The ordering has a floor, three rules reach it, and only the bucket's shape moves it

**Claim.** Keeping each token's heavier assignment and shedding its light one is
the *same rule* as keeping the largest gate in each expert: at every capacity
factor the two shed the same assignments and cost the same answers — 11 heavy
assignments at 0.75, none from 1.00 up. That is arithmetic, not a tuning result: a
token's two gates sum to 1, so its heavy assignment holds at least half of its
routed weight and its light one at most half, and no bucket can prefer one token's
light assignment to another token's heavy one. The bucket's ordering is therefore
solved on this dispatch. Each expert must shed `Σ_e max(0, heavy_e − capacity)`
heavy assignments whatever the order (11 at a bucket of 12), heaviest-first sheds
exactly that, and arrival order sheds 217 — 206 that no bucket size forced. What
moves the number is the constraint, not the order: one global token budget of the
same size sheds no heavy assignment at 0.75 and costs no answer, where the
per-expert rules cost 11, because it does not leave an underfull expert's slots
unused. It reaches answer-lossless on 25.0% of dense FLOPs where heaviest-first
needs 30.0% (factor 1.00), and pays with a peak expert bucket of 18 against the 12
that factor reserves.

**Method.** As D16 — `synth.plantPairRouter` and `synth.plantAnswerExperts` at
`micro`, 768 routed tokens, 8 experts, 2 per token — with the buckets filled four
ways. `capacityDrops` gains an `order: 'token'` (heavy assignments first inside
each bucket, the gate deciding inside each group), and a shared `heavyMask` builds
the heavy mask once for both policies while a shared `dropTally` turns whichever
drop mask a policy produced into the counts they both report — assignments, heavy
assignments, gate mass, whole and partial tokens, per expert. So every row reports
`heavyDropped`, and the floor it is measured against, `Σ_e max(0, heavy_e −
capacity)`, is stated in the read rather than carried as a column: the rules that
reach it print it on their heavy count.
`globalCapacityDrops` keeps `round(factor · tokens · top-k)` assignments across all
experts in one heavy-first order and reports the largest bucket it actually used
(`peakBucket`); its rows stop at its own lossless factor, 1.00. The equivalence is
measured, not asserted: the study prints both rules' rows and the test file
compares them row for row.

| Factor | Rule | Answers lost | Heavy dropped | Served FLOPs / dense | Peak bucket |
| --- | --- | --- | --- | --- | --- |
| 0.75 | arrival order | 217 of 768 (28.3%) | 217 | 24.1% | 12 |
| 0.75 | heaviest first | 11 of 768 (1.4%) | 11 | 24.1% | 12 |
| 0.75 | token heavy first | 11 of 768 (1.4%) | 11 | 24.1% | 12 |
| 0.75 | global budget | 0 of 768 (0.0%) | 0 | 25.0% | 18 |
| 1.00 | arrival order | 79 of 768 (10.3%) | 79 | 30.0% | 16 |
| 1.00 | heaviest first | 0 of 768 (0.0%) | 0 | 30.0% | 16 |
| 1.00 | token heavy first | 0 of 768 (0.0%) | 0 | 30.0% | 16 |
| 1.00 | global budget | 0 of 768 (0.0%) | 0 | 33.3% | 24 |

Every table here stops at the factor above which it can only repeat itself: the
per-expert block at 1.50, the global budget at 1.00.

**Read.** The requested rule was expected to beat heaviest-first by protecting the
assignment the answer needs; it does protect it, and heaviest-first was already
protecting it. The floor says why that had to happen: the heavy assignments an expert cannot
hold are lost before any ordering starts, so the only rule with headroom was one
that gives up the bucket. That is the useful part of the result —
the served FLOPs needed to keep every answer are 33.3% (arrival order, 1.50), 30.0%
(heaviest-first and the token rule, 1.00) and 25.0% (global budget, 0.75), and the
last column shows what the 25.0% costs: an expert holding 18 tokens where the
factor reserves 12. An ordering search cannot buy the 4.5 points; a bucket-shaped
one can, and it is the bucket, not the rule, that a router's balance has to
protect.

**Falsified by.** A factor at which the token rule and heaviest-first shed
different heavy assignments on a top-2 plant whose gates sum to 1, or a per-expert
ordering that drops fewer heavy assignments than `Σ_e max(0, heavy_e − capacity)`.

---

## D18 · 2026-11-28 · The rotation refuses the transplant, and the width does not

> **Re-quoted in v0.7.** This table first ran on run07's **6 × 40** instance. It is
> now stated on the canonical instance — **3 × 32 tokens, digest `f830c40c`**,
> `results/2026-11-28-run21` — so every figure in this file sits on one task. Same
> circuits, same hosts, same ordering; only the numbers moved with the shorter
> task (Phi at lane 0: 68.7% → 58.6%). run07's originals are preserved in
> `results/2026-11-28-run07.json`, and D25 explains why the two differ.

**Claim.** Of the five interface differences a family host can present — head
width, query/KV ratio, window, logit cap, sink — only the positional scheme
decides whether a constructed register can be transplanted at all. A head can
hold a 31-lane content register only if `headDim − rotaryDim ≥ 31`. Measured on
six hosts at one residual width (384), with the same circuit, the same task and
the same sequence set (`results/2026-11-28-run21`, 3 sequences × 32 tokens,
digest `f830c40c`, rule oracle 100%, chance 3.8%):

| Host | head | q/kv | rotation | lanes left | copy | re-plant @0 | re-plant @R | ceiling (rotation off) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MOSAIC | 32 | 12/3 | none | 32 | 100.0% | 100.0% | 100.0% | 100.0% |
| Qwen3 | 128 | 3/1 | 128/128 | 0 | 63.8% | 63.8% | n/a | 100.0% |
| Llama 3 | 64 | 6/2 | 64/64 | 0 | 81.0% | 81.0% | n/a | 100.0% |
| Phi-4 | 96 | 4/4 | 48/96 | 48 | 58.6% | 58.6% | **100.0%** | 100.0% |
| Gemma 3 | 256 | 2/1 | 256/256 | 0 | 46.6% | 48.3% | n/a | 100.0% |
| gpt-oss | 64 | 6/2 | 64/64 | 0 | 81.0% | 81.0% | n/a | 100.0% |

**Read.** Three things are true at once, and only the third is the design rule.

1. **A head width is not the obstacle.** Qwen's head is 128 lanes wide — four
times the register — and has *no* lane the rotation leaves alone, because it
rotates all 128. Phi's head is 96 wide and leaves 48.
2. **The lane offset is the whole difference.** Phi holds the same geometry,
the same weights and the same task in both columns, and the only change is where
in the head the register sits: 58.6% at lane 0, 100.0% at lane 48. That is the
same effect D5 measured on the retrieval sweep, now isolated to one variable and
one host.
3. **The ceiling is 100% everywhere.** Every one of the six hosts can carry the
circuit once its rotation is off, including the four whose own scheme cannot.
So the failure is an interface failure, not a capacity failure — the same
sentence `SURGERY.md` opens with, made arithmetic.

Four of the six published schemes in the donor pool (Qwen, Llama, Gemma, gpt-oss)
are *structurally closed* to a hand-built register: a full-head rotation leaves
no lane for content. That is not a criticism of them — a trained model can move
its content out of the rotated subspace, and a constructed one cannot (D5's
closing lesson). It does mean that "combine the advantages of different families"
cannot mean copying a circuit between them. It can only mean re-deriving the
circuit in the host's scheme, and only where the scheme leaves room.

**Falsified by.** A host with `rotaryDim + 31 ≤ headDim` that fails at lane
`rotaryDim` while its own ceiling is exact, or a host with zero lanes left that
succeeds at lane zero.

---

## D19 · 2026-11-28 · A copy is not a transplant: it is one bet that one head aligns

**Claim.** A lane-aligned copy of the donor's matrices scores exactly what a
re-plant at lane 0 scores on five of the six hosts (63.8 / 81.0 / 58.6 / 81.0
against the same numbers, and 100.0% on the control). The one exception is Gemma
3, at 46.6% against 48.3% — 1.7 points, and the softcap is the only host feature
that can explain a difference of that size, since it is the only one that
squashes the logits after the gain (`results/2026-11-28-run21`, canonical instance
`f830c40c`; on run07's longer 6 × 40 task the same gap read 49.7% against 50.9%,
1.2 points — the finding holds, its size moves with the task).

**Read.** The equality is not a compliment to the copy; it is the measurement's
own limitation stated as a number. The register is 31 lanes and the donor's head
is 32, so **one head carries the whole circuit**. A copy has exactly one chance
to place that head's output columns correctly, and for the donor's head 0 the
column index happens to be the same everywhere (`h · headDim + i` with `h = 0`).
The other heads' mangled columns land on lanes the answers never occupy, which is
why they cost nothing. A wider register, or a circuit spread across heads, would
not be so forgiving — which is precisely the case a copy-based surgery cannot
reason about and a re-plant can.

The design consequence: a transplant is a **specification** transfer (which
register is read, which is written, at what gain), not a tensor transfer. That is
the rule `SURGERY.md` §3 was already built on; this is the number behind it.

**Falsified by.** A host where the copy beats the re-plant at lane 0 by more than
the measured softcap effect, or a copy that survives a rotation the re-plant at
lane 0 also survives and the re-plant at lane R does not.

---

## D20 · 2026-11-28 · At one width, the geometry charges 73× on cache and 1.5× on FLOPs

**Claim.** Holding the residual width at 384 and the block count at two, the six
geometries cost between 826,092 and 1,047,556 parameters (1.27×), between
1.67 × 10⁶ and 2.48 × 10⁶ FLOP per token at 512 tokens (1.49×), and between
21 KB and 1.50 MiB of cache at 512 tokens (**73.3×**: 1,575,936 bytes against
21,504). This entry used to say seventy-two, which the artifact never did — a
transcription, not a measurement, and the reason the v0.6 audit exists. These are parameters, FLOPs and cache: accounting
over a shape, so they carry no task instance and are identical on every one.

The cache is `min(window, context) · 2 · kvHeads · headDim · 4` bytes, plus the
linear organ's flat state, so it has two levers and each family pulls a different
one: MOSAIC pulls the window (24 → 21 KB), Gemma pulls the ratio (one 256-lane KV
head → 259 KB), and Phi pulls neither (four 96-lane KV heads at full context →
1.50 MiB). Qwen's 3:1 group with one 128-lane KV head costs 515 KB — three times
less than Phi's MHA for the same query-head count.

**Read.** The cache is the only one of the three bills that a family's geometry
moves by an order of magnitude, and it is exactly the bill a decode step pays at
long context (D14, KERNELS §5). So the geometry choice is not cosmetic and it is
not a matter of taste: at fixed width and fixed depth, the KV ratio and the
window are worth two orders of magnitude of decode cache between them, and the
parameter and FLOP bills are nearly flat. A design that wants both a content
register and a small cache has to buy the second with the window or the group,
not with the head width.

**Falsified by.** A run in which the cache spread across these geometries is
under 10×, or in which parameters or FLOPs vary by more than the cache does.

---

## D21 · 2026-11-28 · Depth is free in accuracy and linear in cache

**Claim.** The same three-stage motif stacked 1, 2 and 3 times holds the induction
circuit at 100.0% every time, with the rule oracle at 100%: 1 motif (2 blocks,
93,060 parameters, 43 KB of cache at 512 tokens), 2 motifs (6 blocks, 727,760,
86 KB), 3 motifs (9 blocks, 1,085,496, 128 KB). The width sweep said a
constructed circuit does not improve with width; this says it does not *degrade*
with depth either, and that the cache is the thing depth spends — linearly, as one
window per motif.

**Read.** The register map is doing the work, and this is the first measurement
that tests it across depth rather than around it. A second motif's query reads
the *same* named block the first motif's embedding wrote, so the second circuit is
the first circuit again, and the answer register accumulates twice — a gain
change, not a rank change, which is why the argmax does not move. That is a
property of the construction and not of the architecture's quality: a trained
stack would have to keep its registers separable, and nothing here shows that it
would.

The parameter jump from 1 to 2 motifs (93k → 728k) is mostly the two neutral
mixtures that the motif puts between the pairs: at `nano` each is 276,672
parameters present and zero active. They are there because a motif is three
stages, and a stack that skips its mixture is not the architecture — it is a
cheaper model, and the table would be measuring the cheaper one.

**Falsified by.** A motif count at which accuracy falls below the rule oracle, or
a cache that does not scale with the number of windows.

---

## D22 · 2026-11-28 · The lane rule has no width term, and it is sufficient rather than necessary

**Claim.** `rotaryDim + register_width ≤ headDim` is a statement about one head.
It was measured at one residual width in D18, which left it open to the objection
that it was an artifact of that geometry. It is not: at **128, 200, 384 and 512**
the same 12 of 32 host-width cells are exact at lane `rotaryDim`, and they are the
same three hosts — on the **canonical instance**, `results/2026-11-28-run21`,
3 sequences × 32 tokens, alphabet 26, seed 1, digest `f830c40c`, rule oracle 100%,
chance 3.8%. Every figure below is that instance and that artifact.

| Width | exact at R | closed hosts that recover at `r@best` | ceiling below 100% | cache over the eight hosts |
| --- | --- | --- | --- | --- |
| 128 | 3 of 8 | 5 of 5 | none | 7 KB – 513 KB |
| 200 | 3 of 8 | 5 of 5 | none | 14 KB – 770 KB |
| 384 | 3 of 8 | 5 of 5 | none | 21 KB – 1.50 MiB |
| 512 | 3 of 8 | 5 of 5 | none | 28 KB – 2.00 MiB |

Per host at 384, D18's table now states exactly this on the same instance (it was
re-quoted from run07's `6 × 40` in v0.7), and the two bracket hosts fill it out:
StableLM (32 unrotated lanes) and InternLM (30) both score 81.0% at lane 0, are
`n/a` at lane R and 100.0% at `r@best`, and hold a 100.0% ceiling.

**Read.** Two findings, and the second is a correction to D18.

1. **The width never enters.** The width sets `heads = round(width / headDim)` —
how many heads carry the answer — and `qDim − width` — whether the output
projection has columns left over. It sets nothing about the lanes inside a head,
and the circuit addresses `(head, lane)`. Width 200 exists to test the awkward
case: no host's head width divides it, so the head set over- or under-covers the
stream (+56 for Qwen, −8 for five hosts) and the projection is not square. It
produced no new row in the failure column, because a partial head at the end of
the stream is one more place the answer is written, not a different place for the
register to sit. That is the geometric reason the rule survives, and it is a
stronger statement than "the cells were green": the rule's variables are the
head's, and only one of them (the width) is not.
2. **"Structurally closed" was too strong.** D18 said a fully rotated head
"cannot receive a hand-built circuit at all". At every width, all five closed
hosts reach 100% at the last legal lane (`headDim − 31`), which overlaps the
rotation: 20 counterexamples to the necessary claim, held at all four widths, so
they are a property of the positional scheme and not of one run. The rule is a
**guarantee**, not the boundary of what works; D23 measures where the real
boundary is.

**A host-set bug found by the sweep, not by the rule.** The first sweep run
produced 0% *including the rotation-off ceiling* for Llama, gpt-oss and StableLM
at width 200, which looks exactly like a capacity counterexample. It was not: the
head count was derived as `heads = round(width/headDim)` and the KV count as
`round(heads/group)`, which at width 512 gave 8 query heads over 3 KV heads — a
layout with no grouping, where the organ's `floor(h / (heads/kvHeads))` reads past
the KV buffer, produces NaN and zeroes every column. The fix walks the KV count
down to a divisor and `windowConfig` now refuses a non-dividing layout outright.
The ceiling column is what caught it: a rule counterexample must not zero the
control, and this one did.

**Resolved in v0.5, and the diagnosis was wrong.** The lane-0 column differs from
run07's (Qwen 65.6 → 63.8, Llama 77.3 → 81.0, Phi 68.7 → 58.6, Gemma 49.7 →
46.6), and v0.4 filed that as nondeterminism. It is not: run07 scored **6 × 40**
token sequences and this entry scores **3 × 32**. The same cell on the two task
instances is `0.6871165644171779` and `0.5862068965517241` — Phi at lane 0 —
reproducibly, under repetition, interleaving and reversed host order. D25 has the
demonstration and the fix; every claim in this entry stands unchanged.

---

## D23 · 2026-11-28 · Inside a rotation, what decides is how far the register turns per token

**Claim.** The register does not need a lane the rotation leaves alone; it needs a
lane whose rotation it can resolve over the task. Walking the register up each
head one offset at a time. The sweep runs the **canonical instance** — width 384,
3 × 32 tokens, digest `f830c40c`, the same task the matrix scores — so its lane-0
column is the matrix's re-plant-at-0 column to the last digit, which is the
cross-check that they measure one thing:

| Host | head | R | accuracy by lane | first exact | θ·(T−1) there |
| --- | --- | --- | --- | --- | --- |
| Qwen3 | 128 | 128/128 | 0:64% · 8:64% · 16:97% · 24:100% · 97:100% | 24 | 0.980 |
| Llama 3 | 64 | 64/64 | 0:81% · 8:98% · 16:100% · 24:100% · 33:100% | 16 | 0.310 |
| Phi-4 | 96 | 48/96 | 0:59% · 8:86% · 16:100% · 24:100% · 48:100% | 16 | 1.439 |
| Gemma 3 | 256 | 256/256 | 0:48% · 8:52% · 16:52% · 24:69% · 225:100% | 225 | 0.000 |
| StableLM | 64 | 32/64 | 0:81% · 8:98% · 16:100% · 24:100% · 32:100% | 16 | 0.310 |
| InternLM | 64 | 34/64 | 0:81% · 8:98% · 16:100% · 24:100% · 33:100% | 16 | 0.310 |

`θ(L) = base^(−2L/headDim)` radians per token; the accumulation over the task is
`θ · (T − 1)`.

**Read.** Three things, in decreasing order of confidence.

1. **The effect is the rotation's, and it is monotone within a host.** In every
rotated host, accuracy is non-decreasing as the lane gets slower. Every cell at
`θ · (T−1) ≤ 0.98 rad` is exact; the fastest lane — one radian per token — is
inexact on all six rotated hosts (48–81%).
2. **The boundary is a band, not a number.** The lowest inexact cell is at 3.10
rad, and the one cell between the two — Phi at lane 16, 1.44 rad — is exact,
because on a derangement the nearest occurrence is one or two tokens away and the
worst-case accumulation never applies to it. So a single threshold would be a
cleaner claim than the data supports: `θ · (T−1) ≤ 1 rad` is a safe sufficient
condition, and the knee sits between 0.98 and 3.10 rad depending on the head —
and on the task length, since `T` is in the formula: on the shorter 2 × 24 instance
v0.4 measured, the same bracket read 0.73 to 2.30 rad, which is the same physics
with a smaller `T − 1` and not a different finding.
3. **The head's top lanes are free lanes.** Gemma's first exact lane is 225 of
256, where the per-token rotation is 2 × 10⁻⁸ rad — the rotation is not merely
slow there, it is numerically absent. Qwen and Gemma are the two widest heads and
the two where the register must sit highest; head width buys slow lanes, which is
the opposite of what D18's "128 lanes and not one to give" suggested.

**What this changes in the architecture.** Nothing in the ship path: MOSAIC keeps
the conservative branch (`rotaryDim = 0` in its own geometry, and the 31-lane
window where it hosts). What changes is the claim — §8 now says the rule is
sufficient, and a host that breaks it is a host that may still work, not a host
that cannot.

**Falsified by.** A rotated host whose accuracy *falls* as the lane gets slower, or
a cell at `θ · (T−1) ≤ 0.7 rad` that is inexact.

---

## D24 · 2026-11-28 · A layer-wise width schedule is free at an equal budget, and moves 1.3% of the signal

**Claim.** OpenELM's non-uniformity — a different feed-forward width per layer —
is the only mechanism in the 26-family ledger that is ABI-compatible with this
architecture, because it changes `dFf` and no register indexes `dFf`. Priced at
`micro` with four mixtures and 1,280 of total width (`results/2026-11-28-run21`).
The bill is accounting over a shape and reads no task; only the signal column runs
a forward pass, on its own declared probe — 1 × 32 tokens of `inductionSequences`,
alphabet 10, seed 4, digest `7e6ea278` — so the 1.3% is traceable too:

| Schedule | widths | params | FLOPs/token | cache @8k | final residual RMS vs uniform |
| --- | --- | --- | --- | --- | --- |
| uniform | 256 · 256 · 384 · 384 | 6,432,184 | 5.88 × 10⁶ | 437 KB | — |
| front-loaded | 512 · 384 · 256 · 128 | 6,432,184 | 5.88 × 10⁶ | 437 KB | +1.3% |
| back-loaded | 128 · 256 · 384 · 512 | 6,432,184 | 5.88 × 10⁶ | 437 KB | −1.2% |

**Read.** A mixture costs `(E+1) · 3 · d · dFf` parameters and `(1+topK) · 6 · d ·
dFf` FLOPs per token — linear in `dFf` and nothing else — so a schedule at a fixed
total width is **identical to the byte** in parameters, FLOPs and cache. The
identity is arithmetic, and the test asserts exact equality rather than a
tolerance, because a schedule that quietly cost 2% more FLOPs would be a
different proposal.

What a schedule can move is the distribution, and the only visible effect on the
signal is **1.3%** of residual RMS at the output: a mixture whose projections are
filled at `1/sqrt(fan-in)` has unit output variance at any inner width, so moving
width between layers changes *where* capacity sits without changing the scale of
what the stack carries.

**What it buys is not measurable here.** Front-loaded versus back-loaded is a
question about quality, and quality needs a training run this foundry does not
have. The honest result is a price list with a null benefit: the mechanism is
free, ABI-safe, and unproven. It is recorded as `adapt` in the family ledger for
exactly that reason.

**Falsified by.** A schedule whose parameter count, FLOPs or cache differs from
the uniform stack's at an equal total width — that would mean a mixture's bill is
not linear in `dFf`, and the accounting is wrong.

---

## D25 · 2026-11-28 · A score does not carry its task, and that is what the "drift" was

**Claim.** The four-width matrix is a pure function of (host, width, planting,
task, seed): re-running it in a new process, or with the hosts visited in a
different order, reproduces every column at full precision — digest
`c69dc2a6` over 32 cells in three fresh processes and three orders. The
cross-run difference v0.4 recorded as nondeterminism was a **different task
instance**: run07 scored 6 sequences × 40 tokens, run08 scored 3 × 32.

**The demonstration.** One cell, one process, one seed, nothing else changed:

| Task instance | Phi-4 @384, register at lane 0 |
| --- | --- |
| 3 × 32 tokens, digest `f830c40c` | `0.5862068965517241` (58.6%) |
| 6 × 40 tokens | `0.6871165644171779` (68.7%) |

Those are run08's number and run07's number, to the last digit, and the third
decimal is where they stop agreeing. Scoring the same cell three times in a row,
interleaved with the other task (`b, a, b, a`), gives `0.687…, 0.586…, 0.687…,
0.586…` — no state carried, nothing cached, no order effect. The full matrix run
twice in one process (natural order, then reversed) agrees cell for cell, and so
do three separate processes at natural, reversed and shuffled order.

**Why none of the four suspects was the cause.** The plausible mechanisms were an
RNG advanced by a host-dependent amount, state shared across cells, nondeterministic
iteration order, and accumulation order. The path rules out all four, and it is
worth saying how rather than asserting it:

- **No RNG is on the path at all.** `circuitAttention`, `shiftBlock`, `oneHotEmbed`
and `readoutFor` are analytic — every weight is a 1 written at a computed index —
and the task's stream is `streamFor(seed, 17)`, created fresh inside every call.
There is no shared generator to advance.
- **No state is shared between cells.** `replant` and `modelFor` build new
`Float64Array`s per call; `evaluateInduction` builds its own bucket `Map` and its
own rows; the only module-level object on the path is the FLOP ledger, which
records totals and never feeds a score.
- **Iteration order is insertion order over arrays and `Map`s built in a fixed
order**, so the buckets of the report are deterministic, and the digest sorts the
cells canonically anyway so that visit order cannot enter it.
- **Accumulation order is fixed** by loop indices, and Float64 addition is
commutative enough that even a reordering would move the last bits, not the third
decimal place.

**The fix is in the reporting, because the defect was in the comparison.** A score
did not say which sequences it was measured on, so two runs could be compared
they should not have been. Now `surgeryStudy` and `laneSweepStudy` return a `task`
signature — alphabet, seed, sequence count, length, and an FNV-1a digest of the
token stream — the run artifact prints it above the table, `assertSameTask`
throws when two studies disagree, and `node src/bench/verify.mjs` re-runs the
matrix twice and compares every column of every cell. A future change of task
size is now visible as a digest change instead of being read as drift.

**Falsified by.** The same cell scoring differently twice on one task instance, or
a digest that depends on the host order.

---

## D27 · 2026-11-28 · A size class changes the bill, not a lane verdict

> **Read with D26.** D26 is the measurement-integrity audit — its artifact is the
> corrections themselves (HISTORY correction 26, and the row in `STATUS.md`),
> which is why this is the next free number here rather than the next dated entry.

**Claim.** The architecture is measured at three size classes — `nano` (d = 96),
`micro` (d = 160, the schedule's budget) and `milli` (d = 320) — and no surgery
verdict depends on which one you ask. `run17` runs the whole suite at `milli` and
adds the matrix at the class's own **320** width: same eight host geometries, same
canonical task (`f830c40c`), same five plantings, same `measure` accounting. Every
accuracy object at 320 is byte-identical to the 384 column:

| Host | head | qDim @320 | tiling | copy | @0 | @R | @best | ceiling | cache@512 (320 → 384) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MOSAIC | 32 | 320 | 0 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 14,848 → 21,504 B |
| Qwen3 | 128 | 384 | **+64** | 63.8% | 63.8% | n/a | 100.0% | 100.0% | 526,848 → 527,360 B |
| Llama 3 | 64 | 320 | 0 | 81.0% | 81.0% | n/a | 100.0% | 100.0% | 264,704 → 527,360 B |
| Phi-4 | 96 | 288 | **−32** | 58.6% | 58.6% | **100.0%** | 100.0% | 100.0% | 1,182,208 → 1,575,936 B |
| Gemma 3 | 256 | 256 | **−64** | 46.6% | 48.3% | n/a | 100.0% | 100.0% | 264,704 → 265,216 B |
| gpt-oss | 64 | 320 | 0 | 81.0% | 81.0% | n/a | 100.0% | 100.0% | 264,704 → 527,360 B |
| StableLM | 64 | 320 | 0 | 81.0% | 81.0% | **100.0%** | 100.0% | 100.0% | 264,704 → 789,504 B |
| InternLM | 64 | 320 | 0 | 81.0% | 81.0% | n/a | 100.0% | 100.0% | 1,313,280 → 1,575,936 B |

Three of eight exact at lane R (MOSAIC, Phi, StableLM), five of five closed hosts
recovered at `r@best`, no ceiling below 100% — the same counts as every other width,
and the same three hosts. The 320 class also asks the tiling question in both
directions at once: Qwen's head set reaches **+64** past the stream, Phi's stops
**−32** short, Gemma's **−64** short — and neither direction changes a verdict.

**Read.** The rule is a property of the host's head geometry and the task, not of
the residual width, so a size class buys **no new verdict and no lost one**. What it
buys is the bill, and the bill does not scale by a single factor: the cache at 512
tokens is 88.4× from MOSAIC (14,848 B) to InternLM (1,313,280 B), against **73.3×**
at 384, and the per-host ratio from 320 to 384 runs from **0.34×**
(StableLM, 264,704 → 789,504) to **1.00×** (Qwen, 526,848 → 527,360, essentially
unchanged because its KV geometry rounds the same way at both widths). MOSAIC's own decode
cache at 8k goes 43,776 B → 1,310,208 B (**29.9×**), its FLOPs per token
4.30 × 10⁵ → 1.76 × 10⁷ (**40.9×**), for **10.5×** the parameters (93,060 →
975,755). That is the whole of what the class changes.

**What holds at `milli`, and what does not.** The organ table holds: at 2 sequences
the nine variants read 0, 0, 0, 100, 100, 100, 100, 100, 100 — the same ranking as
`nano`'s 24-sequence table, with the same rule oracle. The frequency trap holds
(additive 100 / 100 / 0 / 0, delta 100 / 100 / 100 / 100, identical to `nano`), motif
composition holds (1, 2 and 3 motifs all 100.0% at 32 tokens), arbitration holds
(100.0% in all four rows), and the accumulator's exact depth holds at 100.0%. Two
rows move and are **not** claimed as size effects: depth's forgetting and neutral
rows (12.6% → 10.5%, 2.8% → 1.2%) and the window-of-8 retrieval row (50% → 33% at
6 pairs). Both were measured on the reduced milli grid — 2 sequences against 8, 6
cases against 20 — so the difference is confounded with the grid and this entry
says so instead of choosing an explanation.

**Falsified by.** A host whose verdict differs between 320 and 384 on the same task
digest, or a conclusion that a difference between classes is a size effect while the
two classes ran different grids on it.

---

## D28 · 2026-11-28 · The size axis, written down once: three classes, one task, one column that moves

> **Superseded in part by D29.** The runs below (`run15`, `run18`, `run17`) each ran
> a *different* grid, and the two rows this entry calls "unseparated" were later
> shown to be grid artefacts: at one matched grid all three widths agree (D29). The
> axis statement below stands; its per-class grids do not.

**Claim.** Three size classes — `nano` (d = 96, `run15`), `micro` (160, `run18`) and
`milli` (320, `run17`) — have each been through the same `runAll` and the same
`surgeryStudy`, on the same canonical instance (`f830c40c`). Across those
three artifacts, computed rather than quoted by `node src/sizes.mjs --write` into
`docs/SIZES.md`:

- **What holds.** 8 of 8 hosts return the same `r@0`, `r@R`, `r@best` and ceiling at
  96, 160, 320 and 384: 3 of 8 exact at lane R (MOSAIC, Phi, StableLM) at every
  class, 0 ceilings below 100%, 5 of 5 closed hosts recovered at `r@best`. The organ
  table (0, 0, 0, 100 ×6), the frequency trap, motif composition (1 / 2 / 3 motifs,
  all 100.0%) and arbitration (all four rows 100.0%) also hold at every class.
- **What moves with width.** The bill, and not by one factor: parameters
  93,060 → 247,238 → 975,755 (**10.49×** across the axis), decode cache at 8k
  43,776 B → 223,744 B → 1,310,208 B (**29.93×**), FLOPs per token 4.30 × 10⁵ →
  2.95 × 10⁶ → 1.76 × 10⁷ (**40.91×**) — for a **3.33×** wider residual stream. The
  cache spread across hosts at the class width is 76.0× / 106.1× / 88.4×, i.e. **not
  monotone in width**, which is why it is stated per class and not as a trend.
- **What only appears at one width.** (i) Whether the head set covers the stream.
  At 96: 2 hosts tile exactly and 6 over-cover, none under. At 160: 1 exact, 6 over,
  1 under (Qwen −32). At 320: 5 exact, 1 over (Qwen +64), 2 under (Phi −32, Gemma
  −64). The regimes are different at every class and no verdict changes in any of
  them — `tiling` is a property of the pair (family head geometry, width). (ii) The
  `copy` column at Gemma moves only at 96 (48.3% against 46.6% everywhere else),
  because the copy's column arithmetic depends on the head count the width produces;
  its `@0`, `@R`, `@best` and ceiling do not move. The softcap gap D19 measures is a
  two-class fact, not a three-class one.
- **What is confounded with the grid.** `micro` and `milli` run reduced grids, so
  two rows that differ between classes differ where the case count does: depth's
  forgetting and neutral rows read 12.6% / 2.8% at 8 sequences (nano, micro) and
  10.5% / 1.2% at 2 (milli); the window-of-8 retrieval row reads 50% (20 cases),
  30% (10) and 33% (6) at the same 6 pairs. Neither is claimed as a size effect.

**Read.** The lane rule has no width term, and that is now checked at four widths and
three classes on one digest — the no-phantom-drift rule applied to width: a
difference between classes is a size effect, a grid effect, or nothing, and the page
that states them separates the three instead of choosing the flattering reading.

The axis also retires a claim this collection used to make implicitly. `micro` was
quoted from an older run (`run39`) whose surgery section predated the four-width
sweep and whose harness predated the class study; it is now `run18`, produced by the
same code as the other two, and its numbers are the ones the docs quote (correction
33).

**Falsified by.** A lane verdict that differs between classes on one digest, or a
class whose declared grid is not the grid its studies ran.

---

## D29 · 2026-11-28 · At a matched grid, nothing moves with width

**Claim.** All three classes now execute **one identical grid** — `MATCHED_GRID` in
`src/bench/suite.mjs`: induction 2 sequences / 2 trap cases, retrieval 6 cases over 2
pair counts, arbitration 2 cases, depth 2 sequences, motifs 2 × 32 — on the canonical
instance (`f830c40c`). Three dated runs, each through the same `runAll` /
`surgeryStudy` / `sizeClassStudy` path and 251 measures: `run19` (`nano`, 96),
`run20` (`micro`, 160), `run21` (`milli`, 320, current). Spend 3.131 / 3.393 /
4.571 × 10¹⁰ — 52.2% / 56.5% / 76.2% of the 6 × 10¹⁰ ceiling — with 0 refusals and 0
GPU seconds. At equal case counts every study row is identical across the three:

| Study | 96 | 160 | 320 |
| --- | --- | --- | --- |
| induction organ table (9 variants) | 0, 0, 0, 100, 100, 100, 100, 100, 100 | same | same |
| frequency trap (4 repeats, additive / delta) | 100/100, 100/100, 0/100, 0/100 | same | same |
| exact depth (accumulator / forgetting / neutral) | 100.0% / 10.5% / 1.2% | same | same |
| motif depth 1 / 2 / 3 | 100.0% / 100.0% / 100.0% | same | same |
| arbitration (4 rows) | 100.0% ×4 | same | same |
| retrieval (5 variants × 2 pair counts) | 100/100, 100/33, 100/100, 83/50, 100/100 | same | same |
| window-of-8 retrieval at 6 pairs | 33.3% | 33.3% | 33.3% |

**Resolution bound.** The matched grid measures 6 retrieval cases, so it resolves 66.7 points: `window only (W=8) @ 6 pairs` runs 16.7%–83.3% across 8 draws. Read the 6-case number as a direction, not a size; `run15`'s 20-case grid is the artifact to quote for a magnitude.

**What this retires.** Three rows were published as "moves with width" — depth's
forgetting row (12.6% / 12.6% / 10.5%), depth's neutral row (2.8% / 2.8% / 1.2%) and
the window-of-8 retrieval row (50% / 30% / 33%). They were **grid artefacts**: the
per-class grids ran 8 / 8 / 2 depth sequences and 20 / 10 / 6 retrieval cases, and
at one matched grid all three widths return 10.5%, 1.2% and 33.3% respectively. The
claim that survives is stricter and simpler than D28's: **no measured behaviour of
this architecture moves with width at all. Only the bill does** — and the bill does
not move by a single factor either (cache spread 76.0× / 106.1× / 88.4× across the
three class widths, 73.3× at the 384 canvas).

**What it costs.** Comparability was bought by making every class run the grid the
largest class can afford: `nano` gave up 22 of its 24 induction sequences, 14 of 20
retrieval cases, half its pair counts, 10 of 12 arbitration cases, 6 of 8 depth
sequences and most of its motif study; `micro` gave up rather less; `milli` gave up
nothing. `nano`'s full-grid numbers remain in `run15`, superseded as canonical and
never deleted — the full-grid evidence is thinner in the *axis*, not gone from the
record.

**What it does not establish.** A width effect **smaller than this grid's
resolution**: the matched grid is deliberately thin, so it rules out a difference
above the grid's noise rather than measuring below it. A finer axis needs a
class-independent way to make the suite cheaper, or a larger ceiling — not a return
to per-class grids, which is what produced the artefacts this entry retires.

**Falsified by.** A study row that differs across classes at a matched grid, or a
class whose declared grid differs from what its studies ran.

---

## What is missing, and what it would take

The goal was "the smartest LLM from scratch". What this foundry establishes is a
**capability floor** and a **price list**: four primitives (induction, unbounded
counting, key→value recall, conditional dispatch) are expressible with no
learning at all, and the ladder says what a full-size model of this shape would
cost. What it does not establish — and cannot, under the constraint — is
*knowledge*: a model that has read anything. That needs a training run of the size
the ladder describes:

| To get | Needs | Blocked by |
| --- | --- | --- |
| Language quality at 0.5B | ~10¹⁹ FLOP of training (Chinchilla-class, ~20 tokens/param) | the GPU budget, by 9 orders of magnitude |
| A learned router | the same run | as above |
| A fair comparison to any named family | their checkpoints and their evals | no weights here, and none may be copied |
| A safety claim | a model that knows something to misuse | as above |

The honest summary: this foundry can tell you *which organ buys which primitive at
what price*, and it can tell you what a full model would cost. It cannot tell you
that such a model would be smart. Anyone who claims otherwise from a
gradient-free construction is selling something.
