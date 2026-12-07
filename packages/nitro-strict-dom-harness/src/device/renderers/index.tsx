import type { DeviceRenderer } from '../renderer'
import { htmlRenderer } from './html'
import { viewDomRenderer } from './viewDom'
import { makeViewRenderer, viewRenderer } from './view'

/** NitroUI `View` with `NLSetWebSizing` on every node: what spec 07 finding 20 changes for `html.*` elements (decided: follow the web). */
export const viewWebRenderer = makeViewRenderer('nitro-view-web', { webSizing: true })
/** NitroUI `View` with the real display scale on every node (spec 07 finding 21). */
export const viewScaledRenderer = makeViewRenderer('nitro-view-scaled', { displayScale: true })

/**
 * Every renderer that can run on a device, by name. The parity test files register one `describe` block per renderer in this
 * table, tagged `[<name>]`, and the host selects which ones run with `nitro-ui test -t '\[<name>\]'`, so `View` and `html.*`
 * are two runs of the same bundle, judged side by side, and neither replaces the other.
 */
export const renderers: Record<string, DeviceRenderer> = {
  [viewRenderer.name]: viewRenderer,
  [viewWebRenderer.name]: viewWebRenderer,
  [viewScaledRenderer.name]: viewScaledRenderer,
  [viewDomRenderer.name]: viewDomRenderer,
  [htmlRenderer.name]: htmlRenderer,
}
