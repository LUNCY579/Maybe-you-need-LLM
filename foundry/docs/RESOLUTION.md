# Resolution: what the matched grid can distinguish
Generated from `src/bench/resolution.mjs` by `node src/resolution.mjs --write`; `test/resolution.test.mjs` fails if this page and the study disagree. The four accuracy studies are run over **8 task draws** at `nano` and every row is reported with the spread it shows across them.

**The number is per study, and the studies disagree by two orders of magnitude.** Eight draws move no row in `induction` or `arbitration` at all (0.0 points). The binding study is `retrieval`, which resolves **66.7 points**: `window only (W=8) @ 6 pairs` runs from 16.7% to 83.3% across the draws, so a difference in that study smaller than 66.7 points is not distinguishable at these case counts, however tidy the means look. Quote the resolution beside the row it belongs to, never for the whole grid; the per-study table is the number.

**Resolution bound.** The matched grid measures 6 retrieval cases, so it resolves 66.7 points: `window only (W=8) @ 6 pairs` runs 16.7%–83.3% across 8 draws. Read the 6-case number as a direction, not a size; `run15`'s 20-case grid is the artifact to quote for a magnitude.

Draw 1 uses each study's published seed, so it reproduces `run19` exactly: the resolution is measured on the grid the published rows were, not on a reshaped one. The draws are task draws — different automata, brackets and collisions — because nothing in this repository is trained, so there is no training noise to sample.

## Per study

| Study | Rows | Cases per row | Seeds | Draw spread | Widest row |
| --- | --- | --- | --- | --- | --- |
| `induction` | 9 | 2 sequences × 32 tokens | 1–8 | 0.0 points | `neutral · no circuit` |
| `retrieval` | 10 | 6 cases at 3 / 6 pairs | 2–9 | 66.7 points | `window only (W=8) @ 6 pairs` |
| `depth` | 3 | 2 sequences × 128 tokens | 3–10 | 7.0 points | `forgetting (γ = 0.98)` |
| `arbitration` | 14 | 2 cases per layout, plus the gain sweep | 13–20 | 0.0 points | `copies inside the window · sum` |

## The rows that move, and by how much

| Study | Row | Min | Max | Range | Draw values |
| --- | --- | --- | --- | --- | --- |
| `retrieval` | window only (W=8) @ 6 pairs | 16.7% | 83.3% | 66.7 pts | 33.3% · 66.7% · 83.3% · 16.7% · 66.7% · 83.3% · 50.0% · 66.7% |
| `retrieval` | window only (W=24) + RoPE(4) @ 6 pairs | 50.0% | 100.0% | 50.0 pts | 50.0% · 83.3% · 100.0% · 66.7% · 66.7% · 100.0% · 100.0% · 100.0% |
| `retrieval` | window only (W=24) + RoPE(4) @ 3 pairs | 66.7% | 100.0% | 33.3 pts | 83.3% · 100.0% · 100.0% · 66.7% · 83.3% · 100.0% · 100.0% · 100.0% |
| `depth` | forgetting (γ = 0.98) | 7.8% | 14.8% | 7.0 pts | 10.5% · 9.0% · 14.1% · 10.5% · 14.8% · 7.8% · 9.4% · 9.4% |
| `depth` | neutral · no accumulator | 0.8% | 5.1% | 4.3 pts | 1.2% · 0.8% · 3.9% · 1.2% · 5.1% · 1.6% · 1.2% · 2.3% |

A row that does not appear is identical across all eight draws at these case counts. A row that appears is where the grid is thin: a difference between two conditions smaller than its range is not evidence of a difference, and the rows above are the ones a larger grid would have to be run on first.

## What this does not say

- **Not about the surgery.** The matrix and the lane sweep are exact-equality measurements of a deterministic forward pass (D26): the same cell scored twice is bit-identical, so their spread is zero by construction rather than by measurement, and `verify` asks that question instead.
- **Not a confidence interval.** The draws are eight task instances, and the range over eight is a conservative bound on the grid, not an estimate of a population variance. It is deliberately the *widest* row, so the number can only overstate what the grid resolves, never understate it.
- **Not a quality claim.** Two conditions that differ by more than the resolution still differ by a property of constructed wiring; nothing here says which of them a trained model would prefer.
- **Where it bites.** The row that moves most is the window-of-8 retrieval row, and at 6 pairs its gap to the accumulator is at the resolution itself: at this grid that comparison is a direction, not a magnitude. `run15`'s full grid (20 cases, 12 pairs) is the artifact to quote for a size, and this page is the bound the matched grid can support.
