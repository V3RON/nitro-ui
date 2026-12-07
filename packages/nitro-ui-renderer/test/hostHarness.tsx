import { mock } from 'bun:test'
import type { ReactNode } from 'react'
import type { HybridObject } from 'nitro-core'
import type { View as NativeView, CornerCurve } from '../src/specs/View.nitro'
import type { Corner } from '../src/specs/Corner'
import type { Frame } from '../src/specs/Frame'
import type { GestureRecognizer } from '../src/specs/Gestures/GestureRecognizer.nitro'

// A fake native layer for tests of the host config and of what registers host types (the DOM
// layer's runtime). It counts every call into it: each method and property write on a view and
// each layout function, and it keeps the layout values last written. Importing this module
// replaces the native hybrids and the layout API, so import everything that uses them after it.

/** Calls into the fake native layer since the last reset, by name. */
export const nativeCalls = new Map<string, number>()
function count(name: string): void {
  nativeCalls.set(name, (nativeCalls.get(name) ?? 0) + 1)
}
export function resetNativeCalls(): void {
  nativeCalls.clear()
}
export function totalNativeCalls(): number {
  let total = 0
  for (const value of nativeCalls.values()) total += value
  return total
}
/** Calls of the `NLSet*` layout functions and the view setters, which are what a style write costs. */
export function styleWriteCalls(): number {
  let total = 0
  for (const [name, value] of nativeCalls) {
    // How a node lays out at all, set once when it is created, is not a style write.
    if (name === 'layout.NLSetWebSizing' || name === 'layout.NLSetScale') continue
    if (name.startsWith('layout.NLSet') || name === 'view.setBackgroundColor' || name === 'view.setBorderColor' || name === 'view.opacity=' || name === 'view.cornerRadius=' || name === 'view.borderWidth=') total += value
  }
  return total
}

let nextNode = 1
const nodes = new Map<number, { children: number[]; owner?: number; view?: FakeView }>()

function fakeView(view: NativeView | undefined): FakeView {
  if (view instanceof FakeView) return view
  throw new Error('Expected a test native view')
}

export class FakeView implements NativeView {
  private pointer = nextNode++
  frame: Frame = { x: 0, y: 0, width: 320, height: 60 }
  parentView?: FakeView
  children: FakeView[] = []
  backgroundColor?: number
  borderColor?: number
  hidden = false
  clipsToBounds = false
  cornerCurve: CornerCurve = 'circular'
  maskedCorners: Corner[] = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']
  safeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 }
  translation = { x: 0, y: 0, z: 0 }
  scale = { x: 1, y: 1, z: 1 }
  rotation = 0
  isUserInteractionEnabled = true
  private values = { opacity: 1, cornerRadius: 0, borderWidth: 0 }

  constructor(readonly kind: string) {
    nodes.set(this.pointer, { children: [], view: this })
  }
  get layoutNodePtr() {
    count('view.layoutNodePtr')
    return this.pointer
  }
  get parent() {
    count('view.parent')
    return this.parentView
  }
  get opacity() {
    return this.values.opacity
  }
  set opacity(value: number) {
    count('view.opacity=')
    this.values.opacity = value
  }
  get cornerRadius() {
    return this.values.cornerRadius
  }
  set cornerRadius(value: number) {
    count('view.cornerRadius=')
    this.values.cornerRadius = value
  }
  get borderWidth() {
    return this.values.borderWidth
  }
  set borderWidth(value: number | undefined) {
    count('view.borderWidth=')
    this.values.borderWidth = value ?? 0
  }
  appendChild(value: NativeView) {
    count('view.appendChild')
    const child = fakeView(value)
    child.parentView?.remove(child)
    child.parentView = this
    this.children.push(child)
  }
  insertBefore(value: NativeView, beforeValue: NativeView) {
    count('view.insertBefore')
    const child = fakeView(value)
    const before = fakeView(beforeValue)
    child.parentView?.remove(child)
    const index = this.children.indexOf(before)
    child.parentView = this
    this.children.splice(index, 0, child)
  }
  private remove(child: FakeView) {
    this.children = this.children.filter((candidate) => candidate !== child)
    child.parentView = undefined
  }
  removeChild(value: NativeView) {
    count('view.removeChild')
    this.remove(fakeView(value))
  }
  getFrame() {
    count('view.getFrame')
    return this.frame
  }
  getFrameInWindow() {
    count('view.getFrameInWindow')
    return this.frame
  }
  setFrame(value: Frame) {
    count('view.setFrame')
    this.frame = value
  }
  setHidden(hidden: boolean) {
    count('view.setHidden')
    this.hidden = hidden
  }
  setBackgroundColor(value?: number) {
    count('view.setBackgroundColor')
    this.backgroundColor = value
  }
  setBorderColor(value?: number) {
    count('view.setBorderColor')
    this.borderColor = value
  }
  setTranslation(x: number, y: number, z: number) {
    count('view.setTranslation')
    this.translation = { x: x, y: y, z: z }
  }
  setScale(x: number, y: number, z: number) {
    count('view.setScale')
    this.scale = { x: x, y: y, z: z }
  }
  setRotation(degrees: number) {
    count('view.setRotation')
    this.rotation = degrees
  }
  setGestureRecognizers(_recognizers?: GestureRecognizer[]) {
    count('view.setGestureRecognizers')
  }
  setBackgroundGradient() {
    count('view.setBackgroundGradient')
  }
  setBoxShadows() {
    count('view.setBoxShadows')
  }
  afterUpdate() {
    count('view.afterUpdate')
  }
  animate(): never {
    throw new Error('Animations are outside this harness')
  }
  animateSpring(): never {
    throw new Error('Animations are outside this harness')
  }
  equals(other: HybridObject) {
    return other === this
  }
  dispose() {}
}

/** The last arguments of each layout setter on each node, keyed `<node>.<function>` or `<node>.<function>.<edge>` for the setters that take one. */
export const layoutValues = new Map<string, (number | boolean)[]>()
export function layoutValue(view: FakeView, name: string, edge?: number): (number | boolean)[] | undefined {
  return layoutValues.get(`${view.layoutNodePtr}.${name}${edge === undefined ? '' : `.${edge}`}`)
}
export function resetLayoutValues(): void {
  layoutValues.clear()
}
const EDGE_FUNCTIONS = new Set(['NLSetMargin', 'NLSetPadding', 'NLSetInset', 'NLSetBorder'])

function nodeFor(pointer: number) {
  const node = nodes.get(pointer)
  if (node === undefined) throw new Error(`Unknown test layout node: ${pointer}`)
  return node
}
function detachNode(pointer: number) {
  const child = nodeFor(pointer)
  if (child.owner === undefined) return
  const parent = nodeFor(child.owner)
  parent.children = parent.children.filter((value) => value !== pointer)
  child.owner = undefined
}
/** The layout node's children, as views, in order. */
export function layoutChildren(view: FakeView): FakeView[] {
  const result: FakeView[] = []
  for (const pointer of nodeFor(view.layoutNodePtr).children) {
    const child = nodeFor(pointer).view
    if (child !== undefined) result.push(child)
  }
  return result
}
/** Nodes that exist and are in no layout tree and have no view in `root`'s native tree, for leak checks. */
export function layoutNodeCount(): number {
  return nodes.size
}

const layoutImpl: Record<string, (...values: number[]) => unknown> = {
  NLNullNode() {
    return 0
  },
  NLNodeFromHandle(pointer) {
    return pointer
  },
  NLChildCount(pointer = 0) {
    return nodeFor(pointer).children.length
  },
  NLFirstChild(pointer = 0) {
    return nodeFor(pointer).children[0] ?? 0
  },
  NLAppendChild(parent = 0, child = 0) {
    detachNode(child)
    nodeFor(child).owner = parent
    nodeFor(parent).children.push(child)
  },
  NLInsertBefore(parent = 0, child = 0, before = 0) {
    if (child === before) return
    detachNode(child)
    const children = nodeFor(parent).children
    const index = children.indexOf(before)
    if (index < 0) throw new Error('Missing reference child')
    nodeFor(child).owner = parent
    children.splice(index, 0, child)
  },
  NLRemoveChild(parent = 0, child = 0) {
    if (nodeFor(child).owner === parent) detachNode(child)
  },
  NLSolve() {},
  NLApplyLayout() {},
}
const layoutMock = new Proxy(layoutImpl, {
  get(target, property): unknown {
    if (typeof property !== 'string') return undefined
    const implementation = target[property]
    if (implementation !== undefined) {
      return (...values: number[]) => {
        count(`layout.${property}`)
        return implementation(...values)
      }
    }
    if (property.startsWith('NLSet')) {
      return (node: number, ...values: (number | boolean)[]) => {
        count(`layout.${property}`)
        const edge = EDGE_FUNCTIONS.has(property) ? `.${String(values[0])}` : ''
        layoutValues.set(`${node}.${property}${edge}`, EDGE_FUNCTIONS.has(property) ? values.slice(1) : values)
      }
    }
    // Enum constants: the renderer only compares them with each other.
    return property
  },
})
// Not restored after the tests: this module is evaluated once per process, and every test file of
// the process that imports it needs the layout API.
Object.defineProperty(globalThis, 'nitroLayout', { value: layoutMock, configurable: true })

export const hybrids = {
  Application: {
    displayScale: 3,
    createView: () => {
      count('Application.createView')
      return new FakeView('view')
    },
  },
}
mock.module('../src/hybrids', () => hybrids)
mock.module('nitro-ui-core', () => ({ Platform: { OS: 'android' } }))

const { createNitroRenderer } = await import('../src/NitroRendererHostConfig')
const { RendererContext } = await import('../src/contexts/RendererContext')
export const { View } = await import('../src/components/View')

export function mount() {
  const root = new FakeView('root')
  const renderer = createNitroRenderer(root)
  const reconciler = renderer.reconciler
  const fail = (error: unknown) => {
    throw error
  }
  const caught: unknown[] = []
  const fiber = reconciler.createContainer({ rootView: root }, 1, null, false, false, 'test', fail, (error) => void caught.push(error), fail, () => {}, null)
  return {
    root: root,
    renderer: renderer,
    reconciler: reconciler,
    fiber: fiber,
    /** Errors that an error boundary caught. */
    caught: caught,
    render(content: ReactNode) {
      const element = <RendererContext value={renderer}>{content}</RendererContext>
      reconciler.updateContainerSync(element, fiber, null, null)
      reconciler.flushSyncWork()
    },
    unmount() {
      reconciler.updateContainerSync(null, fiber, null, null)
      reconciler.flushSyncWork()
      reconciler.flushPassiveEffects()
    },
  }
}

export async function settle(milliseconds = 25): Promise<void> {
  const turns = Math.ceil(milliseconds / 5)
  for (let turn = 0; turn < turns; turn++) await new Promise<void>((resolve) => setTimeout(resolve, 5))
}
