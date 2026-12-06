import { registerParityTests } from 'nitro-strict-dom-harness/device'
import { renderers } from 'nitro-strict-dom-harness/device/renderers'
import engine from 'nitro-strict-dom-harness/fixtures/engine'

// Parity fixtures, set `engine` (groups v3-*, milestone 07a: the engine patches of spec 07 findings 4, 17, 18 and 19). See dom.parity.core.harness.tsx.
registerParityTests('dom parity engine', Object.values(renderers), engine)
