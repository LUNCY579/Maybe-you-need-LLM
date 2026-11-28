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
| FLOPs per run | 4 × 10¹⁰ | the whole suite uses 1.27 × 10¹⁰ in 59 measurements |
| Wall clock per measurement | 120 s | a measurement that slow is a bug |
| RSS | 1200 MiB | this laptop runs other things; the suite peaks at 72 MiB |

A refusal is recorded with the number that caused it, so "the budget stopped me"
is a fact in the results file rather than a guess in a chat.

---

## Task 1 · Induction

**Data.** 24 sequences × 96 tokens from a deterministic automaton: a random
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
alphabet so a query key occurs exactly once, query last; 20 cases per size.

**Prediction.** The value. **Rule.** The follower of the query key. **Chance.**
1/13.

**What it can show.** Where a window's cliff is, whether a hybrid inherits both
behaviours, and what rotation costs on a content register.

**What it cannot show.** Multi-hop retrieval, or retrieval from a large corpus.
Both would need a corpus, which would confound the architecture with the data.

---

## Task 4 · Exact depth

**Data.** 8 sequences × 128 parentheses, biased open so the depth wanders rather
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
replaying it here. 59 measurements in the run.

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

These are the tests that a GPU implementation would have to keep passing. They
are cheap, they are exact, and they catch the class of bug that a kernel rewrite
introduces — which is the only reason to have them before the kernel exists.
