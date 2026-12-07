import { css } from 'nitro-strict-dom'

/** Colours that follow the OS colour scheme, and an accent. */
export const palette = css.defineVars({
  page: { default: '#ffffff', '@media (prefers-color-scheme: dark)': '#0b1220' },
  surface: { default: '#f4f4f5', '@media (prefers-color-scheme: dark)': '#1e293b' },
  text: { default: '#18181b', '@media (prefers-color-scheme: dark)': '#f4f4f5' },
  accent: '#2563eb',
})

/** A breakpoint shared by every component. */
export const bp = css.defineConsts({ wide: '@media (min-width: 640px)' })
