/**
 * `milli`'s published cost, in its own file on purpose.
 *
 * `milli` is 4.57e10 of the 6e10 per-process ceiling, so it has no room to share
 * a process with another suite run. `node --test` runs each file in its own
 * process; see `spend-micro.test.mjs` for the arithmetic (correction 37).
 */

import test from 'node:test'

import { assertPublishedSpend } from '../src/bench/published.mjs'

test('milli charges what run21 records, to the FLOP and the measurement', async () => {
  await assertPublishedSpend('milli')
})
