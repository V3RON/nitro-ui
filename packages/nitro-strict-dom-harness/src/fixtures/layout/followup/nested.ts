import { box, fixture, n } from '../helpers'

// Follow-up group v2-nested: three or more levels, content-sized (auto) items in the middle.
const g = 'v2-nested'

export default [
  fixture(g, 'auto-item-with-grow-children', n('root', { flexDirection: 'row', width: 317, height: 100 }, [
    n('m', { flexDirection: 'row' }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 50, 30, { flexGrow: 2 }), box('c', 31, 10, { flexGrow: 1 })]),
    box('s', 33, 20),
  ]), { note: 'The auto-width middle item is content-sized, so inner grow has no free space.' }),
  fixture(g, 'auto-item-with-shrink-children-shrink-0', n('root', { flexDirection: 'row', width: 251, height: 100 }, [
    n('m', { flexDirection: 'row' }, [box('a', 150, 20, { flexShrink: 1 }), box('b', 150, 20, { flexShrink: 1 })]),
  ]), { note: 'Auto item with flexShrink 0 (default) is 300 wide and overflows. Inner shrink has nothing to do.' }),
  fixture(g, 'auto-item-with-shrink-children-shrink-1', n('root', { flexDirection: 'row', width: 251, height: 100 }, [
    n('m', { flexDirection: 'row', flexShrink: 1 }, [box('a', 150, 20, { flexShrink: 1 }), box('b', 150, 20, { flexShrink: 1 })]),
  ]), { note: 'The auto item shrinks to 251, then its children shrink inside it.' }),
  fixture(g, 'auto-item-shrinks-with-wrapping-children', n('root', { flexDirection: 'row', width: 251, height: 200 }, [
    n('m', { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1 }, [box('a', 90, 20), box('b', 90, 30), box('c', 90, 25)]),
    box('s', 33, 20),
  ])),
  fixture(g, 'auto-item-percent-grandchildren', n('root', { flexDirection: 'row', width: 317, height: 100 }, [
    n('m', undefined, [
      n('x', { flexDirection: 'row', width: 200 }, [n('y', { width: '50%', height: 20 }), n('z', { width: '25%', height: 30 })]),
    ]),
  ])),
  fixture(g, 'row-in-column-in-row-mixed', n('root', { flexDirection: 'row', width: 317, height: 251 }, [
    n('left', { width: 101 }, [
      n('top', { flexDirection: 'row' }, [box('t1', 20, 30, { flexGrow: 1 }), box('t2', 30, 20, { flexGrow: 2 })]),
      n('bottom', { flexGrow: 1, flexDirection: 'row' }, [n('b1', { width: '50%' }), n('b2', { flexGrow: 1 })]),
    ]),
    n('right', { flexGrow: 1 }, [
      n('r1', { flexDirection: 'row', height: 51 }, [box('x', 30, 20), n('y', { flexGrow: 1 }), box('z', 30, 40)]),
      n('r2', { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, [box('w1', 70, 20), box('w2', 70, 30), box('w3', 70, 25)]),
    ]),
  ])),
  fixture(g, 'row-in-column-in-row-all-auto', n('root', { flexDirection: 'row', alignItems: 'flex-start', width: 317, height: 251 }, [
    n('col', undefined, [
      n('row', { flexDirection: 'row' }, [box('a', 41, 20), box('b', 33, 30)]),
      n('row2', { flexDirection: 'row', alignItems: 'center' }, [box('c', 20, 40), box('d', 61, 10)]),
    ]),
    box('s', 50, 50),
  ])),
  fixture(g, 'column-shrink-in-column-in-row', n('root', { flexDirection: 'row', width: 317, height: 251 }, [
    n('col', { width: 120, flexShrink: 1 }, [
      n('inner', { flexShrink: 1, height: 200 }, [box('a', 40, 140, { flexShrink: 1 }), box('b', 40, 140, { flexShrink: 1 })]),
      box('c', 40, 90, { flexShrink: 1 }),
    ]),
  ])),
  fixture(g, 'percent-chain-four-levels-padded', n('root', { width: 317, height: 251, padding: 13, borderWidth: 3 }, [
    n('l1', { width: '50%', height: '50%', padding: 7 }, [
      n('l2', { width: '50%', height: '50%', padding: '5%' }, [n('l3', { width: '50%', height: '50%', borderWidth: 2 }, [n('l4', { width: '50%', height: '50%' })])]),
    ]),
  ])),
  fixture(g, 'grow-item-percent-height-children', n('root', { flexDirection: 'row', width: 317, height: 251 }, [
    n('a', { flexGrow: 1 }, [n('a1', { width: '50%', height: '50%' }), n('a2', { width: '25%', height: '25%' })]),
    n('b', { flexGrow: 2 }, [n('b1', { width: '50%', height: '33.333%' })]),
  ]), { note: 'Percent heights inside a stretched item. Browsers treat a stretched item as definite.' }),
  fixture(g, 'column-grow-percent-height-children', n('root', { width: 251, height: 317 }, [
    n('a', { flexGrow: 1 }, [n('a1', { width: '50%', height: '50%' })]),
    n('b', { flexGrow: 2 }, [n('b1', { width: '50%', height: '50%' })]),
  ]), { note: 'Percent heights inside a grown column item. In CSS the flexed main size is definite for children.' }),
  fixture(g, 'align-center-three-levels-auto', n('root', { alignItems: 'center', width: 317, height: 251 }, [
    n('l1', { alignItems: 'center' }, [n('l2', { flexDirection: 'row', alignItems: 'flex-end' }, [box('a', 31, 20), n('l3', { alignItems: 'flex-end' }, [box('b', 20, 41), box('c', 47, 10)])])]),
  ])),
  fixture(g, 'wrap-in-auto-in-grow', n('root', { flexDirection: 'row', width: 317, height: 251 }, [
    n('a', { flexGrow: 1 }, [n('w', { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, [box('w1', 60, 20), box('w2', 60, 30), box('w3', 60, 25), box('w4', 60, 20)])]),
    box('s', 51, 20),
  ])),
  fixture(g, 'grow-inside-shrunk-column-item', n('root', { width: 251, height: 200 }, [
    n('m', { flexShrink: 1, height: 300 }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 40, 20, { flexGrow: 3 })]),
    box('s', 40, 50),
  ])),
]
