/**
 * `nitro-strict-dom/bundler-plugin`: the style compiler as a Rolldown plugin for NitroUI's
 * bundler. List it in `app.json`:
 *
 * ```json
 * { "bundler": { "plugins": ["nitro-strict-dom/bundler-plugin"] } }
 * ```
 *
 * It replaces every `css.create`, `css.defineVars`, `css.createTheme`, `css.defineConsts` and
 * `css.keyframes` call with a hoisted, frozen module-level constant in the compiled format
 * (`nitro-strict-dom/shared`), after evaluating the arguments statically and normalizing them
 * with the library the web validator and the runtime fallback use.
 *
 * An option object turns on `explain`: `["nitro-strict-dom/bundler-plugin", { "explain": "Button" }]`
 * prints the compiled form of each module whose path contains the text (`true`: all).
 */
import { createStylePlugin, type StylePlugin } from './plugin-core'

export interface BundlerPluginContext {
  readonly root: string
  readonly platform: 'ios' | 'android' | undefined
  readonly mode: 'development' | 'production'
}

export interface BundlerPluginOptions {
  /** Prints the compiled form of each module whose path contains this text, or of every module for `true`. */
  readonly explain?: boolean | string
}

export default function nitroStrictDom(context: BundlerPluginContext, options?: BundlerPluginOptions): StylePlugin {
  return createStylePlugin({ root: context.root, mode: context.mode, target: 'native', ...(options?.explain === undefined ? {} : { explain: options.explain }) })
}
