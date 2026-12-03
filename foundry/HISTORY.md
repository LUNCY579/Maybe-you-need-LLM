# History

Dated record of what changed in this foundry, why, and what the evidence was.
Append-only. Every run id named here has a JSON and a Markdown file in
`results/`, and a row in `results/ledger.md`.

---

## 2026-11-27 · v0.1 — the foundry is built

**Built.** The architecture specification (`ARCHITECTURE.md`), the forward pass
(`src/model.mjs`), the four organs, the weight synthesiser, the accounting
module, the benchmark suite, two GPU kernel designs, and three test files. Zero
dependencies; `node` and nothing else.

**Measured (run01–run03).** Induction at chance, retrieval working, depth exact,
MoE exact. Two of those four were the model's, and two were the *task's* — which
took the rest of the day to separate.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 1 | A neutral block was built without a norm gain | `TypeError` on the first variant of the ablation | neutral blocks carry an identity gain | run01 fails, run02 runs |
| 2 | The induction task used i.i.d. letters, so its *rule* was at chance | rule oracle 9.9% ≈ chance 10%: the data, not the model, was noise | a deterministic automaton, with the rule oracle reported beside every accuracy | run05, rule oracle 100% |
| 3 | The automaton used an arbitrary function, which lands on a fixed point and repeats one token for ever | a third of positions were free (P(next = current) = 0.307) | a derangement: no fixed points, one long cycle | run05, 0% free positions |
| 4 | Partial RoPE rotated the token register, so content could not match across positions | retrieval 85/75/85/95 where the same circuit without rotation was 100% | `rotaryDim = 0` for constructed models, and the cost measured as its own experiment | run05, D5 |
| 5 | The gate was additive, so a repeated bigram swamped the last write | the frequency trap answered the *frequent* bigram at k ≥ 4 | the delta rule, with `β` on the weights rather than the config | run05, trap 0% → 100% |
| 6 | The trap read its prediction at the wrong position (the answer, not the trigger) | 100%/100% on a task designed to separate the two memories — a result too good to be true | predict at the trigger token | run05 |
| 7 | Values were unnormalised, so an organ's voice scaled with its neighbours | the same weight produced answers of 27.5, 30.1 and 44.3 | v-norm at the interface | D6 |
| 8 | A 92,772-parameter model was described as if all of it were doing work | 99.1% of the weights were zero by construction (824 / 92,772 — the entry said 98.9% until v0.2's audit) | report held *and* non-zero in every table | run11, 824 / 92,772 |

**Result (run11, `nano`).** Induction 100% (chance 3.8%, rule oracle 100%),
retrieval 100% to 24 tokens (window of 8: 40%), depth exact at 100% with max
error 0.000, dispatch pure at 100% for 40% of dense FLOPs, cached decode identical
to prefill (0.00e+0). Suite cost 1.02 × 10¹⁰ FLOP, 0 GPU seconds.

**Tests.** 17 passing: eight invariants (online softmax equals naive, cached
decode equals prefill, causality, equal-parameter ablation, latent KV at full
rank, finiteness, the register-map width check, the budget), seven circuit floors,
two kernel-algorithm checks.

**Recorded.** `results/2026-11-27-run01..run13.{json,md}` and `results/ledger.md`.
The superseded runs are kept: run03 has the broken task in it, and a history that
deleted its wrong results would be a worse history.

---

## 2026-11-27 · v0.2 — the pair arbitrates, and the code loses weight

**Built.** A fused retrieval organ (`src/organs/hybrid.mjs`) that holds the window
organ and the linear organ in one block, runs them on the same normalised input,
and **arbitrates** between their votes per position instead of adding them. The
motif became three stages (`shift → pair → mixture`), the architecture document's
contradiction about where the shift sits was fixed, and a sixth benchmark task was
added whose only purpose is to make the two organs disagree.

**Cleaned.** A read of the whole tree with fresh eyes removed 13 exported helpers
nothing called (`matGet`, `blockMap`, `spectrum`, `argmax`, `projectAll`,
`randomUnit`, `identityConv`, `decayingDepthLinear`, `moeActiveFlopsPerToken`,
`presetReport`, `filled`, `matSet`, `scaleMatrix`), the duplicate `kernel` field in
the conv weights (which was also being counted twice by the parameter ledger), the
unreachable `ffn` organ, and three config fields the forward pass read but nothing
set (`tied`, `logitGain`, `softcap`). The spectral initialiser's four special cases
became one recursive pass. Run numbering was also fixed: it counted files rather
than the highest id, so every run since run24 stepped by two (26, 28, 30…).

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 9 | The cache was charged per token for organs that are not per token: the conv history (768 B × 8,192) and, once fused, the O(1) linear state (302 MiB) | cache at 8k read 6.04 MiB and *grew* to 24.04 MiB at 32k, which is what a Transformer does and not what this design does | scale each organ's cache by what it spans | run34, 43 KB flat; D14 |
| 10 | The queued collision task measured agreement, not conflict | with the copies outside the window and the last write inside, the window sees exactly the write the delta memory keeps | copy the key *inside* the window, so the window's vote is a plurality and the memory's is the last write | run34, disagreement 0% → 100%; D13 |
| 11 | "Equal parameters" was not equal: norms were uncounted in the total and counted twice in one layout's non-zero figure; scalars were counted as weights | the two layouts read 1,016 and 823 non-zero weights | count norm arrays wherever they live, and only arrays | run34, 1,108 and 1,108; D14 |
| 12 | The motif drew the shift third and the prose called it first | the constructed circuits put it first, so nothing failed and the contradiction survived — until the motif and the code had to agree | the motif is the code's order | ARCHITECTURE.md §1, SURGERY.md §2.4 |
| 13 | `docs/KERNELS.md` still quoted the v0.1 throughput (4,381 / 1,822 / 466 tokens/s) after the motif changed | a sweep of every comma-grouped number in the docs against the results JSON | re-point the figures at the run, and say that wall clock is the one column that does not reproduce | run41, 5,958 / 2,400 / 640 |
| 14 | The size table quoted three presets' parameters and caches and **no results file held them** | the same sweep: the figures were computed once in a shell | a `presetStudy` in the suite records them on every run, and `--sizes` prints them | run41, `sizes.presets` |

**Audited (layer counts).** `layers` is read by one thing: the motif model. With
a three-stage motif, depths 4 and 10 end mid-motif, so the presets were changed to
1, 2 and 3 motifs (3, 6, 9 blocks) and the guard makes any other depth a loud
error instead of a silent dangling organ. Measured rather than argued: four layers
build `conv → pair → moe → conv`, 388,936 parameters, second conv with no reader.

**Dispatch under capacity.** The MoE study reported imbalance and stopped, which
left the claim unanswerable: 1.60× is only a shape until a bucket has a ceiling.
At GShard's factor of 1.00 a bucket is 16 tokens per expert, and the dispatch
drops 86 of 768 tokens (11.2%) — 17.2% and 19.0% of the two large classes against
0.6% of the vowels — and the smallest factor that drops none is 2.00, so the
imbalance costs half again the capacity in headroom. The cost of buying it back
is measured too: served FLOPs fall from 40.0% of dense to 35.5%. The rule is
applied to the assignments the organ made, never inside the forward pass, so the
answer the model computed still exists and the policy stays visible as a policy.
What is not measured there: what a dropped token costs the answer — at top-1 every
assignment carries the whole token, so the count is the cost and the top-2 study
below is where a token has two assignments to lose.

**Cut from that table.** Two of its columns could not say anything. At top-1
every gate normalises to 1, so the gate mass a bucket drops was the token count
again, and the 4.00 row repeated the lossless 2.00 row to every decimal. Running
the study at a top-2 preset was tried and does not rescue it: the class plant
leaves the unplanted router rows at zero, which a sigmoid reads as probability
0.5, so each token's second slot is a tie broken by expert index — a measurement
of the tie-break, not of the router. The gate-mass column and every factor above
the lossless one are gone, and the per-expert drop counters are now sized from
the expert count instead of from the class list.

**A plant for top-2, and what the gate mass is for.** The cut left one question
open: could a top-2 study bring the gate-mass column back with something behind
it? It could, and it took two things. First a plant: `plantPairRouter` gives each
of four classes two experts — its roster split alternately into halves — and
routes a token in class `c`, half `h`, to its own `2c + h` and to `2c' + h`, the
same half of the next class round the ring. Every other row for that token is
demoted, so the second slot is a decision rather than a tie, and the two logits
are written divided by the RMS normaliser's gain: a one-hot reaches that
normaliser at √d and would otherwise saturate both sigmoids to 0 and 1, which is
the top-1 degeneracy again by another route. At `micro` the plant routes 100% of
assignment pairs and 100% of primaries as planted, at 1.91× imbalance and 33.3%
of dense FLOPs, with the primary carrying 62.7% to 79.5% of a token's routed
weight. Second, a rule: a bucket that drops by arrival order sheds exactly the
same number of assignments as one that keeps the heaviest gate — each expert
loses `max(0, load − capacity)` either way — so the count is the dispatch's and
only the mass belongs to the rule. At factor 1.00 both drop 153 of 1,536
assignments; FIFO loses 10.0% of the routed gate mass and leaves 34 tokens with
no expert, heaviest-first loses 4.7% and leaves none. Stated with it, so the
column is not over-read: under a rule that ignores the gate the mass rate is the
count rate (27.6% against 27.7% at factor 0.75), because every token's two gates
sum to 1. The column has content only where the rule can see the gate.

**The cost of a bucket, in answers.** That table still named its own gap: the gate
mass is a proxy, and nothing in it says whether a dropped assignment costs the
model an answer. Closing it took a readout on the dispatch and a counterfactual
forward pass. `plantAnswerExperts` gives each expert a signature token in the
answer register and a readout that copies the register into the token block, so the
mixture's expert outputs become a next-token vote; the signatures are chosen so no
token is its own answer, because a token that loses both assignments keeps only its
own one-hot and would otherwise be right by accident. Intact, the model answers a
token's successor at 100.0% of 768 positions against 3.2% chance. Then every row of
the dispatch table that sheds anything is replayed as a real forward pass with that
row's mask applied inside the mixture (`drop` on `moeForward`, `withDispatchMask`
in the model): the flagged assignments contribute nothing and their gate mass is
lost, not redistributed. The answer is not a rescoring of the mass. At factor 1.00
arrival order misanswers 79 of 768 (10.3%) while heaviest-first misanswers none,
although it still sheds 4.7% of the gate mass — every assignment it sheds is the
partner's, and the answer is the primary's. At 0.75 the same comparison is 217
(28.3%) against 11 (1.4%). Every answer survives exactly when its heavier
assignment does (100.0% against 0.0%). The lossless row is not replayed: its mask
is empty, and a floor asserts an empty mask is bit-identical to the intact pass.

**Reviewed, and cut back.** That first version replayed every bucket row inside the
forward pass and printed three columns: accuracy, MRR, and the kept/dropped split.
A review with fresh eyes asked what the columns were, and the answer was the same
statement three times. Splitting the 768 positions by which assignment survived
gives, at factor 0.75 under arrival order, 479 of 479 and 72 of 72 correct when the
heavy assignment lived, and 0 of 82 and 0 of 135 when it did not; MRR took three
values (1, ½, ⅓) decided by the same two bits; and the accuracy was one minus the
heavy-assignment loss rate at every row of both rules. So the six replays — a
quarter of the suite, 4.5 × 10⁹ FLOP — bought a restatement of the mask. They moved
into the floor, which now replays every tabulated row of both rules and asserts
that accuracy is one minus the heavy-assignment loss rate, that no token which
keeps it loses the answer and none which loses it keeps the answer, and that a row
shedding only partners still answers everything. The suite keeps one derived
column plus the intact accuracy, and drops MRR, the split and the kept/dropped
counts. The run got cheaper, not weaker: 1.73 → 1.27 × 10¹⁰ FLOP and 60 → 59
measurements, and what the readout still buys is the attribution — it is what
establishes that the cost is the *heavy* assignment and not the token.

**Result (`2026-11-28-run02`, `nano`).** Induction 100% (rule oracle 100%), retrieval 100% to 24
pairs' distance, depth exact at 100% with max error 0.000, dispatch pure at 100%
for 40% of dense FLOPs, cached decode identical to prefill (0.00e+0), and on the
collision task 100% disagreement with the policy at 100% and the sum at 100% *only*
while its gain ratio stays under 2 (0% at 2 and 4, where the policy stays at 100%).
The sum keeps 56.5% of its vote mass on the answer it gives; the policy keeps
82.6%. At top-2 the bucket is priced in answers: 10.3% of 768 answers are lost
under arrival order at a factor of 1.00 against 0.0% under heaviest-first, on the
same 153 dropped assignments. Suite cost 1.27 × 10¹⁰ FLOP in 59 measurements, 0
GPU seconds.

**Asked for a third drop rule, same day.** The request: keep each token's heavier
assignment, shed the light one, and compare answer loss and served FLOPs against
arrival order and heaviest-first at the same factors. A probe answered half of it
before any code moved — on the top-2 plant the rule changed no assignment at any
factor — so it was implemented as `order: 'token'` and the study measures the tie
instead of asserting it. Two instruments came with it. The first is the heavy
mask: every row now prints `heavyDropped`, the count the answers actually follow,
beside `heavyDropFloor = Σ_e max(0, heavy_e − capacity)`, the number any order must
lose. The second is `globalCapacityDrops`, which keeps one token budget instead of
eight buckets. The numbers: at 0.75 arrival order sheds 217 heavy assignments and
206 of those are above the floor, heaviest-first and the token rule shed exactly
the 11 the bucket forces, and the global budget sheds none and costs no answer, on
25.0% of dense FLOPs against the 30.0% heaviest-first needs at 1.00 to reach the
same zero — paid for by a peak bucket of 18 where the factor reserves 12. So the
ordering has a floor and these rules sit on it; what is left to buy is the bucket's
shape, not the rule's choice.

**Cut, same day: a repeated row and a restated column.** The request was two cuts
and a refactor. The global-budget rows above its lossless factor repeat the same
row — at 1.25 and 1.50 it drops zero assignments, zero heavy ones, zero gate mass
and zero of every class, so it prints the 1.00 row again — and the heavy-floor
column restates the heavy count, because the three rules that reach the floor (11
at a bucket of 12) print it on that column's number. Both are the two shapes
run43 and run45 were superseded for: a factor row repeating the lossless row, and
a column repeating another column. So the study now applies to the global budget
the rule it already applied to the per-expert block — tabulate to the policy's own
lossless factor and stop — and the floor is a sentence in the read, 11 forced
against arrival order's 217, with the 206 above it as the measure of what an
ordering wastes. `heavyMask` builds the heavy mask and its per-expert count once
for both policies, `dropTally` turns any assignment-level drop mask into every
count either policy reports, and the two policies now differ only in how they
fill a mask. That last change moved one number in its final digit and no other:
the global budget summed gate mass in ranked order while the per-expert rules
summed it in assignment order, and one tally can only do it one way, so 0.75's
global mass reads 90.4870182279628 where run03 had 90.48701822796279. The run is
worth doing anyway, because the tables are shorter by two rows each and a column
and the numbers under them are the same numbers.

One repetition survived that pass, one factor down: at 1.50 the three per-expert
rules print rows that differ only in the rule label, because a bucket wide enough
for every expert cannot care how it is filled. So a factor whose rules render the
same cells is collapsed to one `every per-expert rule` row — what `BENCHMARKS.md`
had already printed — and the renderer decides it by comparing the rows it was
about to print rather than by naming 1.50. That is `2026-11-28-run06`, and its JSON
is run05's field for field apart from the timestamp, the wall clock and the RSS:
another run because the record is dated, not because a number moved.

**Tests.** 32 passing: ten invariants (online softmax, cached decode, cached
decode through the fused pair, causality, equal-parameter ablation, latent KV at
full rank, cache flatness, finiteness, the register-map width check, the budget),
twenty circuit floors, two kernel-algorithm checks. Six of the floors belong to
the dispatch plants: that every token's assignment pair is the planted one and its
two gates are unequal; that the two drop rules shed the same count while losing
different gate mass; that dropping the heavier assignment turns every answer into
the partner's token, while no token is its own answer; and that an empty mask is
bit-identical to the intact pass and a replayed bucket costs an answer exactly
when it takes the primary, at every tabulated row of both drop rules; that the
token rule sheds the same heavy assignments as heaviest-first at every factor and
that heaviest-first attains the heavy floor while arrival order does not; and that
a global budget reaches answer-lossless at a smaller factor than a per-expert
bucket, at a peak bucket larger than the cap it forgoes; and that each table stops
at the factor above which it can only repeat its lossless row.

**Recorded.** `results/2026-11-27-run26..run46.{json,md}` and
`results/2026-11-28-run01..run06.{json,md}`. Runs 26, 28 and 30 are
kept although two of them hold the cache bug and one an unequal parameter table:
they are the runs in which the errors were visible.

---

## Queued for the next pass

Ordered by what would change a decision, not by what is easy.

1. ~~**A collision task.**~~ Done in v0.2, and the version queued here was wrong:
   with the second occurrence *inside* the window the two organs agree, so the
   task measured nothing. The shipped task puts every occurrence inside the
   window. `docs/BENCHMARKS.md` task 6.
2. ~~**A capacity-aware dispatch study.**~~ Done in v0.2, and it made the claim
   sharper rather than weaker: at a capacity factor of 1.00 the `nano` dispatch
   drops 11.2% of its tokens, 17.2% and 19.0% of the two large classes, and the
   smallest lossless factor is 2.00. `docs/BENCHMARKS.md` task 5.
3. ~~**Latent KV at a rank chosen for the register, not for the width.**~~ Done in
   v0.15, and the rank was the register's rather than the 31 the queue guessed: a
   code built on the lanes the circuit uses is exact at 26 of a 32-lane head, while
   the same rank taken as a prefix needs 27 (`docs/FRONTIER.md`, `cache:latent`).
   The queue's premise was the part that was wrong — `latentRank = 0` was not
   "compression is incompatible with a constructed circuit", it was that a prefix
   is a guess about where the circuit put its one-hot.
4. ~~**A micro-benchmark of the linear organ's state update** against the window at
   equal accuracy, to put a number on "O(1) state" beyond the cache column.~~ Done
   in v0.17 (`cost:state`): 110.6 kFLOP per token and 36.0 KiB against the window's
   55.3 and 8.0, flat at 1k / 8k / 32k — so at a 32-token span the memory is the
   *expensive* organ, and what it buys is independence of the span. The wall clock
   is recorded in that entry and deliberately not on the page.
5. **A second vocabulary size**, to check that the register map's overlap with the
   head width is not doing hidden work at V = 31.
6. **The CUDA kernel, compiled** — deliberately out of scope until a machine with
   an accelerator is in the budget. The reference and its tests are the parts that
   can be done honestly here.
7. ~~**A second arbitration signal.**~~ Done in v0.16 (`arbitrate:freshness`), and
   it retired the queue's premise: the age rule and the share rule name the same
   token on all 30 cases built to separate them, because a full-overwrite memory
   reads back its newest write alone and the freshest nominee is therefore also the
   purest. The predicted price was wrong in the model's favour — age is read from
   the input's token register, so the rule needs no write time in the state and no
   cache at all.

---

## 2026-11-28 · v0.3 — the family ledger, and a surgery that is measured rather than described

**Built.** Three things, all of them answering the same question — *what can
actually be combined between families, and what only looks combinable?*

1. **The family ledger** (`src/families.mjs`, 26 families, 33 mechanisms):
   every family in the donor pool, graded `adopt` / `adapt` / `watch` / `reject`,
   with each mechanism stated as reads → writes → cost. `docs/FAMILIES.md` is
   generated from it and a test fails if the page and the file disagree — the
   same discipline as the collection's own index. Nine adopt, two adapt, ten
   watch, five reject.
2. **The surgery** (`src/surgery.mjs`): six hosts at one residual width — the
   geometry each family publishes (head width, query/KV group, window, softcap,
   sink, rotation), scaled to a shared ABI — and one induction circuit planted in
   each of them four ways: a lane-aligned **copy**, a **re-plant** at lane 0, a
   re-plant at lane `rotaryDim`, and a **ceiling** with the rotation off.
3. **The motif study** (`suite.motifStudy`): the same circuit stacked 1, 2 and 3
   motifs, which is the depth question the width sweep never asked.

**Measured (run07, 82 measures, 2.35 × 10¹⁰ FLOP, 0 GPU seconds).** The six-host
table is in `SURGERY.md` §4 and D18–D20; the depth table is D21. In one line: a
transplant is refused by the host's **positional rotation** and by nothing else.
Phi holds the register in 48 unrotated lanes and scores 100.0%, and the same
geometry with the register at lane 0 scores 68.7%. Qwen's head is 128 lanes wide
and has *no* lane to give. Every host reaches 100.0% with its rotation off, so the
failure is an interface failure and not a capacity one. At one width the geometry
charges 1.27× on parameters, 1.49× on FLOPs and **72×** on decode cache.

**Architecture.** `ARCHITECTURE.md` §8 states the resulting rule —
`rotaryDim + register_width ≤ headDim` — and the fact it exposes: MOSAIC-nano
satisfies it by exactly one lane (31-lane register, 32-wide head), so the
vocabulary is a width constraint and not only a vocabulary.

**Kernel.** A third GPU kernel, `mosaic_pair_fused.triton.py`: the arbitration
between the window and the linear vote as one epilogue, removing two `T × d`
buffers per layer. Authored, never compiled. Its algorithm is verified as a second
implementation of the organ's own arithmetic (`pairFusedEpilogue`, equal to
`< 1e−12`), which is the only part of it that can be verified here.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 15 | `windowConfig` describes geometry, not width; the transplant read the width off it | every host's matrices came out empty, and the copy scored **0% on the one host whose geometry it matched exactly** — a control that falsifies itself | take the width from the register (`bias + 1`) and say why in the comment | run07, copy 100.0% on the control |
| 16 | The ceiling column re-wrapped a re-plant whose `rotaryDim` override was then thrown away by the host config | the "rotation off" control would have measured a rotation | build each column with one `replant(host, {laneOffset, rotaryDim})` call, so the model and its geometry cannot disagree | run07, ceiling 100.0% on all six |
| 17 | The study's `interfaces` list inferred failure from `window < span`, and flagged MOSAIC's 24-token window on a task it scores 100% on | a table whose "failing interface" column contradicts its own accuracy column | list only what *differs* from the donor, and report the window, softcap and sink as `scheme` — carried, and shown harmless by the ceiling | run07, MOSAIC `interfaces: none` |
| 18 | `docs/KERNELS.md` said the linear organ needs no kernel, which stopped being true when the pair got an epilogue | a claim that a new file contradicts | the recurrence still needs none; the *pair* does, because its cost is its interface | KERNELS.md §1 |

**Tests.** 40 passing, up from 32. The eight new ones: the family page is the
ledger; every family states a mechanism as reads/writes/cost; the lane rule
(`headDim − rotaryDim ≥ 31`) and which four hosts fail it; a copy into its own
geometry is bit-exact and scores 100%; the lane offset is the whole difference
under a rotation (Phi, 68.7% → 100.0%); every host's ceiling is exact; a head
narrower than the register refuses it loudly; and the fused epilogue equals the
organ to `< 1e−12` and is invariant to a vote's gain.

---

## 2026-11-28 · v0.4 — the rule at four widths, and the two places it was wrong

**Built.** The surgery was one measurement at one residual width, which made the
central claim of `ARCHITECTURE.md` §8 an artifact of a single geometry until it
survived other sizes. Three things changed.

1. **The sweep** (`src/surgery.mjs`): eight hosts at **128, 200, 384 and 512**.
   200 is not a multiple of any host's head width, so the head set over- or
   under-covers the residual stream and the output projection is not square. Two
   hosts were added as a bracket on the 31-lane threshold — StableLM (32 unrotated
   lanes) and InternLM (30) — and a fifth planting, `replant@best` (lane
   `headDim − 31` when the head has no unrotated window), so a closed host reports
   a number instead of an `n/a`.
2. **The lane sweep** (`laneSweepStudy`): the register walked up each head one
   offset at a time, beside the per-token rotation `θ(L) = base^(−2L/headDim)` and
   its accumulation over the task. This is what explains the counterexamples
   instead of filing them.
3. **The width schedule** (`src/schedule.mjs`, `widthScheduleStudy`): OpenELM's
   per-layer feed-forward width, in three shapes at an equal total width, priced in
   parameters, FLOPs, cache and residual RMS.

**Measured (run08, 229 measures, 3.61 × 10¹⁰ FLOP, 0 GPU seconds, 0 gradient
steps).**

- **The rule has no width term.** 12 of 32 host-width cells are exact at lane R and
  they are the same three hosts at every width; no host fails with its rotation off
  at any width. The residual width decides how many heads carry the answer, not
  where inside a head the register sits (D22).
- **The rule is sufficient, not necessary.** All twenty closed cells recover to
  100% at the last legal lane. v0.3's "structurally closed" was too strong (D22).
- **The boundary is a band.** Every cell at `θ·(T−1) ≤ 0.727 rad` is exact and the
  fastest lane is inexact everywhere, but four cells at 2.300 rad are still exact,
  so the knee depends on the head's frequencies (0.73–2.3 rad) rather than on a
  single threshold (D23).
- **The schedule is free.** At an equal budget the three shapes are identical to the
  byte in parameters, FLOPs and cache, and differ by 1.3% of residual RMS at the
  output. It is `adapt` in the ledger because the benefit needs a training run
  (D24).

**Architecture.** §8 now carries the measured form: the sweep table, the two
branches (exact lane rule; slow-lane rule), why the width cannot enter the rule
(the circuit addresses `(head, lane)`, and a partial head is one more place the
answer is written), the correction to "structurally closed", and the schedule as
the one ABI-compatible borrowing.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 19 | The KV count was derived as `round(heads / group)` | 8 query heads over 3 KV heads at width 512, so the organ's `floor(h / (heads/kvHeads))` read past the KV buffer: NaN, and **0% including the rotation-off ceiling** — a counterexample that zeroed its own control | walk the count down to a divisor, which is what a family does (8/2, not 8/3), and refuse a non-dividing layout in `windowConfig` | run08, all 32 ceilings 100.0% |
| 20 | "A family which rotates its whole head cannot receive a hand-built circuit at all" | twenty closed cells also scored 100% — five hosts × four widths — at the last legal lane | the rule is a **guarantee**; §8 states two branches and the band between them | D22, D23 |
| 21 | `registerLanes` used `headDim − rotaryDim`, but `ropeInPlace` rotates lane *pairs* | an odd `rotaryDim` counted one lane as free that the rotation moves | count effective lanes: `2 · ceil(rotaryDim / 2)` | `test/transplant.test.mjs`, the bracket pair at 32/30 |
| 22 | The schedule study built its models with a neutral mixture (all-zero expert weights) | all three schedules reported the same residual RMS to 15 digits — a comparison of two identical models | fill rectangular operators at `1/sqrt(fan-in)` behind a flag, and use four mixtures so the shape has somewhere to go | run08, the schedules differ by 1.3% |
| 23 | `families.mjs` imported `SURGERY_D` after the sweep replaced it with `PRIMARY_WIDTH`, and printed heads for a fixed width | the page's q/kv column would have been a constant across a sweep | resolve each host at `PRIMARY_WIDTH` through `hostAt`, the same function the study uses | `node src/families.mjs --check` |

**Tests.** 46 passing, up from 40. New: the sweep tests four widths, one of them a
non-multiple of every head width, and both directions of partial tiling; the KV
count is refused when it does not divide; a copy into its own geometry is exact at
every width; the rotation and not the width decides, in all 32 cells; accuracy is
monotone in the lane offset on every rotated host, and every cell at ≤ 0.75 rad is
exact; the three schedules are mirrors, spend the budget exactly, and cost
the identical parameters, FLOPs and cache; and `accountShape`'s uniform path is
unchanged by the per-layer branch.

---

## 2026-11-28 · v0.5 — a score does not carry its task

**Built.** The reproducibility defect v0.4 recorded is closed, and the diagnosis in
that entry was wrong in a way worth writing down: the drift was never in the
process.

1. **The root cause.** run07 scored **6 sequences × 40 tokens**; run08 scored **3 ×
32**. Phi-4 at 384 with the register at lane 0 is `0.6871165644171779` on the first
and `0.5862068965517241` on the second — run07's 68.7% and run08's 58.6%, to the
last digit. Scored three times in a row and interleaved with the other task, each
instance reproduces itself exactly, so there is no state to carry: the two runs
were never measuring the same thing.
2. **The task is now part of the identity.** `surgeryStudy` and `laneSweepStudy`
return a `task` signature — alphabet, seed, sequence count, length and an FNV-1a
digest of the token stream — the run artifact prints it above the table, and
`assertSameTask` throws rather than let two studies be compared when it differs.
   This is the actual fix: the numbers were reproducible; the *comparison* was not
   checked.
3. **`src/bench/verify.mjs`.** The whole four-width matrix, twice, with the host
   order an argument (natural / reversed / shuffled), comparing all ten columns of
   every cell at full precision and printing one digest. A fixed permutation is
   written down so the shuffle is reproducible too.

**Proved.**

- One process, natural then reversed order: digests `c69dc2a6` and `c69dc2a6`, 32
  cells identical at full precision, 3.593 × 10¹⁰ FLOP of the 4.0 × 10¹⁰ ceiling.
- Three fresh processes at natural, reversed and shuffled order: one digest,
  `c69dc2a6`, task `f830c40c`, 32 cells each.
- run09 against run08, cell by cell: **0 differences** across 32 surgery cells, 39
  lane cells and the whole schedule table, including parameters, FLOPs and cache.
- A cell re-scored twice in one process, a width order reversed, and a lane sweep
  with the hosts reversed: all identical (`test/reproducibility.test.mjs`).

**No ceiling was raised.** One full pass is 1.8 × 10¹⁰, so two fit in a process;
the cross-process check needed three passes and therefore three processes, which is
the stronger test anyway. `BUDGET.maxFlopsPerRun` stays at 4 × 10¹⁰ (since raised to
6 × 10¹⁰ — correction 28) and the CPU-only, zero-gradient constraint is untouched.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 24 | The cross-run caveat in D22 said the lane-0 scores were "not reproducible between run07 and run08 with the same hosts, task and seed" | they were not the same task: run07 ran 6 × 40 tokens, run08 3 × 32, and the two files said so in their own `sequences`/`length` fields | a score now carries its task: `task` signature with a token-stream digest, printed in the artifact, enforced by `assertSameTask`, and re-runnable with `verify.mjs` | Phi lane 0 = 0.6871165644171779 (6×40) and 0.5862068965517241 (3×32); three orders, three processes, digest `c69dc2a6` |
| 25 | `run.mjs` wrote a results JSON for a partial study (`--sizes`, `--ablations`) but no ledger row and no Markdown | `results/2026-11-28-run09.json` sat in the directory looking like a run: no ledger row, no `.md`, and it would have taken the run number of the next real run | a partial study now prints and writes **nothing** unless `--write` is passed; the orphan was removed and its number reused by the real run09. Five partial dumps from 2026-11-27 that had **no** ledger row (`run23`, `run36`, `run37`, `run38`, `run42`) went the same way; `run17` and `run18` from that era are left in place because they *do* have rows, and a ledger is appended and never edited | a test now fails if any `results/*.json` has no ledger row: 34 files, 0 orphans |

**Tests.** 55 passing, up from 46. New: a cell scored twice in one process is
identical; the host order (reversed and shuffled) does not move a cell; the width
order does not either; scoring does not mutate the task; `assertSameTask` refuses
the exact 3×32 / 6×40 pair that was misread as drift; the fingerprint separates
tasks that differ by one token and is stable otherwise; the lane sweep carries the
same identity; a host order must be a permutation, not a list; and every
`results/*.json` must have a ledger row, so an orphan artifact fails the suite
rather than sitting in the directory looking like a run.

**Docs.** D25 records the root cause and the demonstration, D22 and D18 now point
at it instead of claiming irreproducibility, §8.1 prints the task identity, and
`STATUS.md` and `results/README.md` no longer tell the reader that columns cannot
be compared across runs.

---

## 2026-11-28 · v0.6 — one canonical instance, and every figure traced to it

**Built.** An audit of every figure the docs quote for the four-width matrix, the
lane sweep and the schedule, re-derived from the run artifact rather than trusted
from the prose. Two things had to become true first:

1. **A canonical instance, in code.** `CANONICAL_TASK = {sequences: 3, length: 32,
alphabet: 26, seed: 1}` → digest `f830c40c`. `surgeryStudy` and `laneSweepStudy`
both default to it, so a lane offset and a planting are the same measurement seen
two ways; `results/2026-11-28-run10` is the artifact that ran it.
2. **The schedule declares its probe.** Its bill is accounting over a shape and
reads no task; only its signal column runs a sequence, and that one is now named
(1 × 32 of `inductionSequences`, seed 4, digest `7e6ea278`).

**What the audit found, and it was not all bookkeeping.**

- **The lane sweep was quoted from a different instance.** v0.4–v0.5 ran it on
  2 × 24 tokens while the matrix ran 3 × 32, and the docs quoted those numbers as
  if they belonged to the same study. They are the same physics — `θ·(T−1)` has `T`
  in it — but they are not the same numbers: at 3 × 32 the first exact lane moves
  from 8 to 16 on four hosts, the safe bound moves 0.73 → 0.98 rad, and the lowest
  inexact cell moves 2.30 → 3.10 rad. Re-running it on the canonical instance also
  produced a cross-check the old arrangement could not: the lane sweep's lane-0
  column now equals the matrix's re-plant-at-0 column to the last digit on all
  eight hosts, which is now asserted.
- **The cache span was 73×, not 72×.** 21 KB against 1.50 MiB is 73.3×, and the
  artifact has said so since run07. A transcription that four documents inherited.
- **One claim did not survive.** §8.4 said Qwen "scores 63.8% at every lane it
  has". The sweep says 63.8% at lanes 0 and 8, 96.6% at lane 16, and 100% at lanes
  24 and 97. Corrected.
- **Everything headline held**: 12 of 32 exact at lane R, 20 of 20 closed cells
  recovered at the last legal lane, 0 ceilings below 100%, the four per-width
  cache spreads, 1.27× / 1.49× / 73× on the bill, and the schedule's byte-identical
  parameters, FLOPs and cache with +1.3% / −1.2% of residual RMS.

**Guarded.** `test/figures.test.mjs` loads the newest full-matrix artifact, checks
it ran the canonical instance, re-derives each headline count, and fails if the
named documents stop quoting them — including a ban on `72×` outside this history.
A doc figure that stops matching the artifact now breaks the suite instead of
growing a footnote.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 26 | Lane figures were quoted from the lane sweep's 2 × 24 instance while the matrix ran 3 × 32, the cache span was written as 72× when it is 73.3×, and §8.4 claimed Qwen is 63.8% "at every lane it has" | re-deriving each quoted figure from the artifact: the lane table did not match any artifact's numbers for the canonical instance, `1,572,864 / 21,504 = 73.1`, and the lane table itself contradicts the Qwen sentence | declare `CANONICAL_TASK` in code, run the lane sweep on it, re-quote every figure from the artifact, label run07's `6 × 40` table with its instance, fix §8.4, and add `test/figures.test.mjs` | run10: 12 of 32, 20 of 20, 0 ceilings below 100%, lane bracket 0.98/3.10 rad, Phi 58.6% → 100.0%, cache 21 KB → 1.50 MiB (73.3×) |

---

## 2026-11-28 · v0.7 — one instance for every figure, and room in the budget

**Built.** Two follow-ups the v0.6 audit left on the table, both of them small and
both of them about the same thing: a document should not be the place where a
number is stored.

1. **D18 re-quoted.** It was the last table in the docs still stated on run07's
   `6 × 40` instance, which meant a reader comparing it to §8.1 was comparing two
   tasks. It now reads from `results/2026-11-28-run11` on the canonical instance,
   and every figure in `DISCOVERIES.md` is on one task. The ordering and the
   finding are unchanged; Phi at lane 0 moves 68.7% → 58.6% with the shorter task,
   and the softcap gap D19 measures moves 1.2 → 1.7 points. run07's originals stay
   in its artifact, which is what an artifact is for.
2. **Budget headroom.** The suite had reached 3.96 × 10¹⁰ of a 4.0 × 10¹⁰ per-run
   ceiling — 1% of room. `BUDGET.maxFlopsPerRun` is now 6 × 10¹⁰, with the reason
   written where the constant is: a guard that close to the work it guards refuses
   the next honest experiment rather than a dishonest one. The suite now has 34%.
   `gpuSeconds` stays 0, no other ceiling moved, and nothing about the CPU-only,
   zero-gradient constraint changed.

**A consequence worth naming.** With 6 × 10¹⁰, a full `milli` pass (4.4 × 10¹⁰)
would now fit; before, the guard refused it and that refusal is where the figure
came from. It is still not run, and `results/README.md` now says why: every number
the docs quote is `nano` (with `micro` for the schedule), so a `milli` matrix is a
separate dated run and not a bigger one.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 27 | D18's table was still the `6 × 40` instance while every other figure had moved to the canonical `3 × 32` | a reader following §8.1's table into D18 met 68.7% where the sweep says 58.6% — the exact confusion that produced the v0.5 "drift" | re-quote D18 (and D19's gap) from `run11`, keep run07's originals in the artifact and name them in the pointer | run11: Qwen 63.8 / Llama 81.0 / Phi 58.6 / Gemma 46.6 / gpt-oss 81.0, every ceiling 100.0% |
| 28 | The per-run FLOP ceiling was 4 × 10¹⁰ and the suite spent 3.96 × 10¹⁰ of it | 1% of headroom: the next honest measurement would have been refused by the guard, not by the hardware | raise `maxFlopsPerRun` to 6 × 10¹⁰ with the reason recorded beside the constant, and keep every other ceiling where it was | run11: 3.964 × 10¹⁰ of 6 × 10¹⁰, 229 measures, 0 refusals, 0 GPU seconds |

**Preserved from v0.4, which is where this was written** (v0.7's insertion put it
here; correction 29). The absolute lane-0 scores moved between run07 and run08
(Qwen 65.6 → 63.8, Llama 77.3 → 81.0, Phi 68.7 → 58.6, Gemma 49.7 → 46.6) and v0.4
recorded the cause as unidentified. It was identified next pass and it was not
nondeterminism: run07 scored 6 × 40-token sequences and run08 scored 3 × 32-token
ones (correction 24). The paragraph also said the next study would need "a decision
about the cap rather than a bigger study": that decision was made in v0.7
(correction 28) and spent in v0.8.

---

## 2026-11-28 · v0.8 — the third size class, run rather than described

**Built.** `milli` (d = 320) is now a dated run (`results/2026-11-28-run12`), not a
row in an accounting table. Three things had to be true for it to mean anything:

1. **The same machinery.** The size class is not a script. `runAll('milli')` runs
the studies `nano` runs, and `sizeClassStudy` calls the *same* `surgeryStudy` with
one width — the class's own `dModel` — so the eight hosts, the canonical task and
the five plantings are measured by the function the 12-of-32 claim comes from. The
result is in the artifact as its own section, rendered from its own rows (D27).
2. **A grid that fits, declared.** A full-grid `milli` pass does not fit and was
refused in this pass's first attempt: the guard stopped it at 6.106 × 10¹⁰ during
its *second* section. So `PRESET_GRID.milli` declares what the class gives up
(induction 24 → 2 sequences, retrieval 20 → 6 cases and 4 → 2 pair counts,
arbitration 12 → 2 cases, depth 8 → 2 sequences, motifs 8 × 96 → 2 × 32 — the
last one because `motifs:2` at 8 × 96 is 9.17 × 10⁹ FLOP, over the *per-forward*
ceiling of 6 × 10⁹). `nano` and `micro` keep `{}`, so no earlier artifact's shape
changed. The artifact prints the grid it ran under.
3. **Under the ceiling, with room.** 4.571 × 10¹⁰ of 6 × 10¹⁰ = **76.2%**, 251
measures, 0 refusals, 0 GPU seconds, RSS 243 MiB. The verdicts did not move for it:
every accuracy object at 320 is byte-identical to 384's.

**What the class bought.** A fifth width for the matrix at no extra design work, a
bill that does not scale by a single factor (cache spread 73.3× → **88.4×**; MOSAIC
43,776 B → 1,310,208 B at 8k for 10.5× the parameters), and the finding that the
partial depth and retrieval rows move with the *grid*, not with the width — stated
as unseparated rather than claimed either way.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 29 | v0.7's insertion split v0.6's section and left v0.4's closing paragraph at the end of the file, still saying the suite "now spends 3.61 × 10¹⁰ of the 4.0 × 10¹⁰ per-run ceiling" after the paragraph that raised it | reading the file top to bottom: a v0.7 entry was followed by a stale v0.4 sentence about a ceiling v0.7 had already changed | retitle the paragraph as v0.4's, keep its history, and point its cap sentence at correction 28 | the file ends at v0.8 with one dated section per pass |
| 30 | `results/README.md` said a `milli` matrix "is not part of the suite ... what keeps it out is documentation, not the guard" | true when v0.7 wrote it and false as of this pass, which runs it: the sentence would have told a reader the opposite of what `run12` did | the row now points at `run12` and the paragraph explains the reduced grid instead | run12: preset `milli`, 251 measures, 4.571 × 10¹⁰ of 6 × 10¹⁰ |
| 31 | "`milli` needs 4.4 × 10¹⁰ FLOP" — the figure `results/README.md` and `BENCHMARKS.md` carried | the guard refused the first full-grid attempt at 6.106 × 10¹⁰ while it was still in its *second* section, so the estimate was low by more than 2× (the studies it never reached add ~5 × 10¹⁰ more) | delete the estimate, state the measured refusal and the declared grid that replaced it | refusal message: `arbitration:policy:out-of-window: the run's total would reach 6.106e+10 FLOP, over the ceiling of 6.0e+10` |

---

## 2026-11-28 · v0.9 — the third class, and the axis written down once

**Built.** `micro` (d = 160) is a dated run — `results/2026-11-28-run18`, produced by
`runAll('micro')`, the same `surgeryStudy` and the same canonical task as the other
two — and the size axis is a generated page rather than a paragraph: `src/sizes.mjs`
reads the newest full artifact of each class and writes `docs/SIZES.md`, with
`--check` and `test/sizes.test.mjs` so the page cannot drift from the artifacts. Three
decisions had to be made, and each of them is recorded where it lives:

1. **`micro`'s grid.** Its full grid fits — 5.873 × 10¹⁰, 97.9% of the ceiling — and
   was reduced anyway, to 4.488 × 10¹⁰ (74.8%). A class that leaves 2% of the ceiling
   is one whose next honest measurement the guard refuses, which is the defect v0.7
   existed to fix. Declared in `PRESET_GRID.micro`: induction 24 → 10 sequences,
   retrieval 20 → 10 cases, arbitration 12 → 6, motifs 8 → 4; depth stays full at 8.
2. **The effective grid.** `BASE_GRID` now names the default, and every artifact
   records both `declared` and `effective`, so "default" is never a case count nobody
   can check. The page prints the effective one; the test asserts it equals what the
   studies ran.
3. **The axis's honest shape.** On one digest, the lane verdicts hold at 96, 160, 320
   and 384; the bill moves by 10.49× / 29.93× / 40.91× for a 3.33× wider stream; the
   tiling regime changes at every class; and the two rows that move across classes
   (depth's partial rows, the window-of-8 retrieval row) are labelled as grid effects
   rather than size effects (D28).

**What the pass retired.** The claim, implicit in `results/README.md`, that `micro`'s
figures were already representative: they came from `run39`, whose surgery section
predated the four-width sweep and whose harness predated the class study. `run18`
replaces them, and `run39` now says so.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 32 | The docs stated the suite's cost as 3.96 × 10¹⁰ FLOP in 229 measurements | that was `run11`'s figure; adding the class study to `runAll` made every run 261 measurements and 4.014 × 10¹⁰ at `nano`, so a reader comparing a quoted cost to an artifact would have found neither | the per-class figures are now quoted per class, from each class's artifact | `nano` 4.014e10 / 261, `micro` 4.488e10 / 261, `milli` 4.571e10 / 251 |
| 33 | `results/README.md` listed `run39` as the current `micro` run | its surgery section predates the sweep and its harness predates the class study, so its micro numbers were not this harness's numbers | `run39` is marked superseded by `run18`, and D28 says which claim it retires | `run18`: preset `micro`, d = 160, digest `f830c40c`, 261 measures |
| 34 | The first class passes (`run13`/`run14`) recorded the *declared* grid but not the effective one, so a milli figure's case counts were only inferable from `BASE_GRID` | reading a run13 artifact: `grid.declared` was `{}` for nano, and nothing said what `{}` meant in case counts | `BASE_GRID` + `grid.effective` in every artifact; `run15`/`run16`/`run17`/`run18` re-run under it, and `test/sizes.test.mjs` fails if a class's declared grid and its studies disagree | every current artifact prints its effective grid: `{"induction":{"sequences":…},"retrieval":{"cases":…},…}` |

---

## 2026-11-28 · v0.10 — one grid for all three classes

**Built.** The size axis is now measured at a single grid. `MATCHED_GRID` in
`src/bench/suite.mjs` is executed by all three classes — induction 2 sequences and 2
trap cases, retrieval 6 cases over 2 pair counts, arbitration 2 cases, depth 2
sequences, motifs 2 × 32 — and every artifact records it twice, `declared` and
`effective`, so the declaration and the studies can be compared. Three dated runs,
251 measures each, canonical instance `f830c40c`:

| class | run | d | spend | share of 6 × 10¹⁰ |
| --- | --- | --- | --- | --- |
| `nano` | `run19` | 96 | 3.131 × 10¹⁰ | 52.2% |
| `micro` | `run20` | 160 | 3.393 × 10¹⁰ | 56.5% |
| `milli` | `run21` (current) | 320 | 4.571 × 10¹⁰ | 76.2% |

`milli` sets the grid because it is the binding class: it carries the same
preset-independent sections as the others at 11× the per-token cost, so only the thin
grid keeps it under the 80% line. `nano` pays 52.2% for the same case counts. Nothing
was raised, exempted or special-cased: `gpuSeconds` is 0, the ceilings are untouched,
and no class ran a wider grid than another.

**What the matched grid found.** With case counts held equal, **no study row moves
with width**: the induction organ table, the frequency trap, exact depth, motif
composition, arbitration and retrieval are identical at 96, 160 and 320, and the
lane verdicts are identical at those widths and at the 384 canvas (D29). The three
rows v0.9 published as "moves with width" were the grid, not the width.

`docs/SIZES.md` now computes that retirement itself: it loads the per-class-grid
artifacts (`SUPERSEDED_GRID_RUNS`), re-derives the three rows from both artifact
sets, and labels them grid artefacts only when the prior values differ and the
matched values agree. It also refuses to render across differing task digests *or*
differing grids.

### Corrections, in the order they were found

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 35 | v0.9 attributed three rows to width — depth's forgetting row (12.6 / 12.6 → 10.5%), depth's neutral row (2.8 / 2.8 → 1.2%) and the window-of-8 retrieval row (50 / 30 / 33%) — and called them "unseparated" | the per-class grids ran 8 / 8 / 2 depth sequences and 20 / 10 / 6 retrieval cases, so the difference tracked the grid, not the width; the matched grid returns 10.5%, 1.2% and 33.3% at all three widths | run all three classes on one declared grid and relabel those rows as grid artefacts, computed from both artifact sets rather than asserted | `run19`/`run20`/`run21`: depth 100.0 / 10.5 / 1.2 and W=8@6 33.3% at 96, 160 and 320 |
| 36 | v0.9 let `nano` keep the full 24-sequence grid while the larger classes ran thinner ones, so the axis compared evidence of different depth | reading `PRESET_GRID`: `nano: {}`, `micro` four overrides, `milli` five — three classes, three grids | one `MATCHED_GRID` for all three, with `nano`'s full grid preserved in `run15` and its give-ups stated in the artifact and in `SIZES.md` | `run19`/`run20`/`run21` all record `{"induction":{"sequences":2,…},"depth":{"sequences":2},…}` as both declared and effective |

---

## 2026-11-29 · v0.10.1 — reuse is opt-in, and the bill is a test

**What changed.** The shared-prefix and duplicate-cell reuse added to
`surgeryStudy` and `laneSweepStudy` was committed with `prefixReuse = true`, so
the code at HEAD no longer produced the spend `run19`–`run21` record: a fresh
`runAll('nano')` charged 2.228 × 10¹⁰ against the published 3.131 × 10¹⁰, at 269
measurements against 251, with 1.095 × 10¹⁰ credited as `avoided`. The artifacts
were right; the default had made them unreproducible, which turns every cost the
docs quote into a description of a program that no longer exists.

**Fix.** Both studies now default to `prefixReuse = false`, and `scoreGroup`
defaults to `reuse = false`. The saving is still implemented, still
equivalence-tested at the primitive, study and full-artifact level, and still
available at a call site — it is not the suite's default and it never changes an
answer, only the bill. `src/bench/published.mjs` re-runs each class as a ledger
delta and holds its FLOPs and its measurement count to the artifact the docs quote
— `run19`, `run20`, `run21` — so a default that moves *any* published cost fails
the suite. The three classes are pinned in three files because the guard's ceiling
is per process: `micro` and `milli` alone sum to 7.96 × 10¹⁰ against a 6 × 10¹⁰
ceiling, so the second suite in a shared process would be refused rather than
measured, and `node --test` gives each file its own process. Beside them,
`test/reproducibility.test.mjs` runs the same 32-cell surgery matrix with
`prefixReuse` off and on and asserts the cells are identical to the digit, that
every cell took the reuse path, and that the bill fell — by the prefix arithmetic
the cells skipped, less the one prefix per group that still ran. The saving is a
bill, and the test can show it is not an answer.

### Correction

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 37 | reuse was on by default, so the committed code no longer charged what the docs quote | `runAll('nano')` at HEAD charged 2.228 × 10¹⁰ where `run19` records 3.131 × 10¹⁰, at 269 measurements instead of 251 | make reuse opt-in (`prefixReuse = false`, `scoreGroup` `reuse = false`) and pin every published spend with a test | `src/bench/published.mjs` behind `test/reproducibility.test.mjs`, `test/spend-micro.test.mjs`, `test/spend-milli.test.mjs`: fresh `nano` 31,308,056,944 FLOP / 251 measures, `micro` 33,928,242,288 / 251, `milli` 45,708,960,752 / 251, all with `avoided` 0; the 32 surgery cells at 384 are identical with `prefixReuse` on and off |

---

## 2026-12-02 · v0.11 — Phase A: what the matched grid can distinguish

**What changed.** The matched grid's null results were an equality at 2 sequences, and
`docs/BENCHMARKS.md` conceded that the grid's noise was ruled out rather than
measured. It is measured now. `src/bench/resolution.mjs` re-runs the four accuracy
studies — induction, retrieval, depth, arbitration — over **8 task draws** at `nano`
and reports every row's spread across them. `docs/RESOLUTION.md` is generated from
that study by `node src/resolution.mjs --write`, and `test/resolution.test.mjs`
fails if the page and the study disagree, so no number on it can be typed.

**Measured (7.62 × 10⁹ FLOP, 352 measures, 0 GPU seconds, 0 refusals).** Draw 1 uses
each study's published seed and reproduces `run19`'s four tables to the digit — the
test asserts it — so the bound is measured on the grid the published rows were.
Induction and arbitration move **0.0 points** across all eight draws; depth moves
**7.0** (forgetting 7.8–14.8%); retrieval moves **66.7**, and the row that sets it is
`window only (W=8) @ 6 pairs`, 16.7% → 83.3%.

**What it changes.** A cross-class row compared *at one draw* is unaffected — that
is the same instance on both sides. What it bounds is any *between-condition*
claim made at the matched grid, and the sharpest of those is retrieval: at 6 pairs
the window-versus-accumulator gap is 66.7 points, exactly the resolution, so the
matched grid supports the direction and not the size. `run15`'s 20-case grid
remains the artifact to quote for a magnitude.

The gate the plan promised is now in `docs/SIZES.md`: every row of the "holds at a
fixed grid" table carries its own study's draw spread, rendered by `src/sizes.mjs`
from the same memoised study, and `test/sizes.test.mjs` fails if a row's column and
that study disagree. The trap and motif rows carry a dash rather than borrowing a
number: the traps are a second task and the motifs a second stack, so neither is one
of the four studies whose draws the resolution page reports.

### Correction

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 38 | the matched grid's retrieval rows were quoted as point estimates (`window of 8: 33.3% at 6 pairs`) without the case count's own spread | eight draws move that row from **16.7% to 83.3%** — a single case is 16.7 points at 6 cases, so the printed value is one draw's draw | quote the resolution beside the row, take magnitudes from `run15`'s 20-case grid, and pin the page with `test/resolution.test.mjs` | `docs/RESOLUTION.md`: retrieval 66.7 pts, depth 7.0, induction and arbitration 0.0; draw 1 = `run19` |

---

## 2026-12-02 · v0.12 — Phase B: the frontier, and the one organ it is missing

**What changed.** Every study in the suite passed, which was a property of task choice:
each task was written for an organ that exists. `src/bench/frontier.mjs` writes the
other kind — four tasks chosen so the current organs should *not* be enough — with a
prediction stated before the run, an oracle built into the generator, and a verdict
computed from the measurement. `docs/FRONTIER.md` is generated from the study, and
`test/frontier.test.mjs` fails if the page and the study disagree, if an oracle stops
matching its own sequence, or if a verdict is not its own numbers.

**Sized by the resolution.** Each task runs 10 cases, chosen by `casesFor(10)` so one
case is 10 points — Phase A's rule applied before the run instead of after it, so no
verdict here can be produced by a single flip. Cost: **7.93 × 10⁸ FLOP, 9 measures**,
0 GPU seconds, 0 refusals.

**Measured.** The two-hop chain scores **0.0%** against 1/13 chance while answering
the single hop **100%** of the time: the delta memory is exactly one read, and the
second hop needs the first read's output as a key. The ambiguous-key task splits the
way the memories do — delta **100%** on the last write, window **100% tied** with its
tie-break landing on the earlier write (**0.0%** correct). Length extrapolation holds
at 32, 64 and 128 tokens (**100%** at every length, rule oracle 100%), and the
alphabet sweep holds at 10, 18 and 26 letters (**100%** each).

**What it changes.** Three of the four tasks do not break the organ set — the shift
block is position-free and the memory reads one key, as designed. The frontier is
exactly one organ wide: **a second retrieval hop**. That is the organ Phase C's first
gap should be judged against, and it is a stronger statement than "four new tasks"
because it says which one matters.

**Two traps, caught before the page was published.** The chain's filler first drew
from the same letters as its keys, so a noise token became the key's last write and
the oracle was reading the wrong occurrence — `test/frontier.test.mjs` caught it by
checking that the answer really follows the chain's final key. And a tie was being
counted as two wins (correction 39), which is what the ambiguous-key row exists to
measure.

**Then the same question was asked of the published numbers.**
`test/scoring.test.mjs` recomputes the top of every position the retrieval, trap and
collision rows score, at the published task parameters, and finds **no exact tie on
any of them** — with the window organ on the ambiguous task as the positive control,
where it does tie. So rank-1 scoring is exact at every published position and
correction 39 is a frontier-only defect: no collision, retrieval or trap number in
`run19`–`run21` rests on a tie counted twice.

**Rows cut to the ones that can differ.** The first pass ran both extra lengths and
all three alphabets; 32, 64, 128 all read 100% and 10, 18, 26 all read 100%, so four
of those six rows restated one claim. The page keeps `length:128` (the furthest
extrapolation from the 32-token plant) and `alphabet:26` (the published alphabet),
and `test/frontier.test.mjs` now pins the row count at five so a row cannot be added
back without saying why.

### Correction

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 39 | `scorePositions` ranks every member of an exact tie as rank 1, so a model that gives two candidates identical logits counts as right on both | the ambiguous-key window row read 100% accuracy *and* 100% "chose the earlier write" on the same cases — a contradiction only a tie can produce | report the tie directly (`tieRate`: equal logits to the last bit) and score the row with a genuine argmax instead of a rank | `docs/FRONTIER.md`: the window ties on 100% of cases; its top-1 lands on the earlier write, accuracy 0.0% |
| 40 | 39 was reported, not repaired: `rankOfTarget` still counted only a *strictly greater* logit, so every other caller of `scorePositions` kept treating a tie as a win | `test/scoring.test.mjs` found no tie at any published position, which left the rule wrong with nothing depending on it — the ambiguity was allowed to stand only because it was cheap to leave | count a token that equals the target's logit to the last bit as ahead of it, so rank 1 requires a strict maximum and MRR does not reward a tie; the scoring test now asserts the window's ambiguous case scores 0, not 1 | full suite unchanged at 91 pass: no published number moves, which is the evidence that none relied on the old rule |

---

## 2026-12-02 · v0.13 — Phase C: the second read, and the row it moves

**What changed.** Phase B left one organ named and unbuilt: a second retrieval hop.
`synth.linkLinear` plants it — the same induction circuit with its query on the answer
register instead of the token register, so the value the first read produced is the
next read's key — and `buildChainModel({ hops })` chains one or more of them behind
the shift block. The frontier runs the chain on the same ten cases at one, two and
three reads: `multihop`, `multihop:linked` and `multihop:linked-twice`, one block
apart each.

**Measured.** One read answers the first hop **100%** and the chain end **0.0%**; two
reads answer the end **100.0%** and the first hop **0.0%**. Same task, same cases,
same plant: the row moves because the organ exists, and the first-hop column moves in
the opposite direction, which is what says the second read *replaced* the answer
rather than adding to it.

**Then the link composed twice.** The organ is not a one-off: on a three-hop chain
(k₀→k₁→k₂→k₃) two reads answer k₂ and the third answers k₃ — **0.0% → 100.0%** on the
same chains, with the first hop at 0.0% in every composed model. Two compositions are
two blocks and two answer registers, so each link buys exactly one hop and no more;
`test/frontier.test.mjs` pins that with one, two and three reads on the same ten
three-hop chains. Cost with the chain triple: **7.57 × 10⁸ FLOP, 8 measures**, 0 GPU
seconds, 0 refusals.

**Where it had to run.** The second read cannot write over the register it just read
without leaving both hops in the logits as an exact tie — and since correction 40 a
tie is a miss on both. It needs an answer register of its own — dims [3V, 4V) for the second read, [4V, 5V)
for the third, which is 126 and 157 dims at this vocabulary; `nano`'s residual leaves
**one** dim free, so the chain rows run at `micro` and `buildChainModel` counts the
registers the preset holds before building. `micro` holds two, which is why the three-
hop row fits and a four-hop chain is refused by name. The register width, not the
organ, was the second constraint — and it is the one that bounds how far a chain can
be composed on this vocabulary.

**The task had to be corrected first.** The chain's oracle wrote k₂ → v after the two
hops and scored v: three reads under a two-hop name. A single added read would have
answered k₂ while the page scored v, so the row would have read 0% again and looked
like evidence the organ does nothing (correction 41). The chain now ends where its
name does, and the oracle test checks every edge against the sequence rather than only
the last one.

### Correction

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 41 | the two-hop chain's oracle was **three** reads under a two-hop name: it wrote `k₂ → v` after the chain and scored `v`, so the answer sat one read past the second hop | writing the second read and re-running the row would have left it at 0% — the model answers `k₂` and the page scores `v`, and the row would look like evidence the new organ does nothing | end the chain where its name does: `hops` edges, `hops` reads, the answer is the value of the last edge, and the test checks every edge against the sequence | `docs/FRONTIER.md`: `multihop` 0.0% (first hop 100%) → `multihop:linked` 100.0% (first hop 0.0%) on the same 10 cases |
| 42 | `registerFor` had no second answer register, so a read could not write its answer without adding to the register that still holds the hop it just read — an exact tie, which correction 40 scores as a miss on both | the first planting of the second read measured 0% twice: hop one and hop two tied at the top of the logits | carve dims [3V, 4V) as a link register when the residual holds it, and have `buildChainModel` refuse `nano` by name (one dim free) instead of aliasing; the chain pair runs at `micro` | `test/frontier.test.mjs`: `buildChainModel({presetName:'nano', hops:2})` throws `/link registers/`; the pair differs by exactly one block |

---

## 2026-12-02 · v0.14 — The chain at milli: where compounding stops

**The question.** v0.13 built a read whose query is the previous read's answer and
showed it composing twice at `micro`. That answers *does it compose*; it does not
answer *how far*. The only ceiling the construction has is the register map — each
read after the first needs an answer register of its own — so the ladder is run at
`milli`, whose residual holds seven registers and therefore eight reads.

**Pre-registered.** Compounding does not stop before the map does: every depth from
one read to eight is exact, and a nine-read chain is refused. The row reports the
**weakest** depth rather than the deepest, so a break at any hop moves the measured
value and flips the verdict; one row, because eight rows at 100% would print the same
number eight times.

**Measured.** All eight depths are exact — **100.0%** each, against 10 cases at 10.0
points per case — with the first hop at **0.0%** from two reads up. The chain does not
degrade as it deepens, and seven reads on the eight-hop chain measure **0.0%**, so the
depth row is measuring depth rather than a task that a shorter model can also answer.
Nine reads is refused by name: `a chain of 9 reads needs 8 link registers and dModel
320 holds 7`. Compounding stops where the arithmetic stops, not before it.

**What that means.** The ceiling is a width, not a behaviour: `(hops + 2)V + 2` dims,
which `nano` (96) cannot pay at all, `micro` (160) pays to three reads and `milli`
(320) to eight. A chain longer than that is a model-construction change — a wider
residual or a second register alias — and is not claimed here. It also leaves the
failure untouched: this is a planted circuit read out exactly, so eight reads prove
the register arithmetic, not that a trained model learns eight hops.

**Cost.** 1.52 × 10¹⁰ FLOP, 17 measures, 0 GPU seconds, 0 refusals.

### Correction

None. The ladder confirmed the prediction at every depth; the only surprise is that
the ceiling arrived as a build-time refusal with nothing to correct.

---

## 2026-12-02 · v0.15 — The cache at the register's rank

**The question.** D11 measured latent KV exact at full rank and lossy at
`latentRank = 8`, and left its falsifier open: *a rank-8 code that preserves a
31-way one-hot*. The question underneath that one is not which rank is small, but
what a rank is a property of. The code that ships keeps the **first** `r` lanes of a
head, which is a guess about where a circuit will put its one-hot; a constructed
circuit knows, so it can name the lanes it uses instead.

**Pre-registered.** The rank is the register's. The 31-token block puts its letters
at lanes 1..26 (token 0 is `<pad>`), so a code built on exactly those lanes is exact
at rank 26 of the head's 32, while the same rank taken as the first 26 lanes drops
`z` and is not; and a prefix needs 27 — one more than the letter count, five fewer
than the head width. Measured on the frontier's own 26-letter automaton, with the
window's span set to the sequence length so the row measures the code and not the
window.

**Measured.** All three as predicted. Register basis at rank 26: **100.0%**, and the
logits bit-identical to the uncompressed organ (max diff < 1e-12, asserted in the
test, not just the argmax). First 26 lanes: **94.9%**. First 27: **100.0%**. The
cache is **81.3%** of its uncompressed size per token — 18.7% less — with no answer
changed.

The control cost more than the one letter that explains it. 94.9% is 5.1 points,
where dropping a single *query* letter accounts for about 3.8; the rest is the value
side — a position whose answer token is `z` loses the lane its value is written in,
which is the same lane, dropped by both codes — plus whatever the two share. That
split was not predicted, and it is recorded rather than explained away.

**What that means.** D11's falsifier is closed in the direction that matters and
open in the one that does not: no rank below 26 preserves the register, because 26
distinct one-hots need 26 directions, but the register's own lanes at rank 26 do. So
"compression is incompatible with a constructed circuit" was a fact about the basis,
not about compression. The ceiling is still a width: a task that addressed every
token of the vocabulary would need 31 of the 32 lanes and buy 3.1%, and the row says
so rather than generalising from 18.7%.

**Cost.** 1.55 × 10¹⁰ FLOP, 20 measures, 0 GPU seconds, 0 refusals.

### Correction

None. The three numbers the prediction named were the three numbers measured; the
only unpredicted quantity is the size of the control's loss, which is stated above.

---

## 2026-12-02 · v0.16 — The second signal that names the same token

**The question.** Queue #7: the policy compares peak *shares*, which cannot see an
organ that is confidently wrong. The queue's guess at the fix was the age of each
organ's evidence, and its guess at the price was a state change — the linear organ
would have to carry a write time. Both halves are testable, and the frontier had
no arbitration row at all.

**Pre-registered.** Build the case the queue describes: one key, many stale copies
of it inside the window with one follower, then a fresh write with another, so the
window's plurality is the stale value and it is confident about it. Predict that
the age rule and the share rule name the **same** token on every such case, and
that the reason is structural rather than lucky: a full-overwrite memory reads back
its newest write alone, at full share, so the freshest nominee and the purest
nominee are the same nominee. If that holds, a second signal buys no answer here,
and the state change the queue predicted is not needed — the age of the evidence is
in the input's token register, which every block already sees, so the rule costs no
cache at all. Falsifier: one case where the two rules name different tokens.

**Measured.** 30 of 30 cases agree, over three layouts (20 stale copies inside the
window; 12 copies behind 12 filler; 6 behind 20, all at W = 32): the share policy
**100%**, the age rule **100%**, the window alone **0%** — it is wrong on every
case, so the confidently wrong organ the queue worried about is present and loses.
The signals are not the same number, and not even always the same direction: the
window's mean weight is **22.4%** under share and **12.4%** under age across the
grid, but at the closest layout — 20 copies, where the stale write is two tokens
old — freshness leaves the window *more* weight than share does (36% against 32%)
and the memory still wins.

**What that means.** Queue #7 closes in the direction that retires it. The falsifier
fires, and it fires for a reason that is a property of the organ rather than of the
task: the delta rule's last write is simultaneously the purest read and the newest
evidence, so there is no case on which "prefer the purer" and "prefer the fresher"
can part company. A second signal would decide differently only where the answer is
*not* the freshest evidence — a plurality of old evidence, which is precisely what
no organ in this set produces on the collision. The shipped policy therefore stays
peak-share; the age rule exists as a measured mode, enabled by nothing by default.

The cost half of the queue's guess was wrong in the model's favour: freshness needed
no write time in the state, and the rule that reads it costs one comparison per token
against a register the input already carries. `hybrid.mjs` says so where the rule is.

**Cost.** 1.60 × 10¹⁰ FLOP, 26 measures, 0 GPU seconds, 0 refusals — 6 measures and
about 5 × 10⁸ more than the page spent before this row.

### Correction

Two, both about my own first version rather than the claim. The three layouts were
chosen by a construction probe whose only job was to find the closest call (20
copies, two tokens of separation), so the *numbers* in the detail are the ones the
prediction names rather than the ones the probe found; the prediction itself is the
structural argument above and would have been refuted by a single disagreement. And
the first age rule returned `NaN` whenever one organ's vote was silent, because a
nominee of `-1` indexed the age table past its end: a missing nominee is now read as
0 freshness, which is asserted.

---

## 2026-12-02 · v0.17 — What a token costs at 32k, and which organ is the expensive one

**The question.** Phase C #3 / queue #4: "O(1) state" is a notation until the cost
per token is measured at 1k, 8k and 32k beside the window that scores the same. The
story this repository usually tells is that the memory is the cheap organ; that story
had never been priced at a length where it could be checked.

**Pre-registered.** On an automaton over three letters — whose key sits inside a
32-token span at every scored position, so both organs can be exact and "equal
accuracy" is a measurement rather than a concession — predict three things: the
memory's per-token arithmetic and cache at 32k are the ones it has at 1k (110,592
FLOP and 36,864 B at nano, from the same accounting the page quotes); the window's
are flat too, and smaller (55,296 FLOP and 8,192 B at a 32-token span); and both
answer every position at every length. If all three hold, "O(1) state" is a claim
about *shape*, and at a span of 32 the memory is the **expensive** organ — twice the
arithmetic and 4.5 times the cache for the same answers.

**Measured.** All three. The eleventh row reads 100.0% at 1k, 8k and 32k for the
memory, 100.0% for the window at all three, and the costs are the same number at
every length: 110.6 kFLOP/token and 36.0 KiB against 55.3 kFLOP and 8.0 KiB. The row
is the page's most expensive: 8 measures and 1.91 × 10¹⁰ FLOP of the 3.51 × 10¹⁰ the
page now spends.

**The clock, which the page cannot carry.** Median of five, this machine, one pass
each: memory 132 / 146 / 142 µs per token at 1k / 8k / 32k, window 119 / 134 / 156.
Flat in context, as predicted — and *not* separated by the 2× the arithmetic claims,
because at nano both models carry the same neutral blocks and the pass is dominated
by work common to both, plus JS call overhead. So the clock is recorded here and
nowhere else: a page generated from it would fail its own reproducibility test, and
at this width it would not measure the difference the accounting shows anyway.

**What that means.** The window is bounded by its *span*, not by its context, so both
organs are O(1) per token and "O(1) state" does not by itself make the memory the
cheap one. At nano the window's cache passes the memory's state at a span of 144 and
its arithmetic at 320 (from the same figures: 256 B per stored position against 36,864
B, and 49,152 + 192·W against 110,592). Below those spans the window is cheaper per
token at the same answers; above them the memory is, and the cache gap keeps growing
with the span while the state does not. That is the honest form of the claim: the
memory buys *independence of the span*, and at a 32-token window it costs 2× and
4.5× to buy it.

**Cost.** 3.51 × 10¹⁰ FLOP, 34 measures, 0 GPU seconds, 0 refusals — 1.91 × 10¹⁰ and
8 measures more than the page spent before this row, because it is the first that
runs a sequence at 32k.

### Correction

Two, both in the running rather than in the claim. A single 32k forward at nano is
7.41 × 10⁹ FLOP against the guard's 6 × 10⁹ per-forward ceiling, so the guard refused
the row as first written, with that number; the sequence is now run in cache-carrying
chunks, each charged, with the chunk size derived from the ceiling rather than typed,
and a chunked pass is asserted equal to the whole one (difference 0, not 1e-12 —
the chunk boundary moves nothing because a carried cache *is* the decode path). And
the plan asked for the clock in the row; it is not in the row, for the reason stated
above, which is a deliberate departure from the plan and not an omission.

---

## 2026-12-03 · v0.18 — Phase D: the rule at ten geometries, and the window that cannot bite

**The question.** §8's rule had been checked at four widths and three size classes,
and every one of those checks was inside one kind of geometry: full-width dense KV,
full attention over the whole context. A rule about a head could still have a
*geometry* term hiding in the axes those eight hosts do not vary. Two families publish
the axes that are missing: DeepSeek's MLA caches a latent and rotates 64 of a 192-lane
qk head, and Gemma 2 runs attention on a 4,096-token window.

**Pre-registered.** Five claims. (1) MLA does not refuse the register: 128 of its 192
lanes are outside the rotation, so `replant@R` at lane 64 is exact at all four widths,
and the copy stays wrong at all four because a copy cannot move a register. (2)
Gemma 2 is closed like Gemma 3 — a fully rotated 256-lane head leaves no lane — and
recovers at the last legal lane (225) at every width. (3) The window cannot bite at
this canvas: 4,096 tokens against a 32-token task, so every accuracy column equals the
same host under a 128-token window and the only column that moves is the cache, four
times larger at a 512-token context. (4) Neither ceiling is below 100%, so neither is
a capacity failure. (5) The eight published hosts' cells do not move, and the digest is
one number under any host order and any process.

**Measured.** All five. `446d2ae3`, 40 cells, task `f830c40c` (3 × 32), from two
separate processes and again with the host order reversed: **40 cells identical, every
column, full precision**. The published eight-host digest is unchanged at `c69dc2a6`,
which is the evidence that the refactor into a host set moved no published cell. The
digest is now a **pin** and not a line in a transcript: `PORTABILITY_PIN` in
`src/surgery.mjs` records `446d2ae3` over 40 cells, ten hosts, four widths, task
`f830c40c` and a bill of 22,697,041,920 FLOP in 160 measures, and
`test/portability.test.mjs` re-measures the canonical sweep and refuses when any of
those five moves. `node src/bench/verify.mjs --hosts=portability` checks the same pin
on both passes.
Lane adaptation over the ten: **16 of 40 cells exact at their rotation, 24 closed, 40
of 40 carrying the register somewhere** — a rate of 1.00, with no ceiling below 100%.

MLA at 384: 2 query heads over **1 shared latent KV head**, 128 unrotated lanes,
exact at lane 64 — **41.4% at lane 0 and 100.0% at 64**, at every one of the four
widths, with 899,906 parameters and **789,504 B** of cache at a 512-token context.
Gemma 2 at 384: 0 unrotated lanes, so `replant@R` is null and the last legal lane
carries the circuit — **48.3% at lane 0, 100.0% at 225**, again at every width, with
1,047,554 parameters and **1,051,648 B**. Its twin under Gemma 3's 128-token window
answers every column identically and caches **265,216 B**: the whole-model ratio is
**3.965×**, because the shift block's 3,072 B is shared by both.

**What that means.** The lane rule has no geometry term at ten geometries, not eight:
the numbers it predicts are the numbers measured on a latent-cache host and on a
local-attention host, and 24 closed cells all recover. And a sliding window is a
*scheme*, not a saving: at 4,096 tokens on a 512-token canvas the window is full
attention with four times the cache and 17.7% more arithmetic per token (2,614,784
against 2,221,568 FLOP) for the same answers. "The window saves cache" is conditional
on the window being shorter than the context, which is the condition none of the other
hosts could state.

**Cost.** 2.27 × 10¹⁰ FLOP and 160 measures per pass; 4.539 × 10¹⁰ and 320 measures
for the two-pass order check, 0 GPU seconds, 0 refusals. The cheap tests' matrix is
built once and shared by the three tests that read it, so pinning the canonical pass
adds about twenty seconds to a suite that already takes over a minute.

**What it does not say.** MLA's latent compression is not modelled here: at these
widths a 512-lane latent is wider than the whole KV width (192 at 384), so its rank
would be full and lossless, and its saving is a fact about a 128-head model rather than
about a 384-wide host. Measuring that needs v0.15's register-basis rank transplanted
into a latent donor, which is not this pass. Nor could the window bite: a window
shorter than the task is a different experiment. And the eight published hosts, their
spends and every count quoted from them are untouched — the new geometries are a
separate host set (`PORTABILITY_HOSTS`), so "12 of 32" remains the published matrix's
figure and `446d2ae3` is Phase D's.

### Correction

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 43 | the prediction said the wide window costs "4× the cache" without saying which cache | the test asserted the whole-model ratio and got **3.9653**: the shift block's 3,072 B is in both twins and dilutes the fourth | assert the **organ's** ratio exactly (4×) and derive the whole-model ratio from the accounted rows instead of asserting a round number | `cacheBytes(…).rows`: window 1,048,576 → 262,144 B, conv 3,072 B in both; 1,051,648 / 265,216 = 3.9653 |

---

## 2026-12-03 · v0.19 — The cross-width claim, drawn eight times at each width

**The question.** The strongest claim in this repository is that no study row moves
with width (`docs/SIZES.md`, D29). It is a comparison of *one* task instance at three
widths, which makes the comparison exact and the sample thin: at the matched grid a
task is two sequences, and three classes answering identically on two sequences says
little about how often that holds. Phase A measured what moves when the *task*
changes — 7.0 points for depth's forgetting row, 66.7 for retrieval's window-of-8 row
at six pairs — but only at `nano`. So the cross-class null was the one claim in the
plan with a resolution nobody had measured, and §13 ranked it second.

**Predicted**, and recorded as an expectation that had already been seen once: a
probe that sized the draws ran one draw per class and showed the widths agreeing, so
this is not a clean pre-registration and says so. (1) The three widths agree on every
row of every draw, because the width comparison holds the task fixed and the wiring
is what decides an answer; a gap of 0.0 points on eight draws makes the null eight
facts instead of one. (2) A row's draw spread is the same number at 96, 160 and 320,
because the case counts bind, not the width. (3) Draw 1 at each class reproduces that
class's published artifact — `run19`, `run20`, `run21` — because the seeds are Phase
A's. Falsifier: one draw where a row's accuracy at 96 differs from its accuracy at
320.

**Measured.** All three. 13 rows × 8 draws = **104 row-draw comparisons**, each read
at all three widths: **0 differ**, so the width gap is 0.0 points everywhere. The rows
that move across draws move by the same amounts at every width — depth's forgetting
row **7.0 points** (7.8–14.8%), its neutral row 4.3, `window only (W=8) @ 6 pairs`
**66.7** (16.7–83.3%), `window only (W=24) + RoPE(4)` 33.3 at 3 pairs and 50.0 at 6 —
and the other eight rows are identical across all eight draws (0.0 points). Draw 1
reproduces `run19`'s, `run20`'s and `run21`'s depth and retrieval tables to the digit,
which is three anchors rather than one. `docs/SIZES.md` gained the section, generated
from the study, and `test/sizes.test.mjs` re-runs the draws and holds the page to
them.

**What that means.** The cross-class null now rests on **eight task instances at
three widths** rather than one instance, and the comparison stays exact: the same task
at three widths, never three similar tasks. What the draws add is the other half —
the wobble a *condition* comparison at this grid has to clear. It is 66.7 points on
the thinnest row and it is the *same* at 96, 160 and 320, because six retrieval cases
are thin for a reason that has nothing to do with width. So the honest bound is two
statements, not one: width contributes 0.0 points on every draw, and task identity
alone can move a row by 7 to 67 points, which is where a study that varied the task
and the width together could hide an effect. Holding the instance fixed is what rules
that out here.

**Cost.** 29,014,726,656 FLOP (2.9015 × 10¹⁰) and 312 measures — eight draws × three
classes × 13 measures — 0 GPU seconds, 0 refusals, about 18 s. It is recomputed by
`node src/sizes.mjs --check` and by `test/sizes.test.mjs`, so the page's numbers are
the numbers the code produces now rather than a file read back.

**What it does not say.** Induction and arbitration are not drawn at three widths:
Phase A measured 0.0 points across eight draws for both at `nano`, and the section
names them rather than implying the bound covers them. The traps and the motif stack
were never among the four accuracy studies, so no draw count applies. A width effect
confined to tasks unlike these eight draws is not ruled out, and the range over eight
draws is a conservative bound rather than a variance estimate.

### Correction

| # | What was wrong | How it showed | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 44 | the follow-up's estimate, ~8 × 10⁹ FLOP, was written for draws at one width | eight draws at three classes charge **3.6×** that: one draw costs 2.52 × 10⁸ at 96, 6.82 × 10⁸ at 160 and 2.69 × 10⁹ at 320 | record the measured 2.9015 × 10¹⁰ and keep the estimate's assumption visible in the entry | `test/sizes.test.mjs` holds the study's spend under the run ceiling; probe per draw 252,381,312 / 681,632,640 / 2,692,826,880 FLOP |
