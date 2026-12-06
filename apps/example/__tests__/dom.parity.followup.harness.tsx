import { registerParityTests } from 'nitro-strict-dom-harness/device'
import { deviceRenderer } from 'nitro-strict-dom-harness/device/current'
import followup from 'nitro-strict-dom-harness/fixtures/followup'

// Parity fixtures, set `followup` (spike 01 review follow-up, groups v2-*). See dom.parity.core.harness.tsx.
registerParityTests('dom parity followup', deviceRenderer, followup)
