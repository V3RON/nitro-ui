import { fallbackCss } from '../compiler/fallback'
import { createStubs } from '../stubs'
import type { Html } from '../types/html'
import { boxHostTypes } from './runtime/host'

export type * from '../types'

// The box elements are host type strings, as NitroUI's `View` is: no wrapper component, no hook, no
// provider per element (spec 04). Text elements (09), images and form fields (14, 15) are stubs
// until their milestones land.
const stubs = createStubs({ html: '09 for text elements, 14 and 15 for fields and images', css: '03' })

export const html: Html = { ...stubs.html, ...(boxHostTypes as unknown as Partial<Html>) }
/**
 * Milestone 03: `nitro-strict-dom/bundler-plugin` replaces every `css.*` call with a compiled
 * constant, so this object is never called in a compiled build. Without the plugin it is the
 * runtime fallback: it compiles with the same normalizer and warns once.
 */
export const css = fallbackCss
