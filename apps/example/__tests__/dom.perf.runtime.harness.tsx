import { describe, it } from 'nitro-ui-harness'
import { runRuntimeSuite } from 'nitro-strict-dom-harness/perf'

// The runtime pairs of spec 04 (mount variants, re-render, state bits) against `View` given its best case, A/A controls around them.
// `nitro-ui test` builds Debug, so these numbers are indicative and mostly a check that every workload runs and verifies; the header
// says which build ran. The numbers that count come from `bun run parity perf --release --suite runtime` (packages/nitro-strict-dom-harness).
describe('dom perf runtime', () => {
  it('mount variants, re-render and state bits, View against html.div', async () => {
    await runRuntimeSuite({ count: 250, rounds: 4, warmup: 1, emitDone: false })
  }, 280000)
})
