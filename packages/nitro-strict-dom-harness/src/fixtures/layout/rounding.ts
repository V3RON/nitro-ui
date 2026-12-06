import { box, fixture, n } from './helpers'

const g = 'rounding'
export default [
  fixture(g, 'three-33.333-percent', n('root', { flexDirection: 'row', height: 40 }, [
    n('a', { width: '33.333%', height: 20 }), n('b', { width: '33.333%', height: 20 }), n('c', { width: '33.333%', height: 20 }),
  ])),
  fixture(g, 'three-33.333-percent-in-251', n('root', { flexDirection: 'row', width: 251, height: 40 }, [
    n('a', { width: '33.333%', height: 20 }), n('b', { width: '33.333%', height: 20 }), n('c', { width: '33.333%', height: 20 }),
  ])),
  fixture(g, 'widths-100-over-3', n('root', { flexDirection: 'row', height: 40 }, [
    box('a', 100 / 3, 20), box('b', 100 / 3, 20), box('c', 100 / 3, 20), box('d', 100 / 3, 20),
  ])),
  fixture(g, 'seven-14.2857-percent', n('root', { flexDirection: 'row', width: 391, height: 40 }, Array.from({ length: 7 }, (_, i) => n(`i${i}`, { width: '14.2857%', height: 20 })))),
  fixture(g, 'grow-thirds-in-odd-width', n('root', { flexDirection: 'row', width: 301, height: 40 }, [
    n('a', { flexGrow: 1, height: 20 }), n('b', { flexGrow: 1, height: 20 }), n('c', { flexGrow: 1, height: 20 }),
  ])),
  fixture(g, 'center-in-odd-containers', n('root', { width: 201, height: 101, justifyContent: 'center', alignItems: 'center' }, [box('a', 50, 25)])),
  fixture(g, 'nested-fractional-offsets', n('root', { width: 333, padding: 1.3, height: 200 }, [
    n('a', { width: '33.333%', height: '33.333%', padding: 2.7, marginLeft: 0.4 }, [
      n('a1', { width: '50%', height: '50%', marginTop: 1.1 }, [n('a2', { width: '33%', height: 7.7, marginLeft: 3.3 })]),
    ]),
    n('b', { width: '66.666%', height: 10.3, marginTop: 0.7 }),
  ])),
  fixture(g, 'space-evenly-fractions', n('root', { flexDirection: 'row', justifyContent: 'space-evenly', width: 301, height: 40 }, [
    box('a', 31, 20), box('b', 33, 20), box('c', 35, 20),
  ])),
  fixture(g, 'space-around-fractions', n('root', { flexDirection: 'row', justifyContent: 'space-around', width: 299, height: 40 }, [
    box('a', 31, 20), box('b', 33, 20), box('c', 35, 20), box('d', 37, 20),
  ])),
  fixture(g, 'fractional-px-sizes', n('root', { flexDirection: 'row', width: 300, height: 40 }, [
    box('a', 10.4, 20.4), box('b', 10.4, 20.4), box('c', 10.6, 20.6), box('d', 10.6, 20.6),
  ])),
  fixture(g, 'gap-fractional', n('root', { flexDirection: 'row', gap: 3.3, width: 300, height: 40 }, [
    box('a', 20.1, 20), box('b', 20.1, 20), box('c', 20.1, 20),
  ])),
  fixture(g, 'wrap-percent-grid-3-by-3', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 391, height: 391 }, Array.from({ length: 9 }, (_, i) => n(`i${i}`, { width: '33.333%', height: '33.333%' })))),
  fixture(g, 'deep-nesting-halves', n('root', { width: 301, height: 301 }, [
    n('l1', { width: '50%', height: '50%' }, [n('l2', { width: '50%', height: '50%' }, [n('l3', { width: '50%', height: '50%' }, [n('l4', { width: '50%', height: '50%' })])])]),
  ])),
]
