import { beforeEach, expect, test } from 'bun:test'
import { FakeView, View, html, layoutValue, mount, nativeCalls, resetNativeCalls, rt, styleWriteCalls } from './harness'
import * as rules from './rules'

const Div = html.div as unknown as (props: { style?: unknown; children?: unknown; ref?: unknown }) => unknown

beforeEach(() => {
  resetNativeCalls()
  rt.resetStats()
})

test('html.div is a host type string: a host fiber with no component fiber above it (acceptance 1)', () => {
  expect(typeof html.div).toBe('string')
  const app = mount()
  app.render(<Div style={rules.card} />)
  // A string host type: the reconciler's fiber for it is a HostComponent whose parent is the root.
  type Fiber = { tag: number; type: unknown; child: Fiber | null; return: Fiber | null }
  const root = (app.fiber as unknown as { current: Fiber }).current
  let host: Fiber | null = root.child
  // Skip the renderer context provider the harness adds.
  while (host !== null && typeof host.type !== 'string') host = host.child
  expect(host?.type).toBe('dom.box:div')
  expect(host?.tag).toBe(5)
})

test('mounting writes the declared slots to the view and the layout node, once', () => {
  const app = mount()
  app.render(<Div style={rules.card} />)
  const view = app.root.children[0]
  if (view === undefined) throw new Error('no view')
  expect(layoutValue(view, 'NLSetWidth')).toEqual([100, 0])
  expect(layoutValue(view, 'NLSetHeight')).toEqual([40, 0])
  expect(view.backgroundColor).toBe(0xff0000ff)
  // Two layout writes and one view write, and afterUpdate after the paint write.
  expect(nativeCalls.get('layout.NLSetWidth')).toBe(1)
  expect(nativeCalls.get('view.setBackgroundColor')).toBe(1)
  expect(nativeCalls.get('view.afterUpdate')).toBe(1)
})

test('an element with no style makes no native call beyond the tree operations', () => {
  const app = mount()
  app.render(<Div />)
  expect(styleWriteCalls()).toBe(0)
  expect(nativeCalls.get('view.afterUpdate') ?? 0).toBe(0)
})

test('ref receives the element record, not the native view', () => {
  const app = mount()
  const seen: unknown[] = []
  app.render(<Div ref={(value: unknown) => void seen.push(value)} style={rules.card} />)
  expect(seen[0] instanceof rt.DomElement).toBe(true)
  expect(seen[0] instanceof FakeView).toBe(false)
})

test('a percent length is a layout percent', () => {
  const app = mount()
  app.render(<Div style={rules.percent} />)
  const view = app.root.children[0]
  if (view === undefined) throw new Error('no view')
  expect(layoutValue(view, 'NLSetWidth')).toEqual([50, 1])
})

test('foreign views and DOM elements mix in one tree', () => {
  const app = mount()
  app.render(
    <Div style={rules.row}>
      <View>
        <Div style={rules.card} />
      </View>
    </Div>,
  )
  expect(app.root.children[0]?.children[0]?.children[0]?.kind).toBe('view')
})
