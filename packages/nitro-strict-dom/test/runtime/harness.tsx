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
/** Unmounts every app of the test, so that the registries of the runtime are empty for the next one. Call from `afterEach`. */
export function cleanup(): void {
  for (const app of mounted.splice(0)) app.unmount()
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
