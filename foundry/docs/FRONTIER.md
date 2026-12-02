# The frontier: where the organs stop
Generated from `src/bench/frontier.mjs` by `node src/frontier.mjs --write`; `test/frontier.test.mjs` fails if this page and the study disagree. Four tasks the current organs should not be enough for, each with its prediction stated before the run — three predicting that the organs hold and one that they fail.

**Sized by the resolution.** Each task runs **10 cases**, chosen by `casesFor(10)` so that one case is **10.0 points**: a predicted effect of twice that is two cases clear of the grid, and no verdict below can be produced by a single flip. Phase A's lesson is that a task run at 6 cases resolves 16.7 points; this is the same sizing rule, applied before the run instead of after it.

| Task | Pre-registered prediction | Reference | Measured | Verdict |
| --- | --- | --- | --- | --- |
| `multihop` · two-hop chain (k₀→k₁→k₂→v), delta memory | answers the first hop, not the chain end | chance 1/13 | 0.0% (first hop 100.0%) | **confirmed** |
| `ambiguous:delta` · one key, two writes (Δ memory) | the last write, every time | 100% | 100.0% (earlier write 0.0%) | **confirmed** |
| `ambiguous:window` · one key, two writes (window only, W=8) | both writes score identically: no rule for a tie | every case tied | 100.0% (strict top-1 0.0%, chose earlier 100.0%) | **confirmed** |
| `length:128` · automaton at 128 tokens (planted at 32) | the shift block is position-free, so the circuit holds | 90% | 100.0% (rule oracle 100.0%) | **confirmed** |
| `alphabet:26` · automaton over 26 letters | induction does not depend on the alphabet above the register width | 90% | 100.0% (rule oracle 100.0%, chance 3.8%) | **confirmed** |

5 of 5 predictions hold at 10 cases and 10.0 points per case. 4 of them predicted that the organs are enough; 1 predicted that they are not, and that prediction held too — `multihop` measured 0.0% against chance 1/13 (first hop 100.0%). That is the one organ the frontier is missing: a second read, where the first read's value is the next key. The other 4 rows are controls, and they say the organ set does what the story claims everywhere else.

## What this does not say

- **Not about a trained model.** Every row is a constructed circuit of the organs this architecture ships; a failure names a missing organ, not a ceiling that training would lift.
- **Not the whole vocabulary question.** Row `alphabet:*` varies the *alphabet* over a fixed 31-token vocabulary. A second `V` changes the register map itself and is a model-construction change, so it is not measured here and is not claimed.
- **Not a ranking.** The rows fail or hold for different reasons and have different references; the table is a set of separate claims, not a score.
