import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { URL } from 'node:url'
import { build, type OutputChunk, type Plugin } from 'rolldown'
import { buildOptions } from './buildOptions'
import type { BundleOptions } from './bundle'

// nitro-strict-dom is compiled ahead of time with the framework: its flush and apply paths are hot
// (spec 04). An application that does not import it pays nothing, since roots are collected from imports.
const frameworkPackages = /^(?:react|nitro-strict-dom|nitro-ui-(?:core|navigation|renderer|runtime))(?:\/|$)/

/** Resolve package imports through the app's dependency graph, including symlinked workspaces. */
function collectFrameworkRoots(roots: Set<string>): Plugin {
  return {
    name: 'nitro-ui-static-framework',
    resolveId: {
      filter: { id: frameworkPackages },
      async handler(source, importer, options) {
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
        if (resolved !== null) roots.add(resolved.id)
        return resolved
      },
    },
  }
}

function collectNativeChunks(chunks: Map<string, OutputChunk>, roots: Set<string>): Set<OutputChunk> {
  const native = new Set<OutputChunk>()
  function visit(chunk: OutputChunk): void {
    if (native.has(chunk)) return
    if (chunk.isEntry) throw new Error('The native framework imports the application entry.')
    native.add(chunk)
    for (const id of [...chunk.imports, ...chunk.dynamicImports]) {
      const dependency = chunks.get(id)
      if (dependency === undefined) throw new Error(`The native framework could not resolve chunk ${id}.`)
      visit(dependency)
    }
  }
  for (const chunk of chunks.values()) {
    if (chunk.isEntry) continue
    const hasFrameworkRoot = chunk.moduleIds.some((id) => roots.has(id))
    if (hasFrameworkRoot) visit(chunk)
  }
  return native
}

function chunkFactories(chunks: OutputChunk[]): string {
  const factories = chunks.map((chunk) => {
    const name = JSON.stringify(`./${chunk.fileName}`)
    return `${name}: function(require, module, exports) {\n${chunk.code}\n}`
  })
  return factories.join(',\n')
}

export async function splitStaticFramework(entry: string, options: BundleOptions) {
  const roots = new Set<string>()
  const input = buildOptions(entry, options)
  const collectRoots = collectFrameworkRoots(roots)
  const result = await build({
    ...input,
    plugins: [input.plugins, collectRoots],
    write: false,
    output: {
      format: 'cjs',
      entryFileNames: 'app.js',
      chunkFileNames: '[name]-[hash].js',
      strictExecutionOrder: true,
      dynamicImportInCjs: false,
      codeSplitting: { groups: [{ name: 'framework', test: (id) => roots.has(id), includeDependenciesRecursively: true }] },
    },
  })

  const chunks = new Map<string, OutputChunk>()
  let entryChunk: OutputChunk | undefined
  for (const output of result.output) {
    if (output.type !== 'chunk') continue
    chunks.set(output.fileName, output)
    if (output.isEntry) entryChunk = output
  }
  if (entryChunk === undefined) throw new Error('The release bundle is missing its entry chunk.')

  const native = collectNativeChunks(chunks, roots)
  const allChunks = Array.from(chunks.values())
  const app = allChunks.filter((chunk) => !native.has(chunk))
  const frameworkFactories = chunkFactories([...native])
  const appFactories = chunkFactories(app)
  const loaderURL = new URL('./runtime/staticFramework.js', import.meta.url)
  const loader = await readFile(loaderURL, 'utf8')
  const frameworkCode = `${loader}
const requireFramework = createChunkLoader({${frameworkFactories}})
function start(factories, entry) {
  const requireApp = createChunkLoader(factories, requireFramework)
  return requireApp(entry)
}`
  const hash = createHash('sha256')
  hash.update(frameworkCode)
  const fingerprint = hash.digest('hex')
  const id = JSON.stringify(fingerprint)
  const entryId = JSON.stringify(`./${entryChunk.fileName}`)
  const hasExports = entryChunk.exports.length > 0
  const assignExports = hasExports ? 'var NitroExample = ' : ''
  const returnExports = hasExports ? 'return ' : ''
  return {
    framework: `(function () {\n${frameworkCode}\nglobalThis.__nitroUIFramework = { id: ${id}, start: start }\n})()\n`,
    app: `${assignExports}(function () {
  const framework = globalThis.__nitroUIFramework
  if (framework?.id !== ${id}) throw new Error('Rebuild the app and its bytecode with the same native framework.')
  ${returnExports}framework.start({${appFactories}}, ${entryId})
})()\n`,
  }
}
