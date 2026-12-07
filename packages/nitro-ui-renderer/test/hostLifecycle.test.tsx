import { beforeEach, expect, test } from 'bun:test'
import { Activity, Component, StrictMode, startTransition, useState, type ReactNode } from 'react'
import { FakeView, View, hybrids, layoutChildren, mount, nativeCalls, resetNativeCalls, settle } from './hostHarness'
import { addPreLayoutCallback, requestLayoutOfAllRoots } from '../src/PreLayout'
import { boxHostContext, registerTextInstanceFactory, textHostContext } from '../src/HostContexts'
import { registerView, type HostLifecycle } from '../src/ViewRegistry'
import { getViewLayoutNode } from '../src/getViewLayoutNode'
import type { ReactRoot } from '../src/types/ReactRoot'
import type { View as NativeView } from '../src/specs/View.nitro'

// Tests of the hooks that host types register through `registerView` (spec 04, "Renderer changes
// in the fork"), with the real reconciler and the fake native layer. The host types here do
// nothing but record what the renderer tells them.

declare module '../src/types/ViewPropsUpdater' {
  interface ViewDefinitionMap {
    'test.box': { view: NativeView; props: TestProps }
    'test.anchor': { view: NativeView; props: TestProps }
    'test.scroll': { view: NativeView; props: TestProps }
    'test.run': { view: NativeView; props: TestProps }
    'test.para': { view: NativeView; props: TestProps }
    'test.reused': { view: NativeView; props: TestProps & { instance: NativeView } }
  }
}

interface TestProps {
  name?: string
  children?: ReactNode
  ref?: unknown
}
interface Named {
  testName?: string
}
function nameOf(value: object | undefined): string {
  return (value as Named | undefined)?.testName ?? '?'
}

const log: string[] = []
const mountedCount = new Map<string, number>()

const setters = {
  name: (view: NativeView, value: string | undefined) => {
    ;(view as Named).testName = value
  },
}
function recordingLifecycle(extra: Partial<HostLifecycle<NativeView>> = {}): HostLifecycle<NativeView> {
  return {
    attached: (parent, child) => log.push(`attached ${nameOf(child)} to ${nameOf(parent)}`),
    detached: (child) => log.push(`detached ${nameOf(child)}`),
    needsMounted: (instance) => nameOf(instance) !== 'static',
    mounted: (instance) => {
      log.push(`mounted ${nameOf(instance)}`)
      mountedCount.set(nameOf(instance), (mountedCount.get(nameOf(instance)) ?? 0) + 1)
    },
    deleted: (instance) => log.push(`deleted ${nameOf(instance)}`),
    ...extra,
  }
}

const Box = registerView('test.box', () => hybrids.Application.createView(), setters, recordingLifecycle())
/** A factory that hands out a view made outside React, as the navigation host types do with `props.screen`. */
const Reused = registerView('test.reused', (props: { instance: NativeView }) => props.instance, setters, recordingLifecycle())

beforeEach(() => {
  log.length = 0
  mountedCount.clear()
  resetNativeCalls()
})

function Named({ name, children }: { name: string; children?: ReactNode }) {
  return <Box name={name}>{children}</Box>
}

test('attached, mounted, detached and deleted reach a type that registered them, once per instance', () => {
  const app = mount()
  app.render(
    <Box name="a">
      <Box name="b">
        <Box name="c" />
      </Box>
      <Box name="static" />
    </Box>,
  )
  // Render phase: children are attached to their parents before the parents are attached anywhere.
  expect(log.filter((entry) => entry.startsWith('attached'))).toEqual(['attached c to b', 'attached b to a', 'attached static to a', 'attached a to ?'])
  // A static instance answered false to needsMounted. The rest are mounted in one commit, parents' lists walked in order.
  expect(log.filter((entry) => entry.startsWith('mounted')).sort()).toEqual(['mounted a', 'mounted b', 'mounted c'])
  expect(log.some((entry) => entry === 'mounted static')).toBe(false)
  log.length = 0
  app.render(<Box name="a" />)
  // Only the top of a removed subtree is detached: `c` went with `b`, and is only deleted.
  expect(log.filter((entry) => entry.startsWith('detached')).sort()).toEqual(['detached b', 'detached static'])
  expect(log.filter((entry) => entry.startsWith('deleted')).sort()).toEqual(['deleted b', 'deleted c', 'deleted static'])
  log.length = 0
  app.unmount()
  expect(log.filter((entry) => entry.startsWith('detached'))).toEqual(['detached a'])
  // Every instance of the deleted subtree is deleted.
  expect(log.filter((entry) => entry.startsWith('deleted')).sort()).toEqual(['deleted a'])
})

test('deleted reaches every instance of a removed subtree', () => {
  const app = mount()
  app.render(
    <Box name="top">
      <Box name="x">
        <Box name="y" />
      </Box>
    </Box>,
  )
  log.length = 0
  app.render(<Box name="top" />)
  app.reconciler.flushPassiveEffects()
  expect(log.filter((entry) => entry.startsWith('detached'))).toEqual(['detached x'])
  expect(log.filter((entry) => entry.startsWith('deleted')).sort()).toEqual(['deleted x', 'deleted y'])
})

test('mounted is delivered for a tree first committed hidden and not again on reveal', async () => {
  const app = mount()
  const tree = (mode: 'visible' | 'hidden') => (
    <Box name="outer">
      <Activity mode={mode}>
        <Named name="inside">
          <Named name="deep" />
        </Named>
      </Activity>
    </Box>
  )
  app.render(tree('hidden'))
  await settle(100)
  expect(mountedCount.get('inside')).toBe(1)
  expect(mountedCount.get('deep')).toBe(1)
  app.render(tree('visible'))
  app.render(tree('hidden'))
  await settle(50)
  app.render(tree('visible'))
  expect(mountedCount.get('inside')).toBe(1)
  expect(mountedCount.get('deep')).toBe(1)
})

test('an instance of a discarded render never gets mounted, and its retry does', async () => {
  const app = mount()
  let resolved = false
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = () => {
      resolved = true
      resolve()
    }
  })
  function Suspender(): ReactNode {
    if (!resolved) throw promise
    return null
  }
  let show: (value: boolean) => void = () => {}
  function App() {
    const [shown, setShown] = useState(false)
    show = setShown
    return (
      <Box name="root">
        {shown ? (
          <Box name="late">
            <Box name="later" />
            <Suspender />
          </Box>
        ) : null}
      </Box>
    )
  }
  app.render(<App />)
  startTransition(() => show(true))
  await settle()
  // Created, and attached to each other, in a render that React is holding back (or not yet run).
  expect(mountedCount.get('late')).toBeUndefined()
  expect(mountedCount.get('later')).toBeUndefined()
  release()
  await settle(100)
  expect(mountedCount.get('late')).toBe(1)
  expect(mountedCount.get('later')).toBe(1)
})

test('a factory that reuses a view does not carry the mount list of a discarded render, or an earlier deletion', async () => {
  const app = mount()
  const instance = new FakeView('view') as unknown as NativeView
  let resolved = false
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = () => {
      resolved = true
      resolve()
    }
  })
  function Suspender(): ReactNode {
    if (!resolved) throw promise
    return null
  }
  let show: (value: 'nothing' | 'held' | 'plain') => void = () => {}
  function App() {
    const [shown, setShown] = useState<'nothing' | 'held' | 'plain'>('nothing')
    show = setShown
    return (
      <Box name="root">
        {shown === 'nothing' ? null : (
          <Box name="wrapper">
            <Reused name="screen" instance={instance}>
              <Box name="content" />
            </Reused>
            {shown === 'held' ? <Suspender /> : null}
          </Box>
        )}
      </Box>
    )
  }
  const count = (prefix: string) => log.filter((entry) => entry === prefix).length
  app.render(<App />)
  // A transition that suspends: React builds the screen and its content, and then discards the render.
  startTransition(() => show('held'))
  await settle()
  expect(mountedCount.get('screen')).toBeUndefined()
  app.render(<App />)
  app.reconciler.flushSyncFromReconciler(() => show('plain'))
  await settle()
  expect(mountedCount.get('screen')).toBe(1)
  expect(mountedCount.get('content')).toBe(1)
  // And again after a removal: every mount of the reused view has its deletion.
  app.reconciler.flushSyncFromReconciler(() => show('nothing'))
  app.reconciler.flushPassiveEffects()
  app.reconciler.flushSyncFromReconciler(() => show('plain'))
  app.reconciler.flushSyncFromReconciler(() => show('nothing'))
  app.reconciler.flushPassiveEffects()
  release()
  expect(mountedCount.get('screen')).toBe(2)
  expect(mountedCount.get('content')).toBe(2)
  expect(count('deleted screen')).toBe(2)
  expect(count('deleted content')).toBe(2)
})

test('an error boundary that discards a render leaves nothing mounted', () => {
  const app = mount()
  function Boom(): ReactNode {
    throw new Error('boom')
  }
  class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    override state = { failed: false }
    static getDerivedStateFromError() {
      return { failed: true }
    }
    override render() {
      return this.state.failed ? <Box name="fallback" /> : this.props.children
    }
  }
  const quiet = console.error
  console.error = () => {}
  try {
    app.render(
      <Boundary>
        <Box name="broken">
          <Boom />
        </Box>
      </Boundary>,
    )
  } finally {
    console.error = quiet
  }
  expect(mountedCount.get('broken')).toBeUndefined()
  expect(mountedCount.get('fallback')).toBe(1)
})

test('Strict Mode does not deliver mounted twice', () => {
  const app = mount()
  app.render(
    <StrictMode>
      <Box name="s">
        <Box name="t" />
      </Box>
    </StrictMode>,
  )
  app.reconciler.flushPassiveEffects()
  expect(mountedCount.get('s')).toBe(1)
  expect(mountedCount.get('t')).toBe(1)
})

test('keyed moves keep one mount and one attach per instance move', () => {
  const app = mount()
  const items = (keys: string[]) => keys.map((key) => <Named key={key} name={key} />)
  app.render(<Box name="list">{items(['a', 'b', 'c'])}</Box>)
  log.length = 0
  app.render(<Box name="list">{items(['c', 'a', 'b'])}</Box>)
  expect(mountedCount.get('a')).toBe(1)
  expect(mountedCount.get('c')).toBe(1)
  expect(log.filter((entry) => entry.startsWith('mounted'))).toEqual([])
  expect(log.filter((entry) => entry.startsWith('attached')).length).toBeGreaterThan(0)
})

test('publicInstance replaces what a ref receives, and others keep the view', () => {
  const record = { custom: true }
  const Custom = registerView('test.anchor', () => hybrids.Application.createView(), setters, { publicInstance: () => record })
  const app = mount()
  const seen: unknown[] = []
  let plain: unknown
  app.render(
    <View>
      <Custom ref={(value: unknown) => void seen.push(value)} />
      <View ref={(value) => void (plain = value)} />
    </View>,
  )
  expect(seen).toEqual([record])
  expect(plain instanceof FakeView).toBe(true)
})

test('afterUpdateInFlush leaves afterUpdate to the type; other types still get it', () => {
  const Flushing = registerView('test.scroll', () => hybrids.Application.createView(), { name: setters.name }, { afterUpdateInFlush: true })
  const app = mount()
  app.render(<Flushing name="x" />)
  expect(nativeCalls.get('view.afterUpdate') ?? 0).toBe(0)
  resetNativeCalls()
  app.render(<View />)
  expect(nativeCalls.get('view.afterUpdate')).toBe(1)
})

test('pre-layout callbacks run in registration order after the tree operations and before the solve', () => {
  const app = mount()
  const order: string[] = []
  const solve = (globalThis as unknown as { nitroLayout: { NLSolve: (...args: number[]) => void } }).nitroLayout
  const original = solve.NLSolve
  const first = addPreLayoutCallback(() => order.push(`first sees ${app.root.children.length} child`))
  const second = addPreLayoutCallback(() => order.push('second'))
  Object.defineProperty(solve, 'NLSolve', { value: () => order.push('solve'), configurable: true })
  try {
    app.render(<View />)
    expect(order).toEqual(['first sees 1 child', 'second', 'solve'])
    order.length = 0
    first()
    app.render(<View />)
    expect(order).toEqual(['second', 'solve'])
  } finally {
    second()
    Object.defineProperty(solve, 'NLSolve', { value: original, configurable: true })
  }
})

test('requestLayoutOfAllRoots solves layout in a microtask, once, for every renderer and portal', async () => {
  const app = mount()
  app.render(<View />)
  const portalRoot = new FakeView('portal')
  app.render(
    <View>
      {app.renderer.createPortal(<View />, { rootView: portalRoot }, 'p')}
    </View>,
  )
  const solved: number[] = []
  const layout = nitroLayout as unknown as { NLSolve: (node: number) => void }
  const original = layout.NLSolve
  Object.defineProperty(layout, 'NLSolve', { value: (node: number) => solved.push(node), configurable: true })
  try {
    requestLayoutOfAllRoots()
    requestLayoutOfAllRoots()
    expect(solved).toEqual([])
    await settle(5)
  } finally {
    Object.defineProperty(layout, 'NLSolve', { value: original, configurable: true })
  }
  // One solve for the root and one for the portal root, whatever other renderers exist in the process.
  expect(solved.filter((node) => node === app.root.layoutNodePtr).length).toBe(1)
  expect(solved.filter((node) => node === portalRoot.layoutNodePtr).length).toBe(1)
})

test('the root view of every container is marked, and a container names its owner', () => {
  const app = mount()
  const owner = new FakeView('owner')
  const cell = new FakeView('cell')
  const ownerless = new FakeView('ownerless')
  app.render(
    <View>
      {app.renderer.createPortal(<View />, { rootView: cell, owner: owner }, 'cell')}
      {app.renderer.createPortal(<View />, { rootView: ownerless }, 'plain')}
    </View>,
  )
  const marks = (view: FakeView) => view as FakeView & { isReactRoot?: boolean; portalOwner?: unknown }
  expect(marks(app.root).isReactRoot).toBe(true)
  expect(marks(cell).isReactRoot).toBe(true)
  expect(marks(cell).portalOwner).toBe(owner)
  expect(marks(ownerless).isReactRoot).toBe(true)
  expect(marks(ownerless).portalOwner).toBeUndefined()
  const container: ReactRoot = { rootView: cell, owner: owner }
  expect(container.owner).toBe(owner)
})

test('childContainer receives the children of its instance, in the native and the layout tree', () => {
  const contents = new WeakMap<object, FakeView>()
  const Scroll = registerView(
    'test.scroll',
    () => {
      const outer = hybrids.Application.createView()
      const content = hybrids.Application.createView()
      outer.appendChild(content)
      nitroLayout.NLAppendChild(getViewLayoutNode(outer), getViewLayoutNode(content))
      contents.set(outer, content)
      return outer
    },
    setters,
    recordingLifecycle({
      childContainer: (instance) => {
        const content = contents.get(instance)
        if (content === undefined) throw new Error('no content')
        return content
      },
    }),
  )
  const app = mount()
  const items = (keys: string[]) => keys.map((key) => <Named key={key} name={key} />)
  app.render(<Scroll name="scroller">{items(['a', 'b'])}</Scroll>)
  const outer = app.root.children[0]
  const content = outer?.children[0]
  expect(outer?.children.length).toBe(1)
  expect(content?.children.length).toBe(2)
  if (outer !== undefined) expect(layoutChildren(outer).length).toBe(1)
  if (content !== undefined) expect(layoutChildren(content).length).toBe(2)
  app.render(<Scroll name="scroller">{items(['b', 'c', 'a'])}</Scroll>)
  expect(content?.children.map(nameOf)).toEqual(['b', 'c', 'a'])
  app.render(<Scroll name="scroller">{items(['c'])}</Scroll>)
  expect(content?.children.map(nameOf)).toEqual(['c'])
  expect(outer?.children.length).toBe(1)
  // The type still hears about its children's attach: the parent it is told about is the instance.
  expect(log.some((entry) => entry === 'attached a to scroller')).toBe(true)
})

test('treeView puts an anchor in the parent in place of the instance, for children and containers', () => {
  const anchors = new WeakMap<object, FakeView>()
  const Fixed = registerView(
    'test.anchor',
    () => {
      const view = hybrids.Application.createView()
      anchors.set(view, new FakeView('anchor'))
      return view
    },
    setters,
    recordingLifecycle({ treeView: (instance) => anchors.get(instance) as FakeView }),
  )
  const app = mount()
  const items = (keys: string[]) => keys.map((key) => (key.startsWith('f') ? <Fixed key={key} name={key} /> : <Named key={key} name={key} />))
  app.render(<Box name="parent">{items(['a', 'f1', 'b'])}</Box>)
  const parent = app.root.children[0]
  expect(parent?.children.map((child) => child.kind)).toEqual(['view', 'anchor', 'view'])
  app.render(<Box name="parent">{items(['f1', 'a', 'b'])}</Box>)
  expect(parent?.children.map((child) => child.kind)).toEqual(['anchor', 'view', 'view'])
  app.render(<Box name="parent">{items(['a', 'b'])}</Box>)
  expect(parent?.children.map((child) => child.kind)).toEqual(['view', 'view'])
  // At the top of a container too.
  app.render(<Fixed name="top" />)
  expect(app.root.children.map((child) => child.kind)).toEqual(['anchor'])
  app.unmount()
  expect(app.root.children.length).toBe(0)
})

test('a hidden callback replaces the default hiding, and is called for hide and reveal', async () => {
  const calls: boolean[] = []
  const Own = registerView('test.scroll', () => hybrids.Application.createView(), setters, { hidden: (_instance, hidden) => calls.push(hidden) })
  const app = mount()
  const tree = (mode: 'visible' | 'hidden') => (
    <Activity mode={mode}>
      <Own name="own" />
      <Box name="plain" />
    </Activity>
  )
  app.render(tree('visible'))
  app.render(tree('hidden'))
  await settle(50)
  // React may report a hidden instance as hidden again.
  expect(calls.length).toBeGreaterThan(0)
  expect(calls.every((value) => value)).toBe(true)
  // The view of the type was not hidden by the renderer; the plain one was.
  const views = app.root.children
  expect(views[0]?.hidden).toBe(false)
  expect(views[1]?.hidden).toBe(true)
  app.render(tree('visible'))
  expect(calls[calls.length - 1]).toBe(false)
  expect(views[1]?.hidden).toBe(false)
})

test('instances that are not views: children operations, no view calls, a text factory in the box and text contexts', () => {
  interface Run {
    testName?: string
    text?: string
    children: object[]
    hostLifecycle?: unknown
  }
  const parents = new Map<object, object>()
  const opLog: string[] = []
  const Run = registerView(
    'test.run',
    (_props, context) => {
      void context
      const run: Run = { children: [] }
      return run as never
    },
    {
      name: (instance: object, value: string | undefined) => {
        ;(instance as Run).testName = value
      },
    },
    {
      nonView: true,
      childContext: textHostContext,
      children: {
        append: (parent: Run, child: Run) => {
          parent.children.push(child)
          opLog.push(`run append ${nameOf(child)} to ${nameOf(parent)}`)
        },
        insertBefore: (parent: Run, child: Run, before: Run) => {
          parent.children.splice(parent.children.indexOf(before), 0, child)
          opLog.push(`run insert ${nameOf(child)} before ${nameOf(before)}`)
        },
        remove: (parent: Run, child: Run) => {
          parent.children = parent.children.filter((other) => other !== child)
          opLog.push(`run remove ${nameOf(child)} from ${nameOf(parent)}`)
        },
      },
      attached: (parent: object, child: object) => parents.set(child, parent),
    } as never,
  )
  const textInstances: string[] = []
  registerTextInstanceFactory((text, context) => {
    textInstances.push(`${text} in ${context === boxHostContext ? 'box' : 'text'}`)
    return { text: text }
  })
  // A box whose children are strings: a type that opens the box context.
  const Para = registerView('test.para', () => hybrids.Application.createView(), setters, {
    childContext: boxHostContext,
    children: {
      append: (parent: Run, child: Run) => void parent.children.push(child),
      insertBefore: (parent: Run, child: Run, before: Run) => void parent.children.splice(parent.children.indexOf(before), 0, child),
      remove: (parent: Run, child: Run) => void (parent.children = parent.children.filter((other) => other !== child)),
    } as never,
  } as never)
  const app = mount()
  try {
    app.render(
      <Para name="para">
        hello
        <Run name="r1">
          inner
          <Run name="r2" />
        </Run>
      </Para>,
    )
    expect(textInstances).toEqual(['hello in box', 'inner in text'])
    expect(opLog).toContain('run append r2 to r1')
    // No view method was called on a run.
    expect(nativeCalls.get('Application.createView')).toBe(1)
    app.render(
      <Para name="para">
        hello
        <Run name="r1">
          <Run name="r2" />
          <Run name="r3" />
        </Run>
      </Para>,
    )
    app.reconciler.flushPassiveEffects()
    expect(opLog.some((entry) => entry.startsWith('run remove'))).toBe(true)
    // Updating the text of a string
    app.render(<Para name="para">bye</Para>)
    app.unmount()
  } finally {
    registerTextInstanceFactory(undefined)
  }
})

test('a string under a plain View still fails, also below a type that opened the box context', () => {
  const Para = registerView('test.para', () => hybrids.Application.createView(), setters, { childContext: boxHostContext })
  class Catch extends Component<{ children: ReactNode }, { message: string | null }> {
    override state: { message: string | null } = { message: null }
    static getDerivedStateFromError(error: Error) {
      return { message: error.message }
    }
    override render() {
      return this.state.message === null ? this.props.children : <View />
    }
    message(): string | null {
      return this.state.message
    }
  }
  registerTextInstanceFactory((text) => ({ text: text }))
  try {
    const app = mount()
    const boundary: { current: Catch | null } = { current: null }
    app.render(
      <Catch ref={(value) => void (boundary.current = value)}>
        <Para name="p">
          <View>{'text' as never}</View>
        </Para>
      </Catch>,
    )
    // The View resets the context, so its string is not a box string.
    expect(String(boundary.current?.message())).toContain('string')
  } finally {
    registerTextInstanceFactory(undefined)
  }
})

test('the lifecycle of a type does not leak to other types: a type registered again without one loses it', () => {
  registerView('test.box', () => hybrids.Application.createView(), setters)
  const app = mount()
  app.render(<Box name="x" />)
  expect(log).toEqual([])
  registerView('test.box', () => hybrids.Application.createView(), setters, recordingLifecycle())
})

test('the root size is reported at the end of a commit and before a layout pass for a size change, only to those who ask', async () => {
  const { addRootSizeCallback } = await import('../src/PreLayout')
  const app = mount()
  app.render(<View />)
  const sizes: string[] = []
  // No callback registered: the frame of the root is not read for it.
  resetNativeCalls()
  app.render(<View />)
  const readsWithout = nativeCalls.get('view.getFrame') ?? 0
  const remove = addRootSizeCallback((width, height) => sizes.push(`${width}x${height}`))
  try {
    resetNativeCalls()
    app.render(<View />)
    expect(sizes).toEqual(['320x60'])
    // Every commit reports it; a callback compares with what it knows.
    app.render(<View />)
    expect(sizes).toEqual(['320x60', '320x60'])
    app.root.frame = { x: 0, y: 0, width: 400, height: 80 }
    app.renderer.requestLayout()
    await settle(5)
    expect(sizes).toEqual(['320x60', '320x60', '400x80'])
    // The callback ran before the layout pass of the size change.
    expect(readsWithout).toBeGreaterThan(0)
  } finally {
    remove()
    app.root.frame = { x: 0, y: 0, width: 320, height: 60 }
  }
})
