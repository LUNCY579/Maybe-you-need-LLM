# The kernels

Three kernels, written for this architecture and **not compiled**. The GPU budget
of this repository is zero seconds, so `nvcc` has never seen `mosaic_window_attn.cu`
and Triton has never seen `mosaic_moe_dispatch.triton.py` or
`mosaic_pair_fused.triton.py`. What *is* verified is their algorithms, in
JavaScript, against the naive form or against the organ they replace.

This file exists to keep that distinction impossible to blur.

---

## 1. Why these three kernels, and not others

A MOSAIC decode step is memory-bound at long context and compute-bound at short
context, and its two hot spots are not the usual ones:

| Work | Share of decode time | Why it needs a kernel of its own |
| --- | --- | --- |
| Windowed GQA + sink + optional latent KV | dominant at short context | four variants of attention folded into one tile loop; a naive implementation materialises an N×N matrix that the window never needs |
| Sparse dispatch + grouped expert contraction | dominant at long context | the dense form computes every expert for every token and multiplies seven eighths of it by zero |
| The retrieval pair's arbitration | one extra pass over `T × d` per layer, which is the whole decode cost at d = 4096 | two organs, two buffers, one elementwise mix: three round trips to decide something that needs two maxima and one sigmoid |

The linear organ's *recurrence* needs no kernel of its own: it is O(1) per token
and a fused elementwise update is already bandwidth-optimal. What needs one is
the **pair** — the window organ's vote and the linear organ's vote are compared
per position, and computing them into two buffers to add them up later is the
traffic this kernel removes. The conv organ is three taps. Saying so is part of
the design: an organ that needs no kernel is a feature, and an organ whose cost is
its *interface* is a different kind of entry.

---

## 2. `mosaic_window_attn.cu`

**Structure.** One CTA per (query tile, query head). The key/value tile is staged
in shared memory; the running state is `(m, l, acc)` per query row, in fp32.

**The four things it does that FlashAttention does not:**

1. **Window.** The block loop starts at a block-aligned `max(0, p − W + 1)` rather
   than at zero, and rows before that edge are masked. This is where the cost
   saving lives: the loop runs `⌈W/TILE_K⌉` times, not `⌈p/TILE_K⌉`.
2. **Sink.** One extra logit in the denominator, seeded *before* the first block:
   `m ← sink`, `l ← 1`. A head whose window holds no key must return the sink's
   distribution (all zeros), and it can only do that if the sink is in the running
   maximum from the start. Seeding it after the loop is the obvious bug and it is
   the one the reference test was written to catch.
3. **GQA.** `kvh = h / (H/Hkv)`; the tile is loaded once and used by the whole
   group, which is the entire reason GQA exists as a memory optimisation.
4. **Latent KV.** The cached row is a rank-`r` code; `dK`/`dV` up-project it in
   the tile load. Bytes saved on the cache, FLOPs paid at read time, which is the
   right trade only because the read is already bandwidth-bound.

**Launch geometry** (for the record; no host code is written, because none may
run): `grid(⌈T/TILE_Q⌉, H)`, `block(TILE_Q)`, `smem = 2 · TILE_K · HEAD_DIM ·
sizeof(half)` = 16 KiB at `TILE_K = 128`, `HEAD_DIM = 32`.

**Verified in JavaScript (`src/kernels/reference.mjs`):** the tiled recurrence,
the sink seeding, the window mask, and the block-size independence. Checked
against the naive softmax for 4 windows × 4 positions × 4 sinks × 3 block sizes
to `< 1e−12`.

**Not verified:**

- the memory layout and the `extern __shared__` aliasing;
- the `__shfl_xor_sync` reductions (declared, unused in the row-per-lane design —
  a real implementation would need them for `HEAD_DIM > 32`);
- fp16 accumulation order and the `__expf` accuracy;
- occupancy, bank conflicts, wave quantisation;
- the claim that one lane per query row is viable at `HEAD_DIM = 32` for the
  architectures this design targets. It is plausible; it is not measured.

---

## 3. `mosaic_pair_fused.triton.py`

**Structure.** One program per (query tile, query head). It computes the window
vote from the tile with the sink seeded *before* the first block, loads the
linear organ's vote for the same positions, computes both shares over the answer
register, and writes one mixed row normalised to top-1 mass 1. The arbitration
temperature is the same constructed 12 as the organ's.

**What it removes.** Two `T × d` buffers and the elementwise pass over them. At
d = 4096 and a 2k window that is 32 MiB of traffic per layer to compute two
maxima, two sums and one sigmoid — the half of the decode that the ladder calls
memory-bound.

**What it does not contain.** The delta-rule state update. A chunked form of it
(the WY representation, as in Gated DeltaNet / Kimi Linear) is a separate scan
whose output this kernel reads; the file says so in its first paragraph. It is a
complete epilogue and an incomplete layer.

**Verified in JavaScript (`pairFusedEpilogue`):** the epilogue formula, written
a second time from the equation, reproduces `organs/hybrid.mjs`'s output on the
planted pair to `< 1e−12` and its arbitration weights to the same, and is
invariant to a constant scaling of either vote — the property the kernel exists
to preserve (`test/transplant.test.mjs`).

**Not verified:**

- the answer-block write-back is written as a 3-D broadcast over a 2-D tile, which
  a real Triton program cannot express; a real implementation keeps the answer
  block in registers as its own `[TILE_Q, ANSWER_LEN]` tile;
- `tl.sigmoid` against the reference's `1 / (1 + exp(−x))` — not guaranteed
  bit-identical;
- the tile-to-register mapping when `headDim < 32`;
- launch geometry, shared-memory budget, fp16 accumulation order, occupancy.

---

## 4. `mosaic_moe_dispatch.triton.py`

**Structure.** Three passes: `_route` (sigmoid router, additive load bias, top-k,
renormalise over the selection), `_bucket` (counting sort of tokens by expert, so
each expert's tokens are contiguous), `_expert_mm` (one grouped contraction per
expert over its own bucket).

**Why the bias is applied at selection and not to the gate:** moving traffic and
changing the answer are different interventions. DeepSeek-V3's bias correction is
the first kind.

**No capacity dropping.** The bucket is ragged. A dropped token in an untrained
model is an unmeasurable change in the output, and the accounting of what a fixed
capacity *would* have dropped is more honest than a silent drop. That accounting
lives in the suite rather than in the kernel: at a capacity factor of 1.00 the
`nano` dispatch would drop 11.2% of its tokens and the smallest lossless factor is
2.00 (`docs/BENCHMARKS.md`, task 5).

**Verified in JavaScript (`moeBuckets`):** the bucket build is a partition
(every token appears exactly once, in its own expert's bucket), the offsets are
monotone, and the gathered form equals the scattered form to `< 1e−12`.

**Not verified — and this one is a sketch, not a kernel:**

- `_expert_mm`'s token gather is written as a loop that rebuilds the inverse
  index every block. It is *illustrative*, it would be quadratic in `T`, and a
  real implementation keeps a `slot → token` inverse index built in the bucketing
  pass. As written it should not be run.
- `_bucket`'s per-`s` `tl.cumsum` is correct only for `top_k = 1`; for larger `k`
  the rank must be computed over the flattened assignment, not per slot.
- The atomic scatter assumes fp32 accumulation, which changes the determinism of
  the result — acceptable for inference, not for the equivalence test above.

Those three defects are named here rather than fixed in place, because a fix
that cannot be compiled or run is a guess dressed as code. The reference
implementation is the part that is true.

---

## 5. The roofline, and what the kernels are for

From the ladder (`docs/BENCHMARKS.md`), at each rung's stated context:

| Model | FLOPs/token | cache | intensity (FLOP/byte) |
| --- | --- | --- | --- |
| MOSAIC-0.5B | 5.19 × 10⁸ | 25.5 MiB | 19.4 |
| MOSAIC-9B | 9.53 × 10⁹ | 680 MiB | 13.4 |
| MOSAIC-27B | 2.42 × 10¹⁰ | 1.44 GiB | 15.7 |

Against quoted balance points — a laptop CPU at ~2.5 FLOP/byte, an H100 SXM at
~20 — the design's decode sits **above** a CPU's balance point (compute-bound
there) and **below** an accelerator's (memory-bound there). That is not a defect;
it is the trade a hybrid makes, and it says which kernel matters where: on an
accelerator the attention tile is a bandwidth problem (which is why the latent
cache and the window matter more than the FLOP count), and on a CPU nothing here
is fast enough for the balance point to be the binding constraint.

The measured CPU numbers, for calibration: 5,958 tokens/s at d = 96,
2,400 at d = 160, 640 at d = 320, single-threaded, Float64, no SIMD (the width
sweep in `results/`; these are one run's wall clock and move with the machine). A production
kernel would be three orders of magnitude faster; the point of these figures is
that the *suite* is cheap, not that the model is fast.
