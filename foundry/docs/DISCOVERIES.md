# Discoveries

Every entry is dated, states the claim, the method that produced it, the number,
and what would falsify it. Nothing here is quoted from a paper: these are
measurements of this foundry, on this laptop, reproducible with
`node src/bench/run.mjs`. Where a result matches the literature, that is noted —
and the note says "matches", not "confirms".

All numbers: preset `nano` unless stated; run `2026-11-28-run05`; `results/` holds
the JSON. D7, D15, D16 and D17 are the dispatch family: D7 is top-1 at `nano`, D15
is top-2 at `micro`, D16 scores the top-2 bucket in answers, D17 prices the rules
that fill it and finds the floor, and each says so in its method. Entries D1–D12 were first measured in `run11` and are re-measured in
every run since, which is why their tables now carry the numbers of the current
model rather than of the one they were written on.

---

## D1 · 2026-11-27 · Induction needs a shift before it needs a memory

**Claim.** In a stack whose query and value read the token identity, an induction
circuit exists only if the *key* is a function of the previous token. No amount of
memory capacity substitutes for the shift.

**Method.** Nine variants, identical shape (93,060 parameters), differing only in
which organs carry constructed weights; 24 sequences of 96 tokens from a
deterministic automaton over 26 letters; scored against the rule (the token that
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

**Method.** 8 sequences of 128 tokens over `(` and `)`, depth read by a fixed
probe on the depth register and rounded; compared with ground truth at every
position. The window figure is *analytic*: the fraction of positions whose depth
is fully accounted for by the last 24 tokens, computed from the sequences.

| Variant | exact | max error | depth ≤ 8 | 9–24 | 25+ |
| --- | --- | --- | --- | --- | --- |
| accumulator, γ = 1 − 2e−9 | **100.0%** | 0.000 | 100% | 100% | 100% |
| forgetting, γ = 0.98 | 12.6% | 19.374 | 26% | 0% | 0% |
| neutral | 2.8% | 31.000 | 5.8% | 0% | 0% |

Window bound (analytic, W = 24): **21.6%**.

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

**Method.** Key→value lists with unique keys, query last, 20 cases per size;
accuracy of the final prediction.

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
