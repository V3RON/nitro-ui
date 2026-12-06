import { box, fixture, n } from './helpers'

const g = 'gap'
const three = () => [box('a', 50, 30), box('b', 50, 30), box('c', 50, 30)]
const five = () => [1, 2, 3, 4, 5].map((i) => box(`i${i}`, 70, 30))

export default [
  fixture(g, 'row-gap', n('root', { flexDirection: 'row', columnGap: 10, width: 300, height: 60 }, three())),
  fixture(g, 'column-gap', n('root', { flexDirection: 'column', rowGap: 10, width: 100, height: 200 }, three())),
  fixture(g, 'gap-shorthand-row', n('root', { flexDirection: 'row', gap: 12, width: 300, height: 60 }, three())),
  fixture(g, 'row-gap-ignored-without-wrap', n('root', { flexDirection: 'row', rowGap: 40, columnGap: 5, width: 300, height: 60 }, three())),
  fixture(g, 'wrap-both-gaps', n('root', { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, columnGap: 14, width: 200, height: 200 }, five())),
  fixture(g, 'wrap-gap-shorthand', n('root', { flexDirection: 'row', flexWrap: 'wrap', gap: 10, width: 200, height: 200 }, five())),
  fixture(g, 'wrap-gap-auto-height', n('root', { flexDirection: 'row', flexWrap: 'wrap', gap: 10, width: 200 }, five())),
  fixture(g, 'percent-both', n('root', { flexDirection: 'row', flexWrap: 'wrap', rowGap: '10%', columnGap: '10%', width: 200, height: 200 }, five())),
  fixture(g, 'percent-column-direction', n('root', { flexDirection: 'column', gap: '10%', width: 100, height: 300 }, three())),
  fixture(g, 'percent-row-gap-indefinite-height', n('root', { flexDirection: 'row', flexWrap: 'wrap', rowGap: '10%', columnGap: 4, width: 200 }, five()), {
    note: 'Percent row-gap against an auto-height container.',
  }),
  fixture(g, 'gap-with-space-between', n('root', { flexDirection: 'row', justifyContent: 'space-between', gap: 10, width: 300, height: 60 }, three())),
  fixture(g, 'gap-with-space-evenly', n('root', { flexDirection: 'row', justifyContent: 'space-evenly', gap: 10, width: 300, height: 60 }, three())),
  fixture(g, 'gap-with-grow', n('root', { flexDirection: 'row', gap: 10, width: 300, height: 60 }, [
    box('a', 20, 30, { flexGrow: 1 }), box('b', 20, 30, { flexGrow: 1 }), box('c', 20, 30),
  ])),
  fixture(g, 'gap-with-shrink', n('root', { flexDirection: 'row', gap: 10, width: 300, height: 60 }, [
    box('a', 200, 30, { flexShrink: 1 }), box('b', 200, 30, { flexShrink: 1 }),
  ])),
]
