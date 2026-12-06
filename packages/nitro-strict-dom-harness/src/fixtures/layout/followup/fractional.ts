import type { WebStyle } from '../../../fixture'
import { box, fixture, n } from '../helpers'

// Follow-up group v2-fractional: sizes, gaps and percentages that give fractional browser frames.
// 317 and 251 are prime, so thirds, sevenths and shares of free space are all non-integers.
const g = 'v2-fractional'
const row = (width: number, height: number, children: ReturnType<typeof box>[], extra: WebStyle = {}) =>
  n('root', { flexDirection: 'row', width: width, height: height, ...extra }, children)

export default [
  fixture(g, 'grow-thirds-317', row(317, 50, [box('a', 10, 20, { flexGrow: 1 }), box('b', 10, 30, { flexGrow: 1 }), box('c', 10, 25, { flexGrow: 1 })])),
  fixture(g, 'grow-1-2-4-251-gap-7', row(251, 50, [box('a', 11, 20, { flexGrow: 1 }), box('b', 11, 30, { flexGrow: 2 }), box('c', 11, 25, { flexGrow: 4 })], { gap: 7 })),
  fixture(g, 'shrink-three-317', row(317, 50, [box('a', 130, 20, { flexShrink: 1 }), box('b', 111, 20, { flexShrink: 2 }), box('c', 97, 20, { flexShrink: 3 })])),
  fixture(g, 'shrink-gap-7-251', row(251, 50, [box('a', 100, 20, { flexShrink: 1 }), box('b', 100, 20, { flexShrink: 1 }), box('c', 100, 20, { flexShrink: 1 })], { gap: 7 })),
  fixture(g, 'percent-thirds-gap-7-317', row(317, 50, [n('a', { width: '33.333%', height: 20 }), n('b', { width: '33.333%', height: 20 }), n('c', { width: '33.333%', height: 20 })], { gap: 7 })),
  fixture(g, 'percent-sevenths-wrap-317', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 317, height: 100 }, Array.from({ length: 10 }, (_, i) => n(`i${i}`, { width: '14.2857%', height: 20 })))),
  fixture(g, 'percent-37-and-63-317', row(317, 50, [n('a', { width: '37%', height: 20 }), n('b', { width: '63%', height: 20 })])),
  fixture(g, 'space-between-317-71', row(317, 50, [box('a', 71, 20), box('b', 71, 20), box('c', 71, 20), box('d', 71, 20)], { justifyContent: 'space-between' })),
  fixture(g, 'space-around-251-71', row(251, 50, [box('a', 71, 20), box('b', 71, 20), box('c', 37, 20)], { justifyContent: 'space-around' })),
  fixture(g, 'space-evenly-317-71', row(317, 50, [box('a', 71, 20), box('b', 71, 20), box('c', 37, 20)], { justifyContent: 'space-evenly' })),
  fixture(g, 'center-317-with-gap-7', row(317, 50, [box('a', 71, 20), box('b', 62, 20), box('c', 37, 20)], { justifyContent: 'center', gap: 7 })),
  fixture(g, 'align-center-251-101', n('root', { alignItems: 'center', justifyContent: 'center', width: 251, height: 101 }, [box('a', 71, 20), box('b', 62, 21)])),
  fixture(g, 'auto-margins-317', row(317, 101, [box('a', 71, 20, { marginLeft: 'auto', marginRight: 'auto' }), box('b', 62, 21, { marginLeft: 'auto', marginBlock: 'auto' }), box('c', 37, 20, { marginRight: 'auto' })])),
  fixture(g, 'percent-padding-7-317', n('root', { width: 317, height: 251, padding: '7%' }, [n('a', { height: '50%' }), n('b', { width: '50%', height: 33 })])),
  fixture(g, 'percent-margins-7-317', n('root', { width: 317, height: 251 }, [box('a', 71, 20, { marginLeft: '7%', marginTop: '3%' }), box('b', 62, 21, { margin: '1.3%' })])),
  fixture(g, 'column-grow-thirds-251', n('root', { width: 100, height: 251 }, [box('a', 20, 10, { flexGrow: 1 }), box('b', 20, 10, { flexGrow: 1 }), box('c', 20, 10, { flexGrow: 1 })])),
  fixture(g, 'column-gap-7-percent-317', n('root', { width: 100, height: 317, gap: 7 }, [n('a', { height: '33.333%', width: 20 }), n('b', { height: '33.333%', width: 20 }), n('c', { flexGrow: 1, width: 20 })])),
  fixture(g, 'row-reverse-thirds-317', row(317, 50, [n('a', { width: '33.333%', height: 20 }), n('b', { width: '33.333%', height: 20 }), n('c', { flexGrow: 1, height: 20 })], { flexDirection: 'row-reverse' })),
  fixture(g, 'nested-percent-sevenths', n('root', { width: 317, height: 251 }, [
    n('a', { width: '71.4285%', height: '14.2857%' }, [n('a1', { width: '33.333%', height: '66.666%' }, [n('a2', { width: '14.2857%', height: '50%' })])]),
  ])),
  fixture(g, 'nested-grow-fractions', row(317, 251, [
    n('a', { flexGrow: 1 }, [n('a1', { flexGrow: 1, width: 10 }), box('a2', 20, 20)]),
    n('b', { flexGrow: 2 }, [n('b1', { height: '33.333%' }), n('b2', { flexGrow: 1 })]),
    n('c', { flexGrow: 1 }),
  ])),
  fixture(g, 'wrap-gap-7-grow-317', n('root', { flexDirection: 'row', flexWrap: 'wrap', gap: 7, width: 317, height: 100 }, [
    box('a', 100, 20, { flexGrow: 1 }), box('b', 100, 20, { flexGrow: 1 }), box('c', 100, 20, { flexGrow: 1 }), box('d', 100, 20, { flexGrow: 1 }), box('e', 100, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'abs-percent-in-317', n('root', { width: 317, height: 251 }, [
    n('a', { position: 'absolute', top: '33.333%', left: '14.2857%', width: '33.333%', height: '14.2857%' }),
    n('b', { position: 'absolute', bottom: '7%', right: '7%', width: '37%', height: '13%' }),
  ])),
  fixture(g, 'padding-border-fractional-251', n('root', { width: 251, height: 251, padding: 7.5, borderWidth: 3 }, [
    n('a', { height: '33.333%' }), n('b', { flexGrow: 1, flexDirection: 'row', gap: 7 }, [n('b1', { flexGrow: 1 }), n('b2', { flexGrow: 2 })]),
  ])),
  fixture(g, 'grow-thirds-column-of-rows', n('root', { width: 317, height: 251 }, [
    n('r1', { flexGrow: 1, flexDirection: 'row' }, [n('x', { flexGrow: 1 }), n('y', { flexGrow: 1 }), n('z', { flexGrow: 1 })]),
    n('r2', { flexGrow: 1, flexDirection: 'row' }, [n('p', { flexGrow: 1 }), n('q', { flexGrow: 2 })]),
    n('r3', { flexGrow: 1 }),
  ])),
]
