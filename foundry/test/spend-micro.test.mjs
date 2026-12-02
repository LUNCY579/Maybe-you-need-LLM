/**
 * `micro`'s published cost, in its own file on purpose.
 *
 * The guard's per-run ceiling (6e10 FLOP) is per process, and `micro` plus
 * `milli` sum to 7.96e10: pinning both in one process would be refused by the
 * guard instead of measured. `node --test` runs each file in its own process, so
 * one class per file is the isolation the ceiling already assumes. `nano` is
 * pinned in `reproducibility.test.mjs`, beside the other purity tests it shares a
 * file with (correction 37).
 */

import test from 'node:test'

import { assertPublishedSpend } from '../src/bench/published.mjs'

test('micro charges what run20 records, to the FLOP and the measurement', async () => {
  await assertPublishedSpend('micro')
})
