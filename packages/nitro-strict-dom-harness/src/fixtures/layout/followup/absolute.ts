import type { WebStyle } from '../../../fixture'
import { box, fixture, justifyValues, n } from '../helpers'

// Follow-up group v2-absolute: margins, auto-margin centring, min/max, percent against padded and bordered parents, static position.
const g = 'v2-absolute'
const abs = (id: string, style: WebStyle) => n(id, { position: 'absolute', ...style })
const padded: WebStyle = { width: 317, height: 251, padding: 13, borderWidth: 5 }

export default [
  fixture(g, 'margin-top-left', n('root', { width: 317, height: 251 }, [abs('a', { top: 10, left: 20, width: 50, height: 60, marginTop: 7, marginLeft: 11 })])),
  fixture(g, 'margin-bottom-right', n('root', { width: 317, height: 251 }, [abs('a', { bottom: 10, right: 20, width: 50, height: 60, marginBottom: 7, marginRight: 11 })])),
  fixture(g, 'margin-with-opposing-insets-no-size', n('root', { width: 317, height: 251 }, [abs('a', { top: 10, bottom: 15, left: 10, right: 20, margin: 7 })]), {
    note: 'Size comes from the insets minus the margins.',
  }),
  fixture(g, 'margin-percent', n('root', { width: 317, height: 251 }, [abs('a', { top: 10, left: 10, width: 50, height: 50, margin: '5%' })])),
  fixture(g, 'auto-margins-centre-between-insets', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 0, bottom: 0, left: 0, right: 0, width: 101, height: 61, margin: 'auto' }),
  ]), { note: 'CSS centres a sized absolute box between opposing insets with auto margins.' }),
  fixture(g, 'auto-margins-horizontal-only', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, left: 0, right: 0, width: 101, height: 61, marginInline: 'auto' }),
  ])),
  fixture(g, 'auto-margins-vertical-only', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 0, bottom: 0, left: 10, width: 101, height: 61, marginBlock: 'auto' }),
  ])),
  fixture(g, 'auto-margin-left-pushes-right', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, left: 0, right: 0, width: 101, height: 61, marginLeft: 'auto' }),
  ])),
  fixture(g, 'auto-margin-top-pushes-bottom', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 0, bottom: 0, left: 10, width: 101, height: 61, marginTop: 'auto' }),
  ])),
  fixture(g, 'auto-margins-with-fixed-margins', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 0, bottom: 0, left: 0, right: 0, width: 101, height: 61, marginLeft: 'auto', marginRight: 'auto', marginTop: 7, marginBottom: 'auto' }),
  ])),
  fixture(g, 'auto-margins-padded-border-parent', n('root', padded, [
    abs('a', { top: 0, bottom: 0, left: 0, right: 0, width: 101, height: 61, margin: 'auto' }),
  ])),
  fixture(g, 'max-width-with-opposing-insets', n('root', { width: 317, height: 251 }, [abs('a', { top: 10, left: 10, right: 10, height: 40, maxWidth: 101 })])),
  fixture(g, 'min-width-with-opposing-insets', n('root', { width: 317, height: 251 }, [abs('a', { top: 10, left: 100, right: 100, height: 40, minWidth: 150 })])),
  fixture(g, 'max-height-min-height-opposing-insets', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, bottom: 10, left: 10, width: 40, maxHeight: 77 }), abs('b', { top: 100, bottom: 100, left: 100, width: 40, minHeight: 90 }),
  ])),
  fixture(g, 'percent-min-max', n('root', { width: 317, height: 251 }, [
    abs('a', { top: 10, left: 10, right: 10, height: 40, maxWidth: '50%' }), abs('b', { top: 100, left: 10, width: 20, height: 20, minWidth: '33.333%', minHeight: '25%' }),
  ])),
  fixture(g, 'percent-size-padded-border-parent', n('root', padded, [
    abs('a', { top: '10%', left: '10%', width: '50%', height: '50%' }), abs('b', { bottom: '10%', right: '10%', width: '33.333%', height: '14.2857%' }),
  ])),
  fixture(g, 'percent-opposing-insets-padded-border-parent', n('root', padded, [
    abs('a', { top: '7%', bottom: '13%', left: '9%', right: '21%' }),
  ])),
  fixture(g, 'percent-insets-with-margins-padded-parent', n('root', padded, [
    abs('a', { top: '10%', left: '10%', width: '25%', height: '25%', margin: 7 }),
  ])),
  fixture(g, 'abs-in-abs-percent', n('root', { width: 317, height: 251 }, [
    n('m', { position: 'absolute', top: 10, left: 10, width: '66.666%', height: '50%', padding: 11, borderWidth: 3 }, [
      abs('c', { top: '10%', left: '10%', width: '50%', height: '50%' }), abs('d', { bottom: 0, right: 0, left: '60%', top: '60%' }),
    ]),
  ])),
  fixture(g, 'aspect-ratio-width-only', n('root', { width: 317, height: 251 }, [abs('a', { top: 10, left: 10, width: 101, aspectRatio: 2 })])),
  fixture(g, 'aspect-ratio-opposing-insets', n('root', { width: 317, height: 251 }, [abs('a', { top: 10, left: 10, right: 50, aspectRatio: 2 })])),
  ...(['row-reverse', 'column-reverse'] as const).flatMap((dir) =>
    justifyValues.map((value) =>
      fixture(g, `static-position-${dir}-${value}`, n('root', { flexDirection: dir, justifyContent: value, alignItems: 'center', width: 317, height: 251 }, [
        box('flow', 41, 40), abs('abs', { width: 51, height: 31 }),
      ])),
    ),
  ),
  ...(['flex-start', 'flex-end', 'center'] as const).map((value) =>
    fixture(g, `static-position-wrap-${value}`, n('root', { flexDirection: 'row', flexWrap: 'wrap', alignItems: value, justifyContent: value, width: 251, height: 200 }, [
      box('a', 100, 40), box('b', 100, 30), box('c', 100, 20), abs('abs', { width: 51, height: 31 }),
    ])),
  ),
  fixture(g, 'static-position-wrap-reverse', n('root', { flexDirection: 'row', flexWrap: 'wrap-reverse', alignItems: 'center', justifyContent: 'center', width: 251, height: 200 }, [
    box('a', 100, 40), box('b', 100, 30), box('c', 100, 20), abs('abs', { width: 51, height: 31 }),
  ])),
  ...(['flex-start', 'flex-end', 'center'] as const).map((value) =>
    fixture(g, `static-position-padded-border-${value}`, n('root', { ...padded, flexDirection: 'row', justifyContent: value, alignItems: value }, [
      box('flow', 40, 40), abs('abs', { width: 51, height: 31 }),
    ])),
  ),
  fixture(g, 'static-position-padded-percent-size', n('root', { ...padded, justifyContent: 'center', alignItems: 'center' }, [
    abs('abs', { width: '50%', height: '25%' }),
  ])),
  fixture(g, 'static-position-with-margin', n('root', { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', width: 317, height: 251 }, [
    abs('abs', { width: 51, height: 31, margin: 7, marginLeft: 20 }),
  ])),
  fixture(g, 'static-position-auto-margin-left', n('root', { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'flex-start', width: 317, height: 251 }, [
    abs('abs', { width: 51, height: 31, marginLeft: 'auto' }),
  ])),
  fixture(g, 'static-position-reverse-wrap-padded', n('root', { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-end', ...padded }, [
    box('a', 120, 30), box('b', 120, 40), box('c', 120, 20), abs('abs', { width: 51, height: 31 }),
  ])),
]
