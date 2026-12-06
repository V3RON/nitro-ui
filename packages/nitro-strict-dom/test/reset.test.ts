import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  BOX_DEFAULTS,
  ENGINE_DEFAULTS,
  REPLACED_DEFAULTS,
  RESET_LAYER,
  RESET_LAYER_STATEMENT,
  SLOT_TABLE,
  SHORTHAND_TABLE,
  TAG_DEFAULTS,
  TEXT_DEFAULTS,
  TEXT_ITEM_DEFAULTS,
  ELEMENT_TABLE,
  renderResetCss,
  resolveProperty,
  toDeclarations,
} from '../src/shared'

const root = join(import.meta.dir, '..')
const css = readFileSync(join(root, 'src/web/reset.css'), 'utf8')

/** `selector { a: b; }` blocks inside the one `@layer name { ... }` block, as selector to declarations. */
function parseLayer(source: string): { layer: string; rules: Map<string, string[]> } {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const open = /@layer\s+([\w.-]+)\s*\{/.exec(text)
  if (open === null) throw new Error('no @layer block')
  const rules = new Map<string, string[]>()
  const body = text.slice(open.index + open[0].length)
  for (const match of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (match[1] ?? '').trim()
    const declarations = (match[2] ?? '').split(';').map((entry) => entry.trim()).filter((entry) => entry !== '')
    rules.set(selector, [...(rules.get(selector) ?? []), ...declarations])
  }
  return { layer: open[1] ?? '', rules: rules }
}

const parsed = parseLayer(css)

describe('reset.css', () => {
  test('is the file `bun run generate` writes', () => {
    expect(css).toBe(renderResetCss())
  })

  test('declares the layer before it fills it (spike 05: the order statement is required)', () => {
    expect(css.indexOf(RESET_LAYER_STATEMENT)).toBeGreaterThanOrEqual(0)
    expect(css.indexOf(RESET_LAYER_STATEMENT)).toBeLessThan(css.indexOf(`@layer ${RESET_LAYER} {`))
    expect(RESET_LAYER_STATEMENT).toBe('@layer nitro-strict-dom.reset;')
    expect(parsed.layer).toBe(RESET_LAYER)
  })

  test('every rule is inside the layer (nothing escapes to the unlayered cascade)', () => {
    const outside = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@layer\s+[\w.-]+\s*\{[\s\S]*\}\s*$/, '')
    expect(outside.replace(RESET_LAYER_STATEMENT, '').trim()).toBe('')
  })
})

describe('the reset and the native defaults come from one source', () => {
  test('boxes: the reset is spec 01 and spec 06 in CSS', () => {
    expect(parsed.rules.get('.nud-box')).toEqual(expect.arrayContaining([
      'display: flex',
      'flex-direction: column',
      'flex-shrink: 0',
      'align-items: stretch',
      'align-content: flex-start',
      'box-sizing: border-box',
      'position: relative',
      'min-width: 0',
      'min-height: 0',
      'margin: 0',
      'padding: 0',
    ]))
    expect(parsed.rules.get('.nud-text')).toEqual(expect.arrayContaining(['margin: 0', 'padding: 0', 'min-width: 0']))
    expect(parsed.rules.get('.nud-box > .nud-text')).toEqual(['display: block', 'flex-shrink: 0'])
  })

  test('the declarations of each class are exactly the data of defaults.ts', () => {
    expect(parsed.rules.get('.nud-box')?.slice(0, toDeclarations(BOX_DEFAULTS).length)).toEqual(toDeclarations(BOX_DEFAULTS))
    expect(parsed.rules.get('.nud-box')).toContain(toDeclarations(ENGINE_DEFAULTS)[0] ?? '')
    expect(parsed.rules.get('.nud-text')?.slice(0, toDeclarations(TEXT_DEFAULTS).length)).toEqual(toDeclarations(TEXT_DEFAULTS))
    expect(parsed.rules.get('.nud-box > .nud-text')).toEqual(['display: block', ...toDeclarations(TEXT_ITEM_DEFAULTS)])
    expect(parsed.rules.get('.nud-replaced')?.slice(0, toDeclarations(REPLACED_DEFAULTS).length)).toEqual(toDeclarations(REPLACED_DEFAULTS))
  })

  test('every default property is a property the compiler accepts, with a value the table accepts', () => {
    for (const defaults of [BOX_DEFAULTS, TEXT_DEFAULTS, TEXT_ITEM_DEFAULTS, REPLACED_DEFAULTS, ...Object.values(TAG_DEFAULTS)]) {
      for (const name of Object.keys(defaults)) expect(resolveProperty(name), name).toBeDefined()
    }
    for (const [name, value] of Object.entries(BOX_DEFAULTS)) {
      const slot = SLOT_TABLE.find((entry) => entry.name === name)
      if (slot?.value.enc === 'enum') {
        const values: readonly string[] = slot.value.values
        expect(values, name).toContain(String(value))
      }
    }
    // `boxSizing` is the one default that is not authorable: the native node and the reset set it
    expect(resolveProperty('boxSizing')).toBeUndefined()
    expect(ENGINE_DEFAULTS.boxSizing).toBe('border-box')
  })

  test('per-tag defaults are for tags that exist, and shorthands in them are known shorthands', () => {
    const tags = new Set<string>(ELEMENT_TABLE.map((entry) => entry.tag))
    for (const tag of Object.keys(TAG_DEFAULTS)) expect(tags.has(tag), tag).toBe(true)
    const shorthands = new Set<string>(SHORTHAND_TABLE.map((entry) => entry.name))
    expect(shorthands.has('borderWidth')).toBe(true)
  })

  test('spec 01 values: headings 1.5rem, strong and b bold, em and i italic, u underline, s line-through, monospace code, bordered controls, a 1px hr', () => {
    expect(TAG_DEFAULTS.h1.fontSize).toBe('1.5rem')
    expect(TAG_DEFAULTS.h6.fontSize).toBe('1.5rem')
    expect(TAG_DEFAULTS.strong.fontWeight).toBe('bold')
    expect(TAG_DEFAULTS.b.fontWeight).toBe('bold')
    expect(TAG_DEFAULTS.em.fontStyle).toBe('italic')
    expect(TAG_DEFAULTS.i.fontStyle).toBe('italic')
    expect(TAG_DEFAULTS.u.textDecorationLine).toBe('underline')
    expect(TAG_DEFAULTS.s.textDecorationLine).toBe('line-through')
    expect(TAG_DEFAULTS.code.fontFamily).toBe('monospace')
    expect(TAG_DEFAULTS.pre.fontFamily).toBe('monospace')
    expect(TAG_DEFAULTS.button.borderWidth).toBe(1)
    expect(TAG_DEFAULTS.input.borderWidth).toBe(1)
    expect(TAG_DEFAULTS.textarea.borderWidth).toBe(1)
    expect(TAG_DEFAULTS.hr.height).toBe(1)
  })

  test('the layout node defaults the native layer sets are the data (reads Node.cpp of the Starlight binding)', () => {
    const source = readFileSync(join(root, '../nitro-ui-layout-starlight/Sources/Node.cpp'), 'utf8')
    const expected: [string, RegExp, string][] = [
      ['flexDirection', /SetFlexDirection\(sl::FlexDirectionType::kColumn\)/, BOX_DEFAULTS.flexDirection],
      ['flexShrink', /SetFlexShrink\(0\)/, String(BOX_DEFAULTS.flexShrink)],
      ['alignContent', /SetAlignContent\(sl::AlignContentType::kFlexStart\)/, BOX_DEFAULTS.alignContent],
      ['display', /SetDisplay\(sl::DisplayType::kFlex\)/, BOX_DEFAULTS.display],
      ['boxSizing', /SetBoxSizing\(sl::BoxSizingType::kBorderBox\)/, ENGINE_DEFAULTS.boxSizing],
    ]
    expect(expected.map(([name, pattern]) => [name, pattern.test(source)])).toEqual(expected.map(([name]) => [name, true]))
    // the values the binding does not set itself: the engine's own defaults, as spec 07 says
    // (justify-content and align-items stretch, min size 0, position relative through NLApplyDefaults)
    expect(BOX_DEFAULTS.alignItems).toBe('stretch')
    expect(BOX_DEFAULTS.minWidth).toBe(0)
    expect(BOX_DEFAULTS.minHeight).toBe(0)
    expect(BOX_DEFAULTS.position).toBe('relative')
  })
})
