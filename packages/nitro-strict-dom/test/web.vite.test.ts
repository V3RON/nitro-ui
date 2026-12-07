/**
 * The `dom()` plugin and the package requirements of spec 06: plugin order, the production build
 * (the reset layer first, StyleX output, no validation code), the diagnostic of an unsupported
 * property (acceptance 4), a package.json without StyleX (acceptance 5), and what Node needs to load
 * `nitro-strict-dom/vite` from an installed package.
 */
import { afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { createDomPlugins } from '../src/vite'
import { bundleSample, createSample, type Sample } from './bundle-helper'
import { createWebSample, packageRoot, runNode, type WebSample } from './web/helpers'
import { rebuildDist } from './web/dist'

beforeAll(rebuildDist)

let sample: WebSample | undefined
let nativeSample: Sample | undefined
afterEach(async () => {
  await sample?.dispose()
  await nativeSample?.dispose()
  sample = undefined
  nativeSample = undefined
})

const INDEX = (entry: string) => `<!doctype html><html><head><meta charset="utf-8" /></head><body><div id="root"></div><script type="module" src="${entry}"></script></body></html>`

const GOOD = `import { createRoot } from 'react-dom/client'
import { css, html } from 'nitro-strict-dom'
const styles = css.create({ box: { padding: 8, backgroundColor: { default: 'white', ':hover': 'red' } }, gone: { display: 'none' } })
createRoot(document.getElementById('root')!).render(<html.div style={styles.box}><html.span style={styles.gone}>x</html.span></html.div>)
`

const BAD = "import { css } from 'nitro-strict-dom'\n\nexport const styles = css.create({\n  root: {\n    padding: 4,\n    display: 'grid',\n  },\n})\n"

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

interface BuildRun {
  files?: Record<string, string>
  error?: string
}

async function buildInNode(root: string, entry?: string): Promise<BuildRun & { exitCode: number }> {
  const run = await runNode<BuildRun>('build.mjs', entry === undefined ? [root] : [root, '--ssr', entry])
  return { ...(run.result ?? {}), exitCode: run.exitCode }
}

describe('dom() returns the plugins in the order that matters (spec 06)', () => {
  const names = (plugins: unknown[]) => (plugins as { name: string }[]).map((plugin) => plugin.name)

  test('validation, ssr.noExternal, the token file hook, the dev stylesheet retry, the layer statement, then StyleX', () => {
    const list = names(createDomPlugins())
    expect(list.slice(0, 5)).toEqual(['nitro-strict-dom:validate', 'nitro-strict-dom:ssr', 'nitro-strict-dom:token-files', 'nitro-strict-dom:dev-css', 'nitro-strict-dom:layer-order'])
    expect(list).toHaveLength(6)
    expect(list[5]).toMatch(/stylex/i)
  })

  test('the two workarounds of the dev race can be left out (to reproduce it) and nothing else changes', () => {
    const list = names(createDomPlugins({ raceWorkarounds: false }))
    expect(list).toHaveLength(4)
    expect(list).not.toContain('nitro-strict-dom:token-files')
    expect(list).not.toContain('nitro-strict-dom:dev-css')
  })

  test('StyleX is the last plugin and the validator first, whatever else the app lists', () => {
    const list = names(createDomPlugins())
    expect(list.findIndex((name) => /stylex/i.test(name))).toBeGreaterThan(list.indexOf('nitro-strict-dom:validate'))
  })

  test('ssr.noExternal names this package', () => {
    const ssr = createDomPlugins().find((plugin) => (plugin as { name: string }).name === 'nitro-strict-dom:ssr') as unknown as { config(): { ssr: { noExternal: string[] } } }
    expect(ssr.config().ssr.noExternal).toEqual(['nitro-strict-dom'])
  })

  test('the layer statement is injected first in <head>', () => {
    const layer = createDomPlugins().find((plugin) => (plugin as { name: string }).name === 'nitro-strict-dom:layer-order') as unknown as { transformIndexHtml(): unknown }
    expect(layer.transformIndexHtml()).toEqual([{ tag: 'style', children: '@layer nitro-strict-dom.reset;', injectTo: 'head-prepend' }])
  })

  test('StyleX before the validator fails the build with NSD3001, not with silence', async () => {
    sample = await createWebSample({ 'vite.config.ts': '', 'index.html': INDEX('/Bad.tsx'), 'Bad.tsx': BAD })
    const plugins = [...createDomPlugins()].reverse()
    const error = await build({ root: sample.root, configFile: false, logLevel: 'silent', plugins: plugins as never, build: { write: false } }).then(
      () => undefined,
      (failure: unknown) => failure as Error,
    )
    expect(String(error?.message)).toContain('NSD3001')
  })
})

describe('the production build with the three-line config (acceptance 1)', () => {
  test('the reset layer is declared first, StyleX output is layered, the reset is in the CSS, and the page has no StyleX in its package.json', async () => {
    sample = await createWebSample({ 'index.html': INDEX('/src/main.tsx'), 'src/main.tsx': GOOD })
    const built = await buildInNode(sample.root)
    expect(built.error).toBeUndefined()
    const files = built.files as Record<string, string>
    const page = files['index.html'] as string
    expect(page).toMatch(/<head>\s*<style>@layer nitro-strict-dom\.reset;<\/style>/)
    const css = Object.entries(files).filter(([name]) => name.endsWith('.css'))
    expect(css.length).toBeGreaterThan(0)
    const text = css.map(([, content]) => content).join('\n')
    // the reset and StyleX's layers are both in the output, and the reset is the first layer the stylesheet mentions
    expect(text).toContain('@layer nitro-strict-dom.reset')
    expect(text).toContain('.nud-box')
    expect(text).toMatch(/@layer priority1/)
    expect(text.indexOf('nitro-strict-dom.reset')).toBeLessThan(text.indexOf('@layer priority1'))
    // `display: none` is StyleX's, the flex of the reset is below it
    expect(text).toMatch(/display:\s*none/)
    const manifest = JSON.parse(readFileSync(resolve(sample.root, 'package.json'), 'utf8')) as Record<string, unknown>
    expect(JSON.stringify(manifest)).not.toContain('stylex')
  })

  test('the production bundle has no prop validation and no uncompiled css.create', async () => {
    sample = await createWebSample({ 'index.html': INDEX('/src/main.tsx'), 'src/main.tsx': GOOD })
    const built = await buildInNode(sample.root)
    const js = Object.entries(built.files as Record<string, string>).filter(([name]) => name.endsWith('.js')).map(([, content]) => content).join('\n')
    expect(js).not.toContain('does not accept the prop')
    expect(js).not.toContain('ran at run time')
    expect(js).toContain('nud-box')
  })

  test('a property native cannot express fails the build with the diagnostic NitroUI gives (acceptance 4)', async () => {
    sample = await createWebSample({ 'index.html': INDEX('/Bad.tsx'), 'Bad.tsx': BAD })
    nativeSample = await createSample({ 'Bad.tsx': BAD })
    const web = await buildInNode(sample.root)
    expect(web.exitCode).not.toBe(0)
    const native = await bundleSample(nativeSample, 'Bad.tsx').then(
      () => undefined,
      (error: unknown) => error as Error,
    )
    expect(native).toBeDefined()
    const expected = diagnosticOf(String(native?.message))
    expect(diagnosticOf(web.error as string)).toBe(expected)
    expect(expected).toStartWith("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.\n  at Bad.tsx:6:14")
  })

  test('a token file import that StyleX would drop silently is an error on the web too (milestone 03 fixes 1 and 2)', async () => {
    sample = await createWebSample({
      'index.html': INDEX('/src/main.tsx'),
      'src/tokens.css.ts': "import { css } from 'nitro-strict-dom'\nexport const plain = { color: 'red' }\nexport const colors = css.defineVars({ accent: 'red' })\n",
      'src/main.tsx': "import { css } from 'nitro-strict-dom'\nimport { plain } from './tokens.css'\nexport const styles = css.create({ a: { color: plain.color } })\n",
    })
    const web = await buildInNode(sample.root)
    expect(web.exitCode).not.toBe(0)
    expect(web.error).toContain('NSD2003')
  })
})

describe('what the package needs so that an installed copy works (spec 06, "Styles")', () => {
  const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>
    peerDependencies: Record<string, string>
    exports: Record<string, unknown>
    sideEffects: string[]
  }

  test('unplugin and StyleX are dependencies of the package, StyleX at one pinned version, so apps never list them', () => {
    expect(manifest.dependencies['unplugin']).toBeDefined()
    expect(manifest.dependencies['@stylexjs/unplugin']).toMatch(/^\d+\.\d+\.\d+$/)
    expect(manifest.dependencies['@stylexjs/stylex']).toBe(manifest.dependencies['@stylexjs/unplugin'])
    expect(Object.keys(manifest.peerDependencies)).not.toContain('@stylexjs/stylex')
  })

  test('package.json is exported (StyleX looks for it to exclude the package from pre-bundling)', () => {
    expect(manifest.exports['./package.json']).toBe('./package.json')
  })

  test('the vite entry is built JavaScript for Node and source for Bun', () => {
    expect(manifest.exports['./vite']).toEqual({ types: './src/vite.ts', bun: './src/vite.ts', default: './dist/vite.js' })
  })

  test('the web entry and the CSS are side effects (Rolldown drops a CSS import of a module marked pure)', () => {
    expect(manifest.sideEffects).toContain('./src/web/index.ts')
    expect(manifest.sideEffects).toContain('**/*.css')
  })

  test('dist/vite.js loads in plain Node and exports dom() and the layer statement; Node strips no types under node_modules, so there are none', async () => {
    const source = readFileSync(resolve(packageRoot, 'dist/vite.js'), 'utf8')
    expect(source).not.toMatch(/from ["']\.\.?\//)
    const script = `
      const mod = await import(${JSON.stringify(resolve(packageRoot, 'dist/vite.js'))})
      const plugins = mod.default()
      console.log(JSON.stringify({ type: typeof mod.default, count: plugins.length, layer: mod.RESET_LAYER_STATEMENT, names: plugins.map((plugin) => plugin.name) }))
    `
    const run = Bun.spawnSync(['node', '--input-type=module', '-e', script], { cwd: '/' })
    expect(run.exitCode, run.stderr.toString()).toBe(0)
    const result = JSON.parse(run.stdout.toString()) as { type: string; count: number; layer: string; names: string[] }
    expect(result).toMatchObject({ type: 'function', count: 6, layer: '@layer nitro-strict-dom.reset;' })
    expect(result.names[0]).toBe('nitro-strict-dom:validate')
  })
})
