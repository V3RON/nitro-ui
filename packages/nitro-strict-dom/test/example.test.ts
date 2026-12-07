/**
 * The shared examples (spec 00, "Exit"): one source renders on the web and compiles for the device. `apps/example/src/dom` is
 * shared with the web app in `apps/dom-web`; this test builds both from those files. `Phase1Example.tsx` uses box elements only.
 */
import { afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { bundleSample, createSample, type Sample } from './bundle-helper'
import { createWebSample, drive, type WebSample } from './web/helpers'
import { ELEMENT_TABLE } from '../src/shared/elements'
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
    expect(readFileSync(resolve(webApp, 'src/main.tsx'), 'utf8')).toContain("'../../example/src/dom/Phase1Example'")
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

describe('the Phase 1 example (box elements only)', () => {
  const files = () => ({ 'tokens.css.ts': read('tokens.css.ts'), 'Phase1Example.tsx': read('Phase1Example.tsx') })

  test('every element is a box and there is no event handler, so the native runtime can render it', () => {
    const source = read('Phase1Example.tsx')
    const boxes = new Set<string>(ELEMENT_TABLE.filter((element) => element.kind === 'box').map((element) => element.tag))
    const used = [...new Set([...source.matchAll(/<html\.(\w+)/g)].map((match) => match[1]!))]
    expect(used.length).toBeGreaterThan(3)
    expect(used.filter((tag) => !boxes.has(tag))).toEqual([])
    expect(source).not.toMatch(/\bon[A-Z]\w*=/)
  })

  test('the native plugin compiles it', async () => {
    native = await createSample(files())
    const output = await bundleSample(native, 'Phase1Example.tsx')
    expect(output.code).not.toContain('css.create(')
    expect(output.code).toContain('Phase1Example')
  })

  test.each(['chromium', 'webkit'] as const)('on the web: no text, breakpoint, dynamic rule, hover and variables, in %s', async (browser) => {
    web = await createWebSample({
      'index.html': '<!doctype html><html><head><meta charset="utf-8" /></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
      'src/dom/tokens.css.ts': read('tokens.css.ts'),
      'src/dom/Phase1Example.tsx': read('Phase1Example.tsx'),
      'src/main.tsx': "import { createRoot } from 'react-dom/client'\nimport { Phase1Example } from './dom/Phase1Example'\ncreateRoot(document.getElementById('root')!).render(<Phase1Example />)\n",
    })
    const first = '[data-testid="card-first"]'
    const height = (name: string) => `document.querySelector('[data-testid="card-${name}"]').getBoundingClientRect().height`
    const result = await drive(web, 'build', browser, [
      { op: 'viewport', width: 500 },
      { op: 'computed', selector: '[data-testid="phase1"]', props: ['flex-direction', 'background-color'], as: 'narrow' },
      { op: 'eval', expr: `[${height('first')}, ${height('second')}]`, as: 'narrowHeights' },
      { op: 'viewport', width: 900 },
      { op: 'computed', selector: '[data-testid="phase1"]', props: ['flex-direction'], as: 'wide' },
      { op: 'eval', expr: `['first', 'second'].map((name) => document.querySelector('[data-testid="card-' + name + '"]').getBoundingClientRect().width)`, as: 'wideWidths' },
      { op: 'computed', selector: '[data-testid="meter-first"]', props: ['width'], as: 'meterFirst' },
      { op: 'computed', selector: '[data-testid="meter-second"]', props: ['width'], as: 'meterSecond' },
      { op: 'computed', selector: first, props: ['background-color'], as: 'card' },
      { op: 'hover', selector: first },
      { op: 'computed', selector: first, props: ['background-color'], as: 'hover' },
      { op: 'unhover' },
      { op: 'scheme', value: 'dark' },
      { op: 'computed', selector: '[data-testid="phase1"]', props: ['background-color'], as: 'dark' },
      { op: 'eval', expr: 'document.getElementById("root").textContent', as: 'text' },
    ])
    expect(result.problems).toEqual([])
    expect(result.results.text).toBe('')
    expect(result.results.narrow).toMatchObject({ 'flex-direction': 'column', 'background-color': 'rgb(255, 255, 255)' })
    // 32 padding, five gaps of 12, and 14 + 8 + 1 + 20 + 8 + 32 of content
    expect(result.results.narrowHeights).toEqual([175, 175])
    expect(result.results.wide['flex-direction']).toBe('row')
    expect(result.results.wideWidths[0]).toBe(result.results.wideWidths[1])
    expect(result.results.meterFirst.width).toBe('88px')
    expect(result.results.meterSecond.width).toBe('160px')
    expect(result.results.card['background-color']).toBe('rgb(244, 244, 245)')
    expect(result.results.hover['background-color']).toBe('rgb(161, 161, 170)')
    expect(result.results.dark['background-color']).toBe('rgb(11, 18, 32)')
  })
})
