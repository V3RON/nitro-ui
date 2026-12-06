import { createStubs } from '../stubs'

export type * from '../types'

// Milestone 04 replaces `html` with host type strings (`dom.box`, ...), as NitroUI does for `View`.
// Milestone 03 replaces `css`: the compiler turns calls into constants, and the runtime fallback compiles uncompiled ones.
const stubs = createStubs({ html: '04', css: '03' })

export const html = stubs.html
export const css = stubs.css
