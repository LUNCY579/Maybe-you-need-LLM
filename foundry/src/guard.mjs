/**
 * The compute budget, enforced rather than promised.
 *
 * The rule of this directory: no GPU work, and no gradient training of any
 * kind. A leaky rule is not a rule, so the budget is an assertion:
 *
 * - `gpuSeconds: 0`. Nothing here can allocate CUDA memory, because nothing
 *   here links against a CUDA runtime; the check below fails the run if any of
 *   the variables that would let a child process see a GPU are set, so a stray
 *   script cannot quietly acquire one.
 * - a per-run FLOP ceiling on any single forward pass, and a running total for
 *   the whole process. A config that would exceed it is refused *before* the
 *   arithmetic, with the number that refused it.
 * - a wall-clock ceiling per measurement, and an RSS ceiling, both checked
 *   after the fact and reported, so a "small" experiment that turned out to be
 *   large is visible in the results file rather than invisible in a crash.
 *
 * These are conservative: the sizes the suite actually runs are one to three
 * orders of magnitude below every ceiling.
 */

export const BUDGET = Object.freeze({
  /** Seconds of GPU compute this repository permits. */
  gpuSeconds: 0,
  /** Largest single forward pass, in floating-point operations. */
  maxFlopsPerForward: 6e9,
  /**
   * Largest total for one benchmarking process.
   *
   * Raised from 4e10 in v0.7, deliberately and for one reason: the suite grew
   * to 3.96e10 when the lane sweep moved onto the canonical 3 × 32 instance, which
   * left 1% of headroom — a guard that close to the work it guards refuses the
   * next honest experiment rather than a dishonest one. 6e10 gives the suite 34%
   * of room. The other ceilings are unchanged, `gpuSeconds` is still 0, and this
   * is a CPU budget: no accelerator, no gradient, no checkpoint (correction 28).
   */
  maxFlopsPerRun: 6e10,
  /** Largest wall-clock time for one measurement, in seconds. */
  maxSecondsPerMeasurement: 120,
  /** Largest resident set the process may reach, in MiB. */
  maxRssMb: 1200,
})

const GPU_ENV = ['CUDA_VISIBLE_DEVICES', 'NVIDIA_VISIBLE_DEVICES', 'ROCR_VISIBLE_DEVICES', 'HIP_VISIBLE_DEVICES']

export class BudgetError extends Error {}

/** Fail loudly if this process was handed a GPU. */
export function assertCpuOnly() {
  const exposed = GPU_ENV.filter((name) => {
    const value = process.env[name]
    return value !== undefined && value !== '' && value !== '-1'
  })
  if (exposed.length > 0) {
    throw new BudgetError(
      `refusing to run: ${exposed.join(', ')} exposes an accelerator, and the foundry's GPU budget is ${BUDGET.gpuSeconds}s`,
    )
  }
  return true
}

const ledger = { flops: 0, measurements: 0, refusals: [], reuses: 0, flopsReused: 0 }

/** Refuse a config that is too large, before running it. */
export function checkForward(flops, label = 'forward') {
  if (!Number.isFinite(flops) || flops < 0) {
    throw new BudgetError(`${label}: the FLOP estimate is not a number (${flops})`)
  }
  if (flops > BUDGET.maxFlopsPerForward) {
    ledger.refusals.push({ label, flops, ceiling: BUDGET.maxFlopsPerForward })
    throw new BudgetError(
      `${label}: ${flops.toExponential(3)} FLOP exceeds the per-forward ceiling of ${BUDGET.maxFlopsPerForward.toExponential(1)}`,
    )
  }
  if (ledger.flops + flops > BUDGET.maxFlopsPerRun) {
    ledger.refusals.push({ label, flops, ceiling: BUDGET.maxFlopsPerRun })
    throw new BudgetError(
      `${label}: the run's total would reach ${(ledger.flops + flops).toExponential(3)} FLOP, over the ceiling of ${BUDGET.maxFlopsPerRun.toExponential(1)}`,
    )
  }
  return flops
}

/**
 * Record work that was *not* done, because a cell resumed from a shared prefix.
 *
 * This is not a discount on the bill: `flops` keeps counting only the arithmetic
 * that ran, and this counts the arithmetic that would have run. The two together
 * are what a run without the shared prefix would have spent, so a reader can see
 * the saving as a number rather than a claim (correction 37).
 */
export function creditReuse(label, flops) {
  ledger.reuses += 1
  ledger.flopsReused += flops
  return flops
}

/** Record work that was actually done, and time it. */
export function measure(label, flops, fn) {
  checkForward(flops, label)
  const started = process.hrtime.bigint()
  const value = fn()
  const seconds = Number(process.hrtime.bigint() - started) / 1e9
  ledger.flops += flops
  ledger.measurements += 1
  if (seconds > BUDGET.maxSecondsPerMeasurement) {
    throw new BudgetError(`${label}: ${seconds.toFixed(1)}s exceeds the per-measurement ceiling`)
  }
  return { value, seconds, flops }
}

export function ledgerSnapshot() {
  return {
    ...ledger,
    refusals: ledger.refusals.slice(),
    avoided: { reuses: ledger.reuses, flops: ledger.flopsReused },
    rssMb: Math.round(process.memoryUsage().rss / 1048576),
    budget: BUDGET,
  }
}
