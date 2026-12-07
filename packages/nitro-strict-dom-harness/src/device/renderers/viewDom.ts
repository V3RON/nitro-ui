import { makeViewRenderer } from './view'

/** NitroUI `View` with what the DOM runtime sets on every layout node, both of spec 07's: web sizing and the display scale. `html-div` is judged against it. */
export const viewDomRenderer = makeViewRenderer('nitro-view-dom', { webSizing: true, displayScale: true })
