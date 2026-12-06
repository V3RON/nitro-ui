import { fallbackCss } from '../compiler/fallback'
import { createStubs } from '../stubs'

export type * from '../types'

// Milestone 04 replaces `html` with host type strings (`dom.box`, ...), as NitroUI does for `View`.
const stubs = createStubs({ html: '04', css: '03' })

export const html = stubs.html
/**
 * Milestone 03: `nitro-strict-dom/bundler-plugin` replaces every `css.*` call with a compiled
 * constant, so this object is never called in a compiled build. Without the plugin it is the
 * runtime fallback: it compiles with the same normalizer and warns once.
 */
export const css = fallbackCss
