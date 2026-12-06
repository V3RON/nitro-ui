import { registerParityTests } from 'nitro-strict-dom-harness/device'
import { renderers } from 'nitro-strict-dom-harness/device/renderers'
import core from 'nitro-strict-dom-harness/fixtures/core'

// Parity fixtures, set `core` (spike 01 round one). Frames go to the log as `PARITY {json}`; the host judges them against
// Chromium and WebKit (`bun run parity report`). Run all three sets with `bun run parity all` from packages/nitro-strict-dom-harness.
registerParityTests('dom parity core', Object.values(renderers), core)
