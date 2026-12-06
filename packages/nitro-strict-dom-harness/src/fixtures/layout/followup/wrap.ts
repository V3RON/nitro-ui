import type { WebStyle } from '../../../fixture'
import { box, fixture, n } from '../helpers'

// Follow-up group v2-wrap: the wrap gaps the reviewer listed. Fractional container sizes (317, 251) on purpose.
const g = 'v2-wrap'
const heights = [10, 40, 20, 35, 5, 28]
const lines = (count: number, width: number, extra?: (i: number) => WebStyle) =>
  Array.from({ length: count }, (_, i) => box(`i${i}`, width, heights[i % heights.length]!, extra?.(i)))

export default [
  fixture(g, 'wrap-reverse-unequal-heights-definite', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', width: 317, height: 251 }, lines(6, 100))),
  fixture(g, 'wrap-reverse-unequal-heights-auto', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', width: 317 }, lines(6, 100))),
  fixture(g, 'wrap-reverse-unequal-gap-7', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', gap: 7, width: 317, height: 251 }, lines(6, 93))),
  fixture(g, 'wrap-reverse-align-items-center', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', alignItems: 'center', width: 317, height: 251 }, lines(6, 100))),
  fixture(g, 'wrap-reverse-align-items-flex-end', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', alignItems: 'flex-end', width: 317, height: 251 }, lines(6, 100))),
  fixture(g, 'wrap-reverse-grow-justify-end', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', justifyContent: 'flex-end', width: 317, height: 251 }, lines(5, 90, (i) => (i === 3 ? { flexGrow: 1 } : {})))),
  fixture(g, 'wrap-auto-margin-main', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 317, height: 251 }, [
    box('a', 100, 20), box('b', 100, 30, { marginLeft: 'auto' }), box('c', 100, 25), box('d', 60, 15, { marginLeft: 'auto', marginRight: 'auto' }), box('e', 90, 40, { marginRight: 'auto' }),
  ])),
  fixture(g, 'wrap-auto-margin-cross', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 317, height: 251 }, [
    box('a', 100, 20), box('b', 100, 50, { marginTop: 'auto' }), box('c', 100, 25, { marginBlock: 'auto' }), box('d', 100, 15, { marginBottom: 'auto' }), box('e', 100, 40, { marginTop: 'auto' }),
  ])),
  fixture(g, 'wrap-auto-margin-reverse', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', width: 317, height: 251 }, [
    box('a', 100, 20, { marginTop: 'auto' }), box('b', 100, 50, { marginLeft: 'auto' }), box('c', 100, 25, { marginBlock: 'auto' }), box('d', 100, 15), box('e', 100, 40, { marginLeft: 'auto', marginRight: 'auto' }),
  ])),
  fixture(g, 'wrap-minmax-items-grow', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 251, height: 200 }, [
    box('a', 50, 20, { flexGrow: 1, minWidth: 120 }), box('b', 50, 20, { flexGrow: 1, maxWidth: 70 }), box('c', 50, 20, { flexGrow: 1, minWidth: 90 }),
    box('d', 50, 20, { flexGrow: 2, maxWidth: 80 }), box('e', 50, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'wrap-minmax-items-percent', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 317, height: 200 }, [
    box('a', 50, 20, { flexGrow: 1, minWidth: '40%' }), box('b', 50, 20, { flexGrow: 1, maxWidth: '20%' }), box('c', 50, 20, { flexGrow: 1, minWidth: '30%' }), box('d', 50, 20, { flexGrow: 1 }),
  ])),
  fixture(g, 'wrap-min-width-forces-line-break', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 251, height: 200 }, [
    box('a', 40, 20, { minWidth: 100 }), box('b', 40, 20, { minWidth: 100 }), box('c', 40, 20, { minWidth: 100 }), box('d', 40, 20),
  ]), { note: 'Line breaking uses the hypothetical (clamped) main size, so minWidth 100 gives two items per line.' }),
  fixture(g, 'wrap-margins-at-line-break', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 251, height: 251 }, [
    box('a', 77, 20, { marginInline: 7 }), box('b', 77, 20, { marginInline: 7 }), box('c', 77, 20, { marginInline: 7 }), box('d', 77, 20, { marginInline: 7 }),
  ]), { note: 'Outer size 91: two fit in 251, three need 273.' }),
  fixture(g, 'wrap-margins-exact-fit', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 300, height: 100 }, [
    box('a', 90, 20, { margin: 5 }), box('b', 90, 20, { margin: 5 }), box('c', 90, 20, { margin: 5 }), box('d', 90, 20, { margin: 5 }),
  ]), { note: 'Outer sizes sum to exactly the container width on the first line.' }),
  fixture(g, 'wrap-margins-and-gap-line-break', n('root', { flexDirection: 'row', flexWrap: 'wrap', gap: 7, width: 251, height: 251 }, [
    box('a', 60, 20, { margin: 4 }), box('b', 60, 20, { margin: 4 }), box('c', 60, 20, { margin: 4 }), box('d', 60, 30, { margin: 4 }), box('e', 60, 20, { margin: 4 }),
  ])),
  fixture(g, 'wrap-percent-margins-line-break', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 317, height: 251 }, [
    box('a', 80, 20, { marginInline: '5%' }), box('b', 80, 20, { marginInline: '5%' }), box('c', 80, 20, { marginInline: '5%' }), box('d', 80, 20, { marginInline: '5%' }),
  ])),
  ...(['space-between', 'space-around', 'space-evenly'] as const).map((value) =>
    fixture(g, `wrap-${value}-overflowing-line`, n('root', { flexDirection: 'row', flexWrap: 'wrap', justifyContent: value, width: 251, height: 251 }, [
      box('a', 300, 20), box('b', 100, 30), box('c', 100, 30), box('d', 280, 25),
    ]), { note: 'Lines one and three hold a single item wider than the container (finding 3 inside a wrapped line).' }),
  ),
  fixture(g, 'wrap-space-between-two-in-line', n('root', { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', width: 251, height: 251 }, [
    box('a', 100, 20), box('b', 100, 30), box('c', 61, 30), box('d', 77, 25), box('e', 61, 25),
  ]), { note: 'Control: lines with positive free space.' }),
  fixture(g, 'wrap-column-auto-width', n('root', { alignItems: 'flex-start' }, [
    n('cont', { flexDirection: 'column', flexWrap: 'wrap', height: 100 }, [
      box('a', 40, 40), box('b', 60, 40), box('c', 50, 40), box('d', 30, 40), box('e', 70, 40),
    ]),
  ]), { note: 'Auto-width column wrap container: its width is the sum of the column widths in CSS.' }),
  fixture(g, 'wrap-column-auto-width-gap-7', n('root', { alignItems: 'flex-start' }, [
    n('cont', { flexDirection: 'column', flexWrap: 'wrap', gap: 7, height: 101 }, [
      box('a', 40, 40), box('b', 60, 40), box('c', 50, 40), box('d', 30, 40), box('e', 70, 40),
    ]),
  ])),
  fixture(g, 'wrap-column-reverse-auto-width', n('root', { alignItems: 'flex-start' }, [
    n('cont', { flexDirection: 'column-reverse', flexWrap: 'wrap', height: 100 }, [
      box('a', 40, 40), box('b', 60, 40), box('c', 50, 40), box('d', 30, 40), box('e', 70, 40),
    ]),
  ])),
  fixture(g, 'wrap-column-wrap-reverse-auto-width', n('root', { alignItems: 'flex-start' }, [
    n('cont', { flexDirection: 'column', flexWrap: 'wrap-reverse', height: 100 }, [
      box('a', 40, 40), box('b', 60, 40), box('c', 50, 40), box('d', 30, 40), box('e', 70, 40),
    ]),
  ])),
  fixture(g, 'wrap-column-auto-width-grow', n('root', { alignItems: 'flex-start' }, [
    n('cont', { flexDirection: 'column', flexWrap: 'wrap', height: 100 }, [
      box('a', 40, 30, { flexGrow: 1 }), box('b', 60, 30, { flexGrow: 1 }), box('c', 50, 30, { flexGrow: 1 }), box('d', 30, 30), box('e', 70, 30, { flexGrow: 2 }),
    ]),
  ])),
  // alignContent is not on the `layout` prop (hard-coded flex-start in Node.cpp), so only the default can be measured.
  fixture(g, 'lines-unequal-container-taller-default-content', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 317, height: 251 }, [
    box('a', 150, 10), box('b', 150, 60), box('c', 100, 25), box('d', 100, 5), box('e', 100, 45),
  ]), { note: 'align-content default (flex-start on both sides): lines pack at the start.' }),
  fixture(g, 'lines-unequal-wrap-reverse-container-taller', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', width: 317, height: 251 }, [
    box('a', 150, 10), box('b', 150, 60), box('c', 100, 25), box('d', 100, 5), box('e', 100, 45),
  ]), { note: 'align-content flex-start with wrap-reverse: lines pack at the cross start, which is the bottom.' }),
  fixture(g, 'lines-unequal-stretch-items-taller', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 317, height: 251 }, [
    n('a', { width: 150, height: 10 }), n('b', { width: 150 }, [box('b1', 20, 60)]), n('cont', { width: 100 }), n('d', { width: 100, height: 5 }), n('e', { width: 100 }, [box('e1', 20, 45)]),
  ])),
  fixture(g, 'lines-unequal-column-wrap-taller-container', n('root', { flexDirection: 'column', flexWrap: 'wrap', width: 251, height: 130 }, [
    box('a', 40, 60), box('b', 70, 60), box('c', 50, 40), box('d', 30, 90), box('e', 20, 30),
  ])),
]
