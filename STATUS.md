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
| Family ledger: 26 open-weight families, 33 mechanisms, graded | done, generated, freshness-checked | `foundry/src/families.mjs` → `foundry/docs/FAMILIES.md` |
| Surgery: eight family geometries, one circuit planted five ways, at **four residual widths** (128 / 200 / 384 / 512) | done, measured | `foundry/src/surgery.mjs`; SURGERY §4; D18–D22 |
| Lane sweep: where in a head a register stops being position-free | done, measured | `foundry/src/surgery.mjs` (`laneSweepStudy`); D23 |
| OpenELM's layer-wise width schedule, priced at an equal budget | done, measured | `foundry/src/schedule.mjs`; D24 |
| Motif depth study (1, 2, 3 motifs at fixed width) | done, measured | `foundry/src/bench/suite.mjs`; D21 |
| Reproducibility: a cell is a pure function of (host, width, planting, task, seed), with the task named by a digest | done, proved | `foundry/src/bench/verify.mjs`; `test/reproducibility.test.mjs`; D25 |
| Forward pass, cached decode, accounting | done, tested | `foundry/src/`, 55 tests |
| Weight synthesiser (induction, accumulator, class router, top-2 pair router, answer readout, spectral init) | done, measured | `foundry/src/synth.mjs` |
| **Arbitration between the window and the linear organ** (a policy, not a sum) | done, measured | `foundry/src/organs/hybrid.mjs`; ARCHITECTURE §5; DISCOVERIES D13 |
| Benchmark suite (9 tasks with rule oracles, ablation, arbitration study, 3-width sweep, ladder) | done, measured | `foundry/docs/BENCHMARKS.md`, `foundry/results/` |
| GPU kernels (CUDA attention, Triton dispatch, Triton pair-fusion epilogue) | **authored, not compiled, not run** | `foundry/docs/KERNELS.md` lists what is unverified in each |
| Review of the saved materials | done | `foundry/docs/REVIEW.md` |
| Surgery protocol and failure log | done | `foundry/docs/SURGERY.md` |
| Dated discoveries (29) | done | `foundry/docs/DISCOVERIES.md` |
| History and append-only run ledger | done | `foundry/HISTORY.md`, `foundry/results/ledger.md` |

**Headline measurements** (run `2026-11-28-run21`, the `milli` class; the `nano`
figures it repeats are `run19`'s and the `micro` ones `run20`'s). All three classes
now run **one matched grid** at the same case counts, so a cross-class difference is
a difference between widths (D29). The three-class comparison is generated from those
artifacts into `foundry/docs/SIZES.md` by `node src/sizes.mjs --write` (D28, D29). Every surgery, lane and size-class figure is
stated on the **canonical task instance** — 3 sequences × 32 tokens, alphabet 26,
seed 1, digest `f830c40c`, declared as `CANONICAL_TASK` in
`foundry/src/surgery.mjs` — and that digest did not change when the class did, so a
figure that differs between classes is a size effect and not drift (D27):

| Measure | Result |
| --- | --- |
| In-context induction, 2 × 96 tokens at the matched grid (24 × 96 on `run15`'s full grid), deterministic automaton | 100.0% (chance 3.8%, rule oracle 100%) |
| Same, with the shift organ removed | 0.0% |
| Key→value retrieval, 3 → 6 pairs at the matched grid (3 → 12 on the full grid) | 100% at every pair count (accumulator); the window of 8 reads 33.3% at 6 pairs, 40% at 12 pairs on `run15`'s full grid |
| Exact parenthesis depth, 128 tokens | 100.0% exact, max error 0.000 |
| Frequency trap at 8 repetitions | additive memory 0%, delta rule 100% |
| Collision: the two memory organs disagree on every position | policy 100%; the sum of the same weights 100% at window gain ≤ 1 and **0% at 2 and 4**, where the policy is still 100% |
| Vote purity where they disagree | sum 56.5%, policy 82.6% |
| Sparse dispatch against a planted rule | 100% purity, 1.60× imbalance, 40% of dense FLOPs |
| The same dispatch under a capacity factor of 1.00 | **11.2% of tokens dropped** (86 of 768), 17.2% and 19.0% of the two large classes; lossless at 2.00 |
| The same dispatch at top-2 (`micro`, 8 experts), four drop rules | the same **153 of 1,536 assignments** dropped by all three per-expert rules; **10.0%** of the gate mass lost under arrival order against **4.7%** under heaviest-first, **34 tokens left with no expert against none** |
| What that bucket costs the answer | arrival order **10.3% of 768 answers** (79) lost at factor 1.00 against **0.0%** for heaviest-first, on the same 153 dropped assignments; the cost is the tokens whose heavy assignment went, and the replay that checks it is a floor |
| A token-centric drop rule (keep the heavy assignment, shed the light one) | **identical to heaviest-first** at every factor — 11 heavy assignments at 0.75, none from 1.00 up — because a token's two gates sum to 1, so a bucket cannot prefer a light assignment to another token's heavy one |
| The heavy-assignment floor, and the rule that moves it | every expert must shed **Σ max(0, heavy − capacity)** heavy assignments (**11** at 0.75, where arrival order sheds 217); one **global token budget** instead of eight buckets sheds **0 heavy, 0 answers** on **25.0%** of dense FLOPs against the **30.0%** heaviest-first needs, paying with a peak bucket of **18 against 12** |
| Cached decode vs full prefill | 0.00e+0 difference |
| Cache at 8k / 32k tokens | 43 KB / 43 KB — flat, which is the point of the organ mix |
| One circuit in eight family geometries (D18) | Phi re-planted outside its rotation **100.0%**, at lane 0 **58.6%**; Qwen/Llama/Gemma/gpt-oss/InternLM have **0** lanes outside the rotation, StableLM **32**; every host's ceiling with rotation off **100.0%** |
| The same circuit at 128 / 200 / 384 / 512 (D22) | the **same 12 of 32** host-width cells exact at lane R at every width; **no** ceiling below 100% anywhere; all **20** closed cells recover to 100% at the last legal lane — the rule is sufficient, not necessary |
| Where in a head the register stops being position-free (D23) | exact at `θ·(T−1) ≤ 0.98 rad`, inexact at 1 rad/token on every rotated host (48–81%); the knee is a band (0.98–3.10 rad) set by the head's frequencies and by `T`, and accuracy is monotone in the lane |
| OpenELM's width schedule at an equal budget (D24) | parameters, FLOPs and cache identical to the byte; **1.3%** of residual RMS at the output; the benefit needs a training run |
| A lane-aligned copy of the donor, per host (D19) | equal to the re-plant at lane 0 on 5 of 6 hosts — a copy is one bet that one head aligns, not a mechanism transfer |
| The geometry's bill at one width (D20) | params 1.27×, FLOPs 1.49×, **decode cache 73×** (21 KB → 1.50 MiB at 512 tokens); accounting over a shape, so no task instance |
| Motif depth, 1 / 2 / 3 motifs (D21) | accuracy **100.0% / 100.0% / 100.0%**; cache 43 / 86 / 128 KB — depth is free in accuracy and linear in cache |
| The same matrix at `milli`'s own 320 width (D27) | all eight verdict columns **identical** to 384's on the same digest — 3 of 8 exact at lane R (MOSAIC, Phi, StableLM), **0** ceilings below 100%, 5 of 5 closed hosts recovered at `r@best`; the class asks tiling both ways at once (Qwen **+64**, Phi **−32**, Gemma **−64**) and nothing moves |
| The size axis, three classes on one digest (D28) | the same lane verdicts at 96 / 160 / 320 / 384 — **3 of 8** exact at lane R, **0** ceilings below 100%, **5 of 5** closed hosts recovered at every width; only the `copy` column moves, and only at 96 (Gemma 48.3% vs 46.6%) |
| The matched grid: three classes, one grid, one digest (D29) | all three run 251 measures on identical case counts; **no study row moves with width** — induction (0, 0, 0, 100 ×6), the frequency trap, exact depth (100.0% / 10.5% / 1.2%), motif depth, arbitration and retrieval are identical at 96, 160 and 320. Three rows previously published as "moves with width" are retired as **grid artefacts** |
| The axis's bill (D28) | parameters **93,060 → 247,238 → 975,755** (10.49×), decode cache at 8k **43,776 → 223,744 → 1,310,208 B** (29.93×), FLOPs per token **4.30e5 → 2.95e6 → 1.76e7** (40.91×) for a **3.33×** wider stream; cache spread across hosts **76.0× / 106.1× / 88.4×** — not monotone in width |
| The size class's bill (D27) | cache at 512 tokens **14,848 B → 1,313,280 B**, an **88.4×** spread against 73.3× at 384, with per-host ratios 0.34×–1.00×; MOSAIC's decode cache at 8k **43,776 B → 1,310,208 B** (29.9×) for **10.5×** the parameters (93,060 → 975,755) and **40.9×** the FLOPs per token |
| The four-width matrix, run twice with the host order reversed (D25) | one digest — `c69dc2a6` — across 32 cells and all ten columns, at full precision; the same digest in three fresh processes (natural, reversed, shuffled). run10's surgery and schedule cells against run09's: **0 differences** |
| Every doc figure traced to an artifact and an instance (D26) | every surgery, lane and schedule figure re-derived from `results/2026-11-28-run21.json` rather than trusted from the prose; three defects found and fixed: the lane sweep had been quoted from a 2 × 24 instance, the cache span had been written as seventy-two where the artifact says 73.3×, and §8.4 claimed Qwen scores 63.8% at every lane when it is exact from lane 24 up |
| Whole suite, all three classes | `nano` 3.13 × 10¹⁰ in 251 measurements (52.2%), `micro` 3.39 × 10¹⁰ in 251 (56.5%), `milli` **4.57 × 10¹⁰ in 251** (76.2%) — every class under the 80% line of the 6 × 10¹⁰ ceiling on the same matched grid, 0 refusals, 0 GPU seconds, 0 gradient steps |

**Budget compliance.** No GPU work of any kind: no CUDA runtime is linked, and
`src/guard.mjs` aborts the run if an accelerator is exposed to the process. No
gradient, optimiser or post-training step exists in the code base. The largest
thing ever materialised is a Float64Array of ~1 M weights (`milli`).

### Open in the foundry

The item the ledger queued last pass — **OpenELM's layer-wise width schedule** —
shipped in v0.4 and answered itself: at an equal total width it is identical to
the byte in parameters, FLOPs and cache, and moves the residual signal by 1.3%
(D24). It is `adapt` in the ledger because the *benefit* needs a training run,
which is a different kind of open item from the ones below.

The measurement-integrity item is **closed**, and it closed against the
*diagnosis* rather than the data: the lane-0 scores moved between run07 and run08
because run07 scored 6 × 40-token sequences and run08 scored 3 × 32 (Phi at lane
0 is `0.6871165644171779` on the first, `0.5862068965517241` on the second, to the
last digit). Nothing was nondeterministic; the comparison was unchecked, and a
score did not carry its task. Now it does: both studies return a `task` signature
with a token-stream digest, `assertSameTask` refuses a mismatched comparison, and
`node foundry/src/bench/verify.mjs` re-runs the matrix twice with the host order
reversed and compares every column (D25). Two fresh processes and one shuffled
agree on one digest, `c69dc2a6`. Columns are comparable across runs again, provided
the digest matches — which is now a check, not a hope.

The budget item is closed too: in v0.7 the suite had reached 3.96 × 10¹⁰ of a
4.0 × 10¹⁰ per-run ceiling, so `BUDGET.maxFlopsPerRun` was raised to 6 × 10¹⁰ — a
deliberate change with the reason recorded in `src/guard.mjs` and correction 28.
Since v0.9 a run is one class, and the three sit at **66.9% / 74.8% / 76.2%** of
that ceiling, so there is room for the next honest measurement in every class.
Every other ceiling is unchanged, `gpuSeconds` is still 0, and the constraint is
still a CPU budget.

The earlier items remain queued in `foundry/HISTORY.md`. Three are struck as done:
the arbitration task, whose *queued* version was wrong (with the second occurrence
inside the window the two organs agree and the task measures nothing), the
capacity study, which shipped and made the MoE claim sharper instead of weaker —
11.2% of tokens dropped at a factor of 1.00, lossless only at 2.00 — and the
width schedule, above. What remains that would change a conclusion rather than
polish one:

1. a **latent KV rank chosen for the register** (rank 31 preserves a 31-way one-hot), so the memory claim is measured rather than disabled;
2. a **second arbitration signal**, since a comparison of vote shares cannot see
   an organ that is confidently wrong (measured: the sum at window gain 4);
3. ~~a **drop-rule search**~~ — struck, D17: three per-expert orderings all sit on
   the same heavy-assignment floor, so the ordering is settled and the next lever
   is the bucket's shape (the global budget already shows 25.0% against 30.0% of
   dense FLOPs at the same zero lost answers, for a 1.5× peak bucket).

The kernels stay uncompiled by design: a fix that cannot be run is a guess
dressed as code, and `docs/KERNELS.md` names the three defects in the MoE Triton
sketch and the one in the pair kernel's write-back rather than pretending they
are not there.

---

## 3. What is claimed, and what is not

**Claimed.** Four primitives — in-context induction, unbounded exact counting,
key→value recall at unbounded distance, and conditional dispatch — are
expressible in this architecture with no learning at all, and the cost of each
organ is measured rather than asserted. A fifth claim is new this pass and is
negative about the donor pool rather than positive about MOSAIC: of the six
published positional schemes tested, four leave **no lane** outside their
rotation for a content register, so a hand-built circuit can be re-derived in a
host's geometry only where `rotaryDim + 31 ≤ headDim`. Two memory organs that answer the same
question are combined by an explicit, measured **policy** rather than by adding
their votes, and the task that makes them disagree is part of the suite. The
billion-class ladder accounts for what a full model of this shape would need.

**Not claimed.** That any of this is a good language model. There is no training
run, no corpus, no tokeniser worth the name, and no checkpoint — by constraint,
not by accident. `foundry/docs/DISCOVERIES.md` closes with the arithmetic of what
a real claim would require, so the gap is a number rather than a hedge.
