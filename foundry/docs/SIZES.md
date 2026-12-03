# The size axis: three classes, one task, one grid
Generated from the run artifacts by `node src/sizes.mjs --write`; a test fails if this page and the artifacts disagree. Each class is its own dated run through the same `runAll`/`surgeryStudy` path, on the same canonical task instance and — since v0.10 — on the same **effective grid**, so a difference between rows is a difference between widths.

**One instance, three classes.** All three artifacts scored digest `f830c40c`. No row on this page compares across digests; if they ever differ, this page refuses to render the comparison rather than printing one.

**One grid, three classes.** All three ran the same effective grid — `{"induction":{"sequences":2,"trapCases":2},"retrieval":{"cases":6,"pairCounts":[3,6]},"arbitration":{"cases":2},"depth":{"sequences":2},"motifs":{"sequences":2,"length":32}}` — which is the matched grid in `MATCHED_GRID`. Every cross-class difference below is measured at equal case counts.

## The classes and their bills

| Class | Artifact | d | params (non-zero) | decode cache @8k | FLOPs / token | spend |
| --- | --- | --- | --- | --- | --- | --- |
| `nano` | `2026-11-28-run19` | 96 | 93,060 (1,108) | 43 KB | 4.30e+5 | 3.131e+10 of 6.0e+10 (52.2%) |
| `micro` | `2026-11-28-run20` | 160 | 247,238 (1,618) | 219 KB | 2.95e+6 | 3.393e+10 of 6.0e+10 (56.5%) |
| `milli` | `2026-11-28-run21` | 320 | 975,755 (2,987) | 1.25 MiB | 1.76e+7 | 4.571e+10 of 6.0e+10 (76.2%) |

**What moves with width.** From `nano` to `milli` the residual stream widens **3.33×**, the parameters grow **10.49×**, the decode cache at 8k **29.93×** and the FLOPs per token **40.91×**. The cache spread across hosts at the class width is **76.0×** at 96, **106.1×** at 160, **88.4×** at 320 — not monotone in width, which is why it is stated per class rather than as a trend.

## What holds at a fixed grid across all three widths

Every row below was measured at the same case counts and the same task in all three classes, so equality here is a fact about the architecture rather than about the grid:

| Study | 96 | 160 | 320 | same at every width | draw spread |
| --- | --- | --- | --- | --- | --- |
| induction organ table (9 variants) | 0, 0, 0, 100, 100, 100, 100, 100, 100 | 0, 0, 0, 100, 100, 100, 100, 100, 100 | 0, 0, 0, 100, 100, 100, 100, 100, 100 | yes | 0.0 points |
| frequency trap (additive / delta, 4 repeats) | 100/100, 100/100, 0/100, 0/100 | 100/100, 100/100, 0/100, 0/100 | 100/100, 100/100, 0/100, 0/100 | yes | — |
| exact depth (accumulator / forgetting / neutral) | 100.0% / 10.5% / 1.2% | 100.0% / 10.5% / 1.2% | 100.0% / 10.5% / 1.2% | yes | 7.0 points |
| motif depth 1 / 2 / 3 | 100.0% / 100.0% / 100.0% | 100.0% / 100.0% / 100.0% | 100.0% / 100.0% / 100.0% | yes | — |
| arbitration (4 rows) | 100.0% / 100.0% / 100.0% / 100.0% | 100.0% / 100.0% / 100.0% / 100.0% | 100.0% / 100.0% / 100.0% / 100.0% | yes | 0.0 points |
| retrieval, 5 variants × pairs | 100:100 100:33 100:100 83:50 100:100 | 100:100 100:33 100:100 83:50 100:100 | 100:100 100:33 100:100 83:50 100:100 | yes | 66.7 points |
| window-of-8 retrieval at 6 pairs | 33.3% | 33.3% | 33.3% | yes | 66.7 points |

**What each row can resolve.** The last column is Phase A's draw spread for that study's case counts (`docs/RESOLUTION.md`): the range the row shows across 8 task draws at `nano`. `induction` and `arbitration` do not move at all across the draws. The binding study is `retrieval`, which resolves 66.7 points; its widest row is `window only (W=8) @ 6 pairs`.

**How to read the two columns together.** `same at every width` is a comparison of the *same* task instance at three widths, so the draw spread does not weaken it: the instance is held fixed on both sides of that comparison. What the spread bounds is the other kind of claim — a difference between two *conditions* measured at this grid. A gap smaller than the row's spread is not distinguishable at these case counts, however the means fall; at 6 retrieval cases one case is 16.7 points, which is why that row carries the widest spread on the page. The section below draws that comparison eight times at each width, which is what the held-fixed instance cannot do on its own.

**Resolution bound.** The matched grid measures 6 retrieval cases, so it resolves 66.7 points: `window only (W=8) @ 6 pairs` runs 16.7%–83.3% across 8 draws. Read the 6-case number as a direction, not a size; `run15`'s 20-case grid is the artifact to quote for a magnitude.

No study row moves with width once the grid is held constant. The only thing that moves with width is the bill above.

## What the cross-width claim resolves, at each width

The claim above — no row moves with width — is one task instance measured at three widths, so the comparison is exact but thin: at the matched grid one task is 2 sequences. The two studies Phase A found widest are re-run here over **8 task draws at each of 96, 160, 320** — same studies, same case counts, same seeds — and the width comparison is checked on every draw instead of on one.

**Width moves nothing, on any draw.** 104 row-draw comparisons (13 rows × 8 draws), each read at all three widths: every one agrees to the digit, a width gap of **0.0 points**, so the null now stands on eight task instances rather than one and the comparison stays exact — the same instance at three widths, never three similar instances.

### The rows that move across draws, at every width

| Study | Row | 96 | 160 | 320 | Draw spread | same at every width |
| --- | --- | --- | --- | --- | --- | --- |
| `retrieval` | window only (W=8) @ 6 pairs | 16.7%–83.3% | 16.7%–83.3% | 16.7%–83.3% | 66.7 points | yes |
| `retrieval` | window only (W=24) + RoPE(4) @ 6 pairs | 50.0%–100.0% | 50.0%–100.0% | 50.0%–100.0% | 50.0 points | yes |
| `retrieval` | window only (W=24) + RoPE(4) @ 3 pairs | 66.7%–100.0% | 66.7%–100.0% | 66.7%–100.0% | 33.3 points | yes |
| `depth` | forgetting (γ = 0.98) | 7.8%–14.8% | 7.8%–14.8% | 7.8%–14.8% | 7.0 points | yes |
| `depth` | neutral · no accumulator | 0.8%–5.1% | 0.8%–5.1% | 0.8%–5.1% | 4.3 points | yes |

A row not listed is identical across all 8 draws at all three widths, so its draw spread is 0.0 points and it bounds nothing. **The class does not change the resolution**: every row above spans the same range at 96, 160 and 320, because the case counts bind, not the width. What changes with width is the bill.

**What the two numbers mean together.** A width effect is measured on one instance, so holding the instance fixed is what makes a 0.0-point gap a fact rather than a tie, and the draws are what make it eight facts. The draw spread bounds the other question: task identity alone moves `window only (W=8) @ 6 pairs` across 66.7 points, so a study that varied the task and the width together could hide a width effect inside that spread. Here the task is fixed and the width is the only variable, eight times over.

**What is not drawn.** Induction and arbitration are not re-run at three widths: Phase A measured 0.0 points across eight draws for both at `nano`, so their cross-width bound would be zeros at three widths instead of one, and this section does not claim them. The traps and the motif stack were never one of the four accuracy studies, so no draw count applies to them (`docs/RESOLUTION.md`). The draws are eight task instances and the range over eight is a conservative bound, not a variance estimate.

## The matrix at each class’s own width

Each cell is `copy` / `re-plant @0` / `re-plant @R` for that host at that class's own residual width; `384` is the preset-independent canvas column every run also carries. `same` means the whole accuracy object — copy, @0, @R, @best and the rotation-off ceiling — is identical to 384's.

| Host | head | 96 | 160 | 320 | 384 | same at every class |
| --- | --- | --- | --- | --- | --- | --- |
| MOSAIC | 32 | 100.0% / 100.0% / 100.0% | 100.0% / 100.0% / 100.0% | 100.0% / 100.0% / 100.0% | 100.0% / 100.0% / 100.0% | yes |
| Qwen3 | 128 | 63.8% / 63.8% / n/a | 63.8% / 63.8% / n/a | 63.8% / 63.8% / n/a | 63.8% / 63.8% / n/a | yes |
| Llama 3 | 64 | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | yes |
| Phi-4 | 96 | 58.6% / 58.6% / 100.0% | 58.6% / 58.6% / 100.0% | 58.6% / 58.6% / 100.0% | 58.6% / 58.6% / 100.0% | yes |
| Gemma 3 | 256 | 48.3% / 48.3% / n/a | 46.6% / 48.3% / n/a | 46.6% / 48.3% / n/a | 46.6% / 48.3% / n/a | **no** |
| gpt-oss | 64 | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | yes |
| StableLM | 64 | 81.0% / 81.0% / 100.0% | 81.0% / 81.0% / 100.0% | 81.0% / 81.0% / 100.0% | 81.0% / 81.0% / 100.0% | yes |
| InternLM | 64 | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | 81.0% / 81.0% / n/a | yes |

**What holds across all three classes.** 7 of 8 hosts return an identical accuracy object at 96, 160, 320 and 384. The exception is Gemma 3: at 96 copy reads 48.3% against 46.6% — the copy column. That is a `copy` column, and it does not move `r@R`, `r@best` or the ceiling — the copy is the one planting whose column arithmetic depends on the head count the width produces. At 96: 3 of 8 exact at lane R, 5 of 5 closed hosts recovered at `r@best`, 0 ceilings below 100%. At 160: 3 of 8 exact at lane R, 5 of 5 closed hosts recovered at `r@best`, 0 ceilings below 100%. At 320: 3 of 8 exact at lane R, 5 of 5 closed hosts recovered at `r@best`, 0 ceilings below 100%. The lane rule has no width term, and it has now been checked at four widths and three classes on one task.

## What the matched grid retired

v0.9 ran each class on its own grid (nano `2026-11-28-run15`, micro `2026-11-28-run18`, milli `2026-11-28-run17`), which made every cross-class difference smaller than a grid difference unmeasurable. The rows below were labelled "moves with width" then; they are recomputed here from both artifact sets:

| Row | prior grid (96 / 160 / 320) | prior values | matched values | verdict |
| --- | --- | --- | --- | --- |
| depth, forgetting row | 8 seq / 8 seq / 2 seq | 12.6% / 12.6% / 10.5% | 10.5% / 10.5% / 10.5% | **grid artefact** — the difference was the case count, not the width |
| depth, neutral row | 8 seq / 8 seq / 2 seq | 2.8% / 2.8% / 1.2% | 1.2% / 1.2% / 1.2% | **grid artefact** — the difference was the case count, not the width |
| window-of-8 retrieval at 6 pairs | 20 cases / 10 cases / 6 cases | 50.0% / 30.0% / 33.3% | 33.3% / 33.3% / 33.3% | **grid artefact** — the difference was the case count, not the width |

3 of 3 former size findings are retired as grid artefacts: with the case counts held equal, all three widths now agree, so the number that "moved with width" was the one measured on a thinner grid. The claim that survived is the weaker, true one: these rows do not move with width at all.

## What only appears at one width: whether the head set covers the stream

`tiling = qDim − width`. It is a property of the **pair** (family head geometry, residual width), not of either alone, so it is the one column this page reports per class rather than per host. Unlike the study rows above, it is **not** a measurement — it is geometry, and it changes with width by construction:

| Host | 96 | 160 | 320 |
| --- | --- | --- | --- |
| MOSAIC | 0 | 0 | 0 |
| Qwen3 | +32 | -32 | +64 |
| Llama 3 | +32 | +32 | 0 |
| Phi-4 | 0 | +32 | -32 |
| Gemma 3 | +160 | +96 | -64 |
| gpt-oss | +32 | +32 | 0 |
| StableLM | +32 | +32 | 0 |
| InternLM | +32 | +32 | 0 |

At nano: 2 hosts tile exactly, 6 over-cover and 0 under-cover. At micro: 1 host tiles exactly, 6 over-cover and 1 under-cover. At milli: 5 hosts tile exactly, 1 over-cover and 2 under-cover. Every one of those regimes keeps the same verdicts, which is why the rule survives them: whether the head set covers the stream does not change whether a register can be read.

## What the three classes cost

| Class | spend / ceiling | measures | refusals | GPU seconds | RSS |
| --- | --- | --- | --- | --- | --- |
| `nano` | 3.131e+10 of 6.0e+10 (52.2%) | 251 | 0 | 0 | 210 MiB |
| `micro` | 3.393e+10 of 6.0e+10 (56.5%) | 251 | 0 | 0 | 238 MiB |
| `milli` | 4.571e+10 of 6.0e+10 (76.2%) | 251 | 0 | 0 | 243 MiB |

Every class sits under the 80% line the audit set, with no refusals and no GPU seconds, and all three ran the same 251-measure grid. The cache spread across hosts at the 384 canvas every run carries is **73.3×**; at each class's own width it is **76.0×** at 96, **106.1×** at 160, **88.4×** at 320 — a geometry effect, not a measurement, and not monotone in width.
