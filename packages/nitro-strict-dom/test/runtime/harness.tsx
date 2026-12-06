import { mock } from 'bun:test'
import type { ReactNode } from 'react'

// Host-side harness for the native runtime: the real reconciler and NitroUI's renderer on a fake
// native layer that counts every call (`nitro-ui-renderer/test/hostHarness.tsx`). Importing this
// module sets `__DEV__`, replaces `nitro-ui-renderer` with the renderer's source modules that do
// not load native code, and then loads the runtime, so import runtime modules through `rt`.

Object.defineProperty(globalThis, '__DEV__', { value: true })

const native = await import('../../../nitro-ui-renderer/test/hostHarness')
const registry = await import('../../../nitro-ui-renderer/src/ViewRegistry')
const preLayout = await import('../../../nitro-ui-renderer/src/PreLayout')
const hostConfig = await import('../../../nitro-ui-renderer/src/NitroRendererHostConfig')
const viewModule = await import('../../../nitro-ui-renderer/src/components/View')

mock.module('nitro-ui-renderer', () => ({
  Application: native.hybrids.Application,
  registerView: registry.registerView,
  addPreLayoutCallback: preLayout.addPreLayoutCallback,
  addRootSizeCallback: preLayout.addRootSizeCallback,
  requestLayoutOfAllRoots: preLayout.requestLayoutOfAllRoots,
  setViewHidden: hostConfig.setViewHidden,
}))

export const rt = await import('../../src/native/runtime/index')
export const host = await import('../../src/native/runtime/host')
export const style = await import('../../src/native/runtime/style')
export const apply = await import('../../src/native/runtime/apply')
export const flush = await import('../../src/native/runtime/flush')
export const tags = await import('../../src/native/runtime/tags')
export const { FakeView, nativeCalls, resetNativeCalls, totalNativeCalls, styleWriteCalls, layoutValue, layoutValues, resetLayoutValues, settle, layoutChildren } = native
export const View = viewModule.View

const mounted: ReturnType<typeof native.mount>[] = []
/** `mount` of the renderer's harness, remembering the app so that `cleanup` can unmount it. */
export function mount(): ReturnType<typeof native.mount> {
  const app = native.mount()
  mounted.push(app)
  return app
}
/** `mount` with a root of the given size, which the renderer reports to the runtime at the end of each commit. */
export function mountSized(width: number, height: number): ReturnType<typeof native.mount> {
  const app = mount()
  app.root.frame = { x: 0, y: 0, width: width, height: height }
  return app
}
/** Unmounts every app of the test, so that the registries of the runtime are empty for the next one. Call from `afterEach`. */
export function cleanup(): void {
  for (const app of mounted.splice(0)) app.unmount()
  rt.resetFlushState()
  rt.lookups.walks = 0
}

/** What React does with a host type, by hand: create an instance and set its props in the render phase, attach children to it. */
export function createByHand(style: unknown) {
  type Created = InstanceType<typeof native.FakeView> & { hostLifecycle?: unknown; domElement?: InstanceType<typeof rt.DomElement> }
  const registry = registryModule.viewRegistry as unknown as {
    factories: Record<string, (props: object, context: object) => Created>
    propSetters: Record<string, { style: (view: unknown, style: unknown) => void }>
    lifecycles: Record<string, { attached: (parent: unknown, child: unknown) => void; needsMounted: (view: unknown) => boolean }>
  }
  const type = 'dom.box:div'
  const view = registry.factories[type]?.({}, {})
  const lifecycle = registry.lifecycles[type]
  if (view === undefined || lifecycle === undefined) throw new Error('no type')
  view.hostLifecycle = lifecycle
  registry.propSetters[type]?.style(view, style)
  lifecycle.needsMounted(view)
  const element = view.domElement
  if (element === undefined) throw new Error('no element')
  return {
    view: view,
    element: element,
    /** `appendInitialChild`: a child of a new instance. */
    attach(child: { view: Created }) {
      view.appendChild(child.view)
      lifecycle.attached(view, child.view)
    },
    /** `appendChild` of a commit: this instance under a parent view. */
    attachTo(parent: InstanceType<typeof native.FakeView>) {
      parent.appendChild(view)
      lifecycle.attached(parent, view)
    },
  }
}
export const registryModule = registry

/** `html.*` as the runtime registers it: host type strings. */
export const html = host.boxHostTypes as unknown as Record<string, never>

/** A host element as a JSX component (at run time it is a string, as `View` is). */
export type ElementProps = { style?: unknown; children?: ReactNode; ref?: unknown }
type ElementComponent = (props: ElementProps) => ReactNode
function component(tag: string): ElementComponent {
  return host.boxHostTypes[tag] as unknown as ElementComponent
}
export const Div = component('div')
export const Button = component('button')
export const Hr = component('hr')
export const Section = component('section')

export type FakeViewType = InstanceType<typeof native.FakeView>
