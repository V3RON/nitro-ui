import { box, fixture, n } from '../helpers'

// Follow-up group v2-finding-11: percent sizes under a shrink-to-fit parent. Each fixture names what it varies.
// Measured so far (spike 01 round one): a 50% child under a parent shrunk by alignItems start or center differs; the same child under a row
// auto-width item, a stretched parent or a definite parent matches.
const g = 'v2-finding-11'

export default [
  fixture(g, 'percent-min-width-cross-axis-shrink-to-fit', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: 20, minWidth: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ]), { note: 'The Decision of round one mentions percent minWidth here; it was never measured.' }),
  fixture(g, 'percent-min-width-cross-axis-shrink-to-fit-center', n('root', { alignItems: 'center', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: 20, minWidth: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-min-width-row-auto-item', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', undefined, [n('c', { width: 20, minWidth: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-min-width-stretched-item', n('root', { width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: 20, minWidth: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ]), { note: 'Control: the parent stretches to 300.' }),
  fixture(g, 'percent-width-align-self-flex-start', n('root', { width: 300, height: 200 }, [
    n('r', { alignSelf: 'flex-start' }, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ]), { note: 'Shrink-to-fit comes from alignSelf instead of alignItems.' }),
  fixture(g, 'percent-width-align-self-center-317', n('root', { width: 317, height: 200 }, [
    n('r', { alignSelf: 'center' }, [n('c', { width: '33.333%', height: 20 }), n('d', { width: 101, height: 20 })]),
  ])),
  fixture(g, 'percent-width-align-end', n('root', { alignItems: 'flex-end', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-width-only-child-align-start', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: '50%', height: 20 })]),
  ]), { note: 'A lone percent child: CSS resolves it against the shrink-to-fit width, which is 0, so both give 0.' }),
  fixture(g, 'percent-width-with-sized-sibling-wider', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: '50%', height: 20 }), n('d', { width: 240, height: 20 })]),
  ])),
  fixture(g, 'percent-width-two-percent-children', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: '50%', height: 20 }), n('e', { width: '25%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-width-two-levels-down', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('mid', undefined, [n('c', { width: '50%', height: 20 })]), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-width-two-levels-shrink-to-fit', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', { alignItems: 'center' }, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-width-in-absolute-auto-width', n('root', { width: 300, height: 200 }, [
    n('r', { position: 'absolute', top: 0, left: 0 }, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-width-in-row-auto-item-with-grow', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', { flexGrow: 1 }, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-width-in-row-auto-item-with-auto-margin', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', { marginLeft: 'auto' }, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture(g, 'percent-width-in-column-item-with-max-width', n('root', { width: 300, height: 200 }, [
    n('r', { maxWidth: 120 }, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ]), { note: 'The parent is stretched but capped at 120.' }),
  fixture(g, 'percent-width-in-wrap-row-auto-item', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 300, height: 100 }, [
    n('r', undefined, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]), box('s', 120, 40),
  ])),
  fixture(g, 'percent-height-column-auto-parent-align-start', n('root', { flexDirection: 'row', alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', { flexDirection: 'row' }, [n('c', { width: 50, height: '50%' }), n('d', { width: 50, height: 100 })]),
  ]), { note: 'Height analogue: cross-axis shrink-to-fit in the row, percent height.' }),
  fixture(g, 'percent-padding-in-shrink-to-fit', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', { padding: '10%' }, [box('d', 100, 20)]),
  ]), { note: 'Percent padding resolves against the containing block, not the shrink-to-fit width.' }),
  fixture(g, 'percent-margin-in-shrink-to-fit-child', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [box('c', 100, 20, { marginLeft: '10%' }), box('d', 100, 20)]),
  ])),
  fixture(g, 'percent-max-width-row-main-axis', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', undefined, [n('c', { maxWidth: '50%', width: 200, height: 20 }), n('d', { width: 100, height: 20 })]),
  ]), { note: 'Percent max-width where the shrink-to-fit comes from the main axis.' }),
  fixture(g, 'percent-max-width-stretched-parent', n('root', { width: 300, height: 200 }, [
    n('r', undefined, [n('c', { maxWidth: '50%', width: 200, height: 20 })]),
  ]), { note: 'Control: the parent is stretched.' }),
  fixture(g, 'percent-max-width-align-start-without-sibling', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { maxWidth: '50%', width: 200, height: 20 })]),
  ])),
]
