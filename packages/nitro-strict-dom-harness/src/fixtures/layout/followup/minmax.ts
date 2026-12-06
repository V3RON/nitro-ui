import type { WebStyle } from '../../../fixture'
import { box, fixture, n } from '../helpers'

// Follow-up group v2-minmax: percent min/max, column direction, min greater than max, with wrap and gap.
const g = 'v2-minmax'
const row = (width: number, height: number, children: ReturnType<typeof box>[], extra: WebStyle = {}) =>
  n('root', { flexDirection: 'row', width: width, height: height, ...extra }, children)
const col = (width: number, height: number, children: ReturnType<typeof box>[], extra: WebStyle = {}) =>
  n('root', { width: width, height: height, ...extra }, children)

export default [
  fixture(g, 'percent-min-width-grow', row(317, 50, [
    box('a', 20, 20, { flexGrow: 1, minWidth: '50%' }), box('b', 20, 20, { flexGrow: 1 }), box('c', 20, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'percent-max-width-grow', row(317, 50, [
    box('a', 20, 20, { flexGrow: 1, maxWidth: '20%' }), box('b', 20, 20, { flexGrow: 1, maxWidth: '37%' }), box('c', 20, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'percent-min-width-shrink', row(251, 50, [
    box('a', 200, 20, { flexShrink: 1, minWidth: '70%' }), box('b', 200, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'percent-max-width-shrink-base-clamped', row(251, 50, [
    box('a', 200, 20, { flexShrink: 1, maxWidth: '33.333%' }), box('b', 200, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'percent-min-height-column-grow', col(100, 317, [
    box('a', 20, 20, { flexGrow: 1, minHeight: '50%' }), box('b', 20, 20, { flexGrow: 1 }), box('c', 20, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'percent-max-height-column-grow', col(100, 317, [
    box('a', 20, 20, { flexGrow: 1, maxHeight: '20%' }), box('b', 20, 20, { flexGrow: 1, maxHeight: '37%' }), box('c', 20, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'column-max-height-grow', col(100, 251, [
    box('a', 20, 30, { flexGrow: 1, maxHeight: 60 }), box('b', 20, 30, { flexGrow: 2 }), box('c', 20, 30, { flexGrow: 1, maxHeight: 40 }),
  ])),
  fixture(g, 'column-min-height-grow-freeze', col(100, 251, [
    box('a', 20, 10, { flexGrow: 1, minHeight: 120 }), box('b', 20, 10, { flexGrow: 1 }), box('c', 20, 10, { flexGrow: 2 }),
  ]), { note: 'a violates its minimum after the first distribution, so it is frozen and the rest is redistributed.' }),
  fixture(g, 'column-min-height-shrink', col(100, 251, [
    box('a', 20, 200, { flexShrink: 1, minHeight: 150 }), box('b', 20, 200, { flexShrink: 1 }), box('c', 20, 100, { flexShrink: 2 }),
  ])),
  fixture(g, 'column-max-height-shrink-base-clamped', col(100, 251, [
    box('a', 20, 300, { flexShrink: 1, maxHeight: 90 }), box('b', 20, 200, { flexShrink: 1 }),
  ])),
  fixture(g, 'shrink-three-with-floors', row(251, 50, [
    box('a', 150, 20, { flexShrink: 1, minWidth: 100 }), box('b', 150, 20, { flexShrink: 2, minWidth: 60 }), box('c', 150, 20, { flexShrink: 1 }),
  ]), { note: 'Two items hit their floors in different rounds of the freeze loop.' }),
  fixture(g, 'row-cross-max-height-stretch', row(317, 251, [
    n('a', { width: 50, maxHeight: '50%' }), n('b', { width: 50, maxHeight: 77 }), n('c', { width: 50 }),
  ]), { note: 'maxHeight caps the stretched cross size; the item then sits at the start.' }),
  fixture(g, 'row-cross-min-height-stretch', row(317, 51, [
    n('a', { width: 50, minHeight: '50%' }), n('b', { width: 50, minHeight: 80 }),
  ]), { note: 'minHeight larger than the container overflows it.' }),
  fixture(g, 'row-cross-max-height-align-center', row(317, 251, [
    n('a', { width: 50, maxHeight: 77, alignSelf: 'stretch' }), box('b', 50, 33, { alignSelf: 'center' }),
  ], { alignItems: 'center' })),
  fixture(g, 'min-greater-than-max-grow', row(300, 50, [
    box('a', 20, 20, { flexGrow: 1, minWidth: 120, maxWidth: 80 }), box('b', 20, 20, { flexGrow: 1 }),
  ]), { note: 'CSS: min wins over max.' }),
  fixture(g, 'min-greater-than-max-shrink', row(251, 50, [
    box('a', 200, 20, { flexShrink: 1, minWidth: 150, maxWidth: 90 }), box('b', 200, 20, { flexShrink: 1 }),
  ])),
  fixture(g, 'min-greater-than-max-percent', row(317, 50, [
    box('a', 20, 20, { flexGrow: 1, minWidth: '60%', maxWidth: '30%' }), box('b', 20, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'min-greater-than-max-height-column', col(100, 251, [
    box('a', 20, 30, { flexGrow: 1, minHeight: 100, maxHeight: 50 }), box('b', 20, 30, { flexGrow: 1 }),
  ])),
  fixture(g, 'min-greater-than-max-fixed-size', row(317, 100, [
    box('a', 100, 40, { minWidth: 150, maxWidth: 60, minHeight: 70, maxHeight: 20 }),
  ])),
  fixture(g, 'wrap-minmax-gap-7', n('root', { flexDirection: 'row', flexWrap: 'wrap', gap: 7, width: 317, height: 200 }, [
    box('a', 50, 20, { flexGrow: 1, minWidth: 60, maxWidth: 90 }), box('b', 50, 20, { flexGrow: 1, minWidth: 60, maxWidth: 90 }),
    box('c', 50, 20, { flexGrow: 1, minWidth: 60, maxWidth: 90 }), box('d', 50, 20, { flexGrow: 1, minWidth: 60, maxWidth: 90 }),
    box('e', 50, 20, { flexGrow: 1, minWidth: 60, maxWidth: 90 }),
  ])),
  fixture(g, 'wrap-column-minmax-gap-7', n('root', { flexDirection: 'column', flexWrap: 'wrap', gap: 7, width: 251, height: 130 }, [
    box('a', 40, 30, { flexGrow: 1, minHeight: 40, maxHeight: 60 }), box('b', 40, 30, { flexGrow: 1, minHeight: 40, maxHeight: 60 }),
    box('c', 40, 30, { flexGrow: 1, minHeight: 40, maxHeight: 60 }), box('d', 40, 30, { flexGrow: 1, minHeight: 40, maxHeight: 60 }),
  ])),
  fixture(g, 'gap-7-shrink-min', row(317, 50, [
    box('a', 150, 20, { flexShrink: 1, minWidth: 120 }), box('b', 150, 20, { flexShrink: 1 }), box('c', 150, 20, { flexShrink: 1, minWidth: 100 }),
  ], { gap: 7 })),
  fixture(g, 'gap-7-grow-max', row(317, 50, [
    box('a', 20, 20, { flexGrow: 1, maxWidth: 50 }), box('b', 20, 20, { flexGrow: 1 }), box('c', 20, 20, { flexGrow: 1, maxWidth: 40 }),
  ], { gap: 7 })),
  fixture(g, 'column-gap-7-shrink-max', col(100, 251, [
    box('a', 20, 150, { flexShrink: 1, maxHeight: 100 }), box('b', 20, 150, { flexShrink: 1 }), box('c', 20, 150, { flexShrink: 1, minHeight: 90 }),
  ], { gap: 7 })),
  fixture(g, 'percent-min-in-auto-width-item', n('root', { flexDirection: 'row', width: 317, height: 100 }, [
    n('m', undefined, [n('c', { width: 20, height: 20, minWidth: '50%' }), n('d', { width: 100, height: 20 })]),
  ]), { note: 'Percent min against an auto-width parent, main-axis shrink-to-fit.' }),
]
