# MOSAIC — the architecture

**M**osaic **O**f **S**urgically **A**ssembled **I**nherited **C**omponents.

A decoder-only hybrid: three stages in a repeating motif, a documented
residual-stream register map, a **retrieval pair that arbitrates between two
memory organs** instead of adding them, and a stack whose every borrowing is
named with the family it came from and the bill it arrives with.

This document is the specification. `src/model.mjs` is the implementation,
`src/organs/hybrid.mjs` is the arbitration, and `src/accounting.mjs` is the
invoice.

---

## 1. The motif

Three stages, four organs:

```
shift (conv) ── retrieval pair (linear ∥ window, arbitrated) ── mixture (moe)
```

| Stage | Organ | Buys | Costs | Borrowed from |
| --- | --- | --- | --- | --- |
| 1 | Double-gated short convolution | a one-step shift, local feature mixing, ~3d parameters | three taps of context only | LFM2 (double-gated conv); Griffin/Mamba (short conv in a hybrid) |
| 2a | Gated linear attention, delta rule | O(1) state, unbounded context, exact accumulation, last-write memory | a d×d state per layer; no exact recall of a value only seen once unless it was the last write to that key | Qwen3-Next Gated DeltaNet; Kimi Linear; Mamba/SSM line; Katharopoulos linear attention |
| 2b | Windowed GQA, sinks, QK-norm, latent KV | exact retrieval inside the window; a *normalised* plurality vote | linear cost in the window; forgets beyond it | Mistral & Gemma 2/3 (window); Llama 2/3 & Qwen (GQA); Qwen3 & Gemma 3 (QK-norm); gpt-oss (sinks); DeepSeek (MLA latent cache) |
| 3 | Fine-grained MoE, shared expert, sigmoid router, load bias | capacity per FLOP; a shared path so no token is unserved | routing imbalance; dispatch complexity | Shazeer; GShard; DeepSeek-MoE (fine-grained + shared); DeepSeek-V3 (sigmoid router, bias correction); OLMoE |

The ordering is not arbitrary, and it used to be wrong in this document. The
shift is **first**, because every retrieval key is a function of the *previous*
token and a shift written after the organs that read it is a shift they cannot
use. 2a and 2b are **one stage, not two**: they answer the same question from
two different memories, they are compared per position, and the comparison is
what decides the answer (§5). The mixture is last, so its capacity is
conditioned on everything the sequence has been through.

## 2. The register map

The residual stream is not an anonymous vector. It is a set of named registers,
and their widths are fixed by the vocabulary:

| Dimensions | Register | Written by | Read by |
| --- | --- | --- | --- |
| `[0, V)` | token identity | the embedding | every organ's query/value; the tied head |
| `[V, 2V)` | shifted identity | the conv organ (one-step shift) | every retrieval organ's key |
| `[2V, 3V)` | answer | the retrieval pair | the readout |
| `d-2` | depth | the accumulator | the depth probe |
| `d-1` | constant 1 | the embedding | any organ that needs a position-free constant |

The model refuses to construct if `3V + 2 > d`. That check is a test.

**This idea is not new to this repository.** `mech-interp-lab`'s hand-wired
induction model already splits an 18-dimensional stream into `identity` /
`shifted` / `marker` blocks of six, for exactly this reason, and its README says
so. What is new here is the scale and the purpose: the same construction carried
into a full hybrid stack with four organ families, used to *price organs against
each other* rather than to demonstrate a circuit.

## 3. The five interface invariants

These are the conditions under which a hand-built circuit survives the stack.
Each one was found by a failure, and each has a measured price in
`docs/SURGERY.md`.

1. **Scale-free scores.** Every query and key is L2-normalised per head before
   the dot product (QK-norm). A score is a cosine; the residual stream's norm
   cannot move it. Without this, a logit moves whenever a *different* organ adds
   to the stream, and nothing is constructible.
2. **Scale-free values.** Every value head is L2-normalised too (v-norm). An
   organ's output magnitude is then exactly its gain, so two organs can be given
   comparable voices and an ablation compares *function*, not loudness.
3. **Registers are position-free.** Partial RoPE rotates the first `rotaryDim`
   entries of every head, so no register that must match across positions may
   live there. Measured: turning RoPE(4) on for a retrieval circuit costs 5–25
   points of accuracy.
4. **The shift is explicit and comes first.** Induction needs
   `key(j) = token(j-1)`; the conv organ provides it in weights. A distance bias
   would do it in two numbers (`mech-interp-lab` takes that route); the conv
   organ earns its 3d parameters only when the model also needs local mixing.
5. **Two votes are compared on one stream.** A fused pair normalises its own
   input twice — once per organ, from the same residual row — and runs the two
   organs in parallel. Votes taken on different inputs are not comparable, and an
   arbitration between incomparable votes is a coin toss with extra steps. The
   price of this invariant is one residual add saved and one ordering choice
   removed: the organs no longer see each other's outputs.

## 4. The gate, and why the delta rule

The linear organ's state update is

```
S_t = γ_t · (S_{t-1} − β k̂ (k̂ᵀ S_{t-1})) + β k̂ v̂ᵀ
o_t = q̂ᵀ S_t
```

With `β = 0` this is gated linear attention: an accumulator weighted by how
recently and how often a key was written. With `β = 1` and a unit key it is the
delta rule: the write *removes* what the key already addressed, so a key's memory
is overwritten rather than summed.

The difference is not cosmetic, and it is the single most useful thing this
foundry measured:

| Times an old bigram was seen before being superseded | additive (β=0) | delta (β=1) |
| --- | --- | --- |
| 1 | 100% | 100% |
| 2 | 100% | 100% |
| 4 | **0%** | 100% |
| 8 | **0%** | 100% |

An accumulator answers "what usually follows this token"; the delta rule answers
"what followed it last". Induction needs the second. That is why the family that
ships this organ (Qwen3-Next, Kimi Linear) ships the delta rule with it.

`γ = 1` makes the state an exact counter: depth is tracked to arbitrary depth
with max error 0.000 at 128 tokens, where a window of 24 could account for only
21.6% of the positions (analytic bound).

## 5. Arbitration, not summation

Both retrieval organs can answer the same question, and their answers differ in a
way that matters. The window's vote is a softmax over the keys it can see: a
*plurality* over its span, normalised, blind past its edge. The linear organ's
vote is its state read: the *last write* to that key, over the whole sequence,
unnormalised and as loud as its gain.

Adding the two votes is a **sum, not a policy**. When they agree it double-counts
the answer; when they disagree the answer is whichever organ is louder, and that
is a hyperparameter nobody chose for a reason. The pair instead runs both organs
on the same normalised input and decides per position, per block:

```
share_o = max(vote_o) / Σ max(vote_o, 0)        over the answer register
a       = sigmoid(β · (share_window − share_linear))
out     = a · vote_window / max(vote_window) + (1 − a) · vote_linear / max(vote_linear)
```

`share` is a probability-like number in `[0,1]`: a head with one clean match
reports 1, a head averaging seven candidates reports 1/7. Because both votes are
normalised to top-1 mass 1 before mixing, the answer cannot depend on either
organ's gain. `β = 12` is a constructed temperature, like the QK gain, not a
fitted parameter.

Measured on the collision task (`docs/BENCHMARKS.md`, task 6): one key written six
times with follower `y` and once with follower `z`, all inside the window. The two
organs disagree on **100%** of positions, the window's plurality vote is wrong on
**100%** of them, and the delta memory is right on **100%**.

| Combination | Accuracy | Purity of the answer's own vote | Window gain 0.25 | 0.5 | 1 | 2 | 4 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| sum | 100% | 56.5% | 100% | 100% | 100% | **0%** | **0%** |
| policy | 100% | 82.6% | 100% | 100% | 100% | 100% | 100% |

The sum reaches the right answer at the tuned ratio, for the wrong reason: it is
loudness doing the deciding, and a window gain of 2 — perfectly reasonable to
choose by accident — inverts it. The policy has no such ratio to get wrong.

**What arbitration cannot do**, stated here rather than found out later:

- It resolves by *share*, so it cannot rescue an organ that is confidently wrong.
  In the gain sweep at 2 and 4, the sum is wrong *and* its purity rises to 69%:
  a confident wrong answer that no share comparison can distinguish from a
  confident right one.
- It is a policy written by hand, not a learned gate. A trained model would have
  a router here; this repository has no gradients and does not pretend otherwise.
- It changes the stack's function: a fused pair is not the same function as two
  organs in series, because they no longer see each other's writes.

## 6. Sizes

Measured presets — small enough to run on a laptop CPU with no GPU. These are the
numbers `node src/bench/run.mjs --sizes` prints; every one of them is recorded in
the results JSON of a run.

`layers` is a whole number of three-stage motifs (1, 2, 3 motifs → 3, 6, 9
blocks), so no organ is left without its shift or without its partner. The code
refuses a depth that is not, and the refusal is not decoration: at nano, four
layers build `conv → pair → moe → conv` — 388,936 parameters, with a shift organ
whose output nothing reads. The depths were 4, 6 and 10 before the motif became
three stages; 4 and 10 are the two that ended mid-motif.

| Preset | d | heads × headDim | layers | window | motif params (non-zero after init) | cache at 8k | circuit tokens/s (run41) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| nano | 96 | 3 × 32 | 3 | 24 | 370,024 (77,315) | 43 KB | 5,958 |
| micro | 160 | 5 × 32 | 6 | 32 | 3,231,452 (416,394) | 219 KB | 2,400 |
| milli | 320 | 10 × 32 | 9 | 48 | 19,299,449 (2,472,862) | 1.25 MiB | 640 |

The motif counts are the full motif stack with its mixture at `dFf` 192 / 320 /
640 and one pair per motif; the non-zero figure is after the orthogonal
initialisation, which zeroes nothing but rounds many entries to a
non-representable scale. The cache column is the whole model's cache for 8,192
tokens: one window span plus one d×d state per pair, and nothing that scales with
the context — the flatness *is* the reason the linear organ is in the motif. The
throughput column is measured on the compiled three-block circuit (93,060
parameters at nano), single-threaded Float64 with no SIMD; it is quoted to show
the suite is cheap, not that the model is fast. It is also the one column that is
*not* reproducible: it is wall clock from one run, and it moves with the machine.

The billion-class ladder is **accounted, not run**. Each rung names a target
total, and the feed-forward width is *derived* to hit it, so the shape cannot
quietly miss:

| Model | total | active/token | FLOPs/token | cache at context | intensity |
| --- | --- | --- | --- | --- | --- |
| MOSAIC-0.5B | 0.493 B | 238 M | 5.19 × 10⁸ | 25.5 MiB | 19.4 |
| MOSAIC-1.7B | 1.725 B | 743 M | 1.66 × 10⁹ | 102 MiB | 15.5 |
| MOSAIC-4B | 4.037 B | 1.58 B | 3.52 × 10⁹ | 210 MiB | 16.0 |
| MOSAIC-9B | 9.094 B | 4.19 B | 9.53 × 10⁹ | 680 MiB | 13.4 |
| MOSAIC-27B | 27.07 B | 10.9 B | 2.42 × 10¹⁰ | 1.44 GiB | 15.7 |

Intensity above ~15 FLOP/byte at a laptop CPU's balance point (~2.5) and an
H100's (~20) says something specific: this design's decode is compute-bound on
an accelerator and memory-bound on a CPU, which is exactly the trade a hybrid of
this shape is making.

## 7. What the architecture is *not*

- It is not trained, and nothing here says how it would behave if it were. No
  benchmark of language quality is claimed.
- The circuits are a **capability floor**: they prove the organ set can express
  induction, unbounded counting, key→value recall and conditional dispatch
  *without* learning. They do not prove a trained model of this shape beats
  another; that requires a training budget this repository does not have.
- The MoE's routing is *planted*, not learned. The measured 100% purity says the
  dispatch mechanism is exact, not that a trained router would find the classes.
- The capacity table is a measurement of a *policy*, not of the router. The organ
  never drops a token; the study applies GShard's capacity rule to the
  assignments it made. At a factor of 1.00 that drops 11.2% of the tokens, which
  says the imbalance is not cosmetic — it does not say a trained router would be
  balanced. What a dropped assignment costs the *answer* is priced at top-2: a
  token is cost an answer exactly when its heavier assignment goes, so on the same
  153 dropped assignments arrival order leaves 89.7% of 768 answers right and
  heaviest-first leaves 100.0%. The readout that establishes the identity is a
  floor over every row, not a table — its per-row form only restated the mask.
  At top-1 the gate mass the drop removes is the same number as the count, so
  that table reports one of them rather than two of the same; at top-2 the two
  separate, but only when the rule that fills the bucket can see the gate, which
  is why that study compares arrival order against heaviest-first. A third
  ordering — keep each token's heavy assignment, shed the light one — turns out to
  be that same rule, because a token's two gates sum to 1 and its heavy assignment
  therefore beats any other token's light one; the heavy-assignment floor
  (`Σ_e max(0, heavy_e − capacity)`) says every per-expert ordering loses the same
  hand it cannot hold, so the ordering is not where the cost lives. Giving up the
  per-expert bucket for one global token budget is: it keeps every heavy
  assignment at a factor of 0.75 on 25.0% of dense FLOPs, where heaviest-first
  needs 1.00 and 30.0%, and pays with a peak bucket 1.5× the reserved cap.
- The arbitration is *constructed*, not learned. It is a comparison of vote
  shares with a fixed temperature, and its measured win is over a sum with an
  arbitrary gain ratio — not over a learned gate.
- Width does not improve a constructed circuit (100% at d = 96, 160 and 320).
  Accuracy is a property of the wiring; capacity is a property of width, and
  capacity is only worth something to a learner.

## 8. The transplant ABI

The architecture was assembled from organs borrowed from other families, and the
question that decides whether a borrowing is real is: **what crosses the
boundary, a tensor or a specification?**

A tensor crosses only if the two models agree about four things at once — the
residual width, the head geometry, the query/KV group, and the positional scheme.
The first is the ABI and cannot be negotiated: two models of different widths
have no shared register map, so a transplant across widths is a projection and a
different question. The other three were measured (`src/surgery.mjs`, D18–D21),
and the answer is asymmetric:

| Difference | What it costs a transplanted circuit |
| --- | --- |
| head width, 32 → 64 / 96 / 128 / 256 | nothing, if the register still fits in the head |
| query/KV group, 3:1 → 1:1 or 2:1 | nothing on this circuit; the cache bill moves up to 3× |
| window, 24 → 128 / 512 | nothing inside the span; the retrieval sweep (D2) prices the edge |
| logit softcap | 1.2 points at most (Gemma, 49.7% against 50.9%) |
| sink | nothing measurable on a task with an answer |
| **positional rotation** | **the register's lane**: no unrotated lane and there is no guarantee at all; 31 unrotated lanes and it is exact |
| **residual width** | **nothing**: tested at 128, 200, 384 and 512, and the rule does not move (D22) |

So the rule this architecture adopts, and the reason its own numbers are what
they are:

```
rotaryDim + register_width ≤ headDim
```

The register is `3V` lanes for the token/shifted/answer blocks plus two scalars,
and the widest block is `V`, so a head must be at least `V` lanes wider than its
rotation. At `V = 31` and `headDim = 32`, MOSAIC-nano satisfies this by **one
lane**. That is a genuine constraint on the vocabulary: two more symbols and the
nano geometry would have no room for its own circuit, and the fix would be a
wider head — which is why the ladder's head widths (64, 96, 128) are chosen
against `V` and not against a parameter budget.

### 8.1 The rule at four widths

D18–D20 measured this at one residual width, 384, which left the rule open to the
objection that it was a fact about one geometry. `src/surgery.mjs` now builds
every host at **128, 200, 384 and 512**. The second is deliberately not a multiple
of any host's head width, so the head set has to over- or under-cover the residual
stream: `qDim − width` is −32 for Phi at 128 and 512, +56 for Qwen at 200, +128
for Gemma at 128 and 384. Eight hosts, five plantings each — the four the study
already had, plus `r@best`, which plants the register at the last legal lane
(`headDim − 31`) so that a host with no unrotated window reports a number instead
of an `n/a`.

| Width | hosts exact at lane R | of those, closed hosts | ceiling below 100% | cache spread over the eight |
| --- | --- | --- | --- | --- |
| 128 | 3 of 8 (MOSAIC, Phi, StableLM) | 5 of 5 recover at `r@best` | none | 7 KB – 513 KB |
| 200 | 3 of 8 | 5 of 5 | none | 14 KB – 770 KB |
| 384 | 3 of 8 | 5 of 5 | none | 21 KB – 1.50 MiB |
| 512 | 3 of 8 | 5 of 5 | none | 28 KB – 2.00 MiB |

Thirty-two host-width cells, and the answer is the same column at every width:
**12 of 32 are exact at lane R, and they are the three hosts whose head leaves 31
lanes outside its rotation.** No host fails with its rotation off at any width, so
no width turns this into a capacity failure. The bill moves as the geometry
predicts — cache 7 KB to 2.00 MiB across hosts at a fixed width, and 4× across
widths — and the rule does not move at all.

**Why the width cannot enter it.** The width decides `heads = round(width /
headDim)`: how many heads carry the answer. It decides `qDim − width`: whether the
output projection has columns left over. It decides nothing about the lanes inside
a head, and the circuit addresses `(head, lane)`. So a partial head at the end of
the stream — the case width 200 exists to exercise — is one more or one fewer
place the answer is written, not a different place for the register to sit. That is
the geometric reason the rule holds, and it is why 200 produces no new row in the
failure column rather than merely no failure.

**And the numbers are comparable across runs.** Every cell is measured on one task
instance, named by a digest above the table (3 sequences × 32 tokens, alphabet 26,
seed 1, `f830c40c`). v0.4 compared a run on 6 × 40 tokens against one on 3 × 32
and read the difference as nondeterminism; it was a different task, not a
different process (D25). `node src/bench/verify.mjs` re-runs this matrix twice
with the hosts in a different order and compares all ten columns of all 32 cells
at full precision — one digest, `c69dc2a6`, in three separate processes.

**The canonical instance.** `3 × 32` is it: `CANONICAL_TASK` in `src/surgery.mjs`,
and the instance `results/2026-11-28-run21` actually ran — at the **`milli`** size
class (d = 320). The architecture is measured at three classes, each its own dated
run through this same path and — since v0.10 — on **one identical grid**: `nano` 96
(`run19`), `micro` 160 (`run20`) and `milli` 320 (`run21`, current). `docs/SIZES.md`
is generated from those three artifacts by `node src/sizes.mjs --write` and is where
the cross-class comparison lives (D28, D29). Every matrix, lane and size-class figure in this
document, in `DISCOVERIES.md` and in `SURGERY.md` is stated on it — the 12-of-32
count, the 20-cell recovery, the four-width cache spreads, the lane table below and
the eight hosts at each class's own width — and the lane sweep runs it too, so a
lane offset and a planting are the same measurement seen two ways. Two things are
declared separately rather than pretending to share it: the bill (parameters,
FLOPs, cache) is accounting over a shape and carries no task at all, and the
schedule's one signal column declares its own probe (`7e6ea278`). The **task
digest did not change when the class did** — `f830c40c` before and after, at all
three classes — because a size class is a width, not a new question: if adding a
class had moved a lane figure, that would be a size effect to state, not a drift to
explain. The one column that does move is the copy, and only at d = 96 — the
three-class statement is D27 read as an axis (D28), and with the grid held equal no
*study* row moves with width at all (D29).

### 8.2 The correction: sufficient, not necessary

v0.3 concluded that "a family which rotates its whole head cannot receive a
hand-built circuit at all". The sweep produced **20 counterexamples** to that, five
at each width: every closed host recovers to 100% at the last legal lane, which
overlaps the rotation it was supposed to be refused by. The rule survives as a
*guarantee*, and the guarantee is stronger than the necessary condition:

```
rotaryDim + register_width ≤ headDim          sufficient: no rotation reaches the register
θ(L) · (T − 1) ≤ ~1 rad                       sufficient, and weaker: the rotation is too slow to resolve

θ(L) = base^(−2L/headDim)                     radians per token, at lane L
```

RoPE's rotation decays geometrically across a head, so at the bottom of a 128-lane
head it is about a thousandth of a radian per token — over the canonical 32-token
task, 0.03 radians, which no cosine can resolve. The lane sweep walks the register
up each head one offset at a time to find where that stops being true. It runs the
**same canonical instance as the matrix** (3 × 32 tokens, `f830c40c`, width 384):

| Host | head | R | accuracy by lane offset | first exact lane | θ · (T−1) there |
| --- | --- | --- | --- | --- | --- |
| Qwen3 | 128 | 128/128 | 0:64% · 8:64% · 16:97% · 24:100% · 97:100% | 24 | 0.980 |
| Llama 3 | 64 | 64/64 | 0:81% · 8:98% · 16:100% · 24:100% · 33:100% | 16 | 0.310 |
| Phi-4 | 96 | 48/96 | 0:59% · 8:86% · 16:100% · 24:100% · 48:100% | 16 | 1.439 |
| Gemma 3 | 256 | 256/256 | 0:48% · 8:52% · 16:52% · 24:69% · 225:100% | 225 | 0.000 |
| StableLM | 64 | 32/64 | 0:81% · 8:98% · 16:100% · 24:100% · 32:100% | 16 | 0.310 |
| InternLM | 64 | 34/64 | 0:81% · 8:98% · 16:100% · 24:100% · 33:100% | 16 | 0.310 |

Every cell at `θ · (T−1) ≤ 0.98 rad` is exact, and the fastest lane — one radian
per token — is inexact on every rotated host (48–81%). The boundary is a **band,
not a number**: the lowest inexact cell is at 3.10 rad, and the single cell between
the two (Phi at lane 16, 1.44 rad) is exact, because on a derangement the nearest
match is one or two tokens back and the accumulation over the whole task never
applies to it. Within a host the accuracy is monotone in the lane, which is the
part that matters: the knee is the head's own frequencies, not the residual width.
This architecture therefore keeps the conservative branch — the guarantee — and
states the weaker one as the reason a host that breaks it can still work.

### 8.3 The one borrowing that is ABI-compatible: OpenELM's width schedule

Of the 33 mechanisms in `docs/FAMILIES.md`, exactly one can be adopted without
touching a register: a different feed-forward width per layer. It changes `dFf`,
which no register indexes, so it cannot break the map. At an equal total width it
is **free in every register the foundry has** — parameters, FLOPs per token and
decode cache identical to the byte, because a mixture's bill is linear in `dFf`
and nothing else — and it moves the residual RMS at the output by at most 1.3%
(front-loaded +1.3%, back-loaded −1.2%, four mixtures at `micro`).

What it buys is not measurable here. Whether width early is worth more than width
late is a question about quality, and this foundry has no training run; the
accounting prices the shape and stops at the edge of what it can see.

### 8.4 The design conclusion

The design conclusion is not that MOSAIC is better than the families it borrows
from. It is that the *positional scheme* is the interface that decides whether a
hand-built circuit can be received at all, and that it decides it per head, at
every width: Phi's 48 unrotated lanes hold the register and score 100.0% while the
same circuit in the same geometry at lane 0 scores 58.6%, and Qwen's 128-lane head
— four times the register and no lane the rotation leaves alone — scores 63.8% at
lane 0 and is exact from lane 24 up. A family that leaves a slow lane can still
host the circuit and merely loses the guarantee; a family whose head has no slow
lane at all cannot host it. Everything else
that people call "combining the strengths of different models" is either a
specification transfer, which is what this foundry does, or a training run, which
it may not.
