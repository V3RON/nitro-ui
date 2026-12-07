import type { Fixture, WebStyle } from '../../../fixture'
import { box, fixture, n, txt } from '../helpers'
import text from './text'

// Milestone 07a (spec 07 findings 4, 17, 18, 19): the cases the spike's fixtures did not cover, written before the engine
// patches so each one is a known difference first and is "fixed" afterwards. Groups are named `v3-*`.
//
// - v3-minmax: finding 17 with an indefinite constraint, where `ApplyMinMaxToConstraints` used to pass at-most `max` and ignore a larger `min`.
// - v3-absolute: findings 18 and 19 per axis, with asymmetric padding, and the cases the spec says must keep matching.
// - v3-shrink: finding 4 with min violations, percent padding, margins, wrapping and reversed rows.

const abs = (id: string, style: WebStyle) => n(id, { position: 'absolute', ...style })
const asym: WebStyle = { width: 317, height: 251, paddingLeft: 30, paddingRight: 10, paddingTop: 20, paddingBottom: 50, borderWidth: 5 }

const minmax: Fixture[] = [
  // The vertical constraint of a child of a scroll container is indefinite (the binding gives it `max-content`).
  fixture('v3-minmax', 'scroll-child-min-over-max-grow', n('root', { width: 200, height: 300, overflow: 'scroll' }, [
    n('c', { minHeight: 120, maxHeight: 80, width: 100 }, [n('g', { flexGrow: 1, width: 50 })]),
  ]), { note: 'Browsers: c is 120 high and g fills it. An indefinite constraint used to hand c at-most 80.' }),
  fixture('v3-minmax', 'scroll-child-min-over-max-row-grow', n('root', { width: 200, height: 300, overflow: 'scroll' }, [
    n('c', { minHeight: 120, maxHeight: 80, width: 100, flexDirection: 'row' }, [n('g', { flexGrow: 1, height: 20 }), box('h', 20, 20)]),
  ]), { note: 'As above with a row: g fills the width and c is 120 high.' }),
  fixture('v3-minmax', 'scroll-child-max-only', n('root', { width: 200, height: 300, overflow: 'scroll' }, [
    n('c', { maxHeight: 80, width: 100 }, [box('a', 40, 150)]),
  ]), { note: 'Control: only a max, the content overflows.' }),
  fixture('v3-minmax', 'scroll-child-min-only', n('root', { width: 200, height: 300, overflow: 'scroll' }, [
    n('c', { minHeight: 120, width: 100 }, [n('g', { flexGrow: 1, width: 50 })]),
  ]), { note: 'Control: only a min.' }),
  // A row parent gives a flex item of the web-sizing renderer an indefinite width; View gets at-most.
  fixture('v3-minmax', 'row-item-min-over-max-grow', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('c', { minWidth: 120, maxWidth: 80, flexDirection: 'row', height: 50 }, [n('g', { flexGrow: 1, height: 20 })]),
  ]), { note: 'Browsers: c is 120 wide and g fills it.' }),
  // The gap `ApplyMinMaxToConstraints` had: with an indefinite constraint it passed at-most `max`, so content that depends on the
  // width (wrapping lines, text) could be laid out at `max` although the box ends up `min` wide.
  fixture('v3-minmax', 'row-item-min-over-max-wrap', n('root', { flexDirection: 'row', width: 300, height: 100, alignItems: 'flex-start' }, [
    n('c', { minWidth: 120, maxWidth: 80, flexDirection: 'row', flexWrap: 'wrap' }, [box('a', 50, 20), box('b', 50, 20), box('d', 50, 20)]),
  ]), { note: 'Browsers: c is 120 wide, two boxes on the first line, one on the second (40 high).' }),
  fixture('v3-minmax', 'row-item-min-over-max-text', n('root', { flexDirection: 'row', width: 300, height: 100, alignItems: 'flex-start' }, [
    n('c', { minWidth: 120, maxWidth: 80 }, [txt('t', 'word word word word word')]),
  ]), { note: 'Browsers: c is 120 wide and the text wraps at 120: three lines (36).' }),
  fixture('v3-minmax', 'column-item-min-over-max-grow', n('root', { width: 200, height: 300 }, [
    n('c', { minHeight: 120, maxHeight: 80, width: 100 }, [n('g', { flexGrow: 1, width: 50 })]),
  ]), { note: 'Browsers: c is 120 high and g fills it.' }),
  fixture('v3-minmax', 'percent-min-over-max-fixed-parent', n('root', { width: 200, height: 300 }, [
    n('c', { minHeight: '50%', maxHeight: '20%', width: 100 }, [n('g', { flexGrow: 1, width: 50 })]),
  ]), { note: 'Browsers: c is 150 high (min 50% of 300 wins over 20%).' }),
  fixture('v3-minmax', 'min-equals-max', n('root', { width: 200, height: 300 }, [n('c', { minHeight: 80, maxHeight: 80, width: 100 }, [box('a', 40, 200)])]), { note: 'Control: min equal to max.' }),
]

const absolute: Fixture[] = [
  // Finding 18: auto margins.
  fixture('v3-absolute', 'auto-margins-max-width-stretch', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, left: 0, right: 0, height: 40, maxWidth: 101, marginInline: 'auto' }),
  ]), { note: 'Browsers: a stretches to the insets, is clamped to 101 and the auto margins centre it.' }),
  fixture('v3-absolute', 'auto-margins-negative-free-space', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, left: 0, right: 0, width: 400, height: 40, marginInline: 'auto' }),
  ]), { note: 'Browsers: the start margin is 0 and a overflows to the right.' }),
  fixture('v3-absolute', 'auto-margins-negative-free-space-row-reverse', n('root', { width: 317, height: 251, flexDirection: 'row-reverse' }, [
    abs('a', { top: 10, left: 0, right: 0, width: 400, height: 40, marginInline: 'auto' }),
  ]), { note: 'The text direction is left to right, so the start margin is 0 although the row runs right to left.' }),
  fixture('v3-absolute', 'auto-margins-negative-free-space-vertical', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 0, bottom: 0, left: 10, width: 40, height: 401, marginTop: 'auto', marginBottom: 'auto' }),
  ]), { note: 'The vertical axis with more height than space: browsers give both margins the same negative value, unlike the horizontal axis. The free space is even, so the position is whole.' }),
  fixture('v3-absolute', 'auto-margins-negative-free-space-column-reverse', n('root', { width: 317, height: 251, flexDirection: 'column-reverse' }, [
    abs('a', { top: 0, bottom: 0, left: 0, right: 0, width: 400, height: 301, margin: 'auto' }),
  ]), { note: 'Both axes at once in a reversed column.' }),
  fixture('v3-absolute', 'auto-margin-right-only', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, left: 20, right: 0, width: 101, height: 40, marginRight: 'auto' }),
  ]), { note: 'Browsers: the right margin takes the rest, a stays at 20.' }),
  fixture('v3-absolute', 'auto-margins-without-end-inset', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, left: 10, width: 101, height: 40, marginInline: 'auto' }),
  ]), { note: 'Browsers: with only left set the auto margins are 0 and a sits at 10.' }),
  fixture('v3-absolute', 'auto-margins-without-insets', n('root', { width: 317, height: 251 }, [
    abs('a', { width: 101, height: 40, margin: 'auto' }),
  ]), { note: 'Browsers: no insets, so the auto margins are 0 and a is at its static position.' }),
  fixture('v3-absolute', 'auto-margins-percent-size-and-insets', n('root', { width: 317, height: 251 }, [
    abs('a', { top: '10%', bottom: '10%', left: '10%', right: '10%', width: '50%', height: '40%', margin: 'auto' }),
  ]), { note: 'Browsers: centred between percent insets.' }),
  fixture('v3-absolute', 'auto-margins-with-fixed-margin-and-padded-parent', n('root', { ...asym }, [
    abs('a', { top: 0, bottom: 0, left: 0, right: 0, width: 101, height: 61, marginLeft: 7, marginRight: 'auto', marginTop: 'auto', marginBottom: 5 }),
  ]), { note: 'One auto margin per axis next to a fixed one, in a parent with asymmetric padding.' }),
  fixture('v3-absolute', 'auto-margins-two-children', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 0, bottom: 0, left: 0, right: 0, width: 101, height: 61, margin: 'auto' }),
    abs('b', { top: 0, bottom: 0, left: 0, right: 0, width: 51, height: 31, margin: 'auto' }),
  ])),
  fixture('v3-absolute', 'auto-margins-in-nested-absolute', n('root', { width: 317, height: 251 }, [
    n('m', { position: 'absolute', top: 20, left: 20, width: 200, height: 150, padding: 10 }, [
      abs('a', { top: 0, bottom: 0, left: 0, right: 0, width: 51, height: 31, margin: 'auto' }),
    ]),
  ])),
  // Finding 19: static position, per axis, asymmetric padding.
  ...(['flex-start', 'flex-end', 'center'] as const).map((value) =>
    fixture('v3-absolute', `static-position-asymmetric-padding-${value}`, n('root', { ...asym, justifyContent: value, alignItems: value }, [abs('abs', { width: 51, height: 31 })])),
  ),
  ...(['flex-start', 'flex-end', 'center'] as const).map((value) =>
    fixture('v3-absolute', `static-position-top-only-${value}`, n('root', { ...asym, justifyContent: value, alignItems: value }, [abs('abs', { top: 10, width: 51, height: 31 })]), {
      note: 'Per axis: y is the inset, x is still the static position inside the padding.',
    }),
  ),
  ...(['flex-start', 'flex-end', 'center'] as const).map((value) =>
    fixture('v3-absolute', `static-position-left-only-${value}`, n('root', { ...asym, justifyContent: value, alignItems: value }, [abs('abs', { left: 10, width: 51, height: 31 })])),
  ),
  fixture('v3-absolute', 'static-position-bottom-right-only-end', n('root', { ...asym, justifyContent: 'flex-end', alignItems: 'flex-end' }, [
    abs('a', { bottom: 10, width: 51, height: 31 }), abs('b', { right: 10, width: 51, height: 31 }),
  ])),
  fixture('v3-absolute', 'static-position-column-asymmetric-center', n('root', { ...asym, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }, [
    box('flow', 40, 40), abs('abs', { width: 51, height: 31 }),
  ])),
  fixture('v3-absolute', 'static-position-percent-size-asymmetric-center', n('root', { ...asym, justifyContent: 'center', alignItems: 'center' }, [abs('abs', { width: '50%', height: '25%' })])),
  fixture('v3-absolute', 'static-position-margins-asymmetric-padding', n('root', { ...asym, justifyContent: 'center', alignItems: 'center' }, [
    abs('abs', { width: 51, height: 31, marginLeft: 9, marginTop: 4, marginRight: 3, marginBottom: 12 }),
  ])),
  fixture('v3-absolute', 'static-position-row-reverse-asymmetric', n('root', { ...asym, flexDirection: 'row-reverse', justifyContent: 'flex-start', alignItems: 'flex-end' }, [
    abs('abs', { width: 51, height: 31 }),
  ])),
  fixture('v3-absolute', 'static-position-no-padding-control', n('root', { width: 317, height: 251, justifyContent: 'center', alignItems: 'center' }, [abs('abs', { width: 51, height: 31 })])),
  fixture('v3-absolute', 'static-position-border-only-control', n('root', { width: 317, height: 251, borderWidth: 7, justifyContent: 'flex-end', alignItems: 'flex-end' }, [abs('abs', { width: 51, height: 31 })])),
  fixture('v3-absolute', 'static-position-nested-absolute-parent-padding', n('root', { width: 317, height: 251 }, [
    n('m', { position: 'absolute', top: 20, left: 20, width: 200, height: 150, paddingLeft: 30, paddingTop: 10, paddingRight: 5, paddingBottom: 25, justifyContent: 'center', alignItems: 'center' }, [abs('abs', { width: 51, height: 31 })]),
  ])),
]

const shrink: Fixture[] = [
  fixture('v3-shrink', 'padding-and-min-width-violation', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    n('a', { width: 150, flexShrink: 1, padding: 20, minWidth: 120 }), n('b', { width: 150, flexShrink: 1 }),
  ]), { note: 'a is clamped by its min, the rest is shared by the inner base sizes.' }),
  fixture('v3-shrink', 'percent-padding', n('root', { flexDirection: 'row', width: 300, height: 50 }, [
    n('a', { width: 200, flexShrink: 1, padding: '10%' }), n('b', { width: 200, flexShrink: 1 }),
  ])),
  fixture('v3-shrink', 'margins-do-not-weigh', n('root', { flexDirection: 'row', width: 300, height: 50 }, [
    n('a', { width: 150, flexShrink: 1, padding: 15, marginLeft: 10 }), n('b', { width: 150, flexShrink: 1, marginRight: 20 }),
  ])),
  fixture('v3-shrink', 'three-items-different-paddings', n('root', { flexDirection: 'row', width: 330, height: 50 }, [
    n('a', { width: 150, flexShrink: 1, paddingLeft: 30 }), n('b', { width: 150, flexShrink: 1, paddingRight: 10 }), n('c', { width: 150, flexShrink: 1, borderWidth: 12 }),
  ])),
  fixture('v3-shrink', 'row-reverse', n('root', { flexDirection: 'row-reverse', width: 200, height: 50 }, [
    n('a', { width: 150, flexShrink: 1, padding: 20 }), n('b', { width: 150, flexShrink: 1 }),
  ])),
  fixture('v3-shrink', 'column-reverse-padding', n('root', { flexDirection: 'column-reverse', width: 100, height: 200 }, [
    n('a', { height: 150, flexShrink: 1, paddingTop: 20, paddingBottom: 20 }), n('b', { height: 150, flexShrink: 1 }),
  ])),
  fixture('v3-shrink', 'wrapping-line-with-padding', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 200, height: 150 }, [
    n('a', { width: 150, height: 30, flexShrink: 1, padding: 20 }), n('b', { width: 150, height: 30, flexShrink: 1 }),
  ]), { note: 'Wrap breaks the line, so nothing shrinks; a control that the patch does not touch.' }),
  fixture('v3-shrink', 'shrink-factor-two-with-padding', n('root', { flexDirection: 'row', width: 250, height: 50 }, [
    n('a', { width: 150, flexShrink: 2, padding: 20 }), n('b', { width: 150, flexShrink: 1, padding: 5 }),
  ])),
  fixture('v3-shrink', 'grow-and-shrink-mix-with-padding', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    n('a', { width: 150, flexShrink: 1, flexGrow: 1, padding: 20 }), n('b', { width: 150, flexShrink: 1, flexGrow: 1 }), n('c', { width: 50, flexShrink: 0, padding: 10 }),
  ])),
  fixture('v3-shrink', 'no-padding-control', n('root', { flexDirection: 'row', width: 200, height: 50 }, [n('a', { width: 150, flexShrink: 1 }), n('b', { width: 150, flexShrink: 1 })])),
]

// Percent children of a node that is sized by its content (spike 06 found them left out of the content size). Finding 20 with web sizing.
const percent: Fixture[] = [
  fixture('v3-percent', 'row-item-percent-width-child', n('p', { flexDirection: 'row', width: 300, height: 100, alignItems: 'flex-start' }, [
    n('c', undefined, [n('pc', { width: '50%', height: 20 }), box('fix', 100, 30)]),
  ]), { note: 'Browsers: c is 100 wide (the percent child does not count towards it), pc is 50.' }),
  fixture('v3-percent', 'column-item-percent-height-child', n('p', { width: 200, height: 300 }, [
    n('c', undefined, [n('pc', { width: 30, height: '50%' }), box('fix', 40, 100)]),
  ]), { note: 'Browsers: c is 100 high, and the percent height resolves against the used height of c: pc is 50 high.' }),
  fixture('v3-percent', 'row-item-percent-padding-child', n('p', { flexDirection: 'row', width: 300, height: 100, alignItems: 'flex-start' }, [
    n('c', undefined, [n('pc', { width: 40, height: 20, padding: '10%' }), box('fix', 100, 30)]),
  ]), { note: 'Percent padding resolves against the containing block width (c, 100).' }),
]

export default [...minmax, ...absolute, ...shrink, ...text, ...percent] satisfies Fixture[]
