import { readFile } from 'node:fs/promises'
import { relative, sep } from 'node:path'
import { DiagnosticCode, StyleDiagnostic, formatDiagnostic, locationOf } from './diagnostics'
import type { CompilerHost, Node, TransformOptions } from './host'
import { CompilerState, transformModule } from './transform-module'

/**
 * The Rolldown plugin both entries are made from: `nitro-strict-dom/bundler-plugin` (target
 * `native`, NitroUI's bundler) and `nitro-strict-dom/validator` (target `validate`, the Vite plugin
 * of milestone 06). It is plain structure, so it does not import a bundler.
 */

/** The parts of a Rolldown (or Vite 8) plugin context the plugin uses. */
export interface PluginContext {
  parse(code: string, options?: { lang?: 'js' | 'jsx' | 'ts' | 'tsx' }): unknown
  resolve(source: string, importer?: string, options?: { skipSelf?: boolean }): Promise<{ id: string; external?: boolean | string } | null>
  load(options: { id: string }): Promise<unknown>
  addWatchFile(id: string): void
  error(error: { message: string; id?: string; loc?: { file?: string; line: number; column: number }; code?: string }): never
}

export interface StylePluginOptions {
  /** The project root. Optional for a Vite plugin, which learns it in `configResolved`. */
  readonly root?: string
  readonly mode: 'development' | 'production'
  readonly target: 'native' | 'validate'
  /** Prints the compiled form of each module whose path contains this text (`true`: every module). */
  readonly explain?: boolean | string
}

/** A Rolldown plugin object, as far as this package builds one. */
export interface StylePlugin {
  readonly name: string
  readonly enforce: 'pre'
  buildStart(this: PluginContext, options?: { plugins?: unknown }): void
  /** Vite only: learns the root and checks the order of the resolved plugins. */
  configResolved(config: { root: string; plugins?: readonly { name: string }[] }): void
  readonly transform: {
    readonly filter: { readonly id: { readonly include: RegExp; readonly exclude: RegExp[] }; readonly code: { readonly include: string } }
    handler(this: PluginContext, code: string, id: string): Promise<{ code: string; map: null } | null>
  }
}

/** Plugins that rewrite `css` calls before this one runs. They must come after it. */
const REWRITERS = /stylex/i

/** The sources of this package mention the package name in messages and are not app code. */
const OWN_SOURCES = /[\\/]nitro-strict-dom[\\/](?:src|dist)[\\/]/

function languageOf(id: string): 'js' | 'jsx' | 'ts' | 'tsx' {
  const path = id.split('?')[0] ?? id
  if (path.endsWith('.tsx')) return 'tsx'
  if (/\.[cm]?ts$/.test(path)) return 'ts'
  return 'jsx'
}

function hostOf(context: PluginContext): CompilerHost {
  return {
    parse: (code, id) => context.parse(code, { lang: languageOf(id) }) as Node,
    resolve: (source, importer) => context.resolve(source, importer),
    addWatchFile: (id) => context.addWatchFile(id),
    readFile: (id) => readFile(id.split('?')[0] ?? id, 'utf8'),
    load: async (id) => {
      await context.load({ id: id })
    },
  }
}

/** Reports a diagnostic through the bundler, with file, line, column and a code frame. */
export function reportDiagnostic(context: PluginContext, error: StyleDiagnostic, id: string, code: string, root: string): never {
  const file = error.source?.file ?? id
  const text = error.source?.text ?? code
  const path = (file.split('?')[0] ?? file).startsWith('/') ? relative(root, file.split('?')[0] ?? file).split(sep).join('/') : file
  const where = error.offset === undefined ? undefined : { file: path, ...locationOf(text, error.offset) }
  return context.error({
    message: formatDiagnostic(error, where, text),
    id: file,
    code: error.code,
    ...(where === undefined ? {} : { loc: { file: file, line: where.line, column: where.column } }),
  })
}

/** The plugin object. `state` is exposed for tests. */
export function createStylePlugin(options: StylePluginOptions): StylePlugin & { readonly state: CompilerState } {
  const state = new CompilerState()
  let root = options.root ?? process.cwd()
  const transformOptions = (): TransformOptions => ({ root: root, mode: options.mode, target: options.target })
  const checkOrder = (names: readonly string[], fail: (message: string) => never): void => {
    const own = names.findIndex((name) => name.startsWith('nitro-strict-dom:'))
    const rewriter = names.findIndex((name) => REWRITERS.test(name))
    if (own !== -1 && rewriter !== -1 && rewriter < own) {
      fail(
        `[${DiagnosticCode.PluginOrder}] The plugin "${names[rewriter]}" runs before nitro-strict-dom's. It rewrites css.* calls first, so nothing is validated and an unsupported property builds without an error. List nitro-strict-dom's plugin before it.`,
      )
    }
  }
  return {
    name: options.target === 'native' ? 'nitro-strict-dom:style' : 'nitro-strict-dom:validate',
    enforce: 'pre',
    state: state,
    configResolved(config) {
      if (options.root === undefined) root = config.root
      checkOrder((config.plugins ?? []).map((plugin) => plugin.name), (message) => {
        throw new Error(message)
      })
    },
    buildStart(buildOptions) {
      state.clear()
      const plugins = buildOptions?.plugins
      if (Array.isArray(plugins)) {
        const names = plugins.flat(Infinity).map((plugin: unknown) => (typeof plugin === 'object' && plugin !== null && 'name' in plugin ? String((plugin as { name: unknown }).name) : ''))
        checkOrder(names, (message) => this.error({ message: message, code: DiagnosticCode.PluginOrder }))
      }
    },
    transform: {
      filter: {
        id: { include: /\.[cm]?[jt]sx?(\?.*)?$/, exclude: [/\0/, OWN_SOURCES] },
        code: { include: 'nitro-strict-dom' },
      },
      async handler(code, id) {
        try {
          const result = await transformModule(hostOf(this), state, code, id, transformOptions())
          if (result !== null && options.explain !== undefined && options.explain !== false && (options.explain === true || id.includes(options.explain))) {
            console.log(`[nitro-strict-dom] ${relative(root, id.split('?')[0] ?? id)}\n${result.code}\n`)
          }
          return result
        } catch (error) {
          if (error instanceof StyleDiagnostic) reportDiagnostic(this, error, id, code, root)
          throw error
        }
      },
    },
  }
}
