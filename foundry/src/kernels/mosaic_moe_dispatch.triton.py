"""MOSAIC sparse dispatch: design artefact, not a compiled kernel.

STATUS: authored, not built, not run. No GPU work happens in this repository,
so nothing here has been compiled by Triton or executed on a device. The
algorithm it encodes -- top-k routing with an additive bias, a two-pass bucket
build, and one grouped contraction per expert -- is implemented in
``src/kernels/reference.mjs`` (``moeBuckets``) and checked against a naive
gather by ``test/kernels.test.mjs``.

Why a custom kernel at all
--------------------------
The dense form of this block is a batched matmul with a gather on its output,
and it wastes the whole point of a mixture: if each token reads one expert of
eight, seven eighths of the arithmetic in the dense form is multiplied by a zero
gate. The dispatch kernel exists to make the *active* FLOPs the *scheduled*
FLOPs, which is the only form in which a mixture is cheaper than the dense block
with the same parameter count.

The three passes
----------------
1. ``_route``: sigmoid over the router logits (DeepSeek-V3 uses a sigmoid, not a
   softmax, and corrects the load with an additive bias rather than a gradient),
   then a top-k and a renormalisation over the selection.
2. ``_bucket``: a counting sort of tokens by expert, so each expert's tokens are
   contiguous. Two passes, no atomics on the data path.
3. ``_expert_mm``: one grouped contraction per expert over its own bucket. The
   expert weights are stacked, and the kernel indexes the stack by program id.

What is deliberately absent: capacity dropping. The design drops nothing and
lets the bucket be ragged, because a dropped token in an untrained model is an
unmeasurable change in the output; the accounting reports the overflow a fixed
capacity *would* have caused instead (``docs/BENCHMARKS.md``).
"""

from __future__ import annotations

import torch
import triton
import triton.language as tl


@triton.jit
def _route(
    x_ptr,            # [T, D] fp16
    router_ptr,       # [E, D] fp16
    bias_ptr,         # [E] fp32
    idx_ptr,          # [T, K] int32  out: chosen experts
    gate_ptr,         # [T, K] fp32   out: renormalised gates
    T, D: tl.constexpr, E: tl.constexpr, K: tl.constexpr,
    BLOCK_D: tl.constexpr,
):
    row = tl.program_id(0)
    cols = tl.arange(0, BLOCK_D)
    x = tl.load(x_ptr + row * D + cols, mask=cols < D, other=0.0).to(tl.float32)

    best = tl.full((K,), -1, tl.int32)
    best_val = tl.full((K,), -float("inf"), tl.float32)
    for e in tl.static_range(0, E):
        w = tl.load(router_ptr + e * D + cols, mask=cols < D, other=0.0).to(tl.float32)
        # A sigmoid router, plus the additive load-correcting bias. The bias is
        # applied here, at selection time, and not to the gate value: that is
        # the difference between moving traffic and changing the answer.
        logit = tl.sum(x * w) + tl.load(bias_ptr + e)
        p = 1.0 / (1.0 + tl.exp(-logit))
        # Insert into the running top-k, descending.
        for s in tl.static_range(0, K):
            take = p > best_val[s]
            best_val = tl.where(take & (tl.arange(0, K) == s), p, best_val)
            best = tl.where(take & (tl.arange(0, K) == s), e, best)
    denom = tl.sum(tl.where(best >= 0, best_val, 0.0))
    tl.store(idx_ptr + row * K + tl.arange(0, K), best)
    tl.store(gate_ptr + row * K + tl.arange(0, K), best_val / tl.maximum(denom, 1e-9))


@triton.jit
def _bucket(
    idx_ptr,          # [T, K] int32
    counts_ptr,       # [E] int32  in: per-expert counts; out: offsets
    slot_ptr,         # [T, K] int32 out: position within the expert's bucket
    T, E: tl.constexpr, K: tl.constexpr,
    BLOCK: tl.constexpr,
):
    # One program per expert: walk every assignment and compact. O(T*K*E) work
    # but with no atomics, which on the sizes that matter is the cheaper trade.
    e = tl.program_id(0)
    cursor = 0
    for start in range(0, T, BLOCK):
        rows = start + tl.arange(0, BLOCK)
        mask = rows < T
        for s in tl.static_range(0, K):
            chosen = tl.load(idx_ptr + rows * K + s, mask=mask, other=-1)
            hit = (chosen == e) & mask
            # Prefix position of each hit inside this block.
            rank = tl.cumsum(hit.to(tl.int32), axis=0) - 1
            tl.store(slot_ptr + rows * K + s, cursor + rank, mask=hit)
            cursor += tl.sum(hit.to(tl.int32))
    tl.store(counts_ptr + e, cursor)


@triton.jit
def _expert_mm(
    x_ptr,            # [T, D] fp16
    w_ptr,            # [E, 3, D, F] fp16  gate, up, down in one stack
    offsets_ptr,      # [E+1] int32
    slot_ptr,         # [T, K] int32
    gate_ptr,         # [T, K] fp32
    idx_ptr,          # [T, K] int32
    out_ptr,          # [T, D] fp32
    counts_ptr,       # [E] int32
    T, D: tl.constexpr, F: tl.constexpr, K: tl.constexpr,
    BLOCK_M: tl.constexpr, BLOCK_D: tl.constexpr, BLOCK_F: tl.constexpr,
    e: tl.constexpr,
):
    start = tl.program_id(0) * BLOCK_M
    n = tl.load(counts_ptr + e)
    rows = start + tl.arange(0, BLOCK_M)
    keep = rows < n

    # Gather the tokens of this expert's bucket back into a dense tile. The
    # gather is the cost of the dispatch: it turns a ragged bucket into the
    # rectangular shape a tensor core wants.
    token = tl.full((BLOCK_M,), -1, tl.int32)
    weight = tl.zeros((BLOCK_M,), tl.float32)
    for s in tl.static_range(0, K):
        want = tl.load(slot_ptr + tl.arange(0, T)[None, :] * K + s, mask=keep[:, None], other=-1)
        # (Kept simple and explicit: the real kernel keeps an inverse index.)
        token = tl.where(keep & (want == rows[:, None]) > 0, tl.arange(0, T)[None, :], token[:, None])[:, 0]

    cols = tl.arange(0, BLOCK_D)
    x = tl.load(x_ptr + token[:, None] * D + cols[None, :], mask=keep[:, None], other=0.0)
    wg = tl.load(w_ptr + e * 3 * D * F + cols[:, None] * F + tl.arange(0, BLOCK_F)[None, :])
    wu = tl.load(w_ptr + e * 3 * D * F + D * F + cols[:, None] * F + tl.arange(0, BLOCK_F)[None, :])
    g = tl.sum(x[:, :, None] * wg[None, :, :], axis=1)
    u = tl.sum(x[:, :, None] * wu[None, :, :], axis=1)
    h = g * tl.sigmoid(g) * u
    wd = tl.load(w_ptr + e * 3 * D * F + 2 * D * F + tl.arange(0, BLOCK_F)[:, None] * D + cols[None, :])
    y = tl.sum(h[:, :, None] * wd[None, :, :], axis=1)

    # Scatter back with the token's gate. An atomic add, because two experts can
    # hold the same token when K > 1.
    tl.atomic_add(out_ptr + token[:, None] * D + cols[None, :], y * weight[:, None], mask=keep[:, None])


def mosaic_moe_forward(x: torch.Tensor, router: torch.Tensor, bias: torch.Tensor,
                       experts: torch.Tensor, top_k: int = 2) -> torch.Tensor:
    """The host-side composition, for the record.

    Three launches and no synchronisation between the first two beyond the
    counts, which is what makes the block attractive on a real device: the
    routing of the next layer can overlap the contraction of this one.
    """
    T, D = x.shape
    E = router.shape[0]
    idx = torch.empty((T, top_k), dtype=torch.int32, device=x.device)
    gate = torch.empty((T, top_k), dtype=torch.float32, device=x.device)
    _route[(T,)](x, router, bias, idx, gate, T, D, E, top_k, D)

    counts = torch.zeros((E,), dtype=torch.int32, device=x.device)
    slot = torch.empty((T, top_k), dtype=torch.int32, device=x.device)
    _bucket[(E,)](idx, counts, slot, T, E, top_k, 128)

    out = torch.zeros((T, D), dtype=torch.float32, device=x.device)
    for e in range(E):
        n = int(counts[e].item())
        if n == 0:
            continue
        grid = (triton.cdiv(n, 64),)
        _expert_mm[grid](x, experts, None, slot, gate, idx, out, counts,
                         T, D, experts.shape[-1], top_k, 64, D, experts.shape[-1], e)
    return out
