import { mock } from 'bun:test'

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
export const { FakeView, mount, nativeCalls, resetNativeCalls, totalNativeCalls, styleWriteCalls, layoutValue, layoutValues, resetLayoutValues, settle, layoutChildren } = native
export const View = viewModule.View
export const registryModule = registry

/** `html.*` as the runtime registers it: host type strings. */
export const html = host.boxHostTypes as unknown as Record<string, never>
