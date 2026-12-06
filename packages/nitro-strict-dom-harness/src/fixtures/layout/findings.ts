import { box, fixture, n } from './helpers'
import type { Fixture } from '../../fixture'

// Cases that test the numbered findings of spec 07. A difference from the browser is a result here.
const items = () => [box('a', 100, 30), box('b', 100, 30), box('c', 100, 30)]

const f3: Fixture[] = (['space-between', 'space-around', 'space-evenly'] as const).flatMap((value) => [
  fixture('finding-3', `${value}-no-gap`, n('root', { flexDirection: 'row', justifyContent: value, width: 270, height: 50 }, items()), {
    note: 'Predicted: overlap on device, start or centre fallback in browsers.',
  }),
  fixture('finding-3', `${value}-with-gap`, n('root', { flexDirection: 'row', justifyContent: value, gap: 1, width: 270, height: 50 }, items()), {
    note: 'Control: with a gap the engine applies the CSS fallback.',
  }),
  fixture('finding-3', `${value}-column-no-gap`, n('root', { flexDirection: 'column', justifyContent: value, width: 50, height: 270 }, [
    box('a', 30, 100), box('b', 30, 100), box('c', 30, 100),
  ])),
  fixture('finding-3', `${value}-single-item-overflow`, n('root', { flexDirection: 'row', justifyContent: value, width: 100, height: 50 }, [box('a', 150, 30)]), {
    note: 'One item that overflows. CSS space-between falls back to start, space-around and space-evenly to safe centre.',
  }),
  fixture('finding-3', `${value}-reverse-no-gap`, n('root', { flexDirection: 'row-reverse', justifyContent: value, width: 270, height: 50 }, items())),
])

const f4: Fixture[] = [
  fixture('finding-4', 'padding-one-item', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    box('a', 150, 30, { flexShrink: 1, padding: 20 }), box('b', 150, 30, { flexShrink: 1 }),
  ]), { note: 'Predicted: CSS weights by inner size (110 vs 150), the engine by border-box size (150 vs 150).' }),
  fixture('finding-4', 'padding-horizontal-one-item', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    box('a', 150, 30, { flexShrink: 1, paddingInline: 20 }), box('b', 150, 30, { flexShrink: 1 }),
  ])),
  fixture('finding-4', 'border-one-item', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    box('a', 150, 40, { flexShrink: 1, borderWidth: 20 }), box('b', 150, 40, { flexShrink: 1 }),
  ])),
  fixture('finding-4', 'padding-both-unequal', n('root', { flexDirection: 'row', width: 250, height: 50 }, [
    box('a', 150, 30, { flexShrink: 1, padding: 30 }), box('b', 150, 30, { flexShrink: 1, padding: 5 }), box('c', 100, 30, { flexShrink: 1 }),
  ])),
  fixture('finding-4', 'padding-column', n('root', { width: 100, height: 200 }, [
    box('a', 50, 150, { flexShrink: 1, padding: 20 }), box('b', 50, 150, { flexShrink: 1 }),
  ])),
  fixture('finding-4', 'padding-different-shrink-factors', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    box('a', 150, 30, { flexShrink: 2, padding: 20 }), box('b', 150, 30, { flexShrink: 1 }),
  ])),
  fixture('finding-4', 'control-no-padding', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    box('a', 150, 30, { flexShrink: 1 }), box('b', 150, 30, { flexShrink: 1 }),
  ]), { note: 'Control: no padding or border, so both weightings are equal.' }),
  fixture('finding-4', 'padding-without-shrink-needed', n('root', { flexDirection: 'row', width: 400, height: 50 }, [
    box('a', 150, 30, { flexShrink: 1, padding: 20 }), box('b', 150, 30, { flexShrink: 1 }),
  ]), { note: 'Control: no negative free space.' }),
  fixture('finding-4', 'padding-hits-floor', n('root', { flexDirection: 'row', width: 100, height: 50 }, [
    box('a', 150, 30, { flexShrink: 1, padding: 30 }), box('b', 150, 30, { flexShrink: 1 }),
  ]), { note: 'The padded item cannot shrink below its padding in CSS (60). Does the engine agree?' }),
]

const f11: Fixture[] = [
  fixture('finding-11', 'auto-width-row-item-percent-child', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', { height: 60 }, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ]), { note: 'Predicted: percent child is treated as auto while sizing r, then differs from the browser.' }),
  fixture('finding-11', 'auto-width-row-item-only-percent-child', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', { height: 60 }, [n('c', { width: '50%', height: 20 })]),
  ])),
  fixture('finding-11', 'shrink-to-fit-by-align-start', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture('finding-11', 'shrink-to-fit-by-align-center', n('root', { alignItems: 'center', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { width: '50%', height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture('finding-11', 'percent-height-in-auto-height', n('root', { width: 300 }, [
    n('r', undefined, [n('c', { width: 50, height: '50%' }), n('d', { width: 50, height: 100 })]),
  ]), { note: 'Percent height under an indefinite height: browsers treat it as auto.' }),
  fixture('finding-11', 'percent-height-in-row-auto-height', n('root', { flexDirection: 'row', width: 300 }, [
    n('r', { width: 100 }, [n('c', { width: 50, height: '50%' }), n('d', { width: 50, height: 100 })]),
  ])),
  fixture('finding-11', 'percent-in-stretched-item', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', { width: 100 }, [n('c', { width: 50, height: '50%' })]),
  ]), { note: 'The parent is stretched, which the engine re-resolves. Browsers treat a stretched item as definite.' }),
  fixture('finding-11', 'percent-max-width-in-shrink-to-fit', n('root', { alignItems: 'flex-start', width: 300, height: 200 }, [
    n('r', undefined, [n('c', { maxWidth: '50%', width: 200, height: 20 }), n('d', { width: 100, height: 20 })]),
  ])),
  fixture('finding-11', 'percent-width-in-wrapped-auto-item', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 300, height: 100 }, [
    n('r', { height: 40 }, [n('c', { width: '100%', height: 20 })]),
    box('s', 120, 40),
  ])),
  fixture('finding-11', 'percent-width-in-definite-item', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('r', { width: 100, height: 60 }, [n('c', { width: '50%', height: 20 })]),
  ]), { note: 'Control: the container width is definite.' }),
]

const f14: Fixture[] = [
  fixture('finding-14', 'row-stretch-width-and-ratio', n('root', { flexDirection: 'row', alignItems: 'stretch', width: 300, height: 100 }, [
    n('a', { width: 50, aspectRatio: 2 }),
  ]), { note: 'Predicted: ratio gives height 25 and wins over stretch to 100.' }),
  fixture('finding-14', 'row-stretch-height-and-ratio', n('root', { flexDirection: 'row', alignItems: 'stretch', width: 300, height: 100 }, [
    n('a', { height: 50, aspectRatio: 2 }),
  ])),
  fixture('finding-14', 'row-stretch-ratio-only', n('root', { flexDirection: 'row', alignItems: 'stretch', width: 300, height: 100 }, [
    n('a', { aspectRatio: 2 }),
  ])),
  fixture('finding-14', 'row-flex-start-width-and-ratio', n('root', { flexDirection: 'row', alignItems: 'flex-start', width: 300, height: 100 }, [
    n('a', { width: 50, aspectRatio: 2 }),
  ]), { note: 'Control: no stretch.' }),
  fixture('finding-14', 'column-stretch-height-and-ratio', n('root', { flexDirection: 'column', alignItems: 'stretch', width: 300, height: 400 }, [
    n('a', { height: 50, aspectRatio: 2 }),
  ])),
  fixture('finding-14', 'column-stretch-ratio-only', n('root', { flexDirection: 'column', alignItems: 'stretch', width: 300, height: 400 }, [
    n('a', { aspectRatio: 2 }),
  ])),
  fixture('finding-14', 'row-grow-with-ratio', n('root', { flexDirection: 'row', alignItems: 'stretch', width: 300, height: 100 }, [
    n('a', { flexGrow: 1, aspectRatio: 2 }),
  ])),
  fixture('finding-14', 'row-alignself-stretch-width-and-ratio', n('root', { flexDirection: 'row', alignItems: 'center', width: 300, height: 100 }, [
    n('a', { width: 50, aspectRatio: 2, alignSelf: 'stretch' }),
  ])),
  fixture('finding-14', 'row-stretch-ratio-with-max-height', n('root', { flexDirection: 'row', alignItems: 'stretch', width: 300, height: 100 }, [
    n('a', { width: 100, aspectRatio: 1, maxHeight: 40 }),
  ])),
  fixture('finding-14', 'row-stretch-ratio-percent-width', n('root', { flexDirection: 'row', alignItems: 'stretch', width: 300, height: 100 }, [
    n('a', { width: '50%', aspectRatio: 3 }),
  ])),
  fixture('finding-14', 'standalone-ratio-percent-width-column', n('root', { width: 300 }, [
    n('a', { width: '50%', aspectRatio: 1.5, alignSelf: 'flex-start' }),
  ])),
]

// Q8: does `min-width: 0` in the web reset make browsers shrink as the engine does? Items with content have an automatic
// minimum size in browsers. Each pair is the same tree; the second one drops the reset's minimum sizes.
const reset = (name: string, root: Fixture['root']): Fixture[] => [
  fixture('reset', name, root),
  fixture('reset', `${name}-browser-auto-min`, root, { webResetWithoutMinSize: true, note: 'Web only: reset without min-width and min-height 0.' }),
]
const f1: Fixture[] = [
  ...reset('row-items-with-wide-content', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    n('a', { flexShrink: 1, height: 30 }, [box('a1', 150, 10)]), n('b', { flexShrink: 1, height: 30 }, [box('b1', 150, 10)]),
  ])),
  ...reset('column-items-with-tall-content', n('root', { width: 100, height: 200 }, [
    n('a', { flexShrink: 1, width: 50 }, [box('a1', 10, 150)]), n('b', { flexShrink: 1, width: 50 }, [box('b1', 10, 150)]),
  ])),
  ...reset('row-leaf-boxes-equal-shrink', n('root', { flexDirection: 'row', width: 300, height: 50 }, [
    box('a', 200, 20, { flexShrink: 1 }), box('b', 200, 20, { flexShrink: 1 }),
  ])),
  ...reset('row-leaf-boxes-unequal-shrink', n('root', { flexDirection: 'row', width: 300, height: 50 }, [
    box('a', 100, 20, { flexShrink: 1 }), box('b', 200, 20, { flexShrink: 1 }), box('c', 300, 20, { flexShrink: 1 }),
  ])),
  ...reset('row-flex-grow-item-with-content', n('root', { flexDirection: 'row', width: 100, height: 50 }, [
    n('a', { flexGrow: 1, flexShrink: 1, height: 30 }, [box('a1', 150, 10)]), box('b', 40, 30),
  ])),
  ...reset('auto-width-item-in-row-with-content', n('root', { flexDirection: 'row', width: 120, height: 50 }, [
    n('a', { flexShrink: 1, height: 30 }, [box('a1', 200, 10)]),
  ])),
  ...reset('item-with-content-and-min-width', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    n('a', { flexShrink: 1, minWidth: 40, height: 30 }, [box('a1', 150, 10)]), n('b', { flexShrink: 1, height: 30 }, [box('b1', 150, 10)]),
  ])),
]

export default [...f1, ...f3, ...f4, ...f11, ...f14]
