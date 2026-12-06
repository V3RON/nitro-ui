import { box, fixture, n } from './helpers'
import type { WebStyle } from '../../fixture'

const g = 'direction'
const items = () => [box('a', 50, 40), box('b', 60, 30), box('c', 40, 50)]
const container = (style: WebStyle) => n('root', { width: 300, height: 200, ...style }, items())

const g2 = 'wrap'
const wrapItems = (count: number, width: number, heights?: number[]) =>
  Array.from({ length: count }, (_, i) => box(`i${i}`, width, heights?.[i] ?? 30))

export default [
  fixture(g, 'row', container({ flexDirection: 'row' })),
  fixture(g, 'row-reverse', container({ flexDirection: 'row-reverse' })),
  fixture(g, 'column', container({ flexDirection: 'column' })),
  fixture(g, 'column-reverse', container({ flexDirection: 'column-reverse' })),
  fixture(g, 'row-reverse-justify-flex-start', container({ flexDirection: 'row-reverse', justifyContent: 'flex-start' })),
  fixture(g, 'column-reverse-justify-center', container({ flexDirection: 'column-reverse', justifyContent: 'center' })),
  fixture(g2, 'two-lines', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 200, height: 200 }, wrapItems(4, 80))),
  fixture(g2, 'three-lines', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 200, height: 200 }, wrapItems(5, 80))),
  fixture(g2, 'auto-height-lines-differ', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 200 }, [
    box('a', 80, 10), box('b', 80, 40), box('c', 80, 20), box('d', 80, 25), box('e', 80, 5),
  ])),
  fixture(g2, 'stretch-in-lines', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 200, height: 200 }, [
    n('a', { width: 80 }), n('b', { width: 80, height: 40 }), n('c', { width: 80 }), n('d', { width: 80, height: 20 }),
  ])),
  fixture(g2, 'wrap-reverse', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', width: 200, height: 200 }, wrapItems(5, 80))),
  fixture(g2, 'row-reverse-wrap', n('root', { flexDirection: 'row-reverse', flexWrap: 'wrap', width: 200, height: 200 }, wrapItems(5, 80))),
  fixture(g2, 'column-wrap', n('root', { flexDirection: 'column', flexWrap: 'wrap', width: 200, height: 100 }, [
    box('a', 40, 40), box('b', 60, 40), box('c', 50, 40), box('d', 30, 40), box('e', 70, 40),
  ])),
  fixture(g2, 'wrap-justify-center', n('root', { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', width: 200, height: 200 }, wrapItems(5, 80))),
  fixture(g2, 'wrap-align-items-center', n('root', { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', width: 200, height: 200 }, [
    box('a', 80, 10), box('b', 80, 40), box('c', 80, 20), box('d', 80, 25),
  ])),
  fixture(g2, 'single-item-wider-than-line', n('root', { flexDirection: 'row', flexWrap: 'wrap', width: 100, height: 200 }, [
    box('a', 150, 30), box('b', 40, 30), box('c', 40, 30),
  ])),
]
