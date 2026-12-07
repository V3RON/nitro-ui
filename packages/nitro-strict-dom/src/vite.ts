/**
 * `nitro-strict-dom/vite`: the whole web setup of an app (spec 06).
 *
 * ```ts
 * // vite.config.ts
 * import react from '@vitejs/plugin-react'
 * import dom from 'nitro-strict-dom/vite'
 *
 * export default { plugins: [dom(), react()] }
 * ```
 *
 * `dom()` returns an array of plugins, in an order that matters:
 *
 * 1. Validation: the shared normalizer of the style compiler runs on every `css.*` call and fails
 *    the build with the diagnostic NitroUI's bundler gives, for what native cannot express. It must
 *    come before StyleX, which removes the `css` import and the calls (a plugin order check in the
 *    validator fails the build when it does not).
 * 2. `ssr.noExternal` for this package, which Vite would otherwise load in Node for server rendering,
 *    where its `reset.css` import fails.
 * 3. A `load` hook for `*.css.ts` token files that makes them reach StyleX before their importers
 *    (spec 06, open question 4: StyleX collects a `defineConsts` value only from the file that
 *    defines it, and without this a dev stylesheet request between the two files fails).
 * 4. The cascade layer statement, first in `<head>`.
 * 5. StyleX, configured by us and not exposed.
 *
 * This file ships as built JavaScript (`dist/vite.js`, see `scripts/build.ts`): Node loads a Vite
 * config and does not strip TypeScript under `node_modules`. Bun uses the source.
 */
import stylex from '@stylexjs/unplugin'
import { readFileSync } from 'node:fs'
import type { PluginOption } from 'vite'
import { validationPlugin } from './compiler/validator'
import { RESET_LAYER_STATEMENT } from './shared/reset'

/** The package name: StyleX's import source, and the package Vite must not externalize for SSR. */
const PACKAGE_NAME = 'nitro-strict-dom'

/** `tokens.css.ts`, `colors.css.tsx`, ...: the files `defineVars`, `defineConsts`, `createTheme` and `keyframes` live in. */
const TOKEN_FILE = /\.css\.[cm]?[jt]sx?$/
const IN_NODE_MODULES = /[\\/]node_modules[\\/]/

export interface DomOptions {
  /** The project root, for diagnostics and StyleX's module resolution. Default: the working directory. */
  readonly root?: string
}

/** Settings for tests of the plugin itself. Not part of the public API. */
export interface DomInternalOptions extends DomOptions {
  /** Leave out the `load` hook of token files, to reproduce the dev server race. Default `true`. */
  readonly loadTokenFiles?: boolean
}

/** `<style>@layer nitro-strict-dom.reset;</style>`, for an app that renders its own HTML shell. */
export { RESET_LAYER_STATEMENT }

export function createDomPlugins(options: DomInternalOptions = {}): PluginOption[] {
  const root = options.root ?? process.cwd()
  // Without a root the validator learns Vite's, for the paths in its diagnostics.
  const validation = validationPlugin(options.root === undefined ? {} : { root: options.root })

  const ssr: PluginOption = {
    name: 'nitro-strict-dom:ssr',
    config: () => ({ ssr: { noExternal: [PACKAGE_NAME] } }),
  }

  const tokenFiles: PluginOption = {
    name: 'nitro-strict-dom:token-files',
    load(id) {
      const file = id.split('?')[0] ?? id
      if (!TOKEN_FILE.test(file) || IN_NODE_MODULES.test(file)) return null
      try {
        return readFileSync(file, 'utf8')
      } catch {
        return null
      }
    },
  }

  // Layer order is the order of first appearance. In the dev server Vite appends the reset's
  // <style> after StyleX's stylesheet, which would put the reset above every generated rule.
  const layerOrder: PluginOption = {
    name: 'nitro-strict-dom:layer-order',
    transformIndexHtml: () => [{ tag: 'style', children: RESET_LAYER_STATEMENT, injectTo: 'head-prepend' }],
  }

  const styles = stylex.vite({
    importSources: [{ from: PACKAGE_NAME, as: 'css' }],
    useCSSLayers: true,
    styleResolution: 'property-specificity',
    unstable_moduleResolution: { type: 'commonJS', rootDir: root, themeFileExtension: '.css' },
  }) as PluginOption

  return [validation, ssr, ...(options.loadTokenFiles === false ? [] : [tokenFiles]), layerOrder, styles]
}

/** The plugins of the web target. See the file comment. */
export default function dom(options: DomOptions = {}): PluginOption[] {
  return createDomPlugins({ root: options.root })
}
