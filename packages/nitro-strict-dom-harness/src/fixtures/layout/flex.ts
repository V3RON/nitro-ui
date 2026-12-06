import { box, fixture, n } from './helpers'

const g = 'grow-shrink'
const row = (width: number, height: number, children: ReturnType<typeof box>[]) =>
  n('root', { flexDirection: 'row', width: width, height: height }, children)

export default [
  fixture(g, 'grow-1-2-3', row(300, 50, [
    box('a', 30, 20, { flexGrow: 1 }), box('b', 30, 20, { flexGrow: 2 }), box('c', 30, 20, { flexGrow: 3 }),
  ])),
  fixture(g, 'grow-1-2-3-zero-base', row(300, 50, [
    n('a', { height: 20, flexGrow: 1 }), n('b', { height: 20, flexGrow: 2 }), n('c', { height: 20, flexGrow: 3 }),
  ])),
  fixture(g, 'grow-column', n('root', { width: 100, height: 300 }, [
    box('a', 30, 30, { flexGrow: 1 }), box('b', 30, 30, { flexGrow: 2 }), box('c', 30, 30),
  ])),
  fixture(g, 'grow-fractional', row(300, 50, [
    box('a', 30, 20, { flexGrow: 0.5 }), box('b', 30, 20, { flexGrow: 0.25 }),
  ]), { note: 'Sum of grow factors below 1: only that fraction of free space is used.' }),
  fixture(g, 'grow-no-free-space', row(100, 50, [
    box('a', 60, 20, { flexGrow: 1 }), box('b', 60, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'shrink-equal', row(300, 50, [
    box('a', 200, 20, { flexShrink: 1 }), box('b', 200, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'shrink-unequal-base', row(300, 50, [
    box('a', 100, 20, { flexShrink: 1 }), box('b', 200, 20, { flexShrink: 1 }), box('c', 300, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'shrink-unequal-factors', row(300, 50, [
    box('a', 150, 20, { flexShrink: 1 }), box('b', 150, 20, { flexShrink: 2 }), box('c', 150, 20, { flexShrink: 3 }),
  ])),
  fixture(g, 'shrink-zero-one-item', row(300, 50, [
    box('a', 200, 20, { flexShrink: 0 }), box('b', 200, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'shrink-column', n('root', { width: 100, height: 200 }, [
    box('a', 50, 150, { flexShrink: 1 }), box('b', 50, 250, { flexShrink: 1 }),
  ])),
  fixture(g, 'shrink-then-grow-mixed', row(300, 50, [
    box('a', 200, 20, { flexShrink: 1 }), box('b', 50, 20, { flexGrow: 1 }), box('c', 200, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'grow-max-clamp', row(300, 50, [
    box('a', 20, 20, { flexGrow: 1, maxWidth: 50 }), box('b', 20, 20, { flexGrow: 1 }), box('c', 20, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'grow-min-clamp-by-base', row(300, 50, [
    box('a', 20, 20, { flexGrow: 1, minWidth: 150 }), box('b', 20, 20, { flexGrow: 1 }), box('c', 20, 20, { flexGrow: 1 }),
  ]), { note: 'minWidth above the grown size is a min violation during grow.' }),
  fixture(g, 'shrink-min-clamp', row(300, 50, [
    box('a', 200, 20, { flexShrink: 1, minWidth: 180 }), box('b', 200, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'shrink-max-clamp', row(300, 50, [
    box('a', 200, 20, { flexShrink: 1, maxWidth: 120 }), box('b', 200, 20, { flexShrink: 1 }),
  ]), { note: 'maxWidth below the base size clamps the base before shrinking.' }),
  fixture(g, 'grow-max-percent', row(300, 50, [
    box('a', 20, 20, { flexGrow: 1, maxWidth: '25%' }), box('b', 20, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'grow-with-margins', row(300, 50, [
    box('a', 20, 20, { flexGrow: 1, marginLeft: 10, marginRight: 20 }), box('b', 20, 20, { flexGrow: 2, margin: 5 }),
  ])),
  fixture(g, 'grow-with-padding-border', row(300, 50, [
    box('a', 40, 20, { flexGrow: 1, padding: 10 }), box('b', 40, 20, { flexGrow: 1, borderWidth: 6 }),
  ])),
  fixture(g, 'grow-wrap-per-line', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 200, height: 100 }, [
    box('a', 80, 20, { flexGrow: 1 }), box('b', 80, 20, { flexGrow: 1 }), box('c', 80, 20, { flexGrow: 2 }),
  ])),
  fixture(g, 'shrink-wrap-no-shrink-needed', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 200, height: 100 }, [
    box('a', 150, 20, { flexShrink: 1 }), box('b', 150, 20, { flexShrink: 1 }),
  ]), { note: 'In a wrapping row, each item sits alone on a line, so shrink does nothing.' }),
]
