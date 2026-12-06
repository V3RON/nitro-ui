import { box, fixture, n } from '../helpers'

// Follow-up group v2-overflow: `overflow` set on containers (and items) with shrinking children. The `layout` prop accepts
// visible, hidden and scroll. The round-one cases never set it.
const g = 'v2-overflow'

export default [
  fixture(g, 'hidden-container-shrink-row', n('root', { flexDirection: 'row', overflow: 'hidden', width: 251, height: 50 }, [
    box('a', 200, 20, { flexShrink: 1 }), box('b', 150, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'hidden-container-no-shrink-overflows', n('root', { flexDirection: 'row', overflow: 'hidden', width: 251, height: 50 }, [
    box('a', 200, 20), box('b', 150, 20),
  ]), { note: 'Children keep their size and overflow; overflow hidden only clips paint.' }),
  fixture(g, 'hidden-container-shrink-column-gap-7', n('root', { overflow: 'hidden', gap: 7, width: 100, height: 251 }, [
    box('a', 30, 200, { flexShrink: 1 }), box('b', 40, 150, { flexShrink: 2 }),
  ])),
  fixture(g, 'hidden-items-with-wide-content', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    n('a', { flexShrink: 1, height: 30, overflow: 'hidden' }, [box('a1', 150, 10)]), n('b', { flexShrink: 1, height: 30, overflow: 'hidden' }, [box('b1', 150, 10)]),
  ]), { note: 'overflow hidden on items with content wider than the item.' }),
  fixture(g, 'hidden-auto-width-item-shrinks', n('root', { flexDirection: 'row', width: 251, height: 50 }, [
    n('a', { flexShrink: 1, overflow: 'hidden', height: 30 }, [box('a1', 300, 10)]), box('s', 51, 30),
  ])),
  fixture(g, 'hidden-container-grow-and-shrink', n('root', { flexDirection: 'row', overflow: 'hidden', width: 317, height: 50 }, [
    box('a', 200, 20, { flexShrink: 1 }), box('b', 20, 20, { flexGrow: 1 }), box('c', 200, 20, { flexShrink: 2 }),
  ])),
  fixture(g, 'hidden-container-auto-width-max', n('root', { alignItems: 'flex-start' }, [
    n('c', { flexDirection: 'row', overflow: 'hidden', maxWidth: 201 }, [box('a', 150, 20, { flexShrink: 1 }), box('b', 150, 20, { flexShrink: 1 })]),
  ])),
  fixture(g, 'scroll-container-shrink-row', n('root', { flexDirection: 'row', overflow: 'scroll', width: 251, height: 50 }, [
    box('a', 200, 20, { flexShrink: 1 }), box('b', 150, 20, { flexShrink: 1 }),
  ]), { note: 'overflow scroll is a different node type on device and may add scrollbars on web.' }),
  fixture(g, 'scroll-container-column-content-taller', n('root', { overflow: 'scroll', width: 100, height: 101 }, [
    box('a', 30, 80), box('b', 40, 80), n('c', { height: 40 }),
  ])),
]
