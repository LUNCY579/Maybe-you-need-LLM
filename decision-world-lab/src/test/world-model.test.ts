import { describe, expect, it } from 'vitest'
import { runWorldModel } from '../labs/world-model'

describe('world-model planning lab', () => {
  it('planning success scales with the interaction budget', () => {
    const run = (budget: number) =>
      runWorldModel({ dataBudget: budget, planDepth: 3, imaginedRollout: 5, stochastic: true, seed: 11 })
    const low = run(400)
    const high = run(4000)
    expect(low.success).toBeGreaterThan(0.3) // the loop works at all
    expect(high.success).toBeGreaterThan(low.success) // model quality bounds planning quality
    expect(high.success).toBeGreaterThan(0.6)
    // prediction error is finite and 5-step ≥ 1-step (error compounds)
    expect(high.err1).toBeLessThan(0.75)
    expect(high.err5).toBeGreaterThanOrEqual(high.err1 - 0.05)
  })

  it('is deterministic under a fixed seed', () => {
    const a = runWorldModel({ dataBudget: 1500, planDepth: 3, imaginedRollout: 5, stochastic: true, seed: 7 })
    const b = runWorldModel({ dataBudget: 1500, planDepth: 3, imaginedRollout: 5, stochastic: true, seed: 7 })
    expect(a.success).toBe(b.success)
    expect(a.err1).toBe(b.err1)
  })
})
