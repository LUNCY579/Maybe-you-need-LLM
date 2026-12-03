# The families

Twenty-six open-weight families, and what each one gives an architecture designer: a mechanism, stated as reads → writes → cost. 26 families are graded: **9 adopt**, **2 adapt**, **10 watch**, **5 reject**. Nothing here is copied from a checkpoint, and no config file or tokeniser is used: the sizes are the developers' consumer-accessible sizes as given in the design brief, and the mechanisms are at the level of published architecture descriptions. Where a claim would need a weight to state, it is not made.

This page is generated from `src/families.mjs` by `node src/families.mjs --write`, and `test/families.test.mjs` fails if it drifts. The surgery those mechanisms were tested in is `docs/SURGERY.md`; the numbers are in `results/`.

## The ledger

| Family | Developer | Consumer sizes | What it gives a designer | Verdict |
| --- | --- | --- | --- | --- |
| **Qwen** | Alibaba | 0.5B, 0.6B, 0.8B, 1.7B, 2B, 4B, 8B, 9B, 14B, 27B, 32B | the GQA ratio and QK-norm; Qwen3-Next's gated delta rule is the linear organ's family | adopt |
| **Llama** | Meta | 1B, 3B, 7B, 8B, 13B, 70B | pre-norm, SwiGLU, and GQA at the small sizes | adopt |
| **Gemma** | Google DeepMind | 270M, 1B, 2B, 4B, 9B, 12B, 27B, 31B | the softcap and the window; its 256-wide head is one of the six surgery hosts | adapt |
| **Phi** | Microsoft | 1.3B, 2.7B, 3.8B, 14B | the content channel — the only published positional scheme in this list that can host the register | adopt |
| **Mistral** | Mistral AI | 7B, 12B, 24B | the window as a stated bound (the retrieval sweep measures the cliff at its edge) | adopt |
| **Ministral** | Mistral AI | 3B, 8B, 14B | nothing new: the window is already in from Mistral and Gemma | watch |
| **Mixtral** | Mistral AI | 8×7B MoE | top-2 dispatch, and the capacity accounting that says what a bucket drops | adopt |
| **DeepSeek** | DeepSeek AI | 1.5B–32B distillations, 7B, 16B MoE | all three: the latent cache, the shared expert, the sigmoid router with a bias | adopt |
| **gpt-oss** | OpenAI | 20B | the sink, as a term in the softmax's denominator and in the tiled kernel's seed | adapt |
| **Granite** | IBM | 350M, 1B, 2B, 3B, 8B, 30B | the shared expert, which arrived with DeepSeek-MoE and is the same mechanism | watch |
| **Nemotron** | NVIDIA | 1B, 4B, 8B, 9B, 30B | nothing | reject |
| **SmolLM** | Hugging Face | 135M, 360M, 1.7B, 3B | the existence proof that a shift/pair/mixture stack is not too small to be a model at 135M | watch |
| **LFM** | Liquid AI | 350M, 700M, 1.2B, 1.7B, 2.6B, 8B, 24B | the conv organ, which is the shift the induction circuit needs | adopt |
| **MiniCPM** | OpenBMB | 1B, 2B, 4B, 8B | the arithmetic: it is what prices the ladder's training row | watch |
| **GLM / ChatGLM** | Z.ai / Zhipu AI | 1.5B, 6B, 9B, 32B | nothing yet: Phi's half-head is the same mechanism with a published fraction, and one host is enough to measure it | watch |
| **OLMo** | Allen Institute for AI | 1B, 7B, 13B, 32B | the method, not an organ: the foundry publishes its seeds, its shapes and its refusals for the same reason | adopt |
| **Falcon** | TII | 1B, 3B, 7B, 10B, 11B, 40B | nothing new: GQA arrived from Llama, Mistral and Qwen in the same form | watch |
| **Yi** | 01.AI | 6B, 9B, 34B | nothing: the window in this design is a stated number, not a trained capacity | reject |
| **InternLM** | Shanghai AI Lab | 1.8B, 7B, 8B, 20B | its partial-rotary scheme, as the other half of the bracket: one lane short of holding the register outside the rotation | watch |
| **Command / Aya** | Cohere | 7B, 8B, 32B, 35B | nothing: a language list is a property of the corpus | reject |
| **StableLM** | Stability AI | 1.6B, 2B, 3B, 7B, 12B | its partial-rotary scheme, as one half of the bracket pair the surgery uses to test the 31-lane threshold | watch |
| **OpenELM** | Apple | 270M, 450M, 1.1B, 3B | nothing yet — and this is the most interesting thing in the list that the foundry does not have. The motif uses one `dFf` for every mixture; a per-layer width schedule is an accounting change and a measured experiment, and it is queued rather than claimed | watch |
| **EuroLLM** | European research consortium | 1.7B, 9B, 22B | nothing: as Command/Aya | reject |
| **Apertus** | Swiss AI Initiative | 8B, 70B | nothing: the block implements SwiGLU, and a learnable activation needs the run this foundry may not have | watch |
| **RNJ** | Essential AI | 8B | nothing, and that is the ledger working: a family with no mechanism to state has nothing to transplant | reject |
| **TinyLlama** | TinyLlama project | 1.1B | the budget arithmetic: it is the number in the ladder's training row, and the reason the gap is stated as a factor rather than a hedge | adopt |

## The adopted mechanisms, priced

A verdict of `adopt` or `adapt` is a claim that the mechanism is in the stack. Each one is stated in the form the surgery requires — what it reads, what it writes, what it costs — because an organ that cannot be stated that way cannot be transplanted or billed.

**Qwen** · Alibaba · *adopt*

- Grouped-query attention, six query heads per KV head at the small sizes — reads the residual row; writes one answer register per query head; costs qDim = 6 × kvDim projections; the KV cache divides by the group.
- QK-norm (Qwen3): each query and key head L2-normalised before the dot product — reads per-head q and k; writes a cosine in [−1, 1]; costs 2 · headDim per head per token, plus two gain vectors.

**Llama** · Meta · *adopt*

- Pre-norm residual with RMSNorm — reads the residual row; writes the organ's input at unit RMS; costs one pass over d per block.
- SwiGLU feed-forward — reads two projections of the row; writes their elementwise product, down-projected; costs 3 · d · dFf.
- Full-head RoPE — reads the position; writes a rotation of every lane of q and k; costs d/2 sin-cos pairs per token; and it leaves no unrotated lane for a content register.

**Gemma** · Google DeepMind · *adapt*

- Logit softcap: a tanh squash of the attention score (cap 50 in Gemma 2/3) — reads the score; writes a bounded score, so no single key can win by saturation; costs one tanh per score.
- A sliding window with a local-to-global ratio, and 256-wide heads — reads the last W keys; writes a plurality vote over that span; costs per-token cost flat in context; recall bounded at W.

**Phi** · Microsoft · *adopt*

- Partial rotary: half of each head is rotated, half is left as a position-free content channel — reads the position; writes a rotation of the first half of q and k only; costs the same sin-cos pairs, over half the lanes.

**Mistral** · Mistral AI · *adopt*

- A stated sliding window with GQA — reads the last W keys; writes a vote over a span whose edge is a number, not a hope; costs O(W · d) per token, and recall that stops at W.

**Mixtral** · Mistral AI · *adopt*

- Top-2 sparse mixture over eight experts — reads the token; writes two weighted expert outputs; costs 8 × the parameters, 2 × the FLOPs per token.

**DeepSeek** · DeepSeek AI · *adopt*

- MLA: the cached key and value stored as a rank-r code, up-projected at read time — reads a rank-r latent row; writes the full head at read time; costs cache ÷ (2 · headDim / r); r · headDim more FLOPs per key.
- Fine-grained experts with one shared expert always on — reads the token; writes capacity per FLOP, and no token unserved; costs E · 3 · d · dFf stored, top-k active.
- A sigmoid router with a load-correcting bias — reads the token; writes per-expert probabilities; costs E · d, and a bias that moves traffic without changing the gate.

**gpt-oss** · OpenAI · *adapt*

- An attention sink: one extra logit in the denominator that contributes nothing to the numerator — reads the head's own confidence; writes a distribution that can be all zeros; costs one scalar in the running maximum and the running sum.

**LFM** · Liquid AI · *adopt*

- A double-gated short convolution before the attention blocks — reads the last two tokens; writes a local mix, and a one-step shift of the token identity; costs 3 · d parameters, three taps of context.

**OLMo** · Allen Institute for AI · *adopt*

- Fully open: data, code, checkpoints and the intermediate ones, with a dense and a MoE line — reads —; writes a result anyone can re-run; costs the cost of publishing what you ran.

**TinyLlama** · TinyLlama project · *adopt*

- A 1.1B Llama-shaped model given roughly three trillion tokens — reads —; writes a tokens-per-parameter budget three orders of magnitude past Chinchilla's 20; costs a training run, priced by the arithmetic.

## The ten hosts the surgery tests, at four residual widths

Every host is built at 128, 200, 384, 512 dimensions, because the residual width is the transplant's ABI: two models of different widths cannot share a register map at all. The head count is derived from the width (`heads = round(width / headDim)`), so the geometry below is quoted at 384. The register is 31 lanes, so a head can hold it outside a rotation of R lanes only when `headDim − R ≥ 31`; the sweep measures that at every width, and `docs/DISCOVERIES.md` D22 revises it to two branches.

The first 8 are the **published matrix**: every figure in these docs, the three pinned class spends and every count quoted from them are stated on `SURGERY_HOSTS`. The last 2 are Phase D's geometries, measured in a sweep of their own over the same machinery and the same canonical task, because folding them into the published matrix would move every one of those numbers.

| Host | Set | Head width | q/kv heads at 384 | Rotation | Lanes outside the rotation | Can host the register |
| --- | --- | --- | --- | --- | --- | --- |
| **MOSAIC** | published | 32 | 12/3 | none | 32 | yes |
| **Qwen3** | published | 128 | 3/1 | 128 of 128 | 0 | no |
| **Llama 3** | published | 64 | 6/2 | 64 of 64 | 0 | no |
| **Phi-4** | published | 96 | 4/4 | 48 of 96 | 48 | yes |
| **Gemma 3** | published | 256 | 2/1 | 256 of 256 | 0 | no |
| **gpt-oss** | published | 64 | 6/2 | 64 of 64 | 0 | no |
| **StableLM** | published | 64 | 6/3 | 32 of 64 | 32 | yes |
| **InternLM** | published | 64 | 6/6 | 34 of 64 | 30 | no |
| **DeepSeek V3 (MLA)** | Phase D | 192 | 2/1 | 64 of 192 | 128 | yes |
| **Gemma 2 (sliding window)** | Phase D | 256 | 2/1 | 256 of 256 | 0 | no |

### What Phase D measured in the two new geometries

The eight published hosts are a geometry sample, not a geometry space: every one caches a full-width key and value per KV head and attends over the whole canvas. MLA leaves 128 of a 192-lane head unrotated and caches one shared latent KV head; Gemma 2's 4,096-token window is four times wider than this canvas. Neither is in the published matrix, so the sweep is its own pass: **40 cells, 10 hosts × 4 widths, digest `446d2ae3`** on the canonical task `f830c40c`, pinned in code and recomputed by `test/portability.test.mjs` rather than read back from a file.

At 384, the width every column above is quoted at:

| Host | copy | @0 | @R | @best | ceiling | params | FLOPs / token | cache @512 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **DeepSeek V3 (MLA)** | 41.4% | 41.4% | 100.0% | 100.0% | 100.0% | 899,906 | 2.19 × 10⁶ | 789,504 |
| **Gemma 2 (sliding window)** | 46.6% | 48.3% | n/a | 100.0% | 100.0% | 1,047,554 | 2.61 × 10⁶ | 1,051,648 |

- **Lane adaptation is a rate, not a footnote:** 16 of the 40 host-width cells are exact at `R`, 24 are closed there and carry the circuit at the last legal lane, and **40 of 40** are exact at some lane, with **0** ceilings below 100%.
- **MLA is the widest lane window here**, 128 lanes outside a 64-lane rotation — four times the register — and its KV count is one at every width, whatever the query count: a single shared latent head, not one per group. Lane 64 is 100.0% at all four widths; its copy stays at 41.4%, because a copy keeps the donor's output column and the answer register is written *by* a column.
- **Gemma 2 is closed for the same reason Gemma 3 is, at a different lane.** A fully rotated 256-lane head has nothing left outside the rotation, so `@R` is `n/a` and the last legal window, lane 225, carries the circuit: 48.3% at lane 0 against 100.0% there. Its copy reads 46.6% at 384, 200 and 512 and 48.3% at 128, which is the copy's fault and nothing else's.
- **A window wider than the canvas is full attention, and it is billed as such.** The same head with Gemma 3's 128-token window answers every accuracy column identically — a 32-token task never reaches 4,096 — and the only column that moves is the cache: 1,051,648 B against 265,216 B for the whole model, an organ ratio of exactly 4 and a whole-model ratio of **3.9653×**, because the shift block's 3,072 B is in both. The cache span the published matrix quotes is untouched: the ten-host sweep is a different pass, not a new column of that table.

## What no family supplies

- **A weight.** Not one tensor is copied. The donor is a constructed circuit, and the hosts are ratios scaled to one width.
- **A tokeniser.** The vocabulary here is 31 symbols, chosen so a one-hot identity fits in a head. A real model needs 32k–256k tokens, and the ladder accounts for the embedding rather than pretending it is free.
- **A corpus.** Every task is generated from a rule the model never sees, so the accuracy is a property of the wiring and not of the data.
- **Knowledge.** Nothing here has read anything. The gap between this and a language model is a training run, and `docs/DISCOVERIES.md` closes with its arithmetic.

---

Counts on this page are computed from `src/families.mjs`: 26 families, 32 mechanisms, 8 published hosts and 2 Phase D geometries.
