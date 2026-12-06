import { dirname, join, resolve } from 'node:path'
import type { CompilerHost, Node } from '../src/compiler/host'
import { StyleDiagnostic, formatDiagnostic, locationOf } from '../src/compiler/diagnostics'
import { CompilerState, transformModule } from '../src/compiler/transform-module'

// oxc's parser through the Rolldown that NitroUI's bundler uses: the same AST `this.parse` returns.
const { parseSync } = (await import(Bun.resolveSync('rolldown/utils', resolve(import.meta.dir, '../../bundler')))) as {
  parseSync(filename: string, code: string, options?: { lang?: string }): { program: Node; errors: { message: string }[] }
}

export const ROOT = '/project'

export interface MemoryHost extends CompilerHost {
  readonly watched: string[]
  readonly files: Map<string, string>
  state: CompilerState
}

/** A compiler host over an in-memory project under `/project`. Relative imports resolve with the extensions of TypeScript. */
export function memoryHost(files: Record<string, string>): MemoryHost {
  const map = new Map<string, string>(Object.entries(files).map(([path, content]) => [join(ROOT, path), content]))
  const watched: string[] = []
  const host: MemoryHost = {
    watched: watched,
    files: map,
    state: new CompilerState(),
    parse: (code, id) => {
      const lang = id.endsWith('.tsx') ? 'tsx' : id.endsWith('.ts') ? 'ts' : 'jsx'
      const result = parseSync(id, code, { lang: lang })
      if (result.errors.length > 0) throw new Error(`parse error in ${id}: ${result.errors[0]?.message}`)
      return result.program
    },
    resolve: async (source, importer) => {
      if (!source.startsWith('.') && !source.startsWith('/')) return null
      const base = resolve(dirname(importer), source)
      for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, join(base, 'index.ts')]) {
        if (map.has(candidate)) return { id: candidate }
      }
      return null
    },
    addWatchFile: (id) => {
      watched.push(id)
    },
    readFile: (id) => {
      const content = map.get(id)
      if (content === undefined) throw new Error(`no such file ${id}`)
      return content
    },
  }
  return host
}

export interface Compiled {
  readonly code: string | null
  readonly watched: string[]
}

/** Runs the module transform on `path` of an in-memory project. */
export async function compileFile(files: Record<string, string>, path: string, options: { target?: 'native' | 'validate'; mode?: 'development' | 'production' } = {}): Promise<Compiled> {
  const host = memoryHost(files)
  const result = await transformModule(host, host.state, host.files.get(join(ROOT, path)) as string, join(ROOT, path), {
    root: ROOT,
    mode: options.mode ?? 'development',
    target: options.target ?? 'native',
  })
  return { code: result?.code ?? null, watched: host.watched.map((id) => id.slice(ROOT.length + 1)) }
}

/** The text a build error shows for a project file: code, location and frame. */
export async function errorOfFile(files: Record<string, string>, path: string, options: { target?: 'native' | 'validate' } = {}): Promise<string> {
  try {
    await compileFile(files, path, options)
  } catch (error) {
    if (error instanceof StyleDiagnostic) {
      const file = error.source?.file ?? join(ROOT, path)
      const text = error.source?.text ?? files[path] ?? ''
      const where = error.offset === undefined ? undefined : { file: file.slice(ROOT.length + 1), ...locationOf(text, error.offset) }
      return formatDiagnostic(error, where, text)
    }
    throw error
  }
  throw new Error('expected a diagnostic')
}
