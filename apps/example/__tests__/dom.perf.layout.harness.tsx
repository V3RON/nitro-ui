import { describe, it } from 'nitro-ui-harness'
import { viewWebRenderer } from 'nitro-strict-dom-harness/device/renderers'
import { viewRenderer } from 'nitro-strict-dom-harness/device/view'
import { runLayoutSuite } from 'nitro-strict-dom-harness/perf'

// The layout timing of spec 07 finding 20: a tree of about 5,000 auto-size containers, `NLSetWebSizing` off (`nitro-view`) against on
// (`nitro-view-web`): mount, re-solve after one leaf changed, re-solve of the whole tree. `nitro-ui test` builds Debug, so these numbers are
// indicative; the Release numbers come from `bun run parity perf --release --scenario layout` (the header says which build ran).
describe('dom perf layout', () => {
  it('layout of about 5,000 nodes with web sizing off and on', async () => {
    await runLayoutSuite({ baseline: viewRenderer, candidate: viewWebRenderer, rounds: 10, warmup: 2 })
  }, 280000)
})
