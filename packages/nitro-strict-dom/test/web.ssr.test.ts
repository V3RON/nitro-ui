/**
 * Server rendering (acceptance 2 of spec 06): the tree renders to markup in Node, with StyleX classes
 * and the layer statement, and hydrates without warnings in the Vite dev server and in a production
 * build. A negative control (the server and the client render different text) must report a mismatch,
 * or the check could not fail.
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

const SSR_HTML = '<!doctype html><html><head><meta charset="utf-8" /><title>ssr</title></head><body><div id="root"><!--ssr-outlet--></div><script type="module" src="/src/client-hydrate.tsx"></script></body></html>'

const TOKENS = `import { css } from 'nitro-strict-dom'
export const colors = css.defineVars({ bg: 'white', accent: 'royalblue' })
export const bp = css.defineConsts({ wide: '@media (min-width: 600px)' })
`

function app(text: string): string {
  return `import { css, html } from 'nitro-strict-dom'
import { bp, colors } from './tokens.css'

const styles = css.create({
  box: { padding: 12, color: { default: 'black', ':hover': 'red', [bp.wide]: 'green' } },
  accent: { color: colors.accent, backgroundColor: colors.bg },
  dyn: (width: number) => ({ width }),
})
const brand = css.createTheme(colors, { accent: 'crimson', bg: 'lavender' })

export function App() {
  return (
    <html.div>
      <html.div data-probe="box" style={styles.box}>${text}</html.div>
      <html.div style={brand}>
        <html.div data-probe="themed" style={[styles.accent, styles.dyn(37)]}>inside the theme</html.div>
      </html.div>
      <html.div data-probe="outside" style={styles.accent}>outside</html.div>
    </html.div>
  )
}
`
}

const FILES = (text: string): Record<string, string> => ({
  'ssr.html': SSR_HTML,
  'src/tokens.css.ts': TOKENS,
  'src/App.tsx': app(text),
  'src/entry-server.tsx': "import { renderToString } from 'react-dom/server'\nimport { App } from './App'\nexport function render() { return renderToString(<App />) }\n",
  'src/client-hydrate.tsx': "import { hydrateRoot } from 'react-dom/client'\nimport { App } from './App'\nhydrateRoot(document.getElementById('root')!, <App />)\n",
})

interface SsrResult {
  served: string
  messages: { type: string; text: string }[]
  computed: Record<string, { color: string; display: string; padding: string; flexDirection: string }>
}

const problemsOf = (result: SsrResult) => result.messages.filter((message) => ['error', 'warning', 'pageerror', 'http'].includes(message.type)).map((message) => `${message.type}: ${message.text}`)

async function ssr(mode: 'dev' | 'build', browser: 'chromium' | 'webkit', text: string): Promise<SsrResult> {
  sample = await createWebSample(FILES(text))
  const run = await runNode<SsrResult>('ssr.mjs', [sample.root, mode, browser])
  if (run.result === undefined) throw new Error(`ssr.mjs printed no result (exit ${run.exitCode}):\n${run.stdout}\n${run.stderr}`)
  return run.result
}

describe.each(['dev', 'build'] as const)('server rendering in the Vite %s setup', (mode) => {
  test.each(['chromium', 'webkit'] as const)('the markup has the classes, the layer statement is in the page, and it hydrates without warnings in %s', async (browser) => {
    const result = await ssr(mode, browser, 'static text')
    expect(problemsOf(result)).toEqual([])
    // the server HTML carries the reset class and StyleX classes
    expect(result.served).toMatch(/class="nud-box"/)
    const tag = /<div[^>]*data-probe="box"[^>]*>/.exec(result.served)?.[0] ?? ''
    // StyleX adds a debug class (`App__styles.box`) in the dev server
    expect(tag).toMatch(/class="nud-box( [\w.]+)? x[a-z0-9]+/)
    // the page is the app's own HTML shell run through transformIndexHtml (dev) or the build (build): the layer statement is first in <head>
    expect(result.served).toMatch(/<head>\s*<style>@layer nitro-strict-dom\.reset;<\/style>/)
    // and the styles apply after hydration: variables, themes, dynamic rules, and a defineConsts media key (800px viewport)
    expect(result.computed.box).toMatchObject({ padding: '12px', display: 'flex', color: 'rgb(0, 128, 0)' })
    expect(result.computed.themed?.color).toBe('rgb(220, 20, 60)')
    expect(result.computed.outside?.color).toBe('rgb(65, 105, 225)')
  })

  test('negative control: a text that differs between the server and the client is reported', async () => {
    // `typeof window` differs: the check above can fail
    const result = await ssr(mode, 'chromium', "{typeof window === 'undefined' ? 'server' : 'client'}")
    expect(problemsOf(result).join('\n')).toMatch(/hydrat|did not match|Minified React error #4(18|23|25)|mismatch/i)
  })
})
