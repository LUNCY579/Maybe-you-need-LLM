# Status

Repository-wide status for **LLM Materials**, updated 2026-11-28.

Two things live here now: the collection of source-mapped courses that was
already present, and a new CPU-only architecture foundry that uses it.

---

## 1. The collection

| Item | State | Evidence |
| --- | --- | --- |
| 16 interactive courses, each built on one primary source | built | `README.md` table; each course has its own README, `docs/`, and test suite |
| Shared packages: `course-core`, `course-ui`, `course-catalogue` | built | `packages/*`; framework-free numeric core, tested in Node |
| Source catalogue with licences and live arXiv verification | current | `references/manifest.json`, `references/INDEX.md`, `npm run validate:sources:live` |
| Laboratory coverage: every declared idea has a unit behind it | closed | `npm run check:coverage:strict` — 200 of 200 `tested` |
| Deployment metadata for every site | current | `npm run check:metadata` |
| The hub (front door, cross-course search, learning path) | built | `hub/` |
| Technique ledger, edition 6 (15 graded techniques) | built, **untracked in git** | `technique-ledger/`, `editions/` |
| Decision-world lab | present, **untracked in git** | `decision-world-lab/`, `decision_world_model_paper_rankings.xlsx` |
| Textbooks, compiled edition | built | `textbooks/complete.md`, `npm run textbooks` |

Nothing in the collection was modified by this pass. Its gates were not re-run:
`npm run verify` is a whole-collection build (typecheck, lint, unit, build,
standalone) and the work below does not touch a single file it covers.

### Open in the collection

- `technique-ledger/` and `decision-world-lab/` are untracked. Committing them is
  a decision for the owner of the repository, not for an agent.
- Edition 7 of the ledger has a queue (`HISTORY.md` in that folder states the
  rules); nothing here depends on it.

---

## 2. The foundry (new, 2026-11-27)

`foundry/` — a CPU-only, gradient-free architecture foundry. Zero dependencies:
`node` and nothing else.

| Item | State | Evidence |
| --- | --- | --- |
| Architecture specification (MOSAIC: 4 organs in a 3-stage motif, register map, arbitration policy, ladder) | done | `foundry/ARCHITECTURE.md` |
| Forward pass, cached decode, accounting | done, tested | `foundry/src/`, 30 tests |
| Weight synthesiser (induction, accumulator, class router, top-2 pair router, answer readout, spectral init) | done, measured | `foundry/src/synth.mjs` |
| **Arbitration between the window and the linear organ** (a policy, not a sum) | done, measured | `foundry/src/organs/hybrid.mjs`; ARCHITECTURE §5; DISCOVERIES D13 |
| Benchmark suite (6 tasks with rule oracles, ablation, arbitration study, 3-width sweep, ladder) | done, measured | `foundry/docs/BENCHMARKS.md`, `foundry/results/` |
| GPU kernels (CUDA attention, Triton dispatch) | **authored, not compiled, not run** | `foundry/docs/KERNELS.md` lists what is unverified |
| Review of the saved materials | done | `foundry/docs/REVIEW.md` |
| Surgery protocol and failure log | done | `foundry/docs/SURGERY.md` |
| Dated discoveries (16) | done | `foundry/docs/DISCOVERIES.md` |
| History and append-only run ledger | done | `foundry/HISTORY.md`, `foundry/results/ledger.md` |

**Headline measurements** (preset `nano`, run `2026-11-28-run01`):

| Measure | Result |
| --- | --- |
| In-context induction, 24 × 96 tokens, deterministic automaton | 100.0% (chance 3.8%, rule oracle 100%) |
| Same, with the shift organ removed | 0.0% |
| Key→value retrieval, 3 → 12 pairs | 100% at every distance (accumulator); 40% at 12 pairs (window of 8) |
| Exact parenthesis depth, 128 tokens | 100.0% exact, max error 0.000 |
| Frequency trap at 8 repetitions | additive memory 0%, delta rule 100% |
| Collision: the two memory organs disagree on every position | policy 100%; the sum of the same weights 100% at window gain ≤ 1 and **0% at 2 and 4**, where the policy is still 100% |
| Vote purity where they disagree | sum 56.5%, policy 82.6% |
| Sparse dispatch against a planted rule | 100% purity, 1.60× imbalance, 40% of dense FLOPs |
| The same dispatch under a capacity factor of 1.00 | **11.2% of tokens dropped** (86 of 768), 17.2% and 19.0% of the two large classes; lossless at 2.00 |
| The same dispatch at top-2 (`micro`, 8 experts), two drop rules | the same **153 of 1,536 assignments** dropped under either rule; **10.0%** of the gate mass lost under arrival order against **4.7%** under heaviest-first, **34 tokens left with no expert against none** |
| What that bucket costs the answer (mask replayed inside the forward pass) | arrival order **89.7% of 768** answers right at factor 1.00 against **100.0%** for heaviest-first; every wrong answer the one whose heavier assignment went, every answer whose heavier assignment survived right |
| Cached decode vs full prefill | 0.00e+0 difference |
| Cache at 8k / 32k tokens | 43 KB / 43 KB — flat, which is the point of the organ mix |
| Whole suite | 1.73 × 10¹⁰ FLOP in 60 measurements, **0 GPU seconds**, 0 gradient steps |

**Budget compliance.** No GPU work of any kind: no CUDA runtime is linked, and
`src/guard.mjs` aborts the run if an accelerator is exposed to the process. No
gradient, optimiser or post-training step exists in the code base. The largest
thing ever materialised is a Float64Array of ~1 M weights (`milli`).

### Open in the foundry

Five items remain queued in `foundry/HISTORY.md`. Two are struck as done: the
arbitration task, whose *queued* version was wrong (with the second occurrence
inside the window the two organs agree and the task measures nothing), and the
capacity study, which shipped and made the MoE claim sharper instead of weaker —
11.2% of tokens dropped at a factor of 1.00, lossless only at 2.00. What remains
that would change a conclusion rather than polish one:

1. a **latent KV rank chosen for the register** (rank 31 preserves a 31-way one-hot), so the memory claim is measured rather than disabled;
2. a **second arbitration signal**, since a comparison of vote shares cannot see
   an organ that is confidently wrong (measured: the sum at window gain 4);
3. a **drop-rule search**, since the capacity study now prices two rules (and finds
   a factor of 1.00 costs 10.3% of the answers under one and none under the other)
   but does not search for a better one.

The kernels stay uncompiled by design: a fix that cannot be run is a guess
dressed as code, and `docs/KERNELS.md` names the three defects in the Triton
sketch rather than pretending they are not there.

---

## 3. What is claimed, and what is not

**Claimed.** Four primitives — in-context induction, unbounded exact counting,
key→value recall at unbounded distance, and conditional dispatch — are
expressible in this architecture with no learning at all, and the cost of each
organ is measured rather than asserted. Two memory organs that answer the same
question are combined by an explicit, measured **policy** rather than by adding
their votes, and the task that makes them disagree is part of the suite. The
billion-class ladder accounts for what a full model of this shape would need.

**Not claimed.** That any of this is a good language model. There is no training
run, no corpus, no tokeniser worth the name, and no checkpoint — by constraint,
not by accident. `foundry/docs/DISCOVERIES.md` closes with the arithmetic of what
a real claim would require, so the gap is a number rather than a hedge.
