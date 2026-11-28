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
