import { registerParityTests } from 'nitro-strict-dom-harness/device'
import { defaultRendererName } from 'nitro-strict-dom-harness/device/current'
import { renderers } from 'nitro-strict-dom-harness/device/renderers'
import { withFlippedFlexDirection } from 'nitro-strict-dom-harness/device/sabotage'
import core from 'nitro-strict-dom-harness/fixtures/core'

// Acceptance 2 of spec 02. The same fixtures as `core` rendered with a deliberately wrong default (flexDirection flipped to row for
// every node that does not set it). It is run only by `bun run parity acceptance`, which expects the report to fail. It is not part of `all`.
registerParityTests('dom parity sabotage', withFlippedFlexDirection(renderers[defaultRendererName]!), core)
