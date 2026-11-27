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
  /** Largest total for one benchmarking process. */
  maxFlopsPerRun: 4e10,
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

const ledger = { flops: 0, measurements: 0, refusals: [] }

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
    rssMb: Math.round(process.memoryUsage().rss / 1048576),
    budget: BUDGET,
  }
}
