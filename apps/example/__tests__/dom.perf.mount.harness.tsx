import { describe, it } from 'nitro-ui-harness'
import { candidateRenderer } from 'nitro-strict-dom-harness/device/current'
import { viewRenderer } from 'nitro-strict-dom-harness/device/view'
import { runMountSuite } from 'nitro-strict-dom-harness/perf'

// Mount 1,000 styled leaves with the baseline renderer against the candidate renderer, A/A controls around the pair.
// `nitro-ui test` builds Debug, so these numbers are indicative; the header says which build ran. Run with
// `bun run parity perf` (packages/nitro-strict-dom-harness), which also collects the raw samples into a file and records the host load.
// Baseline is always `View`. The candidate is `html-div` when it is registered (`device/renderers`), otherwise `View` (an A/A pair).
describe('dom perf mount', () => {
  // 250, 500, 1,000 and 2,000 leaves: the time must grow with the count. A time that does not is bound to something else (the display).
  it('mount 250, 500, 1,000 and 2,000 leaves, baseline against candidate', async () => {
    for (const count of [250, 500, 1000, 2000]) await runMountSuite({ baseline: viewRenderer, candidate: candidateRenderer, count: count, rounds: 10, warmup: 2, emitDone: false })
  }, 280000)
})
