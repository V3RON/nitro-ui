import { afterEach, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyEnginePatches } from '../src/enginePatches'

const created: string[] = []
afterEach(async () => {
  await Promise.all(created.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

const before = 'line one\nline two\nline three\n'
const after = 'line one\nline 2\nline three\n'
const patch = ['--- a/layout/a.cc', '+++ b/layout/a.cc', '@@ -1,3 +1,3 @@', ' line one', '-line two', '+line 2', ' line three', ''].join('\n')

async function provider(source: string, patches: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'engine-patches-'))
  created.push(root)
  await mkdir(join(root, 'lynx/layout'), { recursive: true })
  await mkdir(join(root, 'patches'), { recursive: true })
  await writeFile(join(root, 'lynx/layout/a.cc'), source)
  for (const [name, contents] of Object.entries(patches)) await writeFile(join(root, 'patches', name), contents)
  return root
}

describe('applyEnginePatches', () => {
  test('applies a patch once and recognises it afterwards', async () => {
    const root = await provider(before, { '0001-change.patch': patch })
    expect(await applyEnginePatches(root)).toEqual({ applied: ['0001-change.patch'], alreadyApplied: [] })
    expect(await readFile(join(root, 'lynx/layout/a.cc'), 'utf8')).toBe(after)
    expect(await applyEnginePatches(root)).toEqual({ applied: [], alreadyApplied: ['0001-change.patch'] })
    expect(await readFile(join(root, 'lynx/layout/a.cc'), 'utf8')).toBe(after)
  })

  test('fails loudly when the engine moved under a patch', async () => {
    const root = await provider('something else entirely\n', { '0001-change.patch': patch })
    await expect(applyEnginePatches(root)).rejects.toThrow(/0001-change.patch neither applies/)
    expect(await readFile(join(root, 'lynx/layout/a.cc'), 'utf8')).toBe('something else entirely\n')
  })

  test('does nothing without patches or without engine sources', async () => {
    const root = await mkdtemp(join(tmpdir(), 'engine-patches-'))
    created.push(root)
    expect(await applyEnginePatches(root)).toEqual({ applied: [], alreadyApplied: [] })
  })
})
