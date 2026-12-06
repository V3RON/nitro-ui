import type { WebStyle } from '../../fixture'
import { box, fixture, justifyValues, n } from './helpers'

const g = 'absolute'
const abs = (id: string, style: WebStyle) => n(id, { position: 'absolute', ...style })

export default [
  fixture(g, 'insets-all-sides', n('root', { width: 300, height: 200 }, [
    abs('a', { top: 10, left: 20, right: 30, bottom: 40 }),
  ]), { note: 'Size comes from the opposing insets.' }),
  fixture(g, 'top-left-size', n('root', { width: 300, height: 200 }, [abs('a', { top: 10, left: 20, width: 50, height: 60 })])),
  fixture(g, 'right-bottom-size', n('root', { width: 300, height: 200 }, [abs('a', { right: 10, bottom: 15, width: 50, height: 60 })])),
  fixture(g, 'percent-insets', n('root', { width: 300, height: 200 }, [
    abs('a', { top: '10%', left: '20%', width: '50%', height: '25%' }),
    abs('b', { right: '10%', bottom: '10%', width: 40, height: 40 }),
  ])),
  fixture(g, 'percent-opposing-insets', n('root', { width: 300, height: 200 }, [
    abs('a', { top: '10%', bottom: '25%', left: '5%', right: '15%' }),
  ])),
  fixture(g, 'overconstrained-left-right-width', n('root', { width: 300, height: 200 }, [
    abs('a', { left: 10, right: 10, width: 100, height: 30 }),
  ]), { note: 'LTR: left wins and right is ignored.' }),
  fixture(g, 'overconstrained-top-bottom-height', n('root', { width: 300, height: 200 }, [
    abs('a', { top: 10, bottom: 10, height: 50, width: 30 }),
  ])),
  fixture(g, 'padding-box-origin', n('root', { width: 300, height: 200, padding: 20, borderWidth: 5 }, [
    abs('a', { top: 0, left: 0, width: 50, height: 50 }),
    abs('b', { right: 0, bottom: 0, width: 50, height: 50 }),
    abs('c', { top: 0, left: 0, right: 0, bottom: 0 }),
  ]), { note: 'Containing block is the padding box: inside the border, ignoring padding.' }),
  fixture(g, 'percent-size-of-padding-box', n('root', { width: 300, height: 200, padding: 20, borderWidth: 5 }, [
    abs('a', { top: 0, left: 0, width: '50%', height: '50%' }),
  ])),
  fixture(g, 'negative-insets', n('root', { width: 300, height: 200 }, [abs('a', { top: -10, left: -20, width: 50, height: 50 })])),
  fixture(g, 'auto-size-from-children', n('root', { width: 300, height: 200 }, [
    abs('a', { top: 10, left: 10 }, ),
  ])),
  fixture(g, 'auto-size-with-child', n('root', { width: 300, height: 200 }, [
    n('a', { position: 'absolute', top: 10, left: 10 }, [box('a1', 60, 30)]),
  ]), { note: 'Shrink-to-fit width of an absolute box with content.' }),
  fixture(g, 'excluded-from-flow', n('root', { flexDirection: 'row', justifyContent: 'space-between', width: 300, height: 60 }, [
    box('a', 50, 30), abs('abs', { top: 0, left: 0, width: 20, height: 20 }), box('b', 50, 30), box('c', 50, 30),
  ])),
  fixture(g, 'grow-ignores-absolute', n('root', { flexDirection: 'row', width: 300, height: 60 }, [
    n('a', { flexGrow: 1, height: 30 }), abs('abs', { top: 0, left: 0, width: 100, height: 20, flexGrow: 1 }),
  ])),
  fixture(g, 'relative-offsets', n('root', { width: 300, height: 200 }, [
    box('a', 50, 30, { top: 10, left: 20 }), box('b', 50, 30, { bottom: 5, right: 5 }), box('c', 50, 30),
  ]), { note: 'Relative offsets move the item after layout and do not affect siblings.' }),
  fixture(g, 'relative-percent-offsets', n('root', { width: 300, height: 200 }, [
    box('a', 50, 30, { top: '10%', left: '10%' }),
  ])),
  ...justifyValues.map((value) =>
    fixture(g, `static-position-row-${value}`, n('root', { flexDirection: 'row', justifyContent: value, width: 300, height: 100 }, [
      box('flow', 40, 40), abs('abs', { width: 50, height: 30 }),
    ]), { note: 'No insets: the static position follows justify-content and align-items.' }),
  ),
  ...(['flex-start', 'flex-end', 'center'] as const).map((value) =>
    fixture(g, `static-position-row-align-${value}`, n('root', { flexDirection: 'row', alignItems: value, width: 300, height: 100 }, [
      box('flow', 40, 40), abs('abs', { width: 50, height: 30 }),
    ])),
  ),
  ...(['flex-end', 'center', 'space-between'] as const).map((value) =>
    fixture(g, `static-position-column-${value}`, n('root', { flexDirection: 'column', justifyContent: value, alignItems: 'center', width: 300, height: 200 }, [
      box('flow', 40, 40), abs('abs', { width: 50, height: 30 }),
    ])),
  ),
  fixture(g, 'static-position-one-inset', n('root', { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', width: 300, height: 100 }, [
    abs('abs', { left: 10, width: 50, height: 30 }),
  ]), { note: 'One axis has an inset, the other falls back to the static position.' }),
  fixture(g, 'nested-in-padded-absolute', n('root', { width: 300, height: 200 }, [
    n('mid', { position: 'absolute', top: 20, left: 20, width: 200, height: 100, padding: 10 }, [
      abs('inner', { top: 0, left: 0, right: 0, height: 20 }),
    ]),
  ])),
]
