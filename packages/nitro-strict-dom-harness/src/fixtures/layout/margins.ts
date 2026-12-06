import { box, fixture, n } from './helpers'

const g = 'margin'
export default [
  fixture(g, 'auto-left-pushes-right', n('root', { flexDirection: 'row', width: 300, height: 60 }, [
    box('a', 50, 30), box('b', 50, 30, { marginLeft: 'auto' }),
  ])),
  fixture(g, 'auto-both-sides-centers', n('root', { flexDirection: 'row', width: 300, height: 60 }, [
    box('a', 50, 30, { marginLeft: 'auto', marginRight: 'auto' }),
  ])),
  fixture(g, 'auto-split-free-space', n('root', { flexDirection: 'row', width: 300, height: 60 }, [
    box('a', 50, 30), box('b', 50, 30, { marginLeft: 'auto', marginRight: 'auto' }), box('c', 50, 30),
  ])),
  fixture(g, 'auto-cross-top-bottom-center', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    box('a', 50, 30, { marginBlock: 'auto' }), box('b', 50, 30, { marginTop: 'auto' }), box('c', 50, 30, { marginBottom: 'auto' }),
  ])),
  fixture(g, 'auto-cross-in-column', n('root', { flexDirection: 'column', width: 200, height: 200 }, [
    box('a', 50, 30, { marginInline: 'auto' }), box('b', 50, 30, { marginLeft: 'auto' }), box('c', 50, 30, { marginRight: 'auto' }),
  ])),
  fixture(g, 'auto-main-column', n('root', { flexDirection: 'column', width: 100, height: 300 }, [
    box('a', 50, 30), box('b', 50, 30, { marginTop: 'auto' }),
  ])),
  fixture(g, 'auto-with-justify-center', n('root', { flexDirection: 'row', justifyContent: 'center', width: 300, height: 60 }, [
    box('a', 50, 30), box('b', 50, 30, { marginLeft: 'auto' }),
  ]), { note: 'Auto margins absorb free space before justify-content.' }),
  fixture(g, 'auto-with-grow', n('root', { flexDirection: 'row', width: 300, height: 60 }, [
    box('a', 50, 30, { flexGrow: 1, marginLeft: 'auto' }), box('b', 50, 30),
  ]), { note: 'Grow consumes free space first, so the auto margin resolves to 0.' }),
  fixture(g, 'auto-negative-free-space', n('root', { flexDirection: 'row', width: 100, height: 60 }, [
    box('a', 80, 30), box('b', 80, 30, { marginLeft: 'auto' }),
  ])),
  fixture(g, 'auto-cross-negative-free-space', n('root', { flexDirection: 'row', width: 300, height: 20 }, [
    box('a', 50, 40, { marginBlock: 'auto' }),
  ])),
  fixture(g, 'percent-margin-vs-width', n('root', { width: 300, height: 400 }, [
    box('a', 50, 30, { margin: '10%' }), box('b', 50, 30, { marginTop: '5%', marginLeft: '20%' }),
  ]), { note: 'Vertical percent margins resolve against the container width.' }),
  fixture(g, 'percent-padding-vs-width', n('root', { width: 300, height: 200, padding: '10%' }, [
    n('a', { height: 20 }), n('b', { height: '50%' }),
  ]), { note: 'Vertical percent padding resolves against the container width.' }),
  fixture(g, 'percent-padding-sides', n('root', { width: 300, height: 200, paddingTop: '5%', paddingBottom: '10%', paddingLeft: '20%', paddingRight: '1%' }, [
    n('a', { height: 20 }),
  ])),
  fixture(g, 'percent-margin-in-row', n('root', { flexDirection: 'row', width: 300, height: 100 }, [
    box('a', 50, 30, { margin: '10%' }), box('b', 50, 30, { marginTop: '10%' }),
  ])),
  fixture(g, 'negative-margins', n('root', { width: 300, height: 200 }, [
    box('a', 100, 30, { marginLeft: -20, marginTop: -10 }), box('b', 100, 30, { marginTop: -15 }),
  ])),
  fixture(g, 'padding-border-content-box', n('root', { width: 300, height: 200, padding: 10, borderWidth: 5 }, [
    n('a', { height: 20 }), n('b', { height: '50%', width: '50%' }),
  ])),
  fixture(g, 'padding-axis-precedence', n('root', { width: 300, height: 200, padding: 10, paddingInline: 20, paddingLeft: 30 }, [
    n('a', { height: 20 }),
  ])),
  fixture(g, 'margin-axis-precedence', n('root', { width: 300, height: 200 }, [
    box('a', 50, 30, { margin: 10, marginBlock: 20, marginLeft: 40 }),
  ])),
  fixture(g, 'border-with-percent-children', n('root', { width: 300, height: 200, borderWidth: 10 }, [
    n('a', { width: '50%', height: '50%' }),
  ])),
]
