/**
 * The entries of the package that tools load, and acceptance 2 of spec 03: an unsupported property
 * fails `nitro-ui bundle` and the Vite build with the same message.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { validationPlugin, validateRules } from '../src/compiler/validator'
import { bundleSample, createSample, type Sample } from './bundle-helper'

const packageRoot = resolve(import.meta.dir, '..')
let sample: Sample | undefined
afterEach(async () => {
  await sample?.dispose()
  sample = undefined
})

/** The diagnostic block of a build error: from its code to the end of the code frame. */
function diagnosticOf(message: string): string {
  const start = message.indexOf('[NSD')
  expect(start, message).toBeGreaterThanOrEqual(0)
  const lines = message.slice(start).split('\n')
  const block: string[] = [lines[0] as string]
  for (const line of lines.slice(1)) {
    if (!/^ {2}(at |\s*\d+ \||\s+\|)/.test(line)) break
    block.push(line)
  }
  return block.join('\n')
}

async function viteBuild(root: string, entry: string, plugins: unknown[]): Promise<void> {
  await build({
    root: root,
    logLevel: 'silent',
    configFile: false,
    plugins: plugins as never,
    build: { write: false, minify: false, lib: { entry: join(root, entry), formats: ['es'], fileName: 'out' } },
  })
}

const BAD = "import { css } from 'nitro-strict-dom'\n\nexport const styles = css.create({\n  root: {\n    padding: 4,\n    display: 'grid',\n  },\n})\n"

describe('the same diagnostic on both platforms (acceptance 2)', () => {
  test('NitroUI bundle and the Vite build fail with the same message', async () => {
    sample = await createSample({ 'Bad.tsx': BAD })
    const native = await bundleSample(sample, 'Bad.tsx').then(
      () => undefined,
      (error: unknown) => error as Error,
    )
    const web = await viteBuild(sample.root, 'Bad.tsx', [validationPlugin({ root: sample.root })]).then(
      () => undefined,
      (error: unknown) => error as Error,
    )
    expect(native).toBeDefined()
    expect(web).toBeDefined()
    const nativeBlock = diagnosticOf(String(native?.message))
    const webBlock = diagnosticOf(String(web?.message))
    expect(webBlock).toBe(nativeBlock)
    expect(nativeBlock).toStartWith("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.\n  at Bad.tsx:6:14")
  })

  test('valid input builds on the web and is left for StyleX', async () => {
    sample = await createSample({ 'Good.tsx': "import { css } from 'nitro-strict-dom'\nexport const styles = css.create({ root: { padding: 4 } })\n" })
    await viteBuild(sample.root, 'Good.tsx', [validationPlugin({ root: sample.root })])
  })

  test('validateRules gives the message without a location', () => {
    expect(() => validateRules({ root: { display: 'grid' } })).toThrow("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.")
    expect(() => validateRules({ root: { display: 'flex' } })).not.toThrow()
  })

  test('a plugin that runs before the validator fails the Vite build (plugin order)', async () => {
    sample = await createSample({ 'Good.tsx': "import { css } from 'nitro-strict-dom'\nexport const styles = css.create({ root: { display: 'grid' } })\n" })
    const stylexLike = { name: 'unplugin-stylex', enforce: 'pre' as const, transform: () => null }
    const wrong = await viteBuild(sample.root, 'Good.tsx', [stylexLike, validationPlugin({ root: sample.root })]).then(
      () => undefined,
      (error: unknown) => error as Error,
    )
    expect(String(wrong?.message)).toContain('[NSD3001] The plugin "unplugin-stylex" runs before nitro-strict-dom\'s.')
    const right = await viteBuild(sample.root, 'Good.tsx', [validationPlugin({ root: sample.root }), stylexLike]).then(
      () => undefined,
      (error: unknown) => error as Error,
    )
    expect(String(right?.message)).toContain('[NSD1002]')
  })
})

describe('built JavaScript entries', () => {
  test('Bun resolves the package entries to the source, Node gets plain JavaScript', async () => {
    const example = resolve(packageRoot, '../../apps/example')
    expect(Bun.resolveSync('nitro-strict-dom/bundler-plugin', example)).toBe(resolve(packageRoot, 'src/compiler/plugin.ts'))
    expect(Bun.resolveSync('nitro-strict-dom/validator', example)).toBe(resolve(packageRoot, 'src/compiler/validator.ts'))
  })

  test('the built entries load in Node, validate, and build a Vite project with the same message', async () => {
    const out = await mkdtemp(join(tmpdir(), 'nsd-dist-'))
    sample = await createSample({ 'Bad.tsx': BAD })
    try {
      const built = Bun.spawnSync(['bun', resolve(packageRoot, 'scripts/build.ts'), out], { cwd: packageRoot })
      expect(built.exitCode, built.stderr.toString()).toBe(0)
      const script = `
        const { validationPlugin, validateRules } = await import(${JSON.stringify(join(out, 'validator.js'))})
        const plugin = await import(${JSON.stringify(join(out, 'bundler-plugin.js'))})
        const { build } = await import(${JSON.stringify(Bun.resolveSync('vite', packageRoot))})
        const results = { plugin: typeof plugin.default }
        try { validateRules({ a: { display: 'grid' } }) } catch (error) { results.rules = error.message }
        try {
          await build({ root: ${JSON.stringify(sample.root)}, logLevel: 'silent', configFile: false, plugins: [validationPlugin({ root: ${JSON.stringify(sample.root)} })],
            build: { write: false, minify: false, lib: { entry: ${JSON.stringify(join(sample.root, 'Bad.tsx'))}, formats: ['es'], fileName: 'out' } } })
        } catch (error) { results.vite = error.message }
        console.log(JSON.stringify(results))
      `
      const run = Bun.spawnSync(['node', '--input-type=module', '-e', script], { cwd: tmpdir() })
      expect(run.exitCode, run.stderr.toString()).toBe(0)
      const results = JSON.parse(run.stdout.toString()) as { plugin: string; rules: string; vite: string }
      expect(results.plugin).toBe('function')
      expect(results.rules).toContain("[NSD1002] `display: 'grid'` is not supported.")
      expect(diagnosticOf(results.vite)).toStartWith("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.\n  at Bad.tsx:6:14")
    } finally {
      await rm(out, { recursive: true, force: true })
    }
  })
})
