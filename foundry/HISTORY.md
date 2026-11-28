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
`results/2026-11-28-run01..run05.{json,md}`. Runs 26, 28 and 30 are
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
3. **Latent KV at a rank chosen for the register, not for the width.** The
   current code disables compression for constructed models; a rank-31 code that
   preserves a 31-way one-hot is possible and would make the memory claim real.
4. **A micro-benchmark of the linear organ's state update** against the window at
   equal accuracy, to put a number on "O(1) state" beyond the cache column.
5. **A second vocabulary size**, to check that the register map's overlap with the
   head width is not doing hidden work at V = 31.
6. **The CUDA kernel, compiled** — deliberately out of scope until a machine with
   an accelerator is in the budget. The reference and its tests are the parts that
   can be done honestly here.
7. **A second arbitration signal.** The policy compares peak *shares*, which
   cannot see a confidently wrong organ. A signal that could — the age of each
   organ's evidence, say — would need the linear organ to carry a write time, and
   that is a state change, not a rule change.
