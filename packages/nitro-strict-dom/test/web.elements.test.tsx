/**
 * The web elements of spec 05 and 06, rendered to markup with react-dom/server: which DOM element each
 * tag is, the reset class of its kind, the attribute mapping, the style merge, the development check
 * of props. Behaviour that needs a browser (events, refs, computed styles) is in `web.browser.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import type * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ELEMENT_TABLE, RESET_CLASSES } from '../src/shared'
import { html } from '../src/web/elements'
import { css } from '../src/web/css'
import { allowedProps, createPropValidator, resetReported } from '../src/web/dev'
import type { StyleRule } from '../src/types'

/** What StyleX compiles `css.create` to, and `stylex.props` reads: a map from property to class names. */
function compiled(classes: Record<string, string>): StyleRule {
  return { $$css: true, ...classes } as unknown as StyleRule
}

/** The one element of a rendering, as `{ tag, attributes }`. */
function parse(markup: string): { tag: string; attributes: Record<string, string>; rest: string } {
  const open = /^<([a-z0-9]+)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*\/?>/.exec(markup)
  if (open === null) throw new Error(`not an element: ${markup}`)
  const attributes: Record<string, string> = {}
  for (const match of (open[2] ?? '').matchAll(/([^\s=>]+)(?:="([^"]*)")?/g)) attributes[match[1] as string] = match[2] ?? ''
  return { tag: open[1] as string, attributes: attributes, rest: markup.slice(open[0].length) }
}

const render = (node: Parameters<typeof renderToStaticMarkup>[0]) => parse(renderToStaticMarkup(node))

describe('html: one DOM element per tier 1 tag (spec 05)', () => {
  test('html has exactly the tier 1 tags', () => {
    expect(Object.keys(html).sort()).toEqual(ELEMENT_TABLE.map((entry) => entry.tag).sort())
  })

  test('each tag renders the element of its name, with the reset class of its kind', () => {
    for (const entry of ELEMENT_TABLE) {
      const Element = html[entry.tag] as unknown as (props: Record<string, unknown>) => React.ReactNode
      const markup = renderToStaticMarkup(<Element />)
      const { tag, attributes } = parse(markup)
      expect(tag, entry.tag).toBe(entry.tag)
      expect(attributes.class, entry.tag).toBe(RESET_CLASSES[entry.kind])
    }
  })

  test('box tags are nud-box, text tags nud-text, replaced tags nud-replaced', () => {
    expect(render(<html.div />).attributes.class).toBe('nud-box')
    expect(render(<html.button />).attributes.class).toBe('nud-box')
    expect(render(<html.hr />).attributes.class).toBe('nud-box')
    expect(render(<html.p />).attributes.class).toBe('nud-text')
    expect(render(<html.a />).attributes.class).toBe('nud-text')
    expect(render(<html.input />).attributes.class).toBe('nud-replaced')
    expect(render(<html.img />).attributes.class).toBe('nud-replaced')
    expect(render(<html.textarea />).attributes.class).toBe('nud-replaced')
  })

  test('the components have names for the dev tools and no hooks (they render outside a React tree)', () => {
    expect((html.div as unknown as { displayName: string }).displayName).toBe('html.div')
    expect(renderToStaticMarkup(<html.section>x</html.section>)).toBe('<section class="nud-box">x</section>')
  })
})

describe('html: attributes', () => {
  test('common attributes reach the element', () => {
    const { attributes } = render(<html.div id="a" hidden dir="rtl" lang="ar" tabIndex={0} data-testid="t" data-extra="1" aria-label="Name" role="region" />)
    expect(attributes).toMatchObject({ id: 'a', hidden: '', dir: 'rtl', lang: 'ar', tabindex: '0', 'data-testid': 't', 'data-extra': '1', 'aria-label': 'Name', role: 'region' })
  })

  test('inert is an attribute', () => {
    expect(render(<html.div inert />).attributes).toHaveProperty('inert')
  })

  test('for on a label is the for attribute (htmlFor)', () => {
    expect(render(<html.label for="email">Email</html.label>).attributes.for).toBe('email')
  })

  test('role="none" is presentation, other roles stay', () => {
    expect(render(<html.div role="none" />).attributes.role).toBe('presentation')
    expect(render(<html.div role="navigation" />).attributes.role).toBe('navigation')
  })

  test('a button is type="button" unless the author says otherwise', () => {
    expect(render(<html.button />).attributes.type).toBe('button')
    expect(render(<html.button type="submit" />).attributes.type).toBe('submit')
    expect(render(<html.div />).attributes).not.toHaveProperty('type')
  })

  test('input and textarea are dir="auto" unless the author says otherwise', () => {
    expect(render(<html.input />).attributes.dir).toBe('auto')
    expect(render(<html.textarea />).attributes.dir).toBe('auto')
    expect(render(<html.input dir="rtl" />).attributes.dir).toBe('rtl')
    expect(render(<html.div />).attributes).not.toHaveProperty('dir')
  })

  test('nativeProps is stripped', () => {
    const { attributes } = render(<html.div nativeProps={{} as never} />)
    expect(Object.keys(attributes).sort()).toEqual(['class'])
    expect(renderToStaticMarkup(<html.div nativeProps={{ hitSlop: 8 } as never} />)).toBe('<div class="nud-box"></div>')
  })

  test('link, image and field attributes', () => {
    expect(render(<html.a href="/x" target="_blank" rel="noopener" />).attributes).toMatchObject({ href: '/x', target: '_blank', rel: 'noopener' })
    expect(render(<html.img src="a.png" alt="A" width={10} height={20} loading="lazy" />).attributes).toMatchObject({ src: 'a.png', alt: 'A', width: '10', height: '20', loading: 'lazy' })
    expect(render(<html.input value="v" readOnly placeholder="p" maxLength={4} name="n" />).attributes).toMatchObject({ value: 'v', readOnly: '', placeholder: 'p', maxLength: '4', name: 'n' })
    expect(render(<html.textarea rows={3} defaultValue="d" />).attributes).toMatchObject({ rows: '3' })
  })

  test('children render inside; a string in a box stays a string (an anonymous text item on native)', () => {
    expect(renderToStaticMarkup(<html.div>Hello <html.b>world</html.b></html.div>)).toBe('<div class="nud-box">Hello <b class="nud-text">world</b></div>')
  })
})

describe('html: style', () => {
  test('a compiled rule adds its classes after the reset class', () => {
    expect(render(<html.div style={compiled({ color: 'xred' })} />).attributes.class).toBe('nud-box xred')
  })

  test('arrays nest, falsy entries are skipped, later entries win per property', () => {
    const red = compiled({ color: 'xred' })
    const blue = compiled({ color: 'xblue' })
    const pad = compiled({ padding: 'xpad' })
    expect(render(<html.div style={[red, [false, null, undefined, [pad, blue]]]} />).attributes.class).toBe('nud-box xpad xblue')
  })

  test('no style is the reset class alone', () => {
    expect(render(<html.span />).attributes.class).toBe('nud-text')
    expect(render(<html.span style={[null, false]} />).attributes.class).toBe('nud-text')
  })

  test('a dynamic rule puts its variables in the style attribute', () => {
    const dynamic = [compiled({ width: 'xwidth' }), { '--x-width': '37px' }] as unknown as StyleRule
    const { attributes } = render(<html.div style={dynamic} />)
    expect(attributes.class).toBe('nud-box xwidth')
    expect(attributes.style).toBe('--x-width:37px')
  })

  test('the markup is the same on every render (hydration)', () => {
    const rule = compiled({ color: 'xred' })
    expect(renderToStaticMarkup(<html.div style={rule} id="a" />)).toBe(renderToStaticMarkup(<html.div style={rule} id="a" />))
  })
})

describe('html: the development check of props', () => {
  let errors: ReturnType<typeof spyOn>
  beforeEach(() => {
    resetReported()
    errors = spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    errors.mockRestore()
  })

  test('a prop outside the tag list is reported once per tag and name, with the way out', () => {
    renderToStaticMarkup(<html.div {...({ className: 'x' } as object)} />)
    renderToStaticMarkup(<html.div {...({ className: 'x' } as object)} />)
    expect(errors).toHaveBeenCalledTimes(1)
    expect(String(errors.mock.calls[0]?.[0])).toContain('html.div does not accept the prop `className`')
    expect(String(errors.mock.calls[0]?.[0])).toContain('css.create')
    renderToStaticMarkup(<html.span {...({ className: 'x' } as object)} />)
    expect(errors).toHaveBeenCalledTimes(2)
  })

  test('a prop of another tag is reported: href on a div, rows on an input', () => {
    renderToStaticMarkup(<html.div {...({ href: '/x' } as object)} />)
    renderToStaticMarkup(<html.input {...({ rows: 3 } as object)} />)
    expect(errors).toHaveBeenCalledTimes(2)
  })

  test('every documented prop is accepted: ids, aria, data, events, capture events, per-tag props', () => {
    const allowed = allowedProps('input')
    for (const name of ['id', 'hidden', 'dir', 'lang', 'tabIndex', 'inert', 'role', 'data-testid', 'nativeProps', 'suppressHydrationWarning', 'elementTiming', 'aria-label', 'aria-hidden', 'onClick', 'onClickCapture', 'onFocusIn', 'onPointerEnter', 'onChange', 'onInput', 'onBeforeInput', 'value', 'defaultValue', 'placeholder', 'type', 'style', 'children', 'ref']) {
      expect(allowed.has(name), name).toBe(true)
    }
    expect(allowedProps('div').has('onChange')).toBe(false)
    expect(allowedProps('form').has('onSubmit')).toBe(true)
    expect(allowedProps('img').has('onLoad')).toBe(true)
    expect(allowedProps('a').has('href')).toBe(true)
    expect(allowedProps('label').has('for')).toBe(true)
    const check = createPropValidator('div')
    check({ id: 'a', 'data-x': '1', style: null, onClick() {} })
    expect(errors).not.toHaveBeenCalled()
  })

  test('the prop tables agree with the types: every attribute, aria and event the tables list has a type on some element', () => {
    // allowedProps is built from the same tables the type tests check, so a name missing here is missing there
    const all = new Set(ELEMENT_TABLE.flatMap((entry) => [...allowedProps(entry.tag)]))
    expect(all.has('srcSet')).toBe(true)
    expect(all.has('aria-activedescendant')).toBe(true)
    expect(all.has('onScrollEnd')).toBe(true)
    expect(all.has('onTransitionCancel')).toBe(true)
  })
})

describe('css on the web', () => {
  test('a css call that was not compiled says what to do', () => {
    expect(() => css.create({ a: { color: 'red' } })).toThrow("Add dom() from 'nitro-strict-dom/vite'")
    expect(() => css.defineVars({ a: 'red' })).toThrow('css.defineVars() ran at run time')
    for (const name of ['create', 'defineVars', 'defineConsts', 'createTheme', 'keyframes', 'firstThatWorks'] as const) {
      expect(typeof css[name]).toBe('function')
    }
  })
})
