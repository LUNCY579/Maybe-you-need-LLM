# The surgery protocol

How an organ is transplanted from an open-weight family into MOSAIC, what has to
be true before it is, and what each requirement costs. Every price below was
measured in this repository on 2026-11-27 and is reproducible with
`node src/bench/run.mjs`.

The metaphor is exact enough to be useful: a transplant is rejected at the
*interface*, not in the middle of the organ. Every failure in this directory was
an interface failure.

---

## 1. The seven steps

**Step 1 — Name the mechanism, not the model.**
"The window from Mistral" is not a mechanism. "A query may read only the last W
keys, which bounds per-token cost at O(W·d) and bounds recall at W" is. If the
mechanism cannot be stated in terms of what it reads, what it writes, and what it
costs, it is not ready to transplant.

**Step 2 — Write down the bill before the benefit.**
Parameters, FLOPs per token, cache bytes per token, and the arithmetic intensity
those imply (`src/accounting.mjs`). An organ whose cost is not in the table is an
organ nobody can compare.

**Step 3 — Find the register it reads and the register it writes.**
An organ is a function from named registers to named registers. The conv organ
reads `token` and writes `shifted`. The linear organ reads `shifted` (key),
`token` (query, value) and writes `answer`. An organ that reads "the residual
stream" reads *everything*, including other organs' answers, and will silently
compose with them.

**Step 4 — Make the interface scale-free.**
QK-norm on scores, v-norm on values (see §2). Without this step a transplant
appears to work and then changes its behaviour when a neighbour changes.

**Step 5 — Check the rotation.**
Partial RoPE rotates the first `rotaryDim` entries of every head. Any register
that must match across positions must live outside them (§2.3).

**Step 6 — Plant a circuit and measure it against a rule oracle.**
Not "does it run" — "does the token it predicts equal the token the rule
predicts". A neutral model with the organ's weights at zero is the baseline; the
same model with them constructed is the claim. Both are reported.

**Step 7 — Ablate with equal parameters.**
Every variant holds 93,060 parameters, in the same number of organs, with the same
shapes. Only the non-zero count changes (577 → 1,108). The moment a variant
shrinks, the table is measuring size. Two layouts that put the *same* organ pair
in one block or in two hold the same parameters *and* the same non-zero count:
that is what makes "sum versus policy" an ablation of the rule rather than of the
model.

---

## 2. The six invariants, and what each is worth

### 2.1 Scale-free scores: QK-norm

A head's score is `q·k`. With an unnormalised residual stream, `‖q‖` and `‖k‖`
are functions of everything else in the stream, so an organ's decision moves when
a *different* organ writes to a nearby register. This is not a
theoretical worry; it is why the first construction attempts produced correct
attention patterns with wrong logits.

QK-norm makes the score a cosine in `[−1, 1]`; the temperature (`qkGain`) is then
the only knob, and it is a constant, not a function of the data. **Price:** one
normalisation per head per token — 2·headDim FLOPs, and 2 extra parameter vectors
(the gains). **Benefit:** exact construction becomes possible at all.

### 2.2 Scale-free values: v-norm

Before v-norm, the same circuit's answer arrived with a magnitude of 27.5 at one
position, 30.1 at the next and 44.3 at a third, because `v` scaled with the
residual. Two organs then could not be given comparable gains, and an "answer" of
1.0 could lose to noise of 1.4.

After v-norm the output magnitude is exactly the gain. **Price:** one
normalisation per value head per token. **Benefit:** the ablation table compares
function rather than loudness, and the emitted answer is on a known scale.

### 2.3 Registers outside the rotation

Measured on retrieval, window 24, identical weights, only `rotaryDim` changed:

Measured on the default grid (`run15`); the matched grid every class now runs carries
the 3- and 6-pair columns only, at 83% and 50% for the rotated variant.

| Variant | 3 pairs | 6 pairs | 9 pairs | 12 pairs |
| --- | --- | --- | --- | --- |
| window (W=24), no rotation | 100% | 100% | 100% | 100% |
| window (W=24), RoPE(4) on the content register | 85% | 75% | 85% | 95% |

The rotation is applied to the first four entries of each head, and those
entries are the token identity. A key rotated by its own position cannot equal a
query rotated by another, so the head loses the ability to match content across
distances and falls back on position. **Price of the fix:** none — set
`rotaryDim = 0` for a constructed model, or, in a trained model, let the
optimiser keep content out of the rotated subspace (which is what trained models
do, and a constructed one cannot).

**This is the general lesson:** a learned model can absorb an interface cost by
moving its representations away from the conflict. A constructed model cannot, so
every conflict that an optimiser would hide is visible here. That is the
foundry's advantage as an instrument, and its limitation as a model.

### 2.4 An explicit shift, placed before its readers

Induction needs `key(j) = token(j−1)`. Two ways to buy it:

| Mechanism | Parameters | Where |
| --- | --- | --- |
| Depthwise conv, tap 1, output projection | 3d + d + d² for the organ | this foundry |
| A per-head distance bias on a previous-token head | 2 numbers per head | `mech-interp-lab/inductionModel.ts` |

Without either, the `shift only` and `linear, no shift` rows of the ablation are
both **0.0%**: the keys are the tokens themselves, and a token always matches
itself at distance zero, so there is nothing to retrieve. The conv organ is worth
its 18,816 parameters only when the stack also wants local feature mixing; as a
pure shift it is overpriced by three orders of magnitude.

The placement matters as much as the mechanism. A shift written *after* the
organs that read it is a shift they cannot use: every one-hot key would match the
query at distance zero, and the whole stack would read 0%. This document used to
draw the motif with the conv third and describe it as first — a contradiction
that survived because the constructed circuits happened to put it first. The
motif now says `shift → pair → mixture`, and `src/synth.mjs` builds that order.

### 2.5 Two votes compared on one stream

A fused pair is two organs whose answers are compared per position. For the
comparison to mean anything, both must answer *the same question*, which means
both must read the same input: the pair normalises the residual row twice, once
per organ, and runs them in parallel.

**Price:** the organs no longer see each other's answer registers, so a stack of
fused pairs is a different function from a stack of separate organs — measured,
not assumed, in `docs/BENCHMARKS.md` (the collision task is where the difference
bites). Some weight sharing is impossible that way, and a longer stack of pairs is
not the same model as the same organs interleaved. **Benefit:** the two votes are
commensurable, which is the precondition for the arbitration in
`src/organs/hybrid.mjs`; without it the policy would compare a vote taken on one
input with a vote taken on another and call the result a decision.

The *results* of the comparison are in `ARCHITECTURE.md` §5.

### 2.6 A lane window outside the rotation

A rotation of `R` lanes at the front of every head is a rotation of whatever sits
there. So a register that must match a token at another position needs

```
rotaryDim + register_width ≤ headDim
```

in the *host*, not only in the donor. The register is 31 lanes, so a host needs a
head that leaves 31 lanes unrotated; four of the six published schemes in the
donor pool rotate the whole head and leave none (`docs/FAMILIES.md`, D18).

| Host | head | rotation | lanes left | can hold the register |
| --- | --- | --- | --- | --- |
| MOSAIC | 32 | none | 32 | yes, by one lane |
| Qwen3 | 128 | 128 | 0 | no |
| Llama 3 | 64 | 64 | 0 | no |
| Phi-4 | 96 | 48 | 48 | yes |
| Gemma 3 | 256 | 256 | 0 | no |
| gpt-oss | 64 | 64 | 0 | no |

**Price:** one lane of head width, and the discipline of keeping the register out
of the rotated subspace. **Benefit:** the circuit can be planted at all. Measured:
Phi at the same geometry scores 58.6% with the register at lane 0 and 100.0% at
lane 48 — 31.3 points for one integer.

MOSAIC's own numbers show how tight the fit is: `V = 31` and `headDim = 32`, so
the register fits with exactly one lane to spare. Two more vocabulary symbols and
the nano geometry would stop being transplantable, which is a real constraint on
the register map and is why `ARCHITECTURE.md` §8 states it as a rule rather than a
property of the current vocabulary.

---

## 3. The failure log

Every failure below happened here, was diagnosed from a measurement, and is now
held by a test. They are recorded because a protocol that only reports its
successes is not a protocol.

| # | Symptom | Cause | Fix | Held by |
| --- | --- | --- | --- | --- |
| 1 | `TypeError: cannot read properties of undefined` at norm | a neutral block was built without a norm gain | neutral blocks carry an identity gain | `test/invariants.test.mjs` (every variant runs) |
| 2 | Induction accuracy pinned at ~chance while the circuit was perfect | the task's data was i.i.d., so the *rule itself* was at chance | generate from a deterministic automaton, and report the rule oracle beside the model | `circuits: the task itself must be predictable` |
| 3 | One third of positions free | the automaton was an arbitrary function, which lands on a fixed point and repeats one token for ever | use a derangement: no fixed points, one long cycle | same test, `rule oracle === 1` |
| 4 | Fidelity 75% with a correct circuit | partial RoPE rotating the token register | `rotaryDim = 0` for constructed models; the cost is measured in §2.3 | `rotary: embeddings on the content registers cost accuracy` |
| 5 | The trap answered the frequent bigram at k ≥ 4 | the gate was additive: the state summed every occurrence | the delta rule (`β = 1`): overwrite the key's row | `the delta rule remembers the last occurrence` |
| 6 | Answer magnitudes 27.5 / 30.1 / 44.3 for the same weight | unnormalised values | v-norm | the gain check in §2.2 |
| 7 | A 92,772-parameter model described as if dense | 99.1% of the weights were zero (824 / 92,772) | report held *and* non-zero | `a compiled model is mostly zeros` |
| 8 | The trap reported 100%/100% and meant nothing | the prediction was read at the wrong position (the answer token, not the trigger) | predict at the last trigger | `the delta rule remembers the last occurrence` |
| 9 | Cache at 8k quoted at 6.04 MiB, growing linearly to 24.04 MiB at 32k | the conv organ's two-row history was charged *per token* (768 B × 8,192); fusing the pair later charged the O(1) linear state the same way, giving 302 MiB | scale each organ's cache by what it actually spans: a window by its width, a state by nothing | `the cache is flat in context where the organs are flat` |
| 10 | The queued collision task measured *agreement* | with the copies outside the window and the last write inside, the window sees exactly what the delta memory keeps, so the two organs never disagree | put the copies inside the window: the window's vote becomes a plurality over all of them, the memory's stays the last write | `where the two organs disagree, the policy follows the decisive one` |
| 11 | Two rows of an "equal parameter" table differed by 285 non-zero weights | block norm gains were omitted from the total, and a fused block's two norms were counted in the non-zero figure where a plain block's one was not; a scalar config field was counted as a weight | count norm arrays wherever they live, and count arrays rather than scalars | `a fused pair holds the same parameters as the same pair in two blocks` |

---

## 4. Eight hosts, four widths, and five columns that mean five things

The study below is `src/surgery.mjs`, run by `node src/bench/run.mjs` and recorded
in `results/2026-11-28-run21.md`. Every host is built at each of **128, 200, 384 and
512** dimensions: the residual width is the ABI — two models of different widths
cannot share a register map at all, so the transplant is measured *inside* each
width — while the head width and the query/KV group stay the family's published
constants and the head count is derived from the width. One circuit, one task, one
sequence set — and the task is named, not assumed: **3 sequences × 32 tokens,
alphabet 26, seed 1, digest `f830c40c`**, printed above the table in the run
artifact. A cell is a pure function of (host, width, planting, task, seed):
`node src/bench/verify.mjs` runs the matrix twice with the host order reversed and
compares every column at full precision (D25).

**And at each class's own width.** The sweep is preset-independent by construction:
it builds its own hosts, which is why the same four widths appear in every run. Each
class's run adds the same study once more at that class's own width — 96, 160 and
320 — with the eight hosts, the same canonical task and digest and the same five
plantings. The lane verdicts are the 384 column to the last digit at all three
widths (D27, D28; `docs/SIZES.md`), while the bill moves: the cache at 512 tokens
spans 6,912 B to 525,056 B at 96 (**76.0×**), 7,424 B to 787,712 B at 160
(**106.1×**) and 14,848 B to 1,313,280 B at 320 (**88.4×**), against 73.3× at 384.
That is what a size class buys this study: another width for free, and a bill that
is not a scalar multiple of any other class's.

| Host | head | q/kv @384 | rotation | lanes | copy | @0 | @R | @best | ceiling |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MOSAIC | 32 | 12/3 | none | 32 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| Qwen3 | 128 | 3/1 | 128/128 | 0 | 63.8% | 63.8% | n/a | 100.0% | 100.0% |
| Llama 3 | 64 | 6/2 | 64/64 | 0 | 81.0% | 81.0% | n/a | 100.0% | 100.0% |
| Phi-4 | 96 | 4/4 | 48/96 | 48 | 58.6% | 58.6% | 100.0% | 100.0% | 100.0% |
| Gemma 3 | 256 | 2/1 | 256/256 | 0 | 46.6% | 48.3% | n/a | 100.0% | 100.0% |
| gpt-oss | 64 | 6/2 | 64/64 | 0 | 81.0% | 81.0% | n/a | 100.0% | 100.0% |
| StableLM | 64 | 6/3 | 32/64 | 32 | 81.0% | 81.0% | 100.0% | 100.0% | 100.0% |
| InternLM | 64 | 6/6 | 34/64 | 30 | 81.0% | 81.0% | n/a | 100.0% | 100.0% |

- **copy** — the donor's matrices resliced lane by lane, output column included
  as it was. A shape operation with no knowledge of the circuit.
- **re-plant @0** — the same circuit written again in the host's geometry, with
  the register at lane 0. Same geometry as the copy, so any difference between
  these two columns is the copy's fault and nothing else's.
- **re-plant @R** — the same circuit at lane `rotaryDim`. This is the protocol's
  step 5 applied to the host, and the only column that is exact on a *rotated*
  host that also satisfies the rule.
- **re-plant @best** — at the last legal lane (`headDim − 31`) when the head has
  no unrotated window. It overlaps the rotation on purpose: it is the measurement
  that turned "structurally closed" into "outside the guarantee".
- **ceiling** — the same host with its rotation off. Not a proposal; a control.
  It separates "this head is too narrow" from "this head is rotated", and it is
  100.0% on all eight, at all four widths.

**What the table says in one sentence:** a transplant is refused by the host's
positional scheme, not by its width, its group, its window, its cap or its sink —
and a copy is not a transplant, because the register fits in one head and one head
is one bet (D19).

**By width** — the whole claim in four rows (`ARCHITECTURE.md` §8.1):

| Width | exact at R | closed hosts recovered at `@best` | ceiling below 100% | cache over the eight |
| --- | --- | --- | --- | --- |
| 128 | 3 of 8 | 5 of 5 | none | 7 KB – 513 KB |
| 200 | 3 of 8 | 5 of 5 | none | 14 KB – 770 KB |
| 384 | 3 of 8 | 5 of 5 | none | 21 KB – 1.50 MiB |
| 512 | 3 of 8 | 5 of 5 | none | 28 KB – 2.00 MiB |

The same twelve host-width cells are exact, and they are the three hosts whose
head leaves 31 unrotated lanes. Width 200 — the one no head width divides — adds
no cell to the failure column: a partial head at the end of the stream is one more
place the answer is written, not a different place for the register to sit.

**The bill, at 384** (accounting over the ceiling model, context 512):

| Host | params | FLOPs / token | cache @512 |
| --- | --- | --- | --- |
| MOSAIC | 826,092 | 1.67 × 10⁶ | 21 KB |
| Qwen3 | 850,691 | 2.09 × 10⁶ | 515 KB |
| Llama 3 | 850,694 | 2.09 × 10⁶ | 515 KB |
| Phi-4 | 1,047,556 | 2.48 × 10⁶ | 1.50 MiB |
| Gemma 3 | 1,047,554 | 2.22 × 10⁶ | 259 KB |
| gpt-oss | 850,694 | 2.09 × 10⁶ | 515 KB |
| StableLM | 899,910 | 2.19 × 10⁶ | 771 KB |
| InternLM | 1,047,558 | 2.48 × 10⁶ | 1.50 MiB |

At one width the parameters move 1.27×, the FLOPs 1.49× and the cache 73× (D20).
The geometry a family chooses is nearly free in compute and nearly everything in
decode memory. Across widths the cache grows 4× — geometry again, not the rule.

### 4.1 The two geometries Phase D added

The eight above are a geometry sample, not the geometry space: every one caches a
full-width key and value per KV head and attends over the whole canvas. Phase D
adds the two families whose geometry differs on exactly those axes — DeepSeek's
MLA, which caches one shared latent KV head and leaves 128 of its 192 qk lanes
unrotated, and Gemma 2's 4,096-token window, four times wider than this canvas —
as a **separate** host set, `PORTABILITY_HOSTS`. The eight stay the published
matrix: every figure in this document, the three pinned class spends and every
count quoted from them are stated on `SURGERY_HOSTS`, so folding two hosts in
would move all of them. The portability sweep is its own pass over the same
machinery, the same canonical task `f830c40c` and the same four widths: **40
cells, ten hosts × four widths, digest `446d2ae3`** — pinned in code
(`PORTABILITY_PIN`) and recomputed by the suite, not read back from a file. It is
run by `node src/bench/verify.mjs --hosts=portability`, which runs the matrix
twice with the host order reversed and prints the pin on both passes.

| Host | head | q/kv @384 | rotation | lanes | copy | @0 | @R | @best | ceiling |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DeepSeek V3 (MLA) | 192 | 2/1 | 64/192 | 128 | 41.4% | 41.4% | 100.0% | 100.0% | 100.0% |
| Gemma 2 | 256 | 2/1 | 256/256 | 0 | 46.6% | 48.3% | n/a | 100.0% | 100.0% |

The columns are §4's columns, at the same width and on the same task, so each
row can be read against the eight above it.

**Lane adaptation, as a rate.** 16 of the 40 host-width cells are exact at `R`;
24 are refused there and carry the circuit at the last legal lane; **40 of 40**
are exact at some lane, with **0** ceilings below 100%. That is the eight hosts'
verdict — the rule is sufficient, and the second branch covers what it excludes —
at two geometries whose cache shape and window scope it had never seen.

- **MLA** is the widest lane window here: 128 lanes outside a 64-lane rotation,
  four times the register, and its KV count is one at every width, whatever the
  query count — a single shared latent head, not one per group. The re-plant at
  lane 64 is 100.0% at all four widths; the copy stays at 41.4%, because a copy
  keeps the donor's output column and the answer register is written *by* a
  column.
- **Gemma 2** is closed exactly as Gemma 3 is: a 256-lane head rotated end to end
  leaves nothing, so `@R` is `n/a` and the last legal window, lane 225, carries
  the circuit at every width — 48.3% at lane 0 against 100.0% there. The copy is
  the one column that differs from the re-plant at some widths (46.6% against
  48.3% at 384, 200 and 512; the two agree at 128), and that difference is the
  copy's.
- **A window wider than the canvas is full attention, and it is billed as such.**
  The same head with Gemma 3's 128-token window answers identically on every
  accuracy column — a 32-token task never reaches 4,096 — and the only column
  that moves is the cache: 1,051,648 B against 265,216 B for the whole model, an
  organ ratio of exactly 4 and a whole-model ratio of **3.9653×**, because the
  shift block's 3,072 B is in both models. §4's 73× span is untouched: the
  ten-host sweep is a different pass, not a new column of that table.

**The bill, at 384** (accounting over the ceiling model, context 512):

| Host | params | FLOPs / token | cache @512 |
| --- | --- | --- | --- |
| DeepSeek V3 (MLA) | 899,906 | 2.19 × 10⁶ | 789,504 B |
| Gemma 2 | 1,047,554 | 2.61 × 10⁶ | 1,051,648 B |

At the published width, MLA's 192-lane head over one KV head costs 899,906
parameters and 2.19 × 10⁶ FLOPs per token against MOSAIC's 826,092 and 1.67 ×
10⁶, and 789,504 B of cache against 21 KB. That is the same sentence §4 ends on,
reached from a third kind of geometry: the geometry is cheap in arithmetic and
nearly everything in decode memory.

---

## 5. A checklist for the next organ

- [ ] The mechanism is stated as reads → writes → cost.
- [ ] Parameters, FLOPs/token and cache/token are in `accounting.mjs`, and the
      cache is scaled by what the organ *spans*, not by the context.
- [ ] It reads named registers, not the whole stream.
- [ ] Its scores and values are normalised at the interface.
- [ ] Its registers are outside the rotated subspace, or `rotaryDim = 0` — and
      the lane window is counted: `rotaryDim + width ≤ headDim`, in the host too.
- [ ] A neutral version exists with the same shapes.
- [ ] If it is fused with another organ, both read the same input, and the
      fused block holds exactly the parameters of the separate ones.
- [ ] A circuit exists that exercises it, and a rule oracle scores it.
- [ ] A task exists on which it **disagrees** with its neighbour, or the pair's
      combination rule is untested.
- [ ] The ablation removes function, not parameters.
- [ ] If it needs a GPU kernel, the algorithm has a CPU reference and a test.
- [ ] Every number in its documentation is in `results/`.
