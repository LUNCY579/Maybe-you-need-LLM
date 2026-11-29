"""
mosaic_pair_fused — the retrieval pair's arbitration as one kernel.

MOSAIC's stage 2 runs two organs on the *same* normalised input and compares
their votes per position. Written as two kernels and one elementwise pass, that
is three round trips over a T x d buffer, and the buffer is the whole cost at
decode: at d = 4096 and a 2k window it is 32 MiB of traffic per layer to decide
something that needs two maxima and one sigmoid.

This kernel fuses the epilogue. Per (query block, query head) it:

  1. computes the window vote from the tile, with the sink in the denominator
     seeded before the first block (the gpt-oss borrowing — seeded after the
     loop, a head with no evidence gets a uniform distribution instead of none);
  2. reads the linear organ's vote for the same positions out of the state tile;
  3. computes both shares over the answer register, one sigmoid, and writes the
     mixed row normalised to top-1 mass 1.

What it does not do, and this matters: the delta-rule state update is *not* in
this kernel. A chunked form of it (the WY representation, as in Gated DeltaNet /
Kimi Linear) is a separate scan whose output this reads. So the file is a
complete epilogue and an incomplete layer, and it must not be described as more.

Verified in JavaScript: `kernels/reference.mjs:pairFusedEpilogue` implements the
same equation as a standalone function, and `test/transplant.test.mjs` asserts it
reproduces `organs/hybrid.mjs`'s output on the planted pair to 1e-12. That is a
check of the algorithm. It is not a check of this file.

Not verified, because no GPU may run here:
  - the launch geometry, the shared-memory budget, and the tensor-core shapes;
  - the tile->register mapping for the answer block when HEAD_DIM < 32;
  - fp16 accumulation order, and whether `tl.sigmoid` is bit-identical to the
    reference's `1 / (1 + exp(-x))` (it is not guaranteed to be);
  - anything about occupancy or bandwidth. There is no benchmark.

Author: this foundry. Licence: MIT. Status: authored, never compiled.
"""

import triton
import triton.language as tl


@triton.jit
def _pair_fused(
    q_ptr,            # [T, H, D]
    k_ptr,            # [T, Hkv, D]  (window keys, already QK-normalised)
    v_ptr,            # [T, Hkv, D]  (window values, already v-normalised)
    lin_ptr,          # [T, H, D]    the linear organ's vote for the same positions
    out_ptr,          # [T, H, D]
    alpha_ptr,        # [T, H]       the arbitration weight, for the trace
    stride_qt, stride_qh,
    stride_kt, stride_kh,
    stride_ot, stride_oh,
    T, H, HKV,
    beta,             # the constructed temperature (12), not a fitted parameter
    ANSWER_START: tl.constexpr,
    ANSWER_LEN: tl.constexpr,
    HEAD_DIM: tl.constexpr,
    WINDOW: tl.constexpr,
    TILE_Q: tl.constexpr,
    TILE_K: tl.constexpr,
    SINK: tl.constexpr,
    USE_SINK: tl.constexpr,
):
    pid_q = tl.program_id(0)
    h = tl.program_id(1)

    offs_q = pid_q * TILE_Q + tl.arange(0, TILE_Q)          # query positions
    offs_d = tl.arange(0, HEAD_DIM)
    q = tl.load(q_ptr + offs_q[:, None] * stride_qt + h * stride_qh + offs_d[None, :],
                mask=offs_q[:, None] < T, other=0.0)

    m = tl.full([TILE_Q], SINK if USE_SINK else -float("inf"), tl.float32)
    l = tl.full([TILE_Q], 1.0 if USE_SINK else 0.0, tl.float32)
    acc = tl.zeros([TILE_Q, HEAD_DIM], tl.float32)

    kvh = h // (H // HKV)
    # The window is the whole point of the loop bound: it starts at the block
    # that contains max(0, p - WINDOW + 1), not at block zero.
    lo = tl.maximum(0, pid_q * TILE_Q - WINDOW + 1)
    hi = (pid_q + 1) * TILE_Q
    for start in range(lo, hi, TILE_K):
        offs_k = start + tl.arange(0, TILE_K)
        k = tl.load(k_ptr + offs_k[:, None] * stride_kt + kvh * stride_kh + offs_d[None, :],
                    mask=offs_k[:, None] < T, other=0.0)
        v = tl.load(v_ptr + offs_k[:, None] * stride_kt + kvh * stride_kh + offs_d[None, :],
                    mask=offs_k[:, None] < T, other=0.0)
        s = tl.dot(q, tl.trans(k))                     # [TILE_Q, TILE_K], cosine * gain
        # Causal and windowed in one mask: a query may read itself and back to
        # p - WINDOW + 1, and nothing after itself.
        causal = (offs_k[None, :] <= offs_q[:, None]) & (offs_k[None, :] > offs_q[:, None] - WINDOW)
        s = tl.where(causal, s, -float("inf"))
        new_m = tl.maximum(m, tl.max(s, axis=1))
        correction = tl.exp(m - new_m)
        acc = acc * correction[:, None]
        l = l * correction
        p = tl.exp(s - new_m[:, None])
        l += tl.sum(p, axis=1)
        acc += tl.dot(p.to(v.dtype), v)
        m = new_m
    win = acc / l[:, None]                             # the window's vote

    lin = tl.load(lin_ptr + offs_q[:, None] * stride_ot + h * stride_oh + offs_d[None, :],
                  mask=offs_q[:, None] < T, other=0.0)

    # The arbitration, over the answer block only. A share is `max / sum(positive)`
    # in [0, 1]; it does not see either organ's gain, which is why the policy does
    # not have a gain ratio to get wrong.
    a_win = tl.max(win[:, ANSWER_START:ANSWER_START + ANSWER_LEN], axis=1)
    s_win = tl.sum(tl.maximum(win[:, ANSWER_START:ANSWER_START + ANSWER_LEN], 0.0), axis=1)
    a_lin = tl.max(lin[:, ANSWER_START:ANSWER_START + ANSWER_LEN], axis=1)
    s_lin = tl.sum(tl.maximum(lin[:, ANSWER_START:ANSWER_START + ANSWER_LEN], 0.0), axis=1)
    share_win = tl.where(s_win > 0, a_win / s_win, 0.0)
    share_lin = tl.where(s_lin > 0, a_lin / s_lin, 0.0)
    alpha = tl.sigmoid(beta * (share_win - share_lin))

    out = alpha[:, None] * win + (1.0 - alpha)[:, None] * lin
    # Inside the answer register each vote is normalised to top-1 mass 1 before
    # the mix, so a silent organ contributes nothing and a loud one contributes
    # no more than a quiet one.
    scale_win = tl.where(a_win > 0, alpha / a_win, 0.0)
    scale_lin = tl.where(a_lin > 0, (1.0 - alpha) / a_lin, 0.0)
    mixed = win[:, ANSWER_START:ANSWER_START + ANSWER_LEN] * scale_win[:, None] \
        + lin[:, ANSWER_START:ANSWER_START + ANSWER_LEN] * scale_lin[:, None]
    out = tl.where(
        (offs_d[None, :] >= ANSWER_START) & (offs_d[None, :] < ANSWER_START + ANSWER_LEN),
        # broadcast the mixed block back into the row
        tl.sum(mixed[:, :, None] * (offs_d[None, None, :] == (ANSWER_START + tl.arange(0, ANSWER_LEN))[None, :, None]), axis=1),
        out,
    )

    tl.store(out_ptr + offs_q[:, None] * stride_ot + h * stride_oh + offs_d[None, :],
             out, mask=offs_q[:, None] < T)
    tl.store(alpha_ptr + offs_q * H + h, alpha, mask=offs_q < T)
