/**
 * The Phase 1 example (spec 00, "Exit"): one source file renders on the web and compiles for the device. `apps/example/src/dom`
 * is shared with the web app in `apps/dom-web`; this test builds both from those files.
 */
import { afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { bundleSample, createSample, type Sample } from './bundle-helper'
import { createWebSample, drive, type WebSample } from './web/helpers'
import { rebuildDist } from './web/dist'

beforeAll(rebuildDist)

const shared = resolve(import.meta.dir, '../../../apps/example/src/dom')
const read = (name: string) => readFileSync(resolve(shared, name), 'utf8')
const webApp = resolve(import.meta.dir, '../../../apps/dom-web')

let web: WebSample | undefined
let native: Sample | undefined
afterEach(async () => {
  await web?.dispose()
  await native?.dispose()
  web = undefined
  native = undefined
})

describe('the shared example', () => {
  test('the web app is the three-line config, the shared source, and no StyleX', () => {
    expect(readFileSync(resolve(webApp, 'vite.config.ts'), 'utf8')).toBe("import react from '@vitejs/plugin-react'\nimport dom from 'nitro-strict-dom/vite'\n\nexport default { plugins: [dom(), react()] }\n")
    expect(readFileSync(resolve(webApp, 'src/main.tsx'), 'utf8')).toContain("'../../example/src/dom/Example'")
    expect(readFileSync(resolve(webApp, 'package.json'), 'utf8')).not.toContain('stylex')
  })

  test('the native plugin compiles the same files', async () => {
    native = await createSample({ 'tokens.css.ts': read('tokens.css.ts'), 'Example.tsx': read('Example.tsx') })
    const output = await bundleSample(native, 'Example.tsx')
    expect(output.code).not.toContain('css.create(')
    expect(output.code).toContain('Example')
  })

  test.each(['chromium', 'webkit'] as const)('on the web it renders, follows the breakpoint, hovers and counts, in %s', async (browser) => {
    web = await createWebSample({
      'index.html': '<!doctype html><html><head><meta charset="utf-8" /></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
      'src/dom/tokens.css.ts': read('tokens.css.ts'),
      'src/dom/Example.tsx': read('Example.tsx'),
      'src/main.tsx': "import { createRoot } from 'react-dom/client'\nimport { Example } from './dom/Example'\ncreateRoot(document.getElementById('root')!).render(<Example />)\n",
    })
    const card = '[data-testid="card-One tree"]'
    const result = await drive(web, 'build', browser, [
      { op: 'viewport', width: 500 },
      { op: 'computed', selector: '[data-testid="page"]', props: ['flex-direction', 'background-color', 'padding-top'], as: 'narrow' },
      { op: 'viewport', width: 900 },
      { op: 'computed', selector: '[data-testid="page"]', props: ['flex-direction'], as: 'wide' },
      { op: 'computed', selector: card, props: ['background-color', 'border-top-left-radius'], as: 'card' },
      { op: 'hover', selector: card },
      { op: 'computed', selector: card, props: ['background-color'], as: 'hover' },
      { op: 'click', selector: '[data-testid="button-One tree"]' },
      { op: 'click', selector: '[data-testid="button-One tree"]' },
      { op: 'eval', expr: 'document.querySelector(\'[data-testid="button-One tree"]\').textContent', as: 'label' },
      { op: 'scheme', value: 'dark' },
      { op: 'unhover' },
      { op: 'computed', selector: '[data-testid="page"]', props: ['background-color'], as: 'dark' },
    ])
    expect(result.problems).toEqual([])
    expect(result.results.narrow).toMatchObject({ 'flex-direction': 'column', 'background-color': 'rgb(255, 255, 255)', 'padding-top': '16px' })
    expect(result.results.wide['flex-direction']).toBe('row')
    expect(result.results.card).toMatchObject({ 'background-color': 'rgb(244, 244, 245)', 'border-top-left-radius': '12px' })
    expect(result.results.hover['background-color']).toBe('rgb(228, 228, 231)')
    expect(result.results.label).toBe('Tapped 2')
    expect(result.results.dark['background-color']).toBe('rgb(11, 18, 32)')
  })
})
