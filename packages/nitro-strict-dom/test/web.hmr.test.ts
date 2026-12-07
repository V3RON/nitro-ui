/**
 * Spec 06, open question 3: hot updates of styles on the web. Editing a `css.create` value in a component, and a value in a token
 * file, is applied in the open page by the Vite dev server (StyleX's dev stylesheet is refreshed), in both browsers.
 */
import { afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { createWebSample, runNode, type WebSample } from './web/helpers'
import { rebuildDist } from './web/dist'

beforeAll(rebuildDist)

let sample: WebSample | undefined
afterEach(async () => {
  await sample?.dispose()
  sample = undefined
})

const FILES: Record<string, string> = {
  'index.html': '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  'src/tokens.css.ts': "import { css } from 'nitro-strict-dom'\nexport const space = css.defineVars({ pad: '8px' })\n",
  'src/App.tsx': "import { css, html } from 'nitro-strict-dom'\nimport { space } from './tokens.css'\nconst styles = css.create({ box: { color: 'red', padding: space.pad } })\nexport function App() { return <html.div data-testid=\"target\" style={styles.box}>x</html.div> }\n",
  'src/main.tsx': "import { createRoot } from 'react-dom/client'\nimport { App } from './App'\ncreateRoot(document.getElementById('root')!).render(<App />)\n",
}

interface Hmr {
  before: { color: string; padding: string }
  styleEdit: { ms: number | null }
  tokenEdit: { ms: number | null }
  markerAfterStyleEdit: string | null
  markerAfterTokenEdit: string | null
  messages: string[]
}

describe.each(['chromium', 'webkit'] as const)('hot update of styles in the dev server, %s', (browser) => {
  test('a style edit and a token edit are applied', async () => {
    sample = await createWebSample(FILES)
    const run = await runNode<Hmr>('hmr.mjs', [sample.root, browser])
    if (run.result === undefined) throw new Error(`hmr.mjs printed no result:\n${run.stdout}\n${run.stderr}`)
    expect(run.result.before).toEqual({ color: 'rgb(255, 0, 0)', padding: '8px' })
    expect(run.result.styleEdit.ms, 'the style edit was not applied within 8 s').not.toBeNull()
    expect(run.result.tokenEdit.ms, 'the token edit was not applied within 8 s').not.toBeNull()
    expect(run.result.messages).toEqual([])
  }, 60_000)
})
