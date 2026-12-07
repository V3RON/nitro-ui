import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { bundle } from 'nitro-ui-bundler'

const packageRoot = resolve(import.meta.dir, '..')
/** Samples live inside the example app so `nitro-strict-dom` resolves through its node_modules, as in a real app. */
const exampleRoot = resolve(packageRoot, '../../apps/example')
export const pluginPath = resolve(packageRoot, 'src/compiler/plugin.ts')
const noRuntimePath = resolve(packageRoot, 'test/no-runtime-plugin.ts')

export interface Sample {
  readonly root: string
  write(path: string, content: string): Promise<void>
  dispose(): Promise<void>
}

/** A scratch project under apps/example. */
export async function createSample(files: Record<string, string>): Promise<Sample> {
  const root = await mkdtemp(join(exampleRoot, '.nsd-sample-'))
  const sample: Sample = {
    root: root,
    write: async (path, content) => {
      await mkdir(dirname(join(root, path)), { recursive: true })
      await writeFile(join(root, path), content)
    },
    dispose: () => rm(root, { recursive: true, force: true }),
  }
  for (const [path, content] of Object.entries(files)) await sample.write(path, content)
  return sample
}

export interface BundleOutput {
  readonly code: string
  readonly moduleIds: string[]
}

/** Bundles `entry` of a sample with NitroUI's bundler and the style plugin as an app plugin. */
export async function bundleSample(sample: Sample, entry: string, options: { mode?: 'development' | 'production'; plugin?: boolean; plugins?: [string, unknown][]; reactCompiler?: boolean } = {}): Promise<BundleOutput> {
  const assets = await mkdtemp(join(tmpdir(), 'nsd-assets-'))
  try {
    const entries = options.plugins ?? (options.plugin === false ? [] : [pluginPath])
    const result = await bundle(join(sample.root, entry), undefined, {
      assetCatalog: assets,
      mode: options.mode ?? 'development',
      reactCompiler: options.reactCompiler ?? false,
      appPlugins: { root: sample.root, entries: [...entries, noRuntimePath] },
    })
    const chunks = result.output.filter((output) => output.type === 'chunk')
    const first = chunks[0]
    if (first === undefined) throw new Error('the bundle has no chunk')
    return { code: first.code, moduleIds: chunks.flatMap((chunk) => Object.keys(chunk.modules)) }
  } finally {
    await rm(assets, { recursive: true, force: true })
  }
}

/** Runs a bundle (an IIFE named NitroExample) and returns what the entry exports. */
export function runBundle(code: string): Record<string, unknown> {
  const run = new Function(`${code}\nreturn NitroExample`)
  return run() as Record<string, unknown>
}
