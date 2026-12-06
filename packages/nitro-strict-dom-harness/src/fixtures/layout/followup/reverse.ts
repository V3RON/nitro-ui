import { box, fixture, n } from '../helpers'

// Follow-up group v2-reverse: row-reverse and column-reverse with grow, shrink, gap and auto margins.
const g = 'v2-reverse'

export default [
  fixture(g, 'row-reverse-grow', n('root', { flexDirection: 'row-reverse', width: 317, height: 50 }, [
    box('a', 30, 20, { flexGrow: 1 }), box('b', 41, 30, { flexGrow: 2 }), box('c', 50, 25),
  ])),
  fixture(g, 'row-reverse-shrink', n('root', { flexDirection: 'row-reverse', width: 251, height: 50 }, [
    box('a', 150, 20, { flexShrink: 1 }), box('b', 100, 30, { flexShrink: 2 }), box('c', 50, 25),
  ])),
  fixture(g, 'row-reverse-gap-7', n('root', { flexDirection: 'row-reverse', gap: 7, width: 317, height: 50 }, [
    box('a', 50, 20), box('b', 41, 30), box('c', 62, 25),
  ])),
  fixture(g, 'row-reverse-gap-7-grow', n('root', { flexDirection: 'row-reverse', gap: 7, width: 317, height: 50 }, [
    box('a', 30, 20, { flexGrow: 1 }), box('b', 41, 30), box('c', 62, 25, { flexGrow: 1 }),
  ])),
  fixture(g, 'row-reverse-gap-7-shrink', n('root', { flexDirection: 'row-reverse', gap: 7, width: 251, height: 50 }, [
    box('a', 150, 20, { flexShrink: 1 }), box('b', 100, 30, { flexShrink: 1 }), box('c', 62, 25),
  ])),
  fixture(g, 'row-reverse-auto-margin-left', n('root', { flexDirection: 'row-reverse', width: 317, height: 50 }, [
    box('a', 50, 20), box('b', 41, 30, { marginLeft: 'auto' }), box('c', 62, 25),
  ])),
  fixture(g, 'row-reverse-auto-margin-right', n('root', { flexDirection: 'row-reverse', width: 317, height: 50 }, [
    box('a', 50, 20, { marginRight: 'auto' }), box('b', 41, 30), box('c', 62, 25),
  ])),
  fixture(g, 'row-reverse-auto-margins-both-gap', n('root', { flexDirection: 'row-reverse', gap: 7, width: 317, height: 50 }, [
    box('a', 50, 20), box('b', 41, 30, { marginInline: 'auto' }), box('c', 62, 25),
  ])),
  fixture(g, 'row-reverse-auto-margin-cross', n('root', { flexDirection: 'row-reverse', width: 317, height: 100 }, [
    box('a', 50, 20, { marginBlock: 'auto' }), box('b', 41, 30, { marginTop: 'auto' }), box('c', 62, 25, { marginBottom: 'auto' }),
  ])),
  fixture(g, 'row-reverse-grow-and-auto-margin', n('root', { flexDirection: 'row-reverse', width: 317, height: 50 }, [
    box('a', 50, 20, { flexGrow: 1, marginLeft: 'auto' }), box('b', 41, 30, { marginRight: 'auto' }),
  ])),
  fixture(g, 'row-reverse-justify-center-percent-margin', n('root', { flexDirection: 'row-reverse', justifyContent: 'center', width: 317, height: 50 }, [
    box('a', 50, 20, { marginLeft: '5%' }), box('b', 41, 30, { marginRight: '3%' }),
  ])),
  fixture(g, 'row-reverse-wrap-gap-grow', n('root', { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7, width: 317, height: 150 }, [
    box('a', 90, 20, { flexGrow: 1 }), box('b', 90, 30, { flexGrow: 1 }), box('c', 90, 25), box('d', 90, 25, { flexGrow: 2 }), box('e', 60, 20),
  ])),
  fixture(g, 'column-reverse-grow', n('root', { flexDirection: 'column-reverse', width: 100, height: 317 }, [
    box('a', 30, 30, { flexGrow: 1 }), box('b', 41, 41, { flexGrow: 2 }), box('c', 50, 50),
  ])),
  fixture(g, 'column-reverse-shrink', n('root', { flexDirection: 'column-reverse', width: 100, height: 251 }, [
    box('a', 30, 150, { flexShrink: 1 }), box('b', 41, 100, { flexShrink: 2 }), box('c', 50, 50),
  ])),
  fixture(g, 'column-reverse-gap-7', n('root', { flexDirection: 'column-reverse', gap: 7, width: 100, height: 251 }, [
    box('a', 30, 50), box('b', 41, 41), box('c', 50, 62),
  ])),
  fixture(g, 'column-reverse-gap-7-grow-shrink', n('root', { flexDirection: 'column-reverse', gap: 7, width: 100, height: 251 }, [
    box('a', 30, 150, { flexShrink: 1 }), box('b', 41, 100, { flexShrink: 1 }), box('c', 50, 62),
  ])),
  fixture(g, 'column-reverse-auto-margin-top', n('root', { flexDirection: 'column-reverse', width: 100, height: 251 }, [
    box('a', 30, 50), box('b', 41, 41, { marginTop: 'auto' }), box('c', 50, 62),
  ])),
  fixture(g, 'column-reverse-auto-margins-both', n('root', { flexDirection: 'column-reverse', width: 100, height: 251 }, [
    box('a', 30, 50), box('b', 41, 41, { marginBlock: 'auto' }), box('c', 50, 62),
  ])),
  fixture(g, 'column-reverse-auto-margin-cross', n('root', { flexDirection: 'column-reverse', width: 200, height: 251 }, [
    box('a', 30, 50, { marginInline: 'auto' }), box('b', 41, 41, { marginLeft: 'auto' }), box('c', 50, 62, { marginRight: 'auto' }),
  ])),
  fixture(g, 'column-reverse-wrap-gap', n('root', { flexDirection: 'column-reverse', flexWrap: 'wrap', gap: 7, width: 251, height: 130 }, [
    box('a', 40, 50), box('b', 60, 30), box('c', 50, 40), box('d', 30, 60), box('e', 70, 20),
  ])),
  fixture(g, 'row-reverse-justify-space-between-gap', n('root', { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 7, width: 317, height: 50 }, [
    box('a', 50, 20), box('b', 41, 30), box('c', 62, 25),
  ])),
  fixture(g, 'column-reverse-justify-space-evenly', n('root', { flexDirection: 'column-reverse', justifyContent: 'space-evenly', width: 100, height: 251 }, [
    box('a', 30, 50), box('b', 41, 41), box('c', 50, 62),
  ])),
]
