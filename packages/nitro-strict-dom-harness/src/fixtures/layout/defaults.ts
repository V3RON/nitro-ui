import { box, fixture, n } from './helpers'

const g = 'defaults'
export default [
  fixture(g, 'unstyled-nested', n('root', undefined, [
    n('a', undefined, [n('b', { height: 20 }), n('c', { height: 30 })]),
    n('d', { height: 10 }),
    n('e', undefined, [n('f', undefined, [n('g', { height: 5 })])]),
  ])),
  fixture(g, 'child-of-column', n('root', { width: 200 }, [
    n('a', { height: 30 }),
    n('b', { height: 30, width: 50 }),
    n('c', { height: 30 }),
  ])),
  fixture(g, 'child-of-row', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    n('a', { width: 50 }),
    n('b', { height: 20 }),
    n('c', { width: 80, height: 40 }),
  ])),
  fixture(g, 'percent-of-definite-parent', n('root', { width: 300, height: 200 }, [
    n('a', { width: '50%', height: '25%' }, [n('a1', { width: '50%', height: '50%' })]),
    n('b', { width: '100%', height: '10%' }),
  ])),
  fixture(g, 'default-no-shrink', n('root', { flexDirection: 'row', width: 200, height: 50 }, [
    box('a', 150, 20),
    box('b', 150, 20),
  ]), { note: 'Defaults say flexShrink 0, so the row overflows. Browser reset sets flex-shrink 0.' }),
  fixture(g, 'default-column-no-shrink', n('root', { width: 100, height: 100 }, [
    box('a', 50, 80),
    box('b', 50, 80),
  ])),
]
