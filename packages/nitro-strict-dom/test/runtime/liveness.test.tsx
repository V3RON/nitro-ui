import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Activity, Component, StrictMode, Suspense, startTransition, useState, type ReactNode } from 'react'
import { UnitTag, type CompiledRule } from '../../src/shared/format'
import * as Refresh from './refresh'
import { Div, FakeView, View, mount, resetNativeCalls, rt, settle, cleanup } from './harness'
import * as rules from './rules'

// Must happen before the first renderer is created, as the dev client does.
Refresh.injectIntoGlobalHook(globalThis)

// Spec 04, "Liveness". An element is live when React has committed it and not deleted it, hidden
// or not. The runtime registers a live element exactly while its style reads the environment
// (viewport units, media queries, variables, `rem`), and `rt.environmentUserCount()` is what such
// a registry holds: never an element of a discarded render, never a deleted one, every committed
// one, including one first committed while hidden and one that gets such a style in a later commit.

/** Reads the viewport: an element with it registers. */
const reads: CompiledRule = rules.rule([{ slot: 'minWidth', value: 10, unit: UnitTag.Vw }])

function capture() {
  const box: { current: unknown; set: (value: unknown) => void } = {
    current: null,
    set: (value) => {
      if (value !== null) box.current = value
    },
  }
  return box
}
function registered(): number {
  return rt.environmentUserCount()
}
function live(): number {
  const elements = rt.liveElements
  if (elements === null) throw new Error('Expected a development build')
  return elements.size
}
function record(box: { current: unknown }): InstanceType<typeof rt.DomElement> {
  if (!(box.current instanceof rt.DomElement)) throw new Error('Missing record')
  return box.current
}
function suspender() {
  let resolved = false
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = () => {
      resolved = true
      resolve()
    }
  })
  function Suspender({ children }: { children?: ReactNode }) {
    if (!resolved) throw promise
    return <>{children}</>
  }
  return { Suspender: Suspender, release: () => release() }
}

afterEach(cleanup)

beforeEach(() => {
  resetNativeCalls()
  rt.resetStats()
  rt.setViewportSize(400, 800)
})

function ActivityTree({ mode, outer, inner, plain }: { mode: 'visible' | 'hidden'; outer: ReturnType<typeof capture>; inner: ReturnType<typeof capture>; plain: ReturnType<typeof capture> }) {
  return (
    <Div style={rules.row}>
      <Activity mode={mode}>
        <Div ref={outer.set} style={reads}>
          {/* A foreign view between two DOM elements. */}
          <View>
            <Div ref={inner.set} style={reads} />
          </View>
          <Div ref={plain.set} style={rules.row} />
        </Div>
      </Activity>
    </Div>
  )
}

test('an element first committed inside a hidden Activity is live, before and after it is revealed', async () => {
  const app = mount()
  const before = registered()
  const outer = capture()
  const inner = capture()
  const plain = capture()
  app.render(<ActivityTree mode="hidden" outer={outer} inner={inner} plain={plain} />)
  // React renders hidden content at idle priority after the visible commit.
  await settle(100)
  app.reconciler.flushPassiveEffects()
  const top = app.root.children[0]?.children[0]
  expect(top?.hidden).toBe(true)
  // Committed while hidden: both elements that read the environment are live; the static one has nothing to register.
  expect(registered() - before).toBe(2)
  app.render(<ActivityTree mode="visible" outer={outer} inner={inner} plain={plain} />)
  app.reconciler.flushPassiveEffects()
  expect(top?.hidden).toBe(false)
  expect(record(outer).registered).toBe(true)
  expect(record(inner).registered).toBe(true)
  expect(record(plain).registered).toBe(false)
  expect(registered() - before).toBe(2)
  app.unmount()
  expect(registered() - before).toBe(0)
})

test('hiding and revealing a live Activity keeps each element registered once, and unmounting while hidden leaves nothing', async () => {
  const app = mount()
  const before = registered()
  const liveBefore = live()
  const outer = capture()
  const inner = capture()
  const plain = capture()
  app.render(<ActivityTree mode="visible" outer={outer} inner={inner} plain={plain} />)
  expect(registered() - before).toBe(2)
  for (let round = 0; round < 3; round++) {
    app.render(<ActivityTree mode="hidden" outer={outer} inner={inner} plain={plain} />)
    await settle(50)
    expect(app.root.children[0]?.children[0]?.hidden).toBe(true)
    expect(registered() - before).toBe(2)
    app.render(<ActivityTree mode="visible" outer={outer} inner={inner} plain={plain} />)
    expect(app.root.children[0]?.children[0]?.hidden).toBe(false)
    expect(registered() - before).toBe(2)
  }
  app.render(<ActivityTree mode="hidden" outer={outer} inner={inner} plain={plain} />)
  await settle(50)
  app.unmount()
  expect(record(outer).deleted).toBe(true)
  expect(record(inner).deleted).toBe(true)
  expect(registered() - before).toBe(0)
  expect(live() - liveBefore).toBe(0)
})

test('Suspense hiding and revealing live content keeps it registered, and unmounting while hidden leaves nothing', async () => {
  const app = mount()
  const before = registered()
  const { Suspender, release } = suspender()
  let suspend: (value: boolean) => void = () => {}
  const element = capture()
  function Content() {
    const [suspended, setSuspended] = useState(false)
    suspend = setSuspended
    return (
      <>
        <Div ref={element.set} style={reads} />
        {suspended ? <Suspender /> : null}
      </>
    )
  }
  app.render(
    <Suspense fallback={<View />}>
      <Content />
    </Suspense>,
  )
  expect(registered() - before).toBe(1)
  app.renderer.flushSync(() => suspend(true))
  expect(app.root.children[0]?.hidden).toBe(true)
  expect(registered() - before).toBe(1)
  release()
  await settle(400)
  expect(app.root.children[0]?.hidden).toBe(false)
  expect(registered() - before).toBe(1)
  app.unmount()
  expect(registered() - before).toBe(0)

  // Hidden by Suspense, then unmounted while hidden.
  const hang = new Promise<void>(() => {})
  function Pending(): ReactNode {
    throw hang
  }
  function Hidden({ pending }: { pending: boolean }) {
    return (
      <Suspense fallback={<View />}>
        <Div style={reads} />
        {pending ? <Pending /> : null}
      </Suspense>
    )
  }
  const second = mount()
  second.render(<Hidden pending={false} />)
  expect(registered() - before).toBe(1)
  second.render(<Hidden pending={true} />)
  expect(second.root.children[0]?.hidden).toBe(true)
  second.unmount()
  expect(registered() - before).toBe(0)
})

test('an element mounted with a static style that later reads the environment becomes registered, and loses it again', () => {
  const app = mount()
  const before = registered()
  const element = capture()
  let setStyle: (value: 'static' | 'reads') => void = () => {}
  function Card() {
    const [style, set] = useState<'static' | 'reads'>('static')
    setStyle = set
    return <Div ref={element.set} style={style === 'static' ? rules.card : [rules.card, reads]} />
  }
  app.render(<Card />)
  expect(record(element).registered).toBe(false)
  app.renderer.flushSync(() => setStyle('reads'))
  expect(record(element).registered).toBe(true)
  expect(registered() - before).toBe(1)
  app.renderer.flushSync(() => setStyle('static'))
  expect(record(element).registered).toBe(false)
  app.renderer.flushSync(() => setStyle('reads'))
  expect(registered() - before).toBe(1)
  app.unmount()
  expect(registered() - before).toBe(0)
})

test('an element created for a render that is never committed never registers, and the retry does', async () => {
  const app = mount()
  const before = registered()
  const { Suspender, release } = suspender()
  let show: (value: boolean) => void = () => {}
  let bump: (value: number) => void = () => {}
  function App() {
    const [shown, setShown] = useState(false)
    const [count, setCount] = useState(0)
    show = setShown
    bump = setCount
    return (
      <Div style={count === 0 ? rules.row : rules.grow}>
        {shown ? (
          <Div style={reads}>
            <Div style={reads} />
            <Suspender />
          </Div>
        ) : null}
      </Div>
    )
  }
  app.render(<App />)
  startTransition(() => show(true))
  await settle()
  // An unrelated commit runs the flush while the transition's elements exist but are not inserted.
  app.renderer.flushSync(() => bump(1))
  expect(registered() - before).toBe(0)
  release()
  await settle(100)
  expect(app.root.children[0]?.children.length).toBe(1)
  expect(registered() - before).toBe(2)
  app.unmount()
  expect(registered() - before).toBe(0)
})

test('an error boundary that discards a render leaves nothing registered', () => {
  const app = mount()
  const before = registered()
  function Boom(): ReactNode {
    throw new Error('boom')
  }
  class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    override state = { failed: false }
    static getDerivedStateFromError() {
      return { failed: true }
    }
    override render() {
      return this.state.failed ? <Div style={reads} /> : this.props.children
    }
  }
  app.render(
    <Boundary>
      <Div style={reads}>
        <Div style={reads} />
        <Boom />
      </Div>
    </Boundary>,
  )
  expect(registered() - before).toBe(1)
  app.unmount()
  expect(registered() - before).toBe(0)
})

test('Strict Mode creates and registers each element once', () => {
  const app = mount()
  const before = registered()
  const liveBefore = live()
  app.render(
    <StrictMode>
      <Div style={reads}>
        <Div style={reads} />
      </Div>
    </StrictMode>,
  )
  expect(registered() - before).toBe(2)
  expect(live() - liveBefore).toBe(2)
  app.unmount()
  expect(registered() - before).toBe(0)
  expect(live() - liveBefore).toBe(0)
})

test('keyed reorders and a key that moves to another parent register and delete each element once', () => {
  const app = mount()
  const before = registered()
  const liveBefore = live()
  const items = (keys: string[]) => keys.map((key) => <Div key={key} style={reads} />)
  app.render(
    <Div>
      <Div>{items(['a', 'b', 'c'])}</Div>
      <Div>{items(['x'])}</Div>
    </Div>,
  )
  expect(registered() - before).toBe(4)
  app.render(
    <Div>
      <Div>{items(['c', 'a', 'b'])}</Div>
      <Div>{items(['x'])}</Div>
    </Div>,
  )
  expect(registered() - before).toBe(4)
  // A key in another parent is a new element, and the old one is deleted.
  app.render(
    <Div>
      <Div>{items(['c', 'b'])}</Div>
      <Div>{items(['x', 'a'])}</Div>
    </Div>,
  )
  expect(registered() - before).toBe(4)
  expect(live() - liveBefore).toBe(7)
  app.unmount()
  expect(registered() - before).toBe(0)
  expect(live() - liveBefore).toBe(0)
})

test('deleted reaches an updated element once, though React detaches both of its fibers', () => {
  const app = mount()
  const liveBefore = live()
  const element = capture()
  let setValue: (value: number) => void = () => {}
  function Counter() {
    const [value, set] = useState(0)
    setValue = set
    return <Div ref={element.set} style={value === 0 ? reads : [reads, rules.grow]} />
  }
  app.render(<Counter />)
  app.renderer.flushSync(() => setValue(1))
  app.renderer.flushSync(() => setValue(2))
  app.unmount()
  expect(record(element).deleted).toBe(true)
  expect(live() - liveBefore).toBe(0)
  expect(registered()).toBe(registered())
})

function Slot({ component: Component }: { component: () => ReactNode }) {
  return <Component />
}

test('Fast Refresh keeps the element and applies the new style, including a rule that kept its id', () => {
  const app = mount()
  const ref = capture()
  let initializations = 0
  const make = (rule: CompiledRule) =>
    function Card() {
      useState(() => {
        initializations += 1
        return 0
      })
      return <Div ref={ref.set} style={rule} />
    }
  const first = make(rules.card)
  Refresh.register(first, 'runtime Card')
  app.render(<Slot component={first} />)
  const element = record(ref)
  const view = app.root.children[0]
  expect(view?.backgroundColor).toBe(0xff0000ff)

  const second = make(rules.rule([{ slot: 'backgroundColor', value: 0x306080ff }, { slot: 'opacity', value: 0.5 }]))
  Refresh.register(second, 'runtime Card')
  Refresh.performReactRefresh()
  app.reconciler.flushSyncWork()
  expect(app.root.children[0]).toBe(view)
  expect(ref.current).toBe(element)
  expect(initializations).toBe(1)
  expect(view?.backgroundColor).toBe(0x306080ff)
  expect(view?.opacity).toBe(0.5)

  // An edit of the rule itself: the module ran again, so it is a new object with the same id.
  const edited: CompiledRule = { ...rules.card, values: [100, 40, 0x00ff00ff] }
  expect(edited.id).toBe(rules.card.id)
  const third = make(edited)
  Refresh.register(third, 'runtime Card')
  Refresh.performReactRefresh()
  app.reconciler.flushSyncWork()
  expect(view?.backgroundColor).toBe(0x00ff00ff)
  // And a hot-updated rule inside an array that was merged before.
  app.unmount()
})

test('a Fast Refresh that resets state deletes the old element and creates a new one', () => {
  const app = mount()
  const liveBefore = live()
  const ref = capture()
  const make = (rule: CompiledRule) =>
    function Panel() {
      return <Div ref={ref.set} style={rule} />
    }
  const first = make(rules.card)
  Refresh.register(first, 'runtime Panel')
  app.render(<Slot component={first} />)
  const element = record(ref)
  const second = make(rules.card)
  Refresh.register(second, 'runtime Panel')
  Refresh.setSignature(second, 'changed', true)
  Refresh.performReactRefresh()
  app.reconciler.flushSyncWork()
  app.reconciler.flushPassiveEffects()
  expect(ref.current).not.toBe(element)
  expect(element.deleted).toBe(true)
  expect(live() - liveBefore).toBe(1)
  app.unmount()
  expect(live() - liveBefore).toBe(0)
})

test('an element in a portal is styled and laid out, and finds its ancestor through the owner the container names', () => {
  const app = mount()
  const cell = new FakeView('cell')
  const owner = new FakeView('owner')
  const outer = capture()
  const inner = capture()
  const tree = (portal: boolean) => (
    <Div ref={outer.set} style={rules.row}>
      {portal ? app.renderer.createPortal(<Div ref={inner.set} style={rules.card} />, { rootView: cell, owner: owner }, 'cell') : null}
    </Div>
  )
  app.render(tree(false))
  // The owner is a view of the main tree that native code fills, as a List does with its cells.
  const outerView = app.root.children[0]
  if (outerView === undefined) throw new Error('no view')
  outerView.appendChild(owner)
  app.render(tree(true))
  expect(cell.children[0]?.backgroundColor).toBe(0xff0000ff)
  // Looked up lazily: the element's parent is the cell's container, a foreign view marked as a root with an owner.
  expect(rt.parentOf(record(inner))).toBe(record(outer))
  expect(rt.isFinal(record(inner))).toBe(true)
  app.unmount()
})
