/**
 * Deterministic randomness.
 *
 * Every weight in the foundry is either *constructed* (an analytic circuit) or
 * *drawn* from a seeded stream. There is no numpy, no torch, no cuBLAS: the
 * whole model is Float64Array arithmetic, and a run is reproducible bit for bit
 * from (seed, config). That property is what makes a discovery in this
 * directory checkable by someone else on a different machine.
 */

/** mulberry32: 32 bits of state, one multiply-xor-shift round per draw. */
export function mulberry32(seed) {
  let a = seed >>> 0
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** An independent stream, so one organ's draw cannot shift another's. */
export function streamFor(seed, salt) {
  return mulberry32((Math.imul(seed | 0, 2654435761) ^ Math.imul(salt | 0, 40503)) >>> 0)
}

/** Standard normal, Box-Muller. */
export function randn(rng) {
  let u = 0
  let v = 0
  while (u === 0) u = rng()
  while (v === 0) v = rng()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export function shuffled(items, rng) {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}
