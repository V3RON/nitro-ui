import { describe, it } from 'nitro-ui-harness'
import { deviceRenderer } from 'nitro-strict-dom-harness/device/current'
import { viewRenderer } from 'nitro-strict-dom-harness/device/view'
import { runMountSuite } from 'nitro-strict-dom-harness/perf'

// Mount 1,000 styled leaves with the baseline renderer against the candidate renderer, A/A controls around the pair.
// `nitro-ui test` builds Debug, so these numbers are indicative; the header says which build ran. Run with
// `bun run parity perf` (packages/nitro-strict-dom-harness), which also collects the raw samples into a file and records the host load.
// Baseline is always `View`. The candidate is the renderer chosen in `device/current.ts`: `View` today (an A/A pair),
// `html.div` after milestone 04.
describe('dom perf mount', () => {
  it('mount 1,000 leaves, baseline against candidate', async () => {
    await runMountSuite({ baseline: viewRenderer, candidate: deviceRenderer, count: 1000, rounds: 20, warmup: 3 })
  })
})
