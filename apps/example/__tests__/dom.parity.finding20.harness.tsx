import { registerParityTests } from 'nitro-strict-dom-harness/device'
import { renderers } from 'nitro-strict-dom-harness/device/renderers'
import finding20 from 'nitro-strict-dom-harness/fixtures/finding20'

// Parity fixtures, set `finding20` (groups f20-*, the auto main size cap of spec 07 finding 20). See dom.parity.core.harness.tsx.
registerParityTests('dom parity finding20', Object.values(renderers), finding20)
