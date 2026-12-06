// Tokens for dom.compiler.harness.tsx: the example of spec 03, compiled by nitro-strict-dom/bundler-plugin.
import { css } from 'nitro-strict-dom'

export const colors = css.defineVars({
  bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' },
  accent: 'royalblue',
})
export const bp = css.defineConsts({ wide: '@media (min-width: 768px)' })
export const brand = css.createTheme(colors, { accent: 'crimson' })
export const fade = css.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
