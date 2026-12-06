/**
 * `nitro-strict-dom/bundler-plugin`: the Rolldown plugin of milestone 03. It is listed in
 * `app.json` under `bundler.plugins`. A stub today, so that the export resolves.
 */
import { notImplemented } from '../stubs'

export interface BundlerPluginContext {
  readonly root: string
  readonly platform: 'ios' | 'android' | undefined
  readonly mode: 'development' | 'production'
}

export default function nitroStrictDom(_context: BundlerPluginContext): never {
  return notImplemented('the bundler plugin', '03')
}
