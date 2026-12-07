import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { applyEnginePatches } from '../src/enginePatches'

const created: string[] = []
afterEach(async () => {
  await Promise.all(created.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

const original = 'line one\nline two\nline three\n'
const patched = 'line one\nline 2\nline three\n'
// The `diff --git` header matters: git treats such paths differently from those of a plain unified diff.
function patch(file: string, from: string, to: string): string {
  return [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, '@@ -1,3 +1,3 @@', ' line one', `-${from}`, `+${to}`, ' line three', ''].join('\n')
}
const first = { '0001-a.patch': patch('layout/a.cc', 'line two', 'line 2') }
const second = { '0002-b.patch': patch('layout/b.cc', 'line two', 'line 2') }

async function temporary(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'engine-patches-'))
  created.push(root)
  return root
}

async function write(path: string, contents: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, contents)
}

async function run(cwd: string, command: string[]): Promise<void> {
  const child = Bun.spawn(command, { cwd: cwd, stdout: 'pipe', stderr: 'pipe' })
  if ((await child.exited) !== 0) throw new Error(`${command.join(' ')}: ${await new Response(child.stderr).text()}`)
}

async function git(cwd: string, ...args: string[]): Promise<void> {
  await run(cwd, ['git', '-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args])
}

async function provider(root: string, source: string, patches: Record<string, string>, listed = Object.keys(patches)): Promise<string> {
  await write(join(root, 'lynx/layout/a.cc'), source)
  await write(join(root, 'lynx/layout/b.cc'), source)
  await mkdir(join(root, 'patches'), { recursive: true })
  for (const [name, contents] of Object.entries(patches)) await write(join(root, 'patches', name), contents)
  const files = ['Sources', ...listed.map((name) => `patches/${name}`)]
  await write(join(root, 'package.json'), JSON.stringify({ name: 'nitro-ui-layout-starlight', files: files }))
  return root
}

/** An app repository that ignores node_modules, with the provider installed in it. */
async function installedInApp(source: string, patches: Record<string, string>): Promise<string> {
  const app = await temporary()
  await git(app, 'init', '--quiet')
  await write(join(app, '.gitignore'), 'node_modules\n')
  return provider(join(app, 'node_modules/nitro-ui-layout-starlight'), source, patches)
}

/** A checkout of this repository: the engine is its own git repository at a pinned commit. */
async function checkout(patches: Record<string, string>): Promise<string> {
  const root = await provider(await temporary(), original, patches)
  const engine = join(root, 'lynx')
  await git(engine, 'init', '--quiet')
  await git(engine, 'add', '.')
  await git(engine, 'commit', '--quiet', '-m', 'pinned')
  return root
}

const read = (root: string, file: string): Promise<string> => readFile(join(root, 'lynx/layout', file), 'utf8')

describe('applyEnginePatches in an installed package', () => {
  test('applies the patches inside an app repository, once', async () => {
    const root = await installedInApp(original, { ...first, ...second })
    expect((await applyEnginePatches(root)).changed).toEqual(['layout/a.cc', 'layout/b.cc'])
    expect(await read(root, 'a.cc')).toBe(patched)
    expect(await read(root, 'b.cc')).toBe(patched)
    expect((await applyEnginePatches(root)).changed).toEqual([])
    expect(await read(root, 'a.cc')).toBe(patched)
  })

  test('applies only the patches that are missing, also when a later one rewrites an earlier one', async () => {
    const rewrite = { '0002-again.patch': patch('layout/a.cc', 'line 2', 'line II') }
    const root = await installedInApp(patched, { ...first, ...rewrite })
    expect((await applyEnginePatches(root)).changed).toEqual(['layout/a.cc'])
    expect(await read(root, 'a.cc')).toBe('line one\nline II\nline three\n')
    expect((await applyEnginePatches(root)).changed).toEqual([])
  })

  test('fails loudly when the engine moved under a patch', async () => {
    const root = await installedInApp('something else entirely\n', first)
    await expect(applyEnginePatches(root)).rejects.toThrow(/0001-a.patch neither applies/)
    expect(await read(root, 'a.cc')).toBe('something else entirely\n')
  })

  test('fails loudly when a listed patch or the whole directory is missing', async () => {
    const root = await installedInApp(original, { ...first, ...second })
    await rm(join(root, 'patches/0002-b.patch'))
    await expect(applyEnginePatches(root)).rejects.toThrow(/Engine patches are missing.*0002-b.patch/)
    await rm(join(root, 'patches'), { recursive: true })
    await expect(applyEnginePatches(root)).rejects.toThrow(/Engine patches are missing.*0001-a.patch, 0002-b.patch/)
    expect(await read(root, 'a.cc')).toBe(original)
  })

  test('refuses a patch that the package would not publish', async () => {
    const root = await provider(await temporary(), original, first, [])
    await expect(applyEnginePatches(root)).rejects.toThrow(/"files" list.*patches\/0001-a.patch/)
  })

  test('does nothing for a provider without patches', async () => {
    expect(await applyEnginePatches(await temporary())).toEqual({ patches: [], changed: [] })
  })
})

describe('applyEnginePatches in a checkout', () => {
  test('a removed patch leaves nothing behind, and can be added again', async () => {
    const root = await checkout({ ...first, ...second })
    expect((await applyEnginePatches(root)).changed).toEqual(['layout/a.cc', 'layout/b.cc'])
    expect((await applyEnginePatches(root)).changed).toEqual([])

    await rm(join(root, 'patches/0002-b.patch'))
    await write(join(root, 'package.json'), JSON.stringify({ name: 'nitro-ui-layout-starlight', files: ['patches/0001-a.patch'] }))
    const removed = await applyEnginePatches(root)
    expect(removed.changed).toEqual(['layout/b.cc'])
    expect(await read(root, 'a.cc')).toBe(patched)
    expect(await read(root, 'b.cc')).toBe(original)
    expect(await readFile(removed.backup ?? '', 'utf8')).toContain('+line 2')

    await write(join(root, 'patches/0002-b.patch'), second['0002-b.patch'])
    await write(join(root, 'package.json'), JSON.stringify({ name: 'nitro-ui-layout-starlight', files: ['patches/0001-a.patch', 'patches/0002-b.patch'] }))
    expect(await applyEnginePatches(root)).toEqual({ patches: ['0001-a.patch', '0002-b.patch'], changed: ['layout/b.cc'] })
    expect(await read(root, 'b.cc')).toBe(patched)
  })

  test('removing the last patch restores the pinned sources', async () => {
    const root = await checkout(first)
    await applyEnginePatches(root)
    await rm(join(root, 'patches'), { recursive: true })
    await write(join(root, 'package.json'), JSON.stringify({ name: 'nitro-ui-layout-starlight', files: [] }))
    expect((await applyEnginePatches(root)).changed).toEqual(['layout/a.cc'])
    expect(await read(root, 'a.cc')).toBe(original)
  })

  test('saves engine edits that no patch explains before removing them', async () => {
    const root = await checkout(first)
    await write(join(root, 'lynx/layout/b.cc'), 'a local experiment\n')
    const result = await applyEnginePatches(root)
    expect(result.changed).toEqual(['layout/a.cc', 'layout/b.cc'])
    expect(await read(root, 'b.cc')).toBe(original)
    expect(await readFile(result.backup ?? '', 'utf8')).toContain('+a local experiment')
  })

  test('fails when a patch does not apply to the pinned commit', async () => {
    const root = await checkout({ '0001-a.patch': patch('layout/a.cc', 'not there', 'line 2') })
    await expect(applyEnginePatches(root)).rejects.toThrow(/0001-a.patch does not apply to the pinned engine/)
    expect(await read(root, 'a.cc')).toBe(original)
  })
})

// The real provider, packed as `bun pm pack` publishes it from sources nobody patched, and installed into an app.
const starlight = resolve(import.meta.dir, '../../nitro-ui-layout-starlight')
describe.skipIf(!existsSync(join(starlight, 'lynx/.git')))('the packed Starlight package', () => {
  test('carries its patches, and an app build applies them', async () => {
    const manifest = (await Bun.file(join(starlight, 'package.json')).json()) as { files: string[] }
    const staged = await temporary()
    await write(join(staged, 'package.json'), JSON.stringify({ name: 'nitro-ui-layout-starlight', version: '0.0.0', files: manifest.files }))
    const patches = (await readdir(join(starlight, 'patches'))).filter((name) => name.endsWith('.patch')).sort()
    for (const file of manifest.files) {
      if (file.startsWith('patches/')) await write(join(staged, file), await readFile(join(starlight, file), 'utf8'))
      if (!file.startsWith('lynx/')) continue
      const pinned = Bun.spawn(['git', 'show', `HEAD:${file.slice('lynx/'.length)}`], { cwd: join(starlight, 'lynx'), stdout: 'pipe' })
      await write(join(staged, file), await new Response(pinned.stdout).text())
    }
    const archive = join(await temporary(), 'provider.tgz')
    await run(staged, [process.execPath, 'pm', 'pack', '--ignore-scripts', '--quiet', '--filename', archive])

    const app = await temporary()
    await git(app, 'init', '--quiet')
    await write(join(app, '.gitignore'), 'node_modules\n')
    const installed = join(app, 'node_modules/nitro-ui-layout-starlight')
    await mkdir(installed, { recursive: true })
    await run(installed, ['tar', '-xzf', archive, '--strip-components', '1'])

    const result = await applyEnginePatches(installed)
    expect(result.patches).toEqual(patches)
    expect(result.changed).toEqual([
      'core/renderer/starlight/layout/elastic_layout_utils.cc',
      'core/renderer/starlight/layout/layout_object.cc',
      'core/renderer/starlight/layout/position_layout_utils.cc',
    ])
    // The sources an app compiles are those this repository compiles.
    await applyEnginePatches(starlight)
    for (const file of result.changed) {
      expect(await readFile(join(installed, 'lynx', file), 'utf8')).toBe(await readFile(join(starlight, 'lynx', file), 'utf8'))
    }
  })
})
