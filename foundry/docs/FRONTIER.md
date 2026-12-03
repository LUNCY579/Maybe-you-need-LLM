# The frontier: where the organs stop
Generated from `src/bench/frontier.mjs` by `node src/frontier.mjs --write`; `test/frontier.test.mjs` fails if this page and the study disagree. The tasks the current organs should not be enough for, each with its prediction stated before the run, and the pair of rows that supplies the one organ they turn out to be missing.

**Sized by the resolution.** Each task runs **10 cases**, chosen by `casesFor(10)` so that one case is **10.0 points**: a predicted effect of twice that is two cases clear of the grid, and no verdict below can be produced by a single flip. Phase A's lesson is that a task run at 6 cases resolves 16.7 points; this is the same sizing rule, applied before the run instead of after it.

**The chain rows run above `nano`.** Each read after the first needs an answer register of its own (dims [3V, 4V), [4V, 5V), …), and `nano`'s map leaves one dim free — so the two- and three-read rows run at `micro` (two registers) and the depth ladder at `milli` (seven registers, 8 reads). The register width, not the organ, is what bounds a chain, which is why the depth row's ceiling is arithmetic rather than a measured failure. Every other row stays at `nano`.

| Task | Pre-registered prediction | Reference | Measured | Verdict |
| --- | --- | --- | --- | --- |
| `multihop` · two-hop chain (k₀→k₁→k₂), Δ memory, one read | answers the first hop, not the chain end | chance 1/13 | 0.0% (first hop 100.0%) | **confirmed** |
| `multihop:linked` · two-hop chain, second read (the first read’s value is the next key) | the second read answers the chain end, and the first hop stops being the answer | 100% | 100.0% (first hop 0.0%, one read 0.0%) | **confirmed** |
| `multihop:linked-twice` · three-hop chain (k₀→k₁→k₂→k₃), link composed twice | each link buys exactly one hop: two reads land one short, three reach the end | 100% | 100.0% (two reads 0.0%, first hop 0.0%) | **confirmed** |
| `multihop:depth` · eight-hop chain (k₀→…→k₈), the deepest the milli map builds | compounding does not stop before the map does: every depth from one read to eight is exact, and nine is refused | 100% | 100.0% (weakest of 8 depths, seven reads on eight hops 0.0%, first hop 0.0%) | **confirmed** |
| `ambiguous:delta` · one key, two writes (Δ memory) | the last write, every time | 100% | 100.0% (earlier write 0.0%) | **confirmed** |
| `ambiguous:window` · one key, two writes (window only, W=8) | both writes score identically: no rule for a tie | every case tied | 100.0% (strict top-1 0.0%, chose earlier 100.0%) | **confirmed** |
| `length:128` · automaton at 128 tokens (planted at 32) | the shift block is position-free, so the circuit holds | 90% | 100.0% (rule oracle 100.0%) | **confirmed** |
| `alphabet:26` · automaton over 26 letters | induction does not depend on the alphabet above the register width | 90% | 100.0% (rule oracle 100.0%, chance 3.8%) | **confirmed** |
| `cache:latent` · automaton over 26 letters, window cache at rank 26 of 32 | the rank is the register's: the letters sit at lanes 1..26, so a code built on those lanes is exact at 26 of 32, while the same rank taken as the first 26 lanes drops `z` and needs 27 | 100% | 100.0% (first 26 lanes 94.9%, first 27 100.0%, 81.3% of the cache) | **confirmed** |
| `arbitrate:freshness` · one key, 20 to 6 stale copies and a fresh write inside a 32-token window | the two rules name the same token on every case: a full-overwrite memory reads back its newest write alone, at full share, so the freshest nominee is also the purest and age buys no answer | 100% agreement | 100.0% (30 of 30 cases, share 100.0% and age 100.0% both right, window alone 0.0%, window weight 22.4% (share) vs 12.4% (age)) | **confirmed** |

10 of 10 predictions hold at 10 cases and 10.0 points per case. 9 of them predicted that the organs are enough; 1 predicted that they are not, and that prediction held too — `multihop` measured 0.0% against chance 1/13 (first hop 100.0%). The organ that names is a second read, where the first read's value becomes the next key. The other 9 rows are controls, and they say the organ set does what the story claims everywhere else. `multihop:linked` supplies it: the same task moves from 0.0% on one read to 100.0% on two.

## What this does not say

- **Not about a trained model.** Every row is a constructed circuit of the organs this architecture ships; a failure names a missing organ, not a ceiling that training would lift.
- **Not the whole vocabulary question.** Row `alphabet:*` varies the *alphabet* over a fixed 31-token vocabulary. A second `V` changes the register map itself and is a model-construction change, so it is not measured here and is not claimed.
- **Not a general second signal.** Row `arbitrate:freshness` shows a freshness rule and the share rule agreeing on the cases built to separate them, because a full-overwrite memory reads back its newest write alone. Age would decide differently wherever the freshest token is not the answer — a plurality of old evidence, say — and that is not measured here.
- **Not a compression result for a trained model.** Row `cache:latent` gets its rank from the lanes a constructed circuit uses, which is knowable here and would have to be learned elsewhere; what it measures is that the code stops costing answers at the register's width, not that a model would find that width.
- **Not a ranking.** The rows fail or hold for different reasons and have different references; the table is a set of separate claims, not a score.
