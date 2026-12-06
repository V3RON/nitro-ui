import type { Fixture } from '../../../fixture'
import { box, fixture, n } from '../helpers'

// Exercises the `tolerance` fixture field once. On iOS this fixture differs from the browser by 0.67 px at the default 0.5 px
// and passes only because of its own tolerance of 1. The report ignores fixture tolerances in the sweeps.
const fixtures: Fixture[] = [
  fixture('v2-tolerance', 'three-33.333-percent-in-251-tolerance-1', n('root', { flexDirection: 'row', width: 251, height: 40 }, [
    n('a', { width: '33.333%', height: 20 }), n('b', { width: '33.333%', height: 20 }), n('c', { width: '33.333%', height: 20 }),
  ]), { tolerance: 1, note: 'Same tree as rounding/three-33.333-percent-in-251, with tolerance 1. Exercises the field.' }),
  fixture('v2-tolerance', 'control-tolerance-0.001-exact-box', n('root', { flexDirection: 'row', width: 300, height: 40 }, [box('a', 100, 20), box('b', 100, 20)]), {
    tolerance: 0.001,
    note: 'An integer layout; a tolerance this small must still pass if the device returns exact numbers.',
  }),
]
export default fixtures
