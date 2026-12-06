import { resolve } from 'node:path'

/** `packages/nitro-strict-dom-harness`. */
export const packageRoot = resolve(import.meta.dirname, '..', '..')
/** The repository root. */
export const repoRoot = resolve(packageRoot, '..', '..')
