import type { Fixture } from '../../../fixture'
import { box, fixture, n } from '../helpers'

// Exercises the `tolerance` fixture field once. On iOS this fixture differs from the browser by 0.67 px at the default 0.5 px
// and passes only because of its own tolerance of 1. The report ignores fixture tolerances in the sweeps.
const fixtures: Fixture[] = [
  fixture('v2-tolerance', 'three-33.333-percent-in-251-tolerance-1', n('root', { flexDirection: 'row', width: 251, height: 40 }, [
    n('a', { width: '33.333%', height: 20 }), n('b', { width: '33.333%', height: 20 }), n('c', { width: '33.333%', height: 20 }),
  ]), { tolerance: 1, note: 'Same tree as rounding/three-33.333-percent-in-251, with tolerance 1. Exercises the field.' }),
  // Every number is a multiple of 8 CSS px, so it is a whole number of device pixels at 1x, 2x, 3x and 2.625x (8 x 2.625 = 21). The
  // default 390 by 844 wrapper is not: 390 x 2.625 = 1023.75 px, which Android rounds to 1024 and reports as 390.095, so with a
  // tolerance of 0.001 the control could never pass there (review of milestone 02).
  fixture('v2-tolerance', 'control-tolerance-0.001-exact-box', n('root', { flexDirection: 'row', width: 192, height: 40 }, [box('a', 96, 24), box('b', 96, 24)]), {
    tolerance: 0.001,
    viewport: { width: 392, height: 840 },
    note: 'An on-grid layout (every number a multiple of 8 px, wrapper 392 by 840); a tolerance this small must still pass where the device returns exact numbers.',
  }),
]
export default fixtures
