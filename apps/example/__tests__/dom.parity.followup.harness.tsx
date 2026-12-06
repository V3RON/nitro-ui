import { registerParityTests } from 'nitro-strict-dom-harness/device'
import { renderers } from 'nitro-strict-dom-harness/device/renderers'
import followup from 'nitro-strict-dom-harness/fixtures/followup'

// Parity fixtures, set `followup` (spike 01 review follow-up, groups v2-*). See dom.parity.core.harness.tsx.
registerParityTests('dom parity followup', Object.values(renderers), followup)
