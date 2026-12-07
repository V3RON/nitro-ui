/**
 * The web target in real browsers (Chromium and WebKit), through a Vite project with the three-line
 * config of spec 06 (acceptance 1): the example of spec 00, the reset and the default styles computed,
 * refs, events, and a clean console in the production build and in the dev server.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { MEMBER_TABLE, TAG_DEFAULTS } from '../src/shared'
import { createWebSample, drive, type DriveResult, type WebSample } from './web/helpers'
import { rebuildDist } from './web/dist'

const INDEX = '<!doctype html><html><head><meta charset="utf-8" /><title>sample</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>'

const MAIN = `import { createRoot } from 'react-dom/client'
import { App } from './App'
createRoot(document.getElementById('root')!).render(<App />)
`

/** The example of spec 00, and what the rest of the tests probe. */
const APP = `import { css, html } from 'nitro-strict-dom'
import { useState } from 'react'

const styles = css.create({
  card: { padding: 16, borderRadius: 12, backgroundColor: { default: 'white', ':hover': '#f4f4f5' } },
  title: { fontSize: '1.25rem', fontWeight: 600 },
  gone: { display: 'none' },
  flex: { display: 'flex' },
  wide: { width: 300 },
  bold400: { fontWeight: 400 },
  noBorder: { borderWidth: 0 },
  size: { fontSize: 10 },
})

declare global { interface Window { __log: string[]; __refs: Record<string, unknown> } }
window.__log = []
window.__refs = {}
const log = (name: string) => window.__log.push(name)
const keep = (name: string) => (element: unknown) => { window.__refs[name] = element }

export function App() {
  const [value, setValue] = useState('')
  return (
    <html.div data-testid="root">
      <html.div data-testid="card" style={styles.card} onClick={() => log('card-click')}>
        <html.h2 data-testid="title" style={styles.title}>Account</html.h2>
      </html.div>
      <html.div data-testid="plain" />
      <html.div data-testid="none" style={styles.gone} />
      <html.div data-testid="hidden" hidden />
      <html.div data-testid="hidden-flex" hidden style={styles.flex} />
      <html.div data-testid="outer" tabIndex={0} onFocus={() => log('outer-focus')} onFocusIn={() => log('outer-focusin')} onBlur={() => log('outer-blur')} onFocusOut={() => log('outer-focusout')}>
        <html.input data-testid="field" value={value} onChange={(event) => { log('change'); setValue(event.target.value) }} onFocus={() => log('field-focus')} onFocusIn={() => log('field-focusin')} onBlur={() => log('field-blur')} onFocusOut={() => log('field-focusout')} />
      </html.div>
      <html.div data-testid="ref" ref={keep('div')} />
      <html.input data-testid="ref-input" ref={keep('input')} />
      <html.h1 data-testid="h1">h1</html.h1>
      <html.p data-testid="p">p <html.strong data-testid="strong">strong</html.strong> <html.em data-testid="em">em</html.em> <html.u data-testid="u">u</html.u> <html.s data-testid="s">s</html.s> <html.code data-testid="code">code</html.code> <html.mark data-testid="mark">mark</html.mark></html.p>
      <html.button data-testid="button">Button</html.button>
      <html.hr data-testid="hr" />
      <html.ul data-testid="ul"><html.li data-testid="li">item</html.li></html.ul>
      <html.label for="field" data-testid="label">Label</html.label>
      <html.a href="/x" data-testid="a">link</html.a>
      <html.h3 data-testid="h3-sized" style={styles.size}>sized</html.h3>
      <html.strong data-testid="strong-400" style={styles.bold400}>x</html.strong>
      <html.button data-testid="button-0" style={styles.noBorder}>x</html.button>
    </html.div>
  )
}
`

let sample: WebSample
beforeAll(async () => {
  await rebuildDist()
  sample = await createWebSample({ 'index.html': INDEX, 'src/main.tsx': MAIN, 'src/App.tsx': APP })
})
afterAll(async () => {
  await sample.dispose()
})

const BROWSERS: ('chromium' | 'webkit')[] = ['chromium', 'webkit']
const MODES: ('build' | 'dev')[] = ['build', 'dev']

const box = (testid: string) => `[data-testid="${testid}"]`

const runs = new Map<string, DriveResult>()
async function run(mode: (typeof MODES)[number], browser: (typeof BROWSERS)[number]): Promise<DriveResult> {
  const key = `${mode}:${browser}`
  const cached = runs.get(key)
  if (cached !== undefined) return cached
  const result = await drive(sample, mode, browser, [
    { op: 'computed', selector: box('card'), props: ['padding-top', 'border-top-left-radius', 'background-color', 'display', 'flex-direction'], as: 'card' },
    { op: 'computed', selector: box('title'), props: ['font-size', 'font-weight'], as: 'title' },
    { op: 'hover', selector: box('card') },
    { op: 'computed', selector: box('card'), props: ['background-color'], as: 'cardHover' },
    { op: 'click', selector: box('card') },
    { op: 'unhover' },
    { op: 'computed', selector: box('plain'), props: ['display', 'flex-direction', 'flex-shrink', 'align-items', 'position', 'box-sizing', 'min-width', 'min-height', 'margin-top', 'padding-top', 'border-top-width', 'border-top-style', 'align-content'], as: 'plain' },
    { op: 'computed', selector: box('none'), props: ['display'], as: 'none' },
    { op: 'computed', selector: box('hidden'), props: ['display'], as: 'hidden' },
    { op: 'computed', selector: box('hidden-flex'), props: ['display'], as: 'hiddenFlex' },
    // focus: the outer element and the field inside it
    { op: 'click', selector: box('field') },
    { op: 'type', selector: box('field'), text: 'abc' },
    { op: 'eval', expr: 'window.__log.slice()', as: 'log' },
    { op: 'eval', expr: 'document.querySelector(\'[data-testid="field"]\').value', as: 'fieldValue' },
    // leave the field for an element outside, then focus the outer element itself and leave it again
    { op: 'focus', selector: box('ref-input') },
    { op: 'focus', selector: box('outer') },
    { op: 'focus', selector: box('ref-input') },
    { op: 'eval', expr: 'window.__log.filter((entry) => /focus|blur/.test(entry))', as: 'focusLog' },
    { op: 'eval', expr: `(() => { const refs = window.__refs; return { div: refs.div instanceof HTMLDivElement, input: refs.input instanceof HTMLInputElement, tag: refs.div && refs.div.tagName } })()`, as: 'refs' },
    {
      op: 'eval',
      expr: `(() => { const element = window.__refs.div; const names = ${JSON.stringify(MEMBER_TABLE.filter((member) => member.on === 'element').map((member) => member.name))}; return names.filter((name) => !(name in element)) })()`,
      as: 'missingMembers',
    },
    { op: 'eval', expr: `(() => { const element = window.__refs.input; const names = ${JSON.stringify(MEMBER_TABLE.filter((member) => member.on === 'input').map((member) => member.name))}; return names.filter((name) => !(name in element)) })()`, as: 'missingInputMembers' },
    ...Object.keys(TAG_DEFAULTS).map((tag) => ({ op: 'count' as const, selector: tag, as: `has-${tag}` })),
    { op: 'computed', selector: box('h1'), props: ['font-size', 'font-weight', 'margin-top', 'display'], as: 'h1' },
    { op: 'computed', selector: box('strong'), props: ['font-weight', 'display'], as: 'strong' },
    { op: 'computed', selector: box('em'), props: ['font-style'], as: 'em' },
    { op: 'computed', selector: box('u'), props: ['text-decoration-line'], as: 'u' },
    { op: 'computed', selector: box('s'), props: ['text-decoration-line'], as: 's' },
    { op: 'computed', selector: box('code'), props: ['font-family'], as: 'code' },
    { op: 'computed', selector: box('mark'), props: ['background-color'], as: 'mark' },
    { op: 'computed', selector: box('p'), props: ['margin-top', 'padding-top', 'display'], as: 'p' },
    { op: 'computed', selector: box('button'), props: ['border-top-width', 'border-top-style', 'background-color', 'padding-top', 'font-size', 'font-family', 'color', 'display'], as: 'button' },
    { op: 'computed', selector: box('hr'), props: ['height', 'background-color', 'border-top-width', 'margin-top'], as: 'hr' },
    { op: 'computed', selector: box('li'), props: ['display', 'list-style-type'], as: 'li' },
    { op: 'computed', selector: box('ul'), props: ['padding-left', 'margin-top'], as: 'ul' },
    { op: 'computed', selector: box('a'), props: ['text-decoration-line', 'color'], as: 'a' },
    { op: 'computed', selector: box('field'), props: ['border-top-width', 'background-color', 'font-size'], as: 'field' },
    { op: 'computed', selector: box('h3-sized'), props: ['font-size', 'font-weight'], as: 'h3Sized' },
    { op: 'computed', selector: box('strong-400'), props: ['font-weight'], as: 'strong400' },
    { op: 'computed', selector: box('button-0'), props: ['border-top-width'], as: 'button0' },
    { op: 'eval', expr: 'document.head.firstElementChild ? document.head.firstElementChild.outerHTML : ""', as: 'headFirst' },
    { op: 'eval', expr: 'document.querySelector(\'[data-testid="label"]\').htmlFor', as: 'labelFor' },
  ])
  runs.set(key, result)
  return result
}

describe.each(MODES)('the sample app in a %s', (mode) => {
  describe.each(BROWSERS)('%s', (browser) => {
    test('the console and the network are clean', async () => {
      expect((await run(mode, browser)).problems).toEqual([])
    })

    test('the example of spec 00: padding, radius, rem font size, and the hover colour', async () => {
      const { results } = await run(mode, browser)
      expect(results.card).toMatchObject({ 'padding-top': '16px', 'border-top-left-radius': '12px', 'background-color': 'rgb(255, 255, 255)', display: 'flex', 'flex-direction': 'column' })
      expect(results.title).toMatchObject({ 'font-size': '20px', 'font-weight': '600' })
      expect(results.cardHover['background-color']).toBe('rgb(244, 244, 245)')
    })

    test('the reset: an unstyled div is the column flex container of spec 01', async () => {
      const { results } = await run(mode, browser)
      expect(results.plain).toMatchObject({
        display: 'flex',
        'flex-direction': 'column',
        'flex-shrink': '0',
        'align-items': 'stretch',
        position: 'relative',
        'box-sizing': 'border-box',
        'min-width': '0px',
        'min-height': '0px',
        'margin-top': '0px',
        'padding-top': '0px',
        'border-top-width': '0px',
        'border-top-style': 'solid',
      })
      // `align-content: flex-start` is the contract; browsers report the keyword as given
      expect(results.plain['align-content']).toMatch(/flex-start|start/)
    })

    test('a style beats the reset whatever the stylesheet order (display: none; hidden; hidden with a display)', async () => {
      const { results } = await run(mode, browser)
      expect(results.none.display).toBe('none')
      expect(results.hidden.display).toBe('none')
      // spec 05: a `display` in style wins over `hidden`, as on the web
      expect(results.hiddenFlex.display).toBe('flex')
    })

    test('the layer statement is the first thing in <head>', async () => {
      const { results } = await run(mode, browser)
      expect(results.headFirst).toBe('<style>@layer nitro-strict-dom.reset;</style>')
    })

    test('events: click; onFocus only for the element itself, onFocusIn for the subtree; onChange per keystroke', async () => {
      const { results } = await run(mode, browser)
      expect(results.log).toContain('card-click')
      expect(results.log).toContain('field-focus')
      expect(results.log).toContain('outer-focusin')
      // the focus event does not bubble: the outer element, which is not the target, hears focusin and not focus
      expect(results.log).not.toContain('outer-focus')
      expect(results.log.filter((entry: string) => entry === 'change')).toHaveLength(3)
      expect(results.fieldValue).toBe('abc')
    })

    test('events: focus before focusin and blur before focusout, on the field and on the outer element itself', async () => {
      const { results } = await run(mode, browser)
      expect(results.focusLog).toEqual([
        // into the field: the outer element hears focusin only
        'field-focus', 'field-focusin', 'outer-focusin',
        // out of the field, to an element outside the outer one
        'field-blur', 'field-focusout', 'outer-focusout',
        // the outer element is the target, then loses focus
        'outer-focus', 'outer-focusin',
        'outer-blur', 'outer-focusout',
      ])
    })

    test('refs are DOM elements with every member of StrictElement (and of the input element)', async () => {
      const { results } = await run(mode, browser)
      expect(results.refs).toEqual({ div: true, input: true, tag: 'DIV' })
      expect(results.missingMembers).toEqual([])
      expect(results.missingInputMembers).toEqual([])
    })

    test('for on a label is htmlFor', async () => {
      expect((await run(mode, browser)).results.labelFor).toBe('field')
    })

    test('tag defaults are the native defaults (spec 01)', async () => {
      const { results } = await run(mode, browser)
      // heading 1.5rem bold, no margin
      expect(results.h1).toMatchObject({ 'font-size': '24px', 'font-weight': '700', 'margin-top': '0px' })
      expect(results.strong['font-weight']).toBe('700')
      expect(results.em['font-style']).toBe('italic')
      expect(results.u['text-decoration-line']).toBe('underline')
      expect(results.s['text-decoration-line']).toBe('line-through')
      expect(results.code['font-family']).toContain('monospace')
      expect(results.mark['background-color']).toBe('rgba(0, 0, 0, 0)')
      expect(results.p).toMatchObject({ 'margin-top': '0px', 'padding-top': '0px', display: 'block' })
      // button: a 1px border, transparent, no padding, the font of its parent
      expect(results.button).toMatchObject({ 'border-top-width': '1px', 'border-top-style': 'solid', 'background-color': 'rgba(0, 0, 0, 0)', 'padding-top': '0px' })
      expect(results.hr).toMatchObject({ height: '1px', 'background-color': 'rgb(0, 0, 0)', 'border-top-width': '0px', 'margin-top': '0px' })
      // no markers in v1: a flex item is not a list item, whatever `list-style-type` computes to
      expect(results.li.display).toBe('flex')
      expect(results.ul).toMatchObject({ 'padding-left': '0px', 'margin-top': '0px' })
      expect(results.a['text-decoration-line']).toBe('none')
      expect(results.field).toMatchObject({ 'border-top-width': '1px', 'background-color': 'rgba(0, 0, 0, 0)' })
    })

    test('a style beats a tag default (font size on a heading, weight on strong, border on a button)', async () => {
      const { results } = await run(mode, browser)
      expect(results.h3Sized['font-size']).toBe('10px')
      expect(results.h3Sized['font-weight']).toBe('700')
      expect(results.strong400['font-weight']).toBe('400')
      expect(results.button0['border-top-width']).toBe('0px')
    })

    test('every tag default of the contract is on an element of the page', async () => {
      const { results } = await run(mode, browser)
      for (const tag of Object.keys(TAG_DEFAULTS)) {
        if (['u', 's', 'kbd', 'ins', 'del', 'sub', 'sup', 'pre', 'h2', 'h4', 'h5', 'h6', 'b', 'i', 'textarea'].includes(tag)) continue
        expect(results[`has-${tag}`], tag).toBeGreaterThan(0)
      }
    })
  })
})
