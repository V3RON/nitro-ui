/**
 * Resolution smoke checks (deliverable 8 of spec 01): which entry of the package each bundler
 * picks. The native checks use NitroUI's own bundler (`conditionNames: ['nitro-ui']`) on a file of
 * the example app, the web checks use Vite 8 with its default conditions.
 */
import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { bundle } from 'nitro-ui-bundler'
import { build } from 'vite'

const exampleHarness = resolve(import.meta.dir, '../../../apps/example/__tests__/dom.contract.harness.ts')
const packageRoot = resolve(import.meta.dir, '..')

/** The ids of the modules in a build, relative to this package. */
function moduleIds(outputs: readonly { type: string; modules?: Record<string, unknown> }[]): string[] {
  const ids: string[] = []
  for (const output of outputs) {
    if (output.type !== 'chunk' || output.modules === undefined) continue
    for (const id of Object.keys(output.modules)) ids.push(id.startsWith(packageRoot) ? id.slice(packageRoot.length + 1) : id)
  }
  return ids
}

async function nitroBundle(entry: string): Promise<string[]> {
  const assets = await mkdtemp(join(tmpdir(), 'nitro-strict-dom-smoke-'))
  try {
    const result = await bundle(entry, undefined, { assetCatalog: assets })
    return moduleIds(result.output)
  } finally {
    await rm(assets, { recursive: true, force: true })
  }
}

async function viteBuild(source: string): Promise<string[]> {
  const directory = await mkdtemp(join(packageRoot, 'test', '.vite-smoke-'))
  try {
    await writeFile(join(directory, 'entry.ts'), source)
    const result = await build({
      root: directory,
      logLevel: 'silent',
      configFile: false,
      build: { write: false, minify: false, lib: { entry: join(directory, 'entry.ts'), formats: ['es'], fileName: 'out' } },
    })
    const builds = Array.isArray(result) ? result : [result]
    return builds.flatMap((entry) => ('output' in entry ? moduleIds(entry.output) : []))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

describe('NitroUI bundler (condition nitro-ui)', () => {
  test('the example app resolves nitro-strict-dom to the native entry', async () => {
    const ids = await nitroBundle(exampleHarness)
    expect(ids).toContain('src/native/index.ts')
    expect(ids).not.toContain('src/web/index.ts')
    expect(ids).not.toContain('src/index.ts')
  })

  test('nitro-strict-dom/shared is bundled with the contract tables', async () => {
    const ids = await nitroBundle(exampleHarness)
    expect(ids).toContain('src/shared/properties.ts')
  })
})

describe('Vite 8 (default conditions)', () => {
  test('resolves the default entry, the web one', async () => {
    const ids = await viteBuild("import { css, html } from 'nitro-strict-dom'\nexport const names = [typeof css.create, typeof html.div]\n")
    expect(ids).toContain('src/web/index.ts')
    expect(ids).not.toContain('src/native/index.ts')
  })

  test('nitro-strict-dom/native is a build error on the web', async () => {
    await expect(viteBuild("import { defineElement } from 'nitro-strict-dom/native'\nexport const x = defineElement\n")).rejects.toThrow()
  })

  test('nitro-strict-dom/reset.css resolves', async () => {
    const ids = await viteBuild("import css from 'nitro-strict-dom/reset.css?inline'\nexport const reset = css\n")
    expect(ids.some((id) => id.endsWith('src/web/reset.css?inline'))).toBe(true)
  })
})
