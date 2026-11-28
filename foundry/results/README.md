# Results

One JSON and one Markdown file per run, plus `ledger.md`, which is appended to and
never edited. Runs are numbered by the day they were made; they are never deleted,
including the ones that are wrong.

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
| `2026-11-28-run05` | **current, `nano` + `micro`** | four ways to fill the same bucket: arrival order, heaviest first, the token rule (keep the heavy assignment, shed the light one) and one global token budget with no per-expert bucket. The heavy count and the floor it is measured against are one number, so the floor is stated in the read; each rule's rows stop at its own lossless factor; and the one rule that moves the FLOPs is priced in served FLOPs and peak bucket |
| `run39` | **current, `micro`** | the same suite at d = 160, including the arbitration study |
| the `--sizes` / `--ablations` runs (no `.md`) | partial | a partial study writes a JSON only: no Markdown, no ledger row, because it is not a comparable run |

The rule of the directory: a corrected result adds a run, and a wrong one stays
where it is. A history that deleted its wrong measurements would be a worse
history, and a reader who wants to know whether a number was trustworthy can see
exactly when it changed.

There is no full run at `milli`: the suite there needs 4.4 × 10¹⁰ FLOP and the
per-run ceiling is 4 × 10¹⁰, so `src/guard.mjs` refuses it and names the number.
The `milli` figures in `ARCHITECTURE.md` come from `sizes.presets`, which is
accounting — it builds the motif model without a forward pass — and is recorded in
every run.

## What is in a run

- `*.json` — every number the suite produced, including the budget ledger (FLOPs
  used, refusals, RSS) and the parameters of every model, in full precision.
- `*.md` — the same, rendered as tables, plus the preset and the GPU seconds
  (which are always 0).
- `ledger.md` — one row per run: preset, induction accuracy, arbitration accuracy
  on the collision task, depth exactness, cache at 8k. It is the date-to-date
  history in one place. Its arbitration column only exists from run26; the note
  above the table says what the earlier rows have in it.
