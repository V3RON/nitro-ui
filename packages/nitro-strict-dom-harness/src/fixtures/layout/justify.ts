import { box, fixture, justifyValues, n } from './helpers'

const g = 'justify'
const row = (justifyContent: (typeof justifyValues)[number]) =>
  n('root', { flexDirection: 'row', justifyContent, width: 300, height: 60 }, [box('a', 50, 30), box('b', 60, 30), box('c', 40, 30)])

export default [
  ...justifyValues.map((value) => fixture(g, `row-${value}`, row(value))),
  ...justifyValues.map((value) =>
    fixture(g, `column-${value}`, n('root', { justifyContent: value, width: 100, height: 300 }, [box('a', 30, 50), box('b', 30, 60), box('c', 30, 40)])),
  ),
  fixture(g, 'row-center-overflow', n('root', { flexDirection: 'row', justifyContent: 'center', width: 100, height: 40 }, [box('a', 80, 20), box('b', 80, 20)]), { note: 'Negative free space, no gap.' }),
  fixture(g, 'row-flex-end-overflow', n('root', { flexDirection: 'row', justifyContent: 'flex-end', width: 100, height: 40 }, [box('a', 80, 20), box('b', 80, 20)]), { note: 'Negative free space, no gap.' }),
  fixture(g, 'row-reverse-space-between', n('root', { flexDirection: 'row-reverse', justifyContent: 'space-between', width: 300, height: 60 }, [box('a', 50, 30), box('b', 60, 30), box('c', 40, 30)])),
  fixture(g, 'single-item-space-between', n('root', { flexDirection: 'row', justifyContent: 'space-between', width: 300, height: 60 }, [box('a', 50, 30)])),
  fixture(g, 'single-item-space-around', n('root', { flexDirection: 'row', justifyContent: 'space-around', width: 300, height: 60 }, [box('a', 50, 30)])),
  fixture(g, 'single-item-space-evenly', n('root', { flexDirection: 'row', justifyContent: 'space-evenly', width: 300, height: 60 }, [box('a', 50, 30)])),
]
