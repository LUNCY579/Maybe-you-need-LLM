# Results

One JSON and one Markdown file per run, plus `ledger.md`, which is appended to and
never edited. Runs are numbered by the day they were made; they are never deleted,
including the ones that are wrong.

A file is a *run* only if it has a ledger row, and `test/reproducibility.test.mjs`
fails if any JSON here lacks one. Two partial dumps from 2026-11-27 (`run17`,
`run18`) keep the rows they were given before that rule existed; five others from
the same day that never had a row were removed in v0.5, because a JSON that cannot
be quoted from the ledger is not an artifact (correction 25).

## Which runs are worth reading

| Runs | Status | Why |
| --- | --- | --- |
| `run01`–`run02` | **superseded** | the first version of the ablation died on a missing norm gain; kept because the failure is described in `../HISTORY.md` |
| `run03` | **superseded, wrong task** | the induction task was i.i.d., so its "rule oracle" was at chance. The numbers in it are correct measurements of a task that measures nothing |
| `run05`–`run13` | superseded by fixes | the register/RoPE/delta-rule corrections landing one at a time; each is a valid measurement of the model as it stood that minute |
| `run09` | superseded, `micro` | the same suite at d = 160, before the fused pair |
| `run15` | superseded, `nano` | the suite as v0.1 shipped it |
| `run26` | **superseded, wrong cache** | the first run with the fused pair: the cache column reads 302 MiB because the pair's O(1) state was charged per token (D14) |
| `run28`–`run30` | **superseded, unequal table** | the cache fixed, but the ablation's two layouts reported 1,016 and 823 non-zero weights while claiming equal parameters |
| `run34`–`run41` | superseded by `run43` | the same numbers: the code between them only changed shape (the arbitration was simplified, the preset study added, the capacity table added) |
| `run43` | superseded by `run44` | the same numbers with the capacity table as first printed: a gate-mass column that only repeated the token column at top-1, and a 4.00 factor row that repeated the lossless 2.00 row |
| `run44` | superseded by `run46` | the same top-1 numbers, before the top-2 dispatch study existed |
| `run45` | superseded by `run46` | the top-2 study as first printed: one drop rule, so its gate-mass column still repeated the assignment count (the same shape of mistake as `run43`) |
| `run46` | superseded by `2026-11-28-run01` | the top-2 dispatch study without an answer readout: it counted the assignments and weighed the gate mass, and could not say what a drop cost the answer |
| `2026-11-28-run01` | superseded by `2026-11-28-run02` | the answer cost as first delivered: every bucket row replayed inside the forward pass, printing accuracy, MRR and a kept/dropped split — all three exact functions of which assignments survived, so the replays bought a restatement |
| `2026-11-28-run02` | superseded by `2026-11-28-run03` | the same numbers with the instrument cut to what they support — one answer-cost column derived from the mask, the identity checked by a replay in the test file — but its top-2 table still printed two drop rules, so it could not say whether the ordering had a floor |
| `2026-11-28-run03` | superseded by `2026-11-28-run04` | the four-way table with a heavy-floor column that repeated the heavy count in every row but arrival order's, and global-budget rows at 1.25 and 1.50 that repeated its lossless 1.00 row — the two shapes run43 and run45 were superseded for |
| `2026-11-28-run04` | superseded by `2026-11-28-run05` | the same tables and numbers with those three rows and that column cut, but its read still called the floor a column after the column was gone |
| `2026-11-28-run05` | superseded by `run07` | four ways to fill the same bucket: arrival order, heaviest first, the token rule (keep the heavy assignment, shed the light one) and one global token budget with no per-expert bucket. The heavy count and the floor it is measured against are one number, so the floor is stated in the read; each rule's rows stop at its own lossless factor; and the one rule that moves the FLOPs is priced in served FLOPs and peak bucket |
| `2026-11-28-run06` | superseded by `run07` | the suite with the family ledger landed and the surgery still to come: 1.27 × 10¹⁰ FLOP |
| `2026-11-28-run07` | superseded by `run08` | the six-host surgery at one width, plus the motif depth study (D18–D21): 2.35 × 10¹⁰ FLOP, scored on **6 × 40-token** sequences. That task size is the whole of the difference between its lane-0 column and run08's 3 × 32 one — not nondeterminism (D25) |
| `2026-11-28-run08` | superseded by `run09` | the surgery across four residual widths and eight hosts, the lane sweep, and OpenELM's width schedule at an equal budget (D22–D24): 3.61 × 10¹⁰ FLOP, 229 measures. Every number in it is reproduced by `run09`, cell for cell |
| `2026-11-28-run09` | superseded by `run10` | the same matrix as `run08` with the task instance as an identity: the artifact prints `3 × 32 tokens, digest f830c40c`, and `verify.mjs` reproduces all 32 cells in three orders and three processes (digest `c69dc2a6`). Its **lane sweep still ran a 2 × 24 instance**, which is why its lane figures are not the ones the docs quote. 3.61 × 10¹⁰ FLOP, 229 measures |
| `2026-11-28-run10` | superseded by `run11` | the canonical instance everywhere: the surgery matrix **and** the lane sweep both on 3 × 32 (`f830c40c`), and the schedule declaring the one sequence its signal column reads (`7e6ea278`). Surgery and schedule cells are identical to `run09`'s; the lane sweep's numbers moved with the instance, not the process (D26). 3.964 × 10¹⁰ FLOP, 229 measures, 0 GPU seconds |
| `2026-11-28-run11` | superseded by `run12`, then by `run15` | every number identical to `run10`, and D18's six-host table now quoted from it so all doc figures sit on the canonical instance. The only code change under it is the per-run ceiling: 4 × 10¹⁰ → 6 × 10¹⁰, which leaves the suite 34% of headroom instead of 1% (correction 28). 3.964 × 10¹⁰ FLOP, 229 measures, 0 refusals, 0 GPU seconds |
| `2026-11-28-run12` | superseded by `run17` | the first `milli` run: d = 320, the same canonical instance (`f830c40c`), the same eight-host matrix at four widths **plus** the matrix at the class's own 320 width (D27), on a **declared reduced measure grid** that the artifact prints beside the numbers. Every verdict column at 320 is identical to 384's. 4.571 × 10¹⁰ of 6 × 10¹⁰ (**76.2%**), 251 measures, 0 refusals, 0 GPU seconds |
| `2026-11-28-run13` | superseded by `run15` (`nano`), and by `run16` (`micro`) | the first `nano`/`micro` passes after the class study landed: identical numbers to `run15`/`run16`, but they do not record the *effective* grid (the declared grid merged over `BASE_GRID`), so a reader could not check which case counts produced a number (correction 34) |
| `2026-11-28-run14` | superseded by `run16` | the same relation as `run13`, one class up |
| `2026-11-28-run15` | superseded by `run19` (kept as the full-grid `nano` evidence) | the `nano` run of v0.9: d = 96, canonical instance, the eight-host matrix at four widths and at the class's own 96 width, the **full default grid** (24 induction sequences, 20 retrieval cases, 8 depth sequences, 8 × 96 motifs), and the effective grid recorded. 4.014 × 10¹⁰ of 6 × 10¹⁰ (66.9%), 261 measures. Its full-grid study numbers are the only place they exist and are never deleted; they are not the axis's numbers any more |
| `2026-11-28-run16` | superseded by `run18` | `micro` with the class study and a declared reduced grid, before the effective-grid field existed |
| `2026-11-28-run17` | superseded by `run21` | the last per-class-grid `milli`: d = 320, 4.571 × 10¹⁰ (76.2%), 251 measures. Its grid became the matched grid, so `run21` reproduces it exactly — but under a declaration all three classes share |
| `2026-11-28-run18` | superseded by `run20` | the last per-class-grid `micro`: d = 160, its own reduced grid (induction 10, retrieval 10, arbitration 6, motifs 4 × 96, depth 8). 4.488 × 10¹⁰ (74.8%), 261 measures. Superseded because a per-class grid makes every cross-class difference unmeasurable — which is what `run19`/`run20`/`run21` fixed (correction 35) |
| `2026-11-28-run19` | **current, `nano`** | the matched-grid `nano`: d = 96, canonical instance, `MATCHED_GRID` recorded as both declared and effective, 251 measures. 3.131 × 10¹⁰ of 6 × 10¹⁰ (**52.2%**), 0 refusals, 0 GPU seconds, RSS 210 MiB |
| `2026-11-28-run20` | **current, `micro`** | the matched-grid `micro`: d = 160, same grid, same task, 251 measures. 3.393 × 10¹⁰ (**56.5%**), 0 refusals, 0 GPU seconds, RSS 238 MiB |
| `2026-11-28-run21` | **current, `milli`** | the matched-grid `milli` and the canonical run of this pass: d = 320, same grid, same task, 251 measures. 4.571 × 10¹⁰ (**76.2%**), 0 refusals, 0 GPU seconds, RSS 243 MiB. Its study rows are identical to `run19`'s and `run20`'s, which is the matched axis's whole claim (D29) |
| `run39` | superseded by `run18` | the older `micro` suite: its surgery section predates the four-width sweep and the class study, so its micro figures were not this harness's (correction 33) |
| `--sizes` / `--ablations` | **prints only** | a partial study writes no file and no ledger row unless `--write` is passed, because a JSON that is not in the ledger is an artifact nobody can quote — which is how `run09.json` briefly existed without a row (correction 25). Every JSON in this directory now has both a Markdown file and a ledger row |

The rule of the directory: a corrected result adds a run, and a wrong one stays
where it is. A history that deleted its wrong measurements would be a worse
history, and a reader who wants to know whether a number was trustworthy can see
exactly when it changed.

All three size classes are dated runs on **one matched grid** — `run19` (`nano`),
`run20` (`micro`) and `run21` (`milli`, current) — and `docs/SIZES.md` is generated
from exactly those three artifacts by `node src/sizes.mjs --write`. Nothing in it is
typed: the page recomputes the bills, the lane verdicts, the grid each class ran, and
what the matched grid retired (D29).

All three run the **matched grid**, and each artifact records it twice — `declared`
and `effective` — so the page can check that the case counts a class declared are the
ones its studies executed. The matched grid is the size the largest class can afford,
because `milli` is the binding one: it carries the same preset-independent sections
as the others (the 32-cell surgery matrix, the lane sweep) at 11× the per-token cost,
so at 4.571 × 10¹⁰ it leaves only the thin grid under the 80% line. `nano` inherits
that grid at a fifth of the cost, which is why its own spend is 52.2%.

That is a deliberate trade and v0.9 got it wrong: per-class grids made every
cross-class difference smaller than a grid difference unmeasurable, and the three
rows that v0.9 published as "moves with width" were grid artefacts (correction 35,
D29). `nano`'s full-grid numbers survive in `run15`; they are no longer the axis's
numbers. `milli`'s full grid still does not fit at all — the guard refuses it at
6.106 × 10¹⁰ in its second section, which is why the 4.4 × 10¹⁰ figure this file once
carried was low by more than 2× (correction 31).

The size-class figures in `ARCHITECTURE.md` and `DISCOVERIES.md` come from each
artifact's `sizeClass` section, which runs a forward pass like every other study.
Separately, `sizes.presets` remains accounting — it builds the motif model without
a forward pass — and is recorded in every run.

## What is in a run

- `*.json` — every number the suite produced, including the budget ledger (FLOPs
  used, refusals, RSS) and the parameters of every model, in full precision.
- `*.md` — the same, rendered as tables, plus the preset and the GPU seconds
  (which are always 0).
- `ledger.md` — one row per run: preset, induction accuracy, arbitration accuracy
  on the collision task, depth exactness, cache at 8k. It is the date-to-date
  history in one place. Its arbitration column only exists from run26; the note
  above the table says what the earlier rows have in it.
