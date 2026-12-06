import { box, fixture, n } from '../helpers'

// Follow-up group v2-autosize: containers with no definite width or height holding growing or shrinking children.
const g = 'v2-autosize'
const wrap = (c: ReturnType<typeof n>) => n('root', { alignItems: 'flex-start', width: 317, height: 251 }, [c])

export default [
  fixture(g, 'row-auto-grow-children', wrap(n('cont', { flexDirection: 'row' }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 51, 30, { flexGrow: 2 })]))),
  fixture(g, 'row-auto-shrink-children', wrap(n('cont', { flexDirection: 'row' }, [box('a', 150, 20, { flexShrink: 1 }), box('b', 151, 30, { flexShrink: 2 })]))),
  fixture(g, 'row-auto-max-width-shrink-children', wrap(n('cont', { flexDirection: 'row', maxWidth: 200 }, [box('a', 150, 20, { flexShrink: 1 }), box('b', 151, 30, { flexShrink: 2 })])), {
    note: 'Container width is its content, capped at 200. The children then shrink to fit 200.',
  }),
  fixture(g, 'row-auto-percent-max-width-shrink-children', wrap(n('cont', { flexDirection: 'row', maxWidth: '60%' }, [box('a', 150, 20, { flexShrink: 1 }), box('b', 151, 30, { flexShrink: 2 })]))),
  fixture(g, 'row-auto-min-width-grow-children', wrap(n('cont', { flexDirection: 'row', minWidth: 301 }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 51, 30, { flexGrow: 2 })]))),
  fixture(g, 'row-auto-min-width-percent-grow-children', wrap(n('cont', { flexDirection: 'row', minWidth: '75%' }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 51, 30, { flexGrow: 2 })]))),
  fixture(g, 'column-auto-min-height-grow-children', wrap(n('cont', { minHeight: 201 }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 51, 30, { flexGrow: 2 })]))),
  fixture(g, 'column-auto-max-height-shrink-children', wrap(n('cont', { maxHeight: 101 }, [box('a', 40, 80, { flexShrink: 1 }), box('b', 51, 90, { flexShrink: 2 })]))),
  fixture(g, 'column-auto-percent-max-height-shrink-children', wrap(n('cont', { maxHeight: '33.333%' }, [box('a', 40, 80, { flexShrink: 1 }), box('b', 51, 90, { flexShrink: 2 })]))),
  fixture(g, 'row-auto-gap-7-max-width-shrink', wrap(n('cont', { flexDirection: 'row', gap: 7, maxWidth: 201 }, [box('a', 100, 20, { flexShrink: 1 }), box('b', 100, 30, { flexShrink: 1 }), box('c', 100, 25, { flexShrink: 1 })]))),
  fixture(g, 'row-auto-in-row-grow-item', n('root', { flexDirection: 'row', width: 317, height: 100 }, [
    n('cont', { flexGrow: 1, flexDirection: 'row' }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 51, 30, { flexGrow: 1 })]), box('s', 33, 20),
  ]), { note: 'The container grows, so its children now have free space.' }),
  fixture(g, 'row-auto-in-row-shrink-item', n('root', { flexDirection: 'row', width: 251, height: 100 }, [
    n('cont', { flexShrink: 1, flexDirection: 'row' }, [box('a', 100, 20, { flexShrink: 1 }), box('b', 101, 30, { flexShrink: 1 })]), box('s', 100, 20),
  ])),
  fixture(g, 'column-auto-in-column-grow-item', n('root', { width: 100, height: 251 }, [
    n('cont', { flexGrow: 1 }, [box('a', 40, 20, { flexGrow: 1 }), box('b', 51, 30, { flexGrow: 3 })]), box('s', 33, 20),
  ])),
  fixture(g, 'wrap-row-auto-width', wrap(n('cont', { flexDirection: 'row', flexWrap: 'wrap' }, [box('a', 90, 20), box('b', 90, 30), box('c', 90, 25), box('d', 90, 20)])), {
    note: 'Auto-width wrapping row: max-content width is the sum (360), capped by the available 317, which wraps the last item.',
  }),
  fixture(g, 'wrap-row-auto-width-max-width', wrap(n('cont', { flexDirection: 'row', flexWrap: 'wrap', maxWidth: 201 }, [box('a', 90, 20), box('b', 90, 30), box('c', 90, 25), box('d', 90, 20)]))),
  fixture(g, 'wrap-row-auto-width-grow-children', wrap(n('cont', { flexDirection: 'row', flexWrap: 'wrap', maxWidth: 251 }, [box('a', 90, 20, { flexGrow: 1 }), box('b', 90, 30, { flexGrow: 1 }), box('c', 90, 25, { flexGrow: 1 })]))),
  fixture(g, 'wrap-row-auto-width-gap-7', wrap(n('cont', { flexDirection: 'row', flexWrap: 'wrap', gap: 7, maxWidth: 201 }, [box('a', 90, 20), box('b', 90, 30), box('c', 90, 25)]))),
  fixture(g, 'stretch-cross-auto-container-in-row', n('root', { flexDirection: 'row', width: 317, height: 251 }, [
    n('cont', { flexDirection: 'row' }, [box('a', 40, 20, { flexGrow: 1 }), n('b', { width: 51 })]),
  ]), { note: 'The container is stretched in height, so its stretching child fills 251.' }),
]
