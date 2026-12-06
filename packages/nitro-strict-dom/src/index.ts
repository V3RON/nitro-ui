/**
 * The `types` entry of the package: what TypeScript resolves for `nitro-strict-dom` whatever the
 * condition, so one set of types serves both platforms. Run time comes from `./native/index.ts`
 * (NitroUI's bundler, condition `nitro-ui`) or `./web/index.ts` (everything else).
 */
import type { Css } from './types/css'
import type { Html } from './types/html'

export type * from './types'

export declare const html: Html
export declare const css: Css
