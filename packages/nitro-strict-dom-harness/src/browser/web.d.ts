declare module 'parity-fixtures' {
  import type { Fixture } from '../fixture'
  const fixtures: Fixture[]
  export default fixtures
}
declare module '*.css'

declare module 'parity-styles' {
  import type { StyleRule } from 'nitro-strict-dom'
  export const styleTable: Readonly<Record<string, Readonly<Record<string, StyleRule>>>>
}

declare module 'parity-precedence' {
  export const styleOf: Record<string, () => never>
  export const themes: Record<string, unknown>
}
