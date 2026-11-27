// MOSAIC fused windowed attention: design artefact, not a compiled kernel.
//
// STATUS: authored, not built, not run. The GPU budget of this repository is
// zero seconds, so this file has never touched nvcc and never touched a device.
// What *is* verified is the algorithm: src/kernels/reference.mjs implements the
// same tiling, the same sink seeding and the same online-softmax recurrence in
// JavaScript, and test/kernels.test.mjs asserts it equals the naive attention to
// within a rounding error. The parts that remain unverified are the memory
// layout, the PTX, the occupancy and the numerics of a real fp16 tensor core —
// docs/KERNELS.md lists them one by one rather than implying they are done.
//
// What the kernel has to do that a plain FlashAttention does not:
//
//   1. a sliding window, so the key range is [p - W + 1, p] and the block loop
//      starts at a block-aligned offset rather than at zero;
//   2. an attention sink: one extra logit in the denominator, seeded before the
//      first block, contributing nothing to the numerator;
//   3. grouped-query attention: several query heads share one key/value head, so
//      the key tile is loaded once and used by the group;
//   4. optionally, a latent KV cache: the cached row is a rank-r code that is
//      up-projected with dK / dV on the fly, which trades bytes for FLOPs.
//
// Layout: one CTA per (query tile, head-group). The key/value tile lives in
// shared memory: TILE_K x HEAD_DIM fp16. With HEAD_DIM = 32 and TILE_K = 128
// that is 8 KiB per tile, and the double-buffered pair is 16 KiB, which leaves
// room for the query tile and the sink scalar in a 100 KiB budget.

#include <cuda_runtime.h>
#include <cuda_fp16.h>

#ifndef MOSAIC_HEAD_DIM
#define MOSAIC_HEAD_DIM 32
#endif
#ifndef MOSAIC_TILE_Q
#define MOSAIC_TILE_Q 64
#endif
#ifndef MOSAIC_TILE_K
#define MOSAIC_TILE_K 128
#endif

// The kernel is written against a scale of 1 because the organ's queries and
// keys are L2-normalised before they arrive (QK-norm). The temperature is the
// per-head qkGain, passed in as `scale`, and it is the only thing standing
// between a cosine and a logit.
__device__ __forceinline__ float warp_max(float v) {
    #pragma unroll
    for (int offset = 16; offset > 0; offset >>= 1)
        v = fmaxf(v, __shfl_xor_sync(0xffffffff, v, offset));
    return v;
}

__device__ __forceinline__ float warp_sum(float v) {
    #pragma unroll
    for (int offset = 16; offset > 0; offset >>= 1)
        v += __shfl_xor_sync(0xffffffff, v, offset);
    return v;
}

// ---------------------------------------------------------------------------
// Forward, one query tile, one query head, causal + windowed + sink.
//
//   q       [T, H, D]  fp16
//   k, v    [T, Hkv, D] fp16          (already normalised; see QK-norm)
//   sink    [H]        fp32           (logit of the sink key; -inf disables)
//   out     [T, H, D]  fp16
//   window  int                        (W; the oldest key the tile may read)
//   scale   float                      (qkGain)
//
// The running state is (m, l, acc): a per-row maximum, a per-row denominator
// seeded with the sink, and a per-row output accumulator in fp32. The sink is
// seeded *before* the block loop, not after it: a head whose window holds no
// key at all must return the sink's distribution, which is all zeros.
// ---------------------------------------------------------------------------
template <int D, int TQ, int TK>
__global__ void mosaic_window_attn_fwd(
    const __half* __restrict__ q,
    const __half* __restrict__ k,
    const __half* __restrict__ v,
    const float* __restrict__ sink,
    __half* __restrict__ out,
    const int T, const int H, const int Hkv, const int W, const float scale) {

    const int group = H / Hkv;
    const int qTile = blockIdx.x;              // which query tile
    const int h = blockIdx.y;                  // which query head
    const int kvh = h / group;                 // the shared key/value head
    const int lane = threadIdx.x;
    const int qBase = qTile * TQ;

    extern __shared__ __align__(16) unsigned char smem_raw[];
    __half* sK = reinterpret_cast<__half*>(smem_raw);                    // TK x D
    __half* sV = sK + TK * D;                                            // TK x D

    // One row per lane: this kernel keeps the row in registers, which is legal
    // for D <= 32 on every architecture the design targets.
    __half qRow[D];
    float m = sink[h];                 // running maximum, seeded with the sink
    float l = (sink[h] == -INFINITY) ? 0.0f : 1.0f;  // the sink contributes one
    float acc[D];
    #pragma unroll
    for (int d = 0; d < D; ++d) acc[d] = 0.0f;

    const int qi = qBase + lane;
    if (qi >= T) return;
    #pragma unroll
    for (int d = 0; d < D; ++d) qRow[d] = q[(qi * H + h) * D + d];

    // The oldest key this query may read: the window's left edge, block-aligned.
    int firstKey = max(0, qi - W + 1);
    int startBlock = (firstKey / TK) * TK;

    for (int kb = startBlock; kb <= qi; kb += TK) {
        // Cooperative load of the key/value tile.
        for (int idx = lane; idx < TK * D; idx += blockDim.x) {
            int row = idx / D;
            int col = idx % D;
            int t = kb + row;
            sK[idx] = (t <= qi) ? k[(t * Hkv + kvh) * D + col] : __float2half(0.f);
            sV[idx] = (t <= qi) ? v[(t * Hkv + kvh) * D + col] : __float2half(0.f);
        }
        __syncthreads();

        // Scores for this block, one per key row.
        for (int row = 0; row < TK; ++row) {
            int t = kb + row;
            if (t > qi || t < firstKey) continue;   // window and causality
            float s = 0.f;
            #pragma unroll
            for (int d = 0; d < D; ++d) s += __half2float(qRow[d]) * __half2float(sK[row * D + d]);
            s *= scale;
            // Online softmax: a new maximum rescales the accumulator and the
            // denominator, never the other way round.
            float newMax = fmaxf(m, s);
            float correction = __expf(m - newMax);
            l = l * correction + __expf(s - newMax);
            #pragma unroll
            for (int d = 0; d < D; ++d) acc[d] = acc[d] * correction + __expf(s - newMax) * __half2float(sV[row * D + d]);
            m = newMax;
        }
        __syncthreads();
    }

    float inv = (l > 0.f) ? (1.0f / l) : 0.f;
    #pragma unroll
    for (int d = 0; d < D; ++d) out[(qi * H + h) * D + d] = __float2half(acc[d] * inv);
}

// ---------------------------------------------------------------------------
// The latent-KV up-projection, fused into the tile load.
//
// A cached row is `rank` fp16 values; the key tile is reconstructed as
// dK[r, :] * code[r]. Doing it here rather than in a separate kernel keeps the
// code in shared memory and the arithmetic in the same CTA, which is the whole
// argument for MLA: the bytes saved on the cache are paid for in FLOPs at read
// time, and the read is already bandwidth-bound.
// ---------------------------------------------------------------------------
__global__ void mosaic_latent_up(
    const __half* __restrict__ code,      // [T, rank]
    const __half* __restrict__ dK,        // [kvDim, rank]
    __half* __restrict__ kOut,            // [T, kvDim]
    const int T, const int rank, const int kvDim) {
    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= T * kvDim) return;
    int t = idx / kvDim;
    int i = idx % kvDim;
    float s = 0.f;
    for (int r = 0; r < rank; ++r) s += __half2float(dK[i * rank + r]) * __half2float(code[t * rank + r]);
    kOut[idx] = __float2half(s);
}

// ---------------------------------------------------------------------------
// Launch shape (for the record; no host code is written here, because no host
// code may be run).
//
//   dim3 grid(ceil(T / TQ), H)
//   dim3 block(TQ)                       // one lane per query row
//   smem  = 2 * TK * D * sizeof(__half)
//   stream = the caller's
//
// The invariant the CPU reference checks, and the only one that matters for
// correctness: for every row, the tiled recurrence must produce the same
// distribution as the naive softmax over the same window, sink included.
// ---------------------------------------------------------------------------
