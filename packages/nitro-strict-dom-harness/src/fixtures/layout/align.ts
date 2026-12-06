import { alignValues, box, fixture, n } from './helpers'

const g = 'align'
const autoItem = (id: string, width: number) => n(id, { width: width }, [box(`${id}-inner`, 20, 40)])

export default [
  ...alignValues.map((value) =>
    fixture(g, `items-${value}-row`, n('root', { flexDirection: 'row', alignItems: value, width: 300, height: 120 }, [
      box('a', 50, 30), autoItem('b', 50), box('c', 50, 60),
    ])),
  ),
  ...alignValues.map((value) =>
    fixture(g, `items-${value}-column`, n('root', { flexDirection: 'column', alignItems: value, width: 200, height: 300 }, [
      box('a', 50, 30), n('b', { height: 30 }, [box('b-inner', 80, 10)]), box('c', 120, 30),
    ])),
  ),
  fixture(g, 'self-all-row', n('root', { flexDirection: 'row', alignItems: 'center', width: 300, height: 120 }, [
    box('auto', 40, 30, { alignSelf: 'auto' }),
    box('start', 40, 30, { alignSelf: 'flex-start' }),
    box('end', 40, 30, { alignSelf: 'flex-end' }),
    box('center', 40, 30, { alignSelf: 'center' }),
    n('stretch', { width: 40, alignSelf: 'stretch' }),
  ])),
  fixture(g, 'self-all-column', n('root', { flexDirection: 'column', alignItems: 'flex-end', width: 200, height: 300 }, [
    box('auto', 40, 30, { alignSelf: 'auto' }),
    box('start', 40, 30, { alignSelf: 'flex-start' }),
    box('end', 40, 30, { alignSelf: 'flex-end' }),
    box('center', 40, 30, { alignSelf: 'center' }),
    n('stretch', { height: 30, alignSelf: 'stretch' }),
  ])),
  fixture(g, 'stretch-with-margins', n('root', { flexDirection: 'row', width: 300, height: 120 }, [
    n('a', { width: 50, marginTop: 10, marginBottom: 20 }),
    n('b', { width: 50, margin: 7 }),
  ])),
  fixture(g, 'stretch-clamped-by-max', n('root', { flexDirection: 'row', width: 300, height: 120 }, [
    n('a', { width: 50, maxHeight: 60 }),
    n('b', { width: 50, minHeight: 20 }),
  ])),
  fixture(g, 'center-odd-sizes', n('root', { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: 201, height: 101 }, [
    box('a', 51, 21),
  ])),
]
