import { createStubs } from '../stubs'

export type * from '../types'

// Milestone 06 replaces these with the react-dom elements and the StyleX hand-off.
const stubs = createStubs({ html: '06', css: '06' })

export const html = stubs.html
export const css = stubs.css
