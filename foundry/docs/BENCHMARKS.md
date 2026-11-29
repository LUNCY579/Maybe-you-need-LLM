# The benchmark suite

Six tasks, an ablation matrix, an arbitration study, a three-width sweep, a
five-rung accounting ladder, and two equivalence checks. Every task has a **rule
oracle**: the score of the rule the circuit is built to implement, computed from
the data alone. A model that matches its oracle is a working circuit; a model at
chance has none; a model *above* its oracle means the oracle is wrong and the
number should be distrusted.

That third case is not hypothetical. It is why the first version of the induction
task was thrown away (see `docs/SURGERY.md`, failure 2).

Task 6 exists for a different reason: it is the only task on which the two
retrieval organs are *supposed* to disagree, and a combination rule that is never
tested on disagreement is a sum with a policy's name.

---

## Running it

```bash
node src/bench/run.mjs                     # nano, writes results/<date>-run<NN>.{json,md}
node src/bench/run.mjs --preset=micro      # the same suite at d = 160
node src/bench/run.mjs --preset=milli      # d = 320
node src/bench/run.mjs --sizes             # the ladder and the measured presets, no forward passes
node src/bench/run.mjs --ablations         # the induction ablation only
node --test                                # the invariants the suite rests on
```

Each run writes three things: a JSON file with every number, a Markdown file a
person can read, and one appended row in `results/ledger.md`. The ledger is
append-only: a run that is later contradicted stays visible.

---

## The budget

`src/guard.mjs` enforces, rather than promises:

| Limit | Value | Why |
| --- | --- | --- |
| GPU seconds | **0** | the run aborts if `CUDA_VISIBLE_DEVICES` or its peers expose an accelerator |
| FLOPs per forward | 6 × 10⁹ | a config that would exceed it is refused *before* the arithmetic |
| FLOPs per run | 6 × 10¹⁰ | `nano` uses 4.01 × 10¹⁰ in 261 measurements, `micro` 4.49 × 10¹⁰ in 261, `milli` 4.57 × 10¹⁰ in 251 — 67%, 75% and 76% of the ceiling. Raised from 4 × 10¹⁰ in v0.7 (correction 28) |
| Wall clock per measurement | 120 s | a measurement that slow is a bug |
| RSS | 1200 MiB | this laptop runs other things; the suite reports 216–302 MiB across the last two runs (measured and recorded, not enforced) |

A refusal is recorded with the number that caused it, so "the budget stopped me"
is a fact in the results file rather than a guess in a chat.

---

## Task 1 · Induction

**Data.** 24 sequences × 96 tokens from a deterministic automaton (the default
`BASE_GRID`; every dated artifact runs the matched grid, 2 sequences — Task 10): a random
*derangement* of 26 letters, so the token after any occurrence of `x` is always
`f(x)`, and the walk has no fixed point to collapse into.

**Prediction.** At each position whose token occurred earlier, the model's top-1
next token. **Rule.** The token that followed the most recent earlier occurrence.
**Chance.** 1/26 = 3.8%.

**What it can show.** That a shift organ plus a memory organ implements induction,
and that removing either takes it to zero.

**What it cannot show.** That a *trained* model would do this. The construction is
a floor on expressibility, not a claim about learning.

---

## Task 2 · The frequency trap

**Data.** `(x,y)` repeated *k* times, 40 filler tokens, `(x,z)`, then a trigger
`x`. 4–8 cases per `k`.

**Prediction.** At the trigger, the next token. **Rule.** `z` (the last
continuation). The tempting wrong answer is `y` (the frequent one).

**What it can show.** The difference between an additive memory and a delta-rule
memory, completely and in two rows: 0% vs 100% at k ≥ 4.

**What it cannot show.** Anything about a memory that is *both* frequent and
recent — which is task 6.

---

## Task 3 · Retrieval by distance

**Data.** Unique key→value lists, keys and values from disjoint halves of the
alphabet so a query key occurs exactly once, query last; 20 cases per size on the
default grid, 6 cases over 2 pair counts on the matched grid.

**Prediction.** The value. **Rule.** The follower of the query key. **Chance.**
1/13.

**What it can show.** Where a window's cliff is, whether a hybrid inherits both
behaviours, and what rotation costs on a content register.

**What it cannot show.** Multi-hop retrieval, or retrieval from a large corpus.
Both would need a corpus, which would confound the architecture with the data.

---

## Task 4 · Exact depth

**Data.** 8 sequences × 128 parentheses on the default grid (2 at the matched grid),
biased open so the depth wanders rather
than hovering at zero.

**Prediction.** The depth read by a fixed probe on the depth register, rounded.
**Truth.** The running depth, computed from the sequence. **Comparator.** The
fraction of positions a window of 24 could account for, computed analytically and
labelled as such.

**What it can show.** That an accumulator is exact to arbitrary depth, that a decay
of 0.98 has a horizon of about eight, and how far short a window falls (21.6%).

**What it cannot show.** That the model can *use* the depth in a language task;
only that the state holds it.

---

## Task 5 · Sparse dispatch

**Data.** 12 sequences × 64 tokens over 26 letters, with a router planted on four
letter classes and top-1 selection.

**Measures.** Routing purity against the planted rule, load per expert, imbalance,
gate-mass error, active-to-dense FLOP ratio, and — for capacity factors of 0.75,
1.00, 1.25, 1.50 and 2.00 — the tokens a GShard bucket of that size would drop,
the per-expert drop counts, and which classes they come from. The same study runs
again at `micro` on a top-2 pair plant, where each token owns two experts: there
the bucket is filled four ways (arrival order, heaviest gate first, each token's
heavy assignment first, and one global token budget with no per-expert bucket),
and the gate mass thrown away, the tokens left with no expert at all and the
tokens left with one are reported separately, because at top-2 they differ. The capacity rule is
applied to the assignments the organ actually made (`capacityDrops`), never inside
the organ's own pass, so the dispatch the model computed and the cost of a capacity
policy are reported side by side instead of one hiding the other; at top-2 the
study also prices the cost in answers: the tokens whose heavier assignment the
bucket removes, an identity the test file checks by replaying every row inside the
forward pass. Factors above
the smallest lossless one are not tabulated: a bucket wider than the widest
expert load cannot differ from the lossless row, and printing it would be the same
row twice.

| Capacity factor | Bucket | Tokens dropped | Served FLOPs / dense | Drop by class |
| --- | --- | --- | --- | --- |
| 0.75 | 12 | 27.5% | 29.0% | 12.2% · 36.6% · 39.2% · 10.8% |
| 1.00 | 16 | 11.2% | 35.5% | 0.6% · 17.2% · 19.0% · 0.7% |
| 1.25 | 20 | 2.9% | 38.9% | 0.0% · 5.3% · 4.2% · 0.0% |
| 1.50 | 24 | 0.7% | 39.7% | 0.0% · 0.9% · 1.3% · 0.0% |
| 2.00 | 32 | 0.0% | 40.0% | 0.0% · 0.0% · 0.0% · 0.0% |

Classes, in order: `aeiou` · `bcdfghjk` · `lmnpqrst` · `vwxyz()`.

**Read.** The 1.60× imbalance is not cosmetic. At the factor GShard uses — 1.00 —
the buckets drop 86 of 768 tokens, and the drops are not spread evenly: the two
classes that overflow lose 17.2% and 19.0% of their tokens while the vowels lose
0.6%. Those small non-zero entries are per-sequence fluctuation rather than a
property of the class: buckets fill first-come-first-served, so a sequence that
happens to draw more than 16 vowels drops the surplus. The per-expert counts are
one per expert, sized from the expert count rather than from the class list — the
two happen to agree here, and a table that assumed they always would is a
table that breaks the day a preset has more experts than classes.

There is no gate-mass column here, and no factor above 2.00. With top-1 selection
every gate normalises to 1, so the mass a bucket drops is the token fraction again
— a second column repeating the first. The lossless factor, 2.00, is what the
1.60× imbalance costs in headroom: half the capacity again is thrown away to serve
the same 768 tokens without a drop, and every row above it would repeat this one.

### The same dispatch at top-2, on a pair plant (`micro`)

A top-2 study needs a plant in which every token owns two experts. The class plant
cannot be it: it leaves the unplanted router rows at zero, a sigmoid reads zero as
probability 0.5, and every token's second slot becomes a tie broken by expert
index. `synth.plantPairRouter` gives each of the four classes two experts — its
roster split alternately into halves — and routes a token in class `c`, half `h`,
to `2c + h` (its own) and to `2c' + h`, where `c'` is the next class round the
ring. Both are functions of the token alone, and the other six rows for that token
are demoted, so the choice is not a tie. The two logits are the token's; the plant
writes them divided by the RMS normaliser's gain, because a one-hot under that
normaliser arrives at √d and would otherwise saturate both sigmoids.

| Measure | Value |
| --- | --- |
| Assignment pair as planted | 100.0% |
| Primary expert as planted | 100.0% |
| Load per expert | 0.234 · 0.161 · 0.268 · 0.230 · 0.296 · 0.309 · 0.262 · 0.240 |
| Imbalance (max/min) | 1.91× |
| Primary gate share, min / max | 62.7% / 79.5% |
| Active FLOPs / dense | 33.3% |
| Smallest lossless capacity factor | 1.50 |

A bucket of that size can be filled four ways, and the difference is the reason
top-2 has anything to say. `fifo` is GShard's rule, first come first served;
`heaviest first` keeps the largest gate in each expert and drops the rest;
`token heavy first` keeps every token's heavier assignment ahead of every token's
lighter one and lets the gate decide inside each group; and `global budget` drops
the per-expert bucket altogether and keeps the same factor's worth of assignments
across all experts, heavy ones first. The first three shed exactly the same number
of assignments — each expert loses `max(0, load − capacity)` under any of them —
so that count is a property of the dispatch; the global budget serves one budget
instead of eight buckets, so its count differs by whatever the underfull buckets
could not use. The `heavy` column is the count that matters for answers. The floor
it is measured against, `Σ_e max(0, heavy_e − capacity)` — the heavy assignments
the bucket size itself forces out, whatever the order — is stated in the read
below and not carried as a column: every rule that reaches it prints the same
number on the heavy count in the row above.

| Factor | Rule | Assignments dropped | Heavy dropped | Gate mass dropped | Tokens with no expert | Drop by class |
| --- | --- | --- | --- | --- | --- | --- |
| 0.75 | arrival order | 424 of 1,536 (27.6%) | 217 | 27.7% | 135 whole · 154 partial | 12.8% · 21.1% · 18.6% · 15.5% |
| 0.75 | heaviest first | 424 of 1,536 (27.6%) | 11 | 15.0% | 2 whole · 420 partial | 0.0% · 0.9% · 0.0% · 0.0% |
| 0.75 | token heavy first | 424 of 1,536 (27.6%) | 11 | 15.0% | 2 whole · 420 partial | 0.0% · 0.9% · 0.0% · 0.0% |
| 0.75 | global budget | 384 of 1,536 (25.0%) | 0 | 11.8% | 0 whole · 384 partial | 0.0% · 0.0% · 0.0% · 0.0% |
| 1.00 | arrival order | 153 of 1,536 (10.0%) | 79 | 10.0% | 34 whole · 85 partial | 1.9% · 6.2% · 5.5% · 2.7% |
| 1.00 | heaviest first | 153 of 1,536 (10.0%) | 0 | 4.7% | 0 whole · 153 partial | 0.0% · 0.0% · 0.0% · 0.0% |
| 1.00 | token heavy first | 153 of 1,536 (10.0%) | 0 | 4.7% | 0 whole · 153 partial | 0.0% · 0.0% · 0.0% · 0.0% |
| 1.00 | global budget | 0 of 1,536 | 0 | 0.0% | 0 whole · 0 partial | 0.0% · 0.0% · 0.0% · 0.0% |
| 1.25 | arrival order | 27 of 1,536 (1.8%) | 14 | 1.7% | 1 whole · 25 partial | 0.0% · 0.4% · 0.0% · 0.0% |
| 1.25 | heaviest first | 27 of 1,536 (1.8%) | 0 | 0.8% | 0 whole · 27 partial | 0.0% · 0.0% · 0.0% · 0.0% |
| 1.25 | token heavy first | 27 of 1,536 (1.8%) | 0 | 0.8% | 0 whole · 27 partial | 0.0% · 0.0% · 0.0% · 0.0% |
| 1.50 | every per-expert rule | 0 of 1,536 | 0 | 0.0% | 0 · 0 | 0.0% · 0.0% · 0.0% · 0.0% |

The global budget's rows stop at 1.00, the factor at which it drops nothing: 1.25
and 1.50 dropped zero assignments, zero heavy ones, zero gate mass and zero of
every class — the same row as 1.00 to every decimal — so they are not tabulated.
The same rule already stops the per-expert block at 1.50.

**Read.** At factor 1.00 the ordering rules drop the same 153 of 1,536
assignments, and the gate mass separates them: 10.0% against 4.7%, with 34 tokens
left with no expert under FIFO and none under heaviest-first. First-come-first-
served is not paying for its drops; it is choosing the wrong ones. The same
reading at factor 0.75 is starker — 135 whole tokens against 2 — and at 1.25 the
FIFO rule still loses twice the mass.

The token rule is the one this study was asked for, and it is the same rule: at
every factor it sheds the same heavy assignments and the same count as
heaviest-first, 11 heavy at 0.75 and none from 1.00 up. That is arithmetic rather
than a tuning result. A token's two gates sum to 1, so its heavy assignment
carries at least half of its routed weight and its light one at most half; no
bucket can therefore prefer one token's light assignment to another token's heavy
one, and "keep the token's heavy assignment" and "keep the largest gates in the
bucket" are the same instruction. Measuring it is what makes that a fact about
this dispatch instead of an assumption about it.

It is also optimal for answers, which the floor shows: at 0.75 each expert must
shed 11 heavy assignments at a bucket of 12, heaviest-first sheds exactly 11, and
arrival order sheds 217 — 206 of them that no bucket size forced. So the remaining
cost at that factor is the bucket, not the ordering, and no drop rule that honours
one bucket per expert can better it.

Only a different *constraint* does. The global budget keeps the same factor's
worth of assignments without a per-expert bucket and spends them on heavy
assignments first: at 0.75 it sheds 25.0% of the assignments and not one heavy
one, so it costs no answer, where the per-expert rules at that factor cost 11.
The price is the payload: its largest expert holds 18 tokens against the 12 that
factor reserves. That trade is the finding — the ordering was never the problem.

There is one thing the gate mass does *not* buy, and it is stated here so the
column is not over-read. Every token's two gates sum to 1, so a rule that drops
without looking at the gate loses mass in proportion to the count: FIFO's 27.6%
and 27.7% at factor 0.75, and its 10.0% and 10.0% at 1.00, are the same number
twice. The mass column earns its place only where the rule can see the gate —
which is the comparison this table draws, and which at top-1 cannot exist at all,
because every gate is 1.

### What the bucket costs the answer

A count of drops and a weight of lost mass are both proxies, and this study is
about which proxy to trust. So the top-2 experts are also given something to say:
`synth.plantAnswerExperts` makes expert `e` write a signature token into the answer
register (chosen so that no token is its own answer — a token whose bucket drops
both assignments keeps only its own one-hot, and would otherwise look free), and a
readout copies the register into the token block. The rule is then a real
next-token function — a token's successor is its primary expert's signature — and
the intact model answers it at 100.0% of 768 positions against 3.2% chance.

Each row then reports `positionsLostPrimary`, the tokens whose heavier assignment
the bucket removes. On this plant a token is cost an answer exactly when that
assignment went, and the identity — accuracy is one minus this rate at every factor
and rule, with no token that keeps its heavy assignment wrong — is checked by
replaying every row inside the forward pass in the test file rather than by
replaying it here. This study's run has 82 measurements in it.

| Factor | Rule | Answers lost | Served FLOPs / dense | Peak per-expert bucket |
| --- | --- | --- | --- | --- |
| 0.75 | arrival order | 217 of 768 (28.3%) | 24.1% | 12 (cap 12) |
| 0.75 | heaviest first | 11 of 768 (1.4%) | 24.1% | 12 (cap 12) |
| 0.75 | token heavy first | 11 of 768 (1.4%) | 24.1% | 12 (cap 12) |
| 0.75 | global budget | 0 of 768 (0.0%) | 25.0% | 18 (cap 12) |
| 1.00 | arrival order | 79 of 768 (10.3%) | 30.0% | 16 (cap 16) |
| 1.00 | heaviest first | 0 of 768 (0.0%) | 30.0% | 16 (cap 16) |
| 1.00 | token heavy first | 0 of 768 (0.0%) | 30.0% | 16 (cap 16) |
| 1.00 | global budget | 0 of 768 (0.0%) | 33.3% | 24 (cap 16) |
| 1.25 | arrival order | 14 of 768 (1.8%) | 32.7% | 20 (cap 20) |
| 1.25 | heaviest first | 0 of 768 (0.0%) | 32.7% | 20 (cap 20) |
| 1.25 | token heavy first | 0 of 768 (0.0%) | 32.7% | 20 (cap 20) |
| 1.50 | every per-expert rule | 0 of 768 (0.0%) | 33.3% | 24 (cap 24) |

The global budget stops at 1.00 for the reason the rule table gave: above its
lossless factor it loses no answer, serves 33.3% of dense FLOPs and peaks at 24
whatever the factor, so the rows above 1.00 would repeat it. What that row is
worth reading for is the peak: 24 against the 16 the factor reserves.

**Read.** At factor 1.00 arrival order costs 79 of 768 answers (10.3%) and keeping
the heavier assignment first costs none, on the same 153 dropped assignments. The
gate-mass column said 10.0% against 4.7% and could not say whether either was
worth a wrong answer; this one says one is worth 10.3% of them and the other
nothing at all. It also corrects a reading the mass column invites: 4.7% of mass
bought zero lost answers, because every assignment heaviest-first sheds is the
partner's, and the answer is the heavy expert's. Mass is a proxy for the count of
*heavy* assignments, not for the cost.

What it costs in machine time is set by the factor, not by the rule: the bucket
sheds the same count however it is filled, so all three per-expert rules sit on
the same served-FLOPs row. The price of keeping every answer therefore falls only
when the constraint changes: arrival order needs 1.50 (33.3% of dense FLOPs),
heaviest-first and the token rule need 1.00 (30.0%), and the global budget needs
0.75 (25.0%) — and the last of those is paid for by a peak bucket of 18 where the
factor reserves 12.

What the readout buys is the attribution, not a second statistic, and the first
version of this table overpaid for it: a replay of all six buckets printed
accuracy, MRR and a kept/dropped split, and all three turned out to be exact
functions of the same two survival bits — accuracy one minus the primary-loss
rate, MRR taking three values decided by which assignment survived. The replay is
now a floor over every row, and the column above is derived from the mask the
dispatch already computed.

**What it can show.** That the dispatch mechanism is exact, what selectivity
costs, and what a capacity policy would throw away to buy it; at top-2, that the
rule which fills a bucket — not the bucket — decides about half of what the drop
costs in gate mass, and *all* of what it costs in answers, and that the ordering
is a solved problem here: four rules, two of them arrived at independently, land on
the same heavy-assignment floor. **What it cannot show.** That a learned router would find the classes, what the
bucket's size itself costs once the ordering is optimal — this table prices the
floor but does not search for a bucket shape that lowers it — or that this answer
rule — a plant's signature map — is representative of language. It prices
dispatch policies on one
constructed dispatch, which is a price list, not a search.

---

## Task 6 · Collision, where the two memory organs disagree

**Data.** One key `x`, six times followed by `y`, then once followed by `z`, then
a query `x`. Twelve cases. Everything sits inside the window (15 tokens, window
24). The second layout moves the six `(x,y)` pairs behind 40 tokens of filler, so
they fall out of the window.

**Rule.** `z` — the last continuation, which is what the delta memory keeps.
**Why it is different from task 2.** In task 2 the window sees only `z`, so both
organs agree and the task cannot say anything about combination. Here the window
sees all seven writes, its softmax makes it a plurality verdict (6/7 for `y`), and
the delta memory's last write says `z`. The organs nominate different tokens at
the same position, which is the precondition for measuring a policy.

**Measures.** Accuracy of the model; each organ's own nomination from the same
forward pass (read off the fused block's trace); the rate at which they disagree;
who was right when they did; and the **purity** of the answer — the share of the
logit row's positive mass on the top token, which is scale-free, so a loud model
cannot be flattered by an absolute margin.

**What it can show.** Whether the pair's combination rule is a policy or a
tuned sum, and what a gain ratio does to a sum. At the tuned ratio it shows that
the sum is right for the wrong reason (purity 56.5% against the policy's 82.6%).

**What it cannot show.** Which policy is best. One constructed comparison per
position with a fixed temperature is not a search over policies, and no learned
gate is available here.

### The collision results (run41, nano)

| Layout | Combination | Accuracy | Window alone | Linear alone | Disagreement | Purity when they disagree |
| --- | --- | --- | --- | --- | --- | --- |
| copies inside the window | sum | 100% | 0% | 100% | 100% | 56.5% |
| copies inside the window | policy | 100% | 0% | 100% | 100% | **82.6%** |
| copies behind the filler | sum | 100% | 100% | 100% | 0% | — |
| copies behind the filler | policy | 100% | 100% | 100% | 0% | — |

The second layout is the negative control, and it is also the correction of a
queued item: with the copies outside the window, the window sees exactly the write
the memory keeps, the organs agree on 100% of positions, and the task measures
nothing about arbitration. The queued version of the task, as written, was
therefore not a test.

### The gain sweep: where the sum breaks

`windowGain` multiplies the window organ's vote against the linear organ's. The
sum's answer is a function of it; the policy's is not.

| Window gain | Sum | Policy | Sum's purity |
| --- | --- | --- | --- |
| 0.25 | 100% | 100% | 82.4% |
| 0.5 | 100% | 100% | 70.8% |
| 1 | 100% | 100% | 56.5% |
| 2 | **0%** | 100% | 57.7% |
| 4 | **0%** | 100% | 69.0% |

Two things are worth reading off it. First, the sum is only correct while the
window is quieter than about twice the memory's gain, so it has a hyperparameter
with a right range and no right value. Second, at gain 2 and 4 the sum is
**confidently wrong** — purity rises to 69% — which is the limit of any
share-based arbitration and is stated as such in `ARCHITECTURE.md` §5.

---

## Task 7 · Depth: the same motif, stacked

**What it asks.** The three-width sweep (below) answers "does a constructed
circuit improve with width?" and gets no. It cannot answer "does it survive
being stacked?", because every preset is a different width as well as a different
depth. This study holds the width fixed at `nano` and stacks the motif 1, 2 and 3
times, with each motif's mixture present and neutral — a stack that skips its
mixture is a cheaper model, and the table would then be measuring the cheaper one.

**Task.** The automaton of Task 1, unchanged: 8 sequences × 96 tokens on the default
grid (2 × 32 at the matched grid), rule oracle 100%, chance 3.8%.

| Motifs | Blocks | Params (held / non-zero) | Accuracy | Rule oracle | Cache @512 |
| --- | --- | --- | --- | --- | --- |
| 1 | 2 | 93,060 / 1,108 | 100.0% | 100.0% | 43 KB |
| 2 | 6 | 727,760 / 2,250 | 100.0% | 100.0% | 86 KB |
| 3 | 9 | 1,085,496 / 3,296 | 100.0% | 100.0% | 128 KB |

**What it can show.** That the register map survives depth: a second motif's query
reads the same named block the embedding wrote, so the second circuit is the first
one again and the answer register only doubles in gain. And what depth costs: one
window per motif, linear in the cache — 43 → 86 → 128 KB.

**What it cannot show.** That a *trained* stack would keep its registers separable.
Nothing here is trained, and a constructed circuit that repeats itself exactly is
the easiest case a depth test can be given. The parameter jump (93k → 728k) is
mostly the two neutral mixtures, which cost and do nothing: it is the price of
measuring the architecture's motif rather than a cheaper stack.

---

## Task 8 · The surgery: one circuit, eight family geometries, four widths

**What it asks.** The request was to combine the advantages of different open-weight
families by surgery. This task asks the only question that can be answered without
their weights: **which interface refuses a transplanted circuit, and which is free?**

**Method.** Eight hosts — the six families whose mechanism is in the stack, plus
a bracket pair either side of the 31-lane threshold (StableLM leaves 32 lanes
outside its rotation, InternLM 30) — at **four residual widths: 128, 200, 384 and
512**. Each carries one family's published geometry: head width, query/KV group,
window, logit cap, sink, and positional rotation. The head count is derived from
the width (`heads = round(width / headDim)`), which is what a family does when it
scales; 200 is deliberately not a multiple of any head width, so the head set
over- or under-covers the stream and the projection is not square. The donor is
the induction circuit in MOSAIC's geometry, planted five ways: a lane-aligned
**copy**; a **re-plant** at lane 0; a re-plant at lane `rotaryDim`; a re-plant at
the **best** lane the head offers (`headDim − 31` when there is no unrotated one);
and a **ceiling** with the rotation off. The task is the automaton, 3 × 32 tokens.

Eight hosts at 384, for continuity with run07 (the full 32-row table is in
`results/2026-11-28-run21.md`, which ran the canonical instance `3 × 32`,
digest `f830c40c`, at the `milli` size class):

| Host | head | q/kv | rotation | lanes left | copy | @0 | @R | @best | ceiling |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MOSAIC | 32 | 12/3 | none | 32 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| Qwen3 | 128 | 3/1 | 128/128 | 0 | 63.8% | 63.8% | n/a | 100.0% | 100.0% |
| Llama 3 | 64 | 6/2 | 64/64 | 0 | 81.0% | 81.0% | n/a | 100.0% | 100.0% |
| Phi-4 | 96 | 4/4 | 48/96 | 48 | 58.6% | 58.6% | 100.0% | 100.0% | 100.0% |
| Gemma 3 | 256 | 2/1 | 256/256 | 0 | 46.6% | 48.3% | n/a | 100.0% | 100.0% |
| gpt-oss | 64 | 6/2 | 64/64 | 0 | 81.0% | 81.0% | n/a | 100.0% | 100.0% |
| StableLM | 64 | 6/3 | 32/64 | 32 | 81.0% | 81.0% | 100.0% | 100.0% | 100.0% |
| InternLM | 64 | 6/6 | 34/64 | 30 | 81.0% | 81.0% | n/a | 100.0% | 100.0% |

And by width, the whole claim in four rows:

| Width | exact at R | closed hosts recovered at `@best` | ceiling below 100% | cache over the eight |
| --- | --- | --- | --- | --- |
| 128 | 3 of 8 | 5 of 5 | none | 7 KB – 513 KB |
| 200 | 3 of 8 | 5 of 5 | none | 14 KB – 770 KB |
| 384 | 3 of 8 | 5 of 5 | none | 21 KB – 1.50 MiB |
| 512 | 3 of 8 | 5 of 5 | none | 28 KB – 2.00 MiB |

**What it can show.** Four things. The rotation is the only fatal interface —
Phi's 41.4-point gap between lane 0 and lane 48 is the same weights in the same
geometry. Every host can carry the circuit once the rotation is off, at every
width, so width, group, window, cap and sink are not the obstacle. The residual
width is not an input to the rule at all: the same 12 of 32 cells are exact, and
they are the three hosts with 31 unrotated lanes. And the rule is *sufficient*,
not necessary: all twenty closed cells recover at `@best`, which is the
counterexample that amends §8 and D23's lane sweep (accuracy is monotone in the
lane, and a lane whose rotation is under a radian per token works).

**The bill.** Parameters 1.27× across hosts at a fixed width, FLOPs 1.49×, and
cache **73×** at 384 (21 KB to 1.50 MiB, D20) and 4× more across widths. The bill
is accounting over a shape, so it carries no task instance; the scores beside it
are the canonical `3 × 32`, digest `f830c40c`.

**What it cannot show.** Anything about a real checkpoint. No weight of any family
is copied, and no host is a verified config — they are the families' *ratios*
scaled to four widths. A copy of the donor's matrices also cannot be read as
evidence of a mechanism transfer: the 31-lane register fits in one head, so the
copy is one bet that one head aligns, and the table reports when that bet pays
(D19). Every column is tagged with the task instance it was measured on —
3 sequences × 32 tokens, digest `f830c40c` — so two runs are comparable exactly
when those match, and `node src/bench/verify.mjs` re-runs the matrix twice to
prove they do (D25).

---

## Task 9 · The width schedule: what a per-layer mixture costs

**What it asks.** Of the 33 mechanisms in the family ledger, exactly one can be
adopted without touching a register: OpenELM's different feed-forward width per
layer. It changes `dFf`, and no register indexes `dFf`. So it is ABI-safe by
construction — and the only question left is what it costs.

**Method.** `micro` stretched to 12 blocks (four mixtures, 1,280 of total width),
three schedules at the *same* total width: uniform, front-loaded (1.75× at the
first mixture decaying to 0.55× at the last) and back-loaded (the mirror). Each
model's mixture projections are filled at `1/sqrt(fan-in)`, which is what makes a
width change a distribution change rather than a gain change. The signal measured
is the residual RMS at every block of a real forward pass, on a declared probe:
**1 × 32 tokens** of `inductionSequences`, alphabet 10, seed 4, digest `7e6ea278`.
The parameters, FLOPs and cache columns are accounting over the shape and would be
the same number on any probe.

| Schedule | widths | params | FLOPs/token | cache @8k | final RMS vs uniform |
| --- | --- | --- | --- | --- | --- |
| uniform | 256 · 256 · 384 · 384 | 6,432,184 | 5.88 × 10⁶ | 437 KB | — |
| front-loaded | 512 · 384 · 256 · 128 | 6,432,184 | 5.88 × 10⁶ | 437 KB | +1.3% |
| back-loaded | 128 · 256 · 384 · 512 | 6,432,184 | 5.88 × 10⁶ | 437 KB | −1.2% |

**What it can show.** That at an equal budget the schedule is free: identical
parameters, FLOPs and cache to the byte, because a mixture's bill is linear in
`dFf` and nothing else. The test asserts that identity exactly rather than within
a tolerance. And that its only visible effect on the signal is 1.3% of residual
RMS at the output (D24).

**What it cannot show.** Whether the distribution is worth anything. Front-loaded
versus back-loaded is a quality question and this foundry has no training run. The
result is a price list with a null benefit, which is why the ledger grades the
mechanism `adapt` and not `adopt`.

---

## The ablation matrix (nano)

| Variant | held params | non-zero | Accuracy | Rule | Chance |
| --- | --- | --- | --- | --- | --- |
| neutral · no circuit | 93,060 | 577 | 0.0% | 100% | 3.8% |
| shift only | 93,060 | 735 | 0.0% | 100% | 3.8% |
| linear, no shift | 93,060 | 702 | 0.0% | 100% | 3.8% |
| shift + linear (additive) | 93,060 | 860 | 100.0% | 100% | 3.8% |
| shift + linear (delta) | 93,060 | 860 | 100.0% | 100% | 3.8% |
| shift + window | 93,060 | 983 | 100.0% | 100% | 3.8% |
| pair, side by side and added | 93,060 | 1,108 | 100.0% | 100% | 3.8% |
| pair, fused and summed | 93,060 | 1,108 | 100.0% | 100% | 3.8% |
| pair, fused and arbitrated | 93,060 | 1,108 | 100.0% | 100% | 3.8% |

Every row holds the same parameters, in the same organs, with the same shapes.
Only the non-zero count differs. The last three rows hold the *same* non-zero count
as well: they differ only in whether the pair is one block or two, and in whether
the votes are added or arbitrated. `paramBreakdown` reports held and active totals
because 98.8% of a constructed model is zeros, and a table that quoted only the
held count would inflate the circuit by two orders of magnitude.

The induction task cannot separate the last three rows — 100% everywhere, because
on a 26-cycle the organs agree almost always. That is the point of task 6.

---

## The three-width sweep

| Preset | d | held / non-zero | Accuracy | Seconds | Tokens/s (run41) |
| --- | --- | --- | --- | --- | --- |
| nano | 96 | 93,060 / 1,108 | 100% | 0.19 | 5,958 |
| micro | 160 | 247,238 / 1,618 | 100% | 0.48 | 2,400 |
| milli | 320 | 975,755 / 2,987 | 100% | 1.80 | 640 |

Accuracy is flat because the wiring is what does the work. The cost grows as the
square of the width, which is the only thing width changes here.

The two timing columns are wall clock from run41 on the machine that wrote this,
and they move with that machine: the same three rows read 5,401 / 2,274 / 632 in
run34 and 6,960 / 2,333 / 582 in run43, with the parameter counts and accuracies
identical in all three runs. Parameter counts and accuracies are identical across runs; the seconds are
not, and a table that quoted them as if they were reproducible would be lying
about what a CPU measurement is.

---

## The ladder (accounted, not run)

| Model | total | active/token | FLOPs/token | cache | intensity |
| --- | --- | --- | --- | --- | --- |
| MOSAIC-0.5B | 0.493 B | 238 M | 5.19 × 10⁸ | 25.5 MiB | 19.4 |
| MOSAIC-1.7B | 1.725 B | 743 M | 1.66 × 10⁹ | 102 MiB | 15.5 |
| MOSAIC-4B | 4.037 B | 1.58 B | 3.52 × 10⁹ | 210 MiB | 16.0 |
| MOSAIC-9B | 9.094 B | 4.19 B | 9.53 × 10⁹ | 680 MiB | 13.4 |
| MOSAIC-27B | 27.07 B | 10.9 B | 2.42 × 10¹⁰ | 1.44 GiB | 15.7 |

The feed-forward width is *solved* for a target total, not written down and hoped
for; `deriveShape` does the arithmetic and the table prints what it achieved. The
cache column is at each rung's stated context, at 4 bytes per element.

---

## The equivalence checks

| Check | Result | Held by |
| --- | --- | --- |
| Tiled online softmax (with sink) vs naive, 4 windows × 3 sinks × 3 block sizes | < 1e−12 | `test/invariants.test.mjs` |
| Cached decode vs full prefill, 48 tokens | 0.00e+0 | same |
| Latent KV at full rank vs uncompressed | < 1e−12 | same |
| A cached decode through the fused pair equals the prefill | < 1e−9 | same |
| Causality: a future token cannot move an earlier logit | < 1e−12 | same |
| Cache bytes are flat in context for a flat organ | exact | same |
| The fused pair holds the same parameters as the pair in two blocks | exact | `test/circuits.test.mjs` |
| Fused kernel row vs naive row (the CUDA algorithm) | < 1e−12 | `test/kernels.test.mjs` |
| MoE bucket build is a partition; gather equals scatter | exact | same |
| The fused pair's epilogue, written from the equation, vs the organ's own output | < 1e−12 | `test/transplant.test.mjs` |
| The arbitration is invariant to a constant scaling of either vote | < 1e−12 | same |
| A copy into the donor's own geometry is bit-identical to a re-plant there | exact | same |
| The four-width matrix, run twice in one process with the host order reversed | identical digest `c69dc2a6`, 32 cells, all ten columns at full precision | `src/bench/verify.mjs` |
| The same matrix in three fresh processes (natural / reversed / shuffled order) | one digest, `c69dc2a6` | same |
| A cell re-scored in the same process | identical to the last digit | `test/reproducibility.test.mjs` |

These are the tests that a GPU implementation would have to keep passing. They
are cheap, they are exact, and they catch the class of bug that a kernel rewrite
introduces — which is the only reason to have them before the kernel exists.

---

## Task 10 · The size axis: three classes of the same suite

**What it measures.** Everything above, run at three residual widths — 96, 160 and
320 — plus the surgery matrix at each class's own width. Each class is a dated run
through the same `runAll`/`surgeryStudy` path: `node src/bench/run.mjs
--preset=nano`, `--preset=micro`, `--preset=milli` produce `run19`, `run20` and
`run21`. The canonical task instance is unchanged (`3 × 32`, `f830c40c`) at all
three, which is what makes a comparison between classes a size effect rather than a
task effect. `docs/SIZES.md` is generated from those three artifacts by
`node src/sizes.mjs --write`; the table below is a summary of it, not a second
source.

**The grid is matched, and it is part of the measurement.** All three classes run
one identical effective grid, `MATCHED_GRID` in `src/bench/suite.mjs` — induction
2 sequences and 2 trap cases, retrieval 6 cases over 2 pair counts, arbitration 2
cases, depth 2 sequences, motifs 2 × 32. It is the grid `milli` can afford, and
`milli` sets it because it is the binding class: it carries the same
preset-independent sections (the 32-cell surgery matrix, the lane sweep) as the
others at 11× the per-token cost. What each class gives up for that comparability:
`nano` 22 of its 24 induction sequences, 14 of 20 retrieval cases, 2 of 4 pair
counts, 10 of 12 arbitration cases, 6 of 8 depth sequences and 6 × 64 of its motif
study; `micro` 8 of 10 induction sequences, 4 of 10 retrieval cases, 4 of 6
arbitration cases and 6 of 8 motif sequences; `milli` nothing — the shared grid is
its own. `nano`'s full-grid numbers stay in `run15`, superseded as canonical and
never deleted. The artifact records `declared` and `effective`; `test/sizes.test.mjs`
fails if the three grids differ or if a class's declared grid and the studies it ran
disagree.

| | `nano` (`run19`) | `micro` (`run20`) | `milli` (`run21`) |
| --- | --- | --- | --- |
| residual width | 96 | 160 | 320 |
| parameters (MOSAIC) | 93,060 (1,108 non-zero) | 247,238 (1,618) | 975,755 (2,987) |
| decode cache at 8k | 43,776 B | 223,744 B | 1,310,208 B |
| FLOPs per token | 4.30 × 10⁵ | 2.95 × 10⁶ | 1.76 × 10⁷ |
| effective grid | 2 / 6 / 2 / 2 / 2 × 32 | **identical** | **identical** |
| induction organ table | 0, 0, 0, 100 ×6 | **the same nine numbers** | **the same nine numbers** |
| frequency trap | additive 0%, delta 100% at 4 and 8 | **identical** | **identical** |
| exact depth | 100.0% / 10.5% / 1.2% | **identical** | **identical** |
| motif depth 1 / 2 / 3 | 100.0% each | **identical** | **identical** |
| the matrix at the class width | 3 of 8 exact at R, 0 ceilings below 100%, 5 of 5 recovered | **the same verdicts** | **the same verdicts** |
| cache spread across hosts at that width | 76.0× | **106.1×** | 88.4× |
| whole-suite spend | 3.13 × 10¹⁰ in 251 (52.2%) | 3.39 × 10¹⁰ in 251 (56.5%) | 4.57 × 10¹⁰ in 251 (76.2%) |

**What it establishes.** With the case counts held equal, **no study row moves with
width**: the induction organ table, the frequency trap, exact depth, motif
composition, arbitration and retrieval return identical numbers at 96, 160 and 320,
and the lane verdicts are identical at all three plus the 384 canvas (D29). What
moves is the bill — and not by one factor, since the host cache spread is 76.0× /
106.1× / 88.4× and not monotone in width. The three rows v0.9 published as "moves
with width" (depth's forgetting and neutral rows, the window-of-8 retrieval row)
are retired as grid artefacts: at a matched grid all three widths agree.

**What it does not establish.** Anything about quality, and nothing about a
*smaller* difference than the grid resolves: the matched grid is deliberately thin
(2 induction sequences, 6 retrieval cases), so a width effect larger than the grid's
noise is ruled out, not measured. Three classes are three points on a price curve,
not three models that know anything.
