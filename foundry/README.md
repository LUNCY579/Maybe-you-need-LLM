# The MOSAIC Foundry

A CPU-only, gradient-free foundry for **designing, assembling and measuring a
hybrid language-model architecture**. Weights are *constructed*, not trained;
every capability claim is a measurement of a real forward pass; and the compute
budget — zero seconds of GPU, zero gradient steps — is an assertion in code
rather than a promise in prose.

```bash
cd foundry
node --test                 # 32 tests: invariants, circuit floors, kernel checks
node src/bench/run.mjs      # the whole suite, ~5 s, writes a dated report
node src/bench/run.mjs --preset=micro   # the same suite at width 160
node src/bench/run.mjs --preset=milli
node src/bench/run.mjs --sizes          # the billion-class ladder, accounting only
```

No install, no dependency, no build step: `node` and nothing else. That is a
design decision, not an accident. A foundry that needs a toolchain is one you
cannot audit on the machine you are reading this on.

---

## What this is, precisely

It is **not** a trained model and it does not claim to be a good language model.
The constraint that produced it — no GPU, no training, no post-training — rules
that out, and saying otherwise would be the one thing this repository does not
do.

What it *is*:

1. **A specification** of an architecture assembled from the organs of a dozen
   open-weight families, with each borrowing named, justified, and priced
   (`ARCHITECTURE.md`).
2. **A forward pass** for that architecture in 2,294 lines of dependency-free
   JavaScript (plus 1,776 for the suite and 91 for the kernel reference), with a
   documented residual-stream **register map**, cached incremental decode, and an
   accounting module that counts the parameters that actually exist (`src/`).
3. **A synthesiser** that plants working circuits — an induction head, an
   unbounded counter, a key→value memory, a class router, a top-2 pair router,
   and an answer readout that turns the mixture's expert outputs into a
   next-token vote — by *writing the weights*, so the model can do something
   measurable without a single gradient (`src/synth.mjs`).
4. **A benchmark suite** of six tasks with rule oracles, an ablation matrix in
   which two rows differ *only* in the combination rule, an arbitration study, a
   three-width sweep, a billion-class accounting ladder, and a capacity
   counterfactual that scores a capacity factor in answers and prices the four
   ways a bucket can be filled against the floor none of them can beat
   (`docs/BENCHMARKS.md`).
5. **Two GPU kernels**, authored and unbuilt, with their algorithms verified
   against a CPU reference (`src/kernels/`, `docs/KERNELS.md`).
6. **A dated record** of what was measured, what failed, and what was fixed
   (`docs/DISCOVERIES.md`, `HISTORY.md`, `results/ledger.md`).

---

## The headline measurements

From `results/2026-11-28-run03.md`, preset `nano` (d = 96, three blocks,
93,060 parameters of which 1,108 are non-zero):

| Task | Result |
| --- | --- |
| In-context induction (deterministic automaton, 24 sequences) | **100.0%** vs 3.8% chance; rule oracle 100% |
| Same, with the shift organ removed | **0.0%** — the keys cannot match without it |
| Key→value retrieval, 3 → 12 pairs (6 → 24 tokens of distance) | **100%** at every distance (accumulator); 40% at 12 pairs (window of 8) |
| Exact parenthesis depth, 128 tokens, depth up to 31 | **100.0% exact**, max error 0.000 |
| The frequency trap (a bigram seen 8 times, then superseded) | additive memory **0%**, delta-rule memory **100%** |
| The collision: window and memory **disagree on 100% of positions** | policy **100%**; sum **100%** up to a window gain of 1, **0%** at 2 and 4 |
| Vote purity when they disagree | sum **56.5%**, policy **82.6%** |
| Sparse dispatch against a planted class rule | routing purity **100%**, load imbalance 1.60×, 40% of dense FLOPs |
| The same dispatch under a capacity factor of 1.00 | **86 of 768 tokens dropped (11.2%)**, all but 1% of them from the two classes that overflow their bucket; lossless at 2.00 |
| The dispatch again at top-2, 8 experts (`micro`), four drop rules | the same **153 of 1,536 assignments** dropped by all three per-expert rules; **10.0%** of the gate mass lost under arrival order against **4.7%** under heaviest-first, with **34 tokens left with no expert against none** |
| What that bucket costs the **answer** | arrival order **10.3% of 768 answers** (79) lost at factor 1.00 against **0.0%** for heaviest-first, on the same 153 dropped assignments: the cost is the tokens whose heavier assignment went, an identity the floors check by replaying every row |
| A third rule — keep each token's heavy assignment, shed the light one | **the same rule as heaviest-first** at every factor (11 heavy assignments at 0.75, none from 1.00 up): a token's two gates sum to 1, so no bucket can prefer a light assignment to another token's heavy one |
| The floor, and the one rule that moves it | every expert must shed **Σ max(0, heavy − capacity)** heavy assignments whatever the order — **11** at 0.75, where arrival order sheds 217 (206 of them above it). One global token budget instead of eight buckets sheds **0 heavy, 0 answers**, on **25.0%** of dense FLOPs against the **30.0%** heaviest-first needs, at a peak bucket of **18 against 12** |
| Cached decode against a full prefill | max logit difference **0.00e+0** |
| Cache at 8k and at 32k tokens | **43 KB both** — it does not grow with the context |
| Whole suite cost | 1.27 × 10¹⁰ FLOP, 0 GPU seconds, 0 gradient steps |

The ladder — accounted, never run — puts the design at 0.49B / 1.72B / 4.04B /
9.09B / 27.07B total parameters, with 24–48% of them active per token and a
decode cache of 25 MiB to 1.4 GiB at context.

---

## The rule this directory follows

The collection this foundry sits in has one rule: **every number is computed,
and nothing is faked.** Three corollaries, all enforced here:

1. **A claim about a circuit is a test.** The induction circuit's accuracy is
   measured on data whose rule is known, and the test file holds the floor.
2. **An ablation removes function, not parameters.** Every variant in the
   ablation table holds the same 93,060 parameters; only the non-zero count
   differs (577 → 1,108). Comparing a small model with a large one and calling the
   difference "the organ" would be a lie about the cause.
3. **What is unverified is labelled unverified.** The CUDA and Triton files have
   never been compiled; their *algorithms* are checked, their memory layouts are
   not. `docs/KERNELS.md` lists the difference line by line.

---

## Layout

```
foundry/
  ARCHITECTURE.md        the MOSAIC specification: organs, register map, motif, sizes
  HISTORY.md             dated record of changes to this foundry
  README.md              this file
  docs/
    REVIEW.md            what the 17 saved courses and the technique ledger contribute
    SURGERY.md           the transplant protocol, its four invariants, and their prices
    KERNELS.md           the two GPU kernels: what is checked, what is not
    DISCOVERIES.md       every finding, dated, with the number that supports it
    BENCHMARKS.md        the suite: tasks, oracles, what each task can and cannot show
  src/
    guard.mjs            the compute budget, enforced
    rng.mjs              seeded, reproducible randomness
    linalg.mjs           matrices, norms, RoPE, softmax, the online-softmax recurrence
    model.mjs            the register map, the stack, forward, cached decode
    accounting.mjs        parameters, FLOPs, cache bytes, intensity, the ladder
    synth.mjs            the weight synthesiser: circuits and spectral init
    organs/
      attention.mjs      windowed GQA + sinks + QK-norm + latent KV
      linear.mjs         gated linear attention, with the delta rule
      hybrid.mjs         the fused pair, and the arbitration policy between them
      conv.mjs           double-gated short convolution (the shift)
      ffn.mjs            SwiGLU and the fine-grained mixture of experts
    kernels/
      mosaic_window_attn.cu           CUDA, authored, not compiled
      mosaic_moe_dispatch.triton.py   Triton, authored, not compiled
      reference.mjs                   the CPU reference the algorithms are checked against
    bench/
      tasks.mjs          six task generators and their evaluators
      suite.mjs          the studies
      run.mjs            the CLI, the dated report, the append-only ledger
  test/                  invariants, circuit floors, kernel equivalence
  results/               one JSON + one Markdown per run, and ledger.md
```

## What was removed, and why

A read of the tree with fresh eyes deleted 13 exported helpers that nothing
called (`matGet`, `matSet`, `filled`, `blockMap`, `scaleMatrix`, `projectAll`,
`spectrum`, `argmax`, `randomUnit`, `identityConv`, `decayingDepthLinear`,
`moeActiveFlopsPerToken`, `presetReport`), the unreachable `ffn` organ, the
duplicate `kernel` field in the conv weights — which the parameter ledger was
also counting twice — and three config fields the forward pass read but nothing
wrote (`tied`, `logitGain`, `softcap`). None of it was load-bearing; all of it
was surface a reader has to check before trusting the rest.

The kept code is not minimal for its own sake. Two GPU kernels are still here
without a compiler (`docs/KERNELS.md` says exactly what is unverified), the
`--sizes` ladder still accounts for models that will never run on this laptop,
and the superseded runs are still in `results/`: those are all things a reader
needs in order to disbelieve the right parts.

## Licence

MIT for the code and the prose. No model weights, dataset, checkpoint or
third-party code is redistributed here; the families named in `ARCHITECTURE.md`
are cited as design sources, and no weight of theirs is copied.
