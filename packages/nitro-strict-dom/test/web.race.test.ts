/**
 * Spec 06, open question 4: a `defineConsts` value used as a media key (`[bp.wide]`) races in the Vite
 * dev server. StyleX learns the constant only when it transforms the token file; a dev stylesheet
 * request that lands after the importing component was transformed and before the token file was
 * makes StyleX write `var(--x...)` as a selector, and the request fails with 500 (Vite's error overlay
 * stays up). `dom()` carries a `load` hook for `*.css.ts` files that makes the token file reach
 * StyleX first, and a retry of the dev stylesheet request covers the timings the hook does not (see
 * `delivery/06-web.md`: the hook alone left 19 of 30 random-timing runs failing in one sample). This is the
 * regression test of both: the order that fails without them, and a spread of random timings, with them.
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
  'index.html': '<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/src/client.tsx"></script></body></html>',
  'src/tokens.css.ts': "import { css } from 'nitro-strict-dom'\nexport const colors = css.defineVars({ accent: 'royalblue' })\nexport const bp = css.defineConsts({ wide: '@media (min-width: 600px)', mid: '@media (min-width: 400px)' })\n",
  'src/App.tsx': "import { css, html } from 'nitro-strict-dom'\nimport { bp, colors } from './tokens.css'\nconst styles = css.create({ box: { color: { default: colors.accent, ':hover': 'red', [bp.wide]: 'green' }, width: { default: 10, [bp.mid]: 100, [bp.wide]: 200 } } })\nexport function App() { return <html.div style={styles.box}>x</html.div> }\n",
  'src/client.tsx': "import { createRoot } from 'react-dom/client'\nimport { App } from './App'\ncreateRoot(document.getElementById('root')!).render(<App />)\n",
}

interface Race {
  steps: { step: string; status: number; invalid?: boolean; error?: string }[]
  css: string
}

async function race(hook: 'with' | 'without', order: string): Promise<Race> {
  sample = await createWebSample(FILES)
  const run = await runNode<Race>('race.mjs', [sample.root, hook, order])
  if (run.result === undefined) throw new Error(`race.mjs printed no result (exit ${run.exitCode}):\n${run.stdout}\n${run.stderr}`)
  await sample.dispose()
  sample = undefined
  return run.result
}

/** The first stylesheet request of a run, which is the one in the window of the race. */
const firstCss = (result: Race) => result.steps.find((step) => step.step === 'css')!

describe('defineConsts as a media key in the dev server', () => {
  test('control: without the workarounds the stylesheet requested between the component and the token file fails', async () => {
    const result = await race('without', 'html,client,app,css,tokens,css')
    expect(firstCss(result).status).toBe(500)
  })

  test('with the workarounds, the same order gives a valid stylesheet', async () => {
    const result = await race('with', 'html,client,app,css,tokens,css')
    expect(result.steps.every((step) => step.status === 200), JSON.stringify(result.steps)).toBe(true)
    expect(firstCss(result).invalid).toBe(false)
    // the constant became the media query (lightningcss writes the range form)
    expect(result.css).toMatch(/@media \(width >= 600px\)/)
    expect(result.css).not.toMatch(/var\(--x[0-9a-z]+\)\s*\{/)
  })

  test('with the workarounds, the stylesheet is valid when it is the very first request after the page', async () => {
    const result = await race('with', 'html,css,client,app,tokens,css')
    expect(result.steps.every((step) => step.status === 200), JSON.stringify(result.steps)).toBe(true)
  })

  test('with the workarounds, random timings of the component, the token file and the stylesheet never give an error (12 fresh servers)', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const result = await race('with', `random:${seed}`)
      expect(result.steps.every((step) => step.status === 200), `seed ${seed}: ${JSON.stringify(result.steps)}`).toBe(true)
      expect(result.steps.some((step) => step.invalid === true), `seed ${seed}`).toBe(false)
    }
  }, 120_000)
})
