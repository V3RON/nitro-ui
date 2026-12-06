/**
 * Acceptance 4 of spec 03: "the fallback produces identical rules to the plugin for the same
 * input". The same source goes through NitroUI's bundler with the plugin (the rules are read out
 * of the running bundle) and through the runtime fallback; the compiled rules are compared.
 */
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { isDynamicRule, sameDynamicRule, type CompiledRule, type DynamicRule } from '../src/shared'
import { compileConsts, compileVars } from '../src/compiler/definitions'
import { compileStaticRules } from '../src/compiler/create'
import { fallbackCss, resetFallbackState } from '../src/compiler/fallback'
import { bundleSample, createSample, runBundle, type Sample } from './bundle-helper'

let sample: Sample | undefined
afterEach(async () => {
  await sample?.dispose()
  sample = undefined
})

/** One rule per row of the normalization table of spec 03, as source text. */
const STATIC_CASES: Record<string, string> = {
  hexColors: "{ color: '#f00', backgroundColor: '#ff880080', borderTopColor: '#abc' }",
  functionColors: "{ color: 'rgb(255 136 0 / 50%)', backgroundColor: 'hsl(200 50% 50% / 0.25)', borderBottomColor: 'rgba(1, 2, 3, 0.5)' }",
  namedColors: "{ color: 'rebeccapurple', backgroundColor: 'transparent', borderLeftColor: 'currentcolor' }",
  pixels: "{ width: 12, height: '40px', marginTop: -4, top: '-1px' }",
  percent: "{ width: '50%', height: '100%', borderRadius: '50%' }",
  relativeUnits: "{ fontSize: '1.25rem', lineHeight: '1.2em', paddingTop: '2rem', marginTop: '10vw', marginBottom: '5vh', top: '3vmin', left: '4vmax' }",
  lengthKeywords: "{ width: 'max-content', height: 'fit-content', marginLeft: 'auto', maxWidth: 'none', lineHeight: 'normal' }",
  lineHeightNumber: '{ lineHeight: 1.5 }',
  calc: "{ width: 'calc(100% - 16px)', height: 'calc(20px + 50%)' }",
  margin: "{ margin: '1px 2% auto 4rem' }",
  padding: "{ padding: '4px 8px' }",
  inset: '{ inset: 0 }',
  gap: "{ gap: '4px 12px' }",
  borderRadius: "{ borderRadius: '1px 2px 3px 4px' }",
  borderWidth: "{ borderWidth: '1px 2px', borderColor: 'red blue', borderStyle: 'solid' }",
  flexShorthand: "{ flex: '2 3 10px' }",
  flexNumber: '{ flex: 1 }',
  placeContent: "{ placeContent: 'center space-between' }",
  overflowPair: "{ overflow: 'hidden scroll' }",
  logical: "{ marginInline: 4, paddingInlineStart: 3, insetInlineEnd: '10%', borderInlineStartWidth: 2, borderStartEndRadius: 6 }",
  blockAliases: "{ marginBlockStart: 4, inlineSize: '50%', insetBlockEnd: 3 }",
  mixedClasses: "{ margin: 8, marginInline: 4, marginLeft: 2 }",
  transformMatrix: "{ transform: 'rotate(45deg) scale(1.2)', transformOrigin: 'left top' }",
  transformOps: "{ transform: 'translate(50%, 10px) rotate(10deg)' }",
  transformNone: "{ transform: 'none' }",
  boxShadow: "{ boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2), inset 1px 2px 3px 4px #fff' }",
  textShadow: "{ textShadow: '1px 2px 3px red' }",
  gradient: "{ backgroundImage: 'linear-gradient(90deg, red, blue 50%)' }",
  transitions: "{ transitionProperty: 'background-color, opacity', transitionDuration: '150ms, 0.2s', transitionTimingFunction: 'ease-in-out, cubic-bezier(0.1, 0.7, 1, 0.1)', transitionDelay: '-50ms' }",
  animation: "{ animationDuration: '2s', animationDelay: '100ms', animationIterationCount: 'infinite', animationTimingFunction: 'ease-out', animationDirection: 'alternate', animationFillMode: 'both', animationPlayState: 'paused' }",
  keywords: "{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-evenly', alignItems: 'baseline', alignSelf: 'auto', alignContent: 'space-around', position: 'fixed', display: 'none' }",
  textKeywords: "{ textAlign: 'justify', fontStyle: 'italic', textTransform: 'capitalize', whiteSpace: 'pre-wrap', textOverflow: 'ellipsis', verticalAlign: 'super', userSelect: 'none', textDecorationLine: 'underline line-through', textDecorationStyle: 'dotted' }",
  numbersAndStrings: "{ opacity: 0.5, flexGrow: 2, order: -1, zIndex: 'auto', fontWeight: 'bold', aspectRatio: '16 / 9', lineClamp: 2, fontFamily: 'Inter, sans-serif' }",
  visibility: "{ visibility: 'hidden', pointerEvents: 'none', cursor: 'pointer', objectFit: 'cover', scrollbarWidth: 'thin', overscrollBehavior: 'contain' }",
  nulls: '{ width: null, margin: null, backgroundColor: { default: null, ":hover": "red" } }',
  conditions: "{ backgroundColor: { default: 'white', ':active': 'red', ':hover': '#f4f4f5', ':focus': 'blue' }, color: { default: 'black', ':disabled': 'gray' } }",
  placeholder: "{ color: { default: 'black', '::placeholder': 'gray' } }",
  media: "{ flexDirection: { default: 'column', '@media (min-width: 768px)': 'row' }, width: { default: 100, '@media (prefers-color-scheme: dark)': '50%' } }",
  nested: "{ color: { default: 'black', '@media (min-width: 400px)': { default: 'red', ':hover': 'green' }, ':hover': { default: 'blue', '@media (min-width: 400px)': 'white' } } }",
  shorthandVariants: "{ margin: { default: 8, ':hover': '16px 2%' } }",
  firstThatWorks: "{ position: css.firstThatWorks('sticky', 'fixed') }",
}

const TOKENS = `
import { css } from 'nitro-strict-dom'
export const colors = css.defineVars({
  bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' },
  accent: 'royalblue',
  space: '8px',
  layout: 'row',
  scale: 1.5,
})
export const bp = css.defineConsts({ wide: '@media (min-width: 768px)', narrow: '@media (max-width: 400px)' })
export const brand = css.createTheme(colors, { accent: 'crimson', space: { default: '12px', '@media (min-width: 600px)': '16px' } })
export const fade = css.keyframes({ from: { opacity: 0, transform: 'scale(0.5)' }, '50%': { opacity: 0.5 }, to: { opacity: 1, borderWidth: 2 } })
`

const TOKEN_CASES: Record<string, string> = {
  variables: '{ backgroundColor: colors.bg, color: { default: colors.accent, ":hover": "red" }, padding: colors.space, flexDirection: colors.layout, opacity: colors.scale }',
  constants: '{ flexDirection: { default: "column", [bp.wide]: "row", [bp.narrow]: "column-reverse" } }',
  keyframes: '{ animationName: fade, animationDuration: "1s" }',
}

/** The rules of the dynamic cases, as source, and the calls to compare. */
const DYNAMIC_CASES: Record<string, { source: string; calls: (number | string)[][] }> = {
  width: { source: '(w: number) => ({ width: w })', calls: [[10], [5], [0]] },
  percent: { source: '(w: number) => ({ width: `${w}%` })', calls: [[10], [100]] },
  rem: { source: '(w: number) => ({ marginTop: `${w}rem` })', calls: [[1.5]] },
  arithmetic: { source: '(w: number, h: number) => ({ width: w * 2 + 1, height: h / 2 - 3 })', calls: [[3, 4]] },
  padding: { source: '(p: number) => ({ padding: `${p}px ${p * 2}px` })', calls: [[4], [8]] },
  margin4: { source: '(a: number, b: number) => ({ margin: `${a}px ${b}% auto 4px` })', calls: [[1, 2]] },
  number: { source: '(o: number) => ({ opacity: o, flexGrow: o })', calls: [[0.5], [1]] },
  keyword: { source: "(d: 'row' | 'column' | 'row-reverse') => ({ flexDirection: d })", calls: [['row'], ['column'], ['row-reverse']] },
  alias: { source: "type Dir = 'center' | 'flex-start'\nconst _ = 0\nexport const aliased = css.create({ a: (d: Dir) => ({ alignItems: d, justifyContent: d }) })", calls: [] },
  color: { source: '(c: Color) => ({ backgroundColor: c })', calls: [['red'], ['#00f'], ['rgba(0, 0, 0, 0.5)'], ['banana'], ['currentColor']] },
  transform: { source: '(x: number, r: number) => ({ transform: `translateX(${x}px) rotate(${r}deg)` })', calls: [[1, 2], [10, 90]] },
  staticTransform: { source: "(w: number) => ({ transform: 'rotate(45deg)', width: w })", calls: [[1]] },
  conditions: { source: "(w: number) => ({ width: { default: w, ':hover': w * 2 }, height: { default: 10, '@media (min-width: 400px)': w } })", calls: [[5], [6]] },
  fontFamily: { source: '(f: string) => ({ fontFamily: f })', calls: [['Inter'], ['serif']] },
  mixed: { source: "(w: number, c: Color) => ({ color: 'red', width: w, backgroundColor: { default: c, ':hover': 'blue' } })", calls: [[1, 'green']] },
}

function sourceOf(): string {
  const staticRules = Object.entries(STATIC_CASES).map(([key, text]) => `  ${key}: ${text},`).join('\n')
  const tokenRules = Object.entries(TOKEN_CASES).map(([key, text]) => `  ${key}: ${text},`).join('\n')
  const dynamicRules = Object.entries(DYNAMIC_CASES).filter(([, entry]) => entry.calls.length > 0).map(([key, entry]) => `  dynamic_${key}: ${entry.source},`).join('\n')
  return `import { css } from 'nitro-strict-dom'
import type { Color } from 'nitro-strict-dom'
import { colors, bp, fade } from './tokens.css'
export const styles = css.create({
${staticRules}
${tokenRules}
${dynamicRules}
})
`
}

function evaluateLiteral(text: string, scope: Record<string, unknown>): unknown {
  return new Function('css', ...Object.keys(scope), `return (${text})`)(fallbackCss, ...Object.values(scope))
}

/** What the plugin emitted for the key `id` differs from the fallback only by id and debugName. */
function withoutNames<T extends CompiledRule>(rule: T): Omit<T, 'id' | 'debugName'> {
  const { id: _id, debugName: _debugName, ...rest } = rule
  return rest
}

describe('the plugin and the runtime fallback compile the same input to the same rules', () => {
  let plugin: Record<string, unknown>
  const scope = {
    colors: compileVars(
      { bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' }, accent: 'royalblue', space: '8px', layout: 'row', scale: 1.5 },
      { fileKey: 'tokens.css.ts', exportName: 'colors', dev: true },
    ),
    bp: compileConsts({ wide: '@media (min-width: 768px)', narrow: '@media (max-width: 400px)' }, { fileKey: 'tokens.css.ts', exportName: 'bp' }),
    fade: fallbackCss.keyframes({ from: { opacity: 0, transform: 'scale(0.5)' }, '50%': { opacity: 0.5 }, to: { opacity: 1, borderWidth: 2 } }),
  }

  beforeEach(async () => {
    sample = await createSample({ 'tokens.css.ts': TOKENS, 'entry.ts': sourceOf() })
    const output = await bundleSample(sample, 'entry.ts', { mode: 'development' })
    plugin = (runBundle(output.code).styles ?? {}) as Record<string, unknown>
  })

  test('every static rule, including ids and debug names (the same file key)', () => {
    const authored: Record<string, unknown> = {}
    for (const [key, text] of Object.entries(STATIC_CASES)) authored[key] = evaluateLiteral(text, scope)
    const fallback = compileStaticRules(authored, { fileKey: 'entry.ts', dev: true })
    expect(Object.keys(fallback).length).toBe(Object.keys(STATIC_CASES).length)
    for (const key of Object.keys(STATIC_CASES)) {
      expect(plugin[key], key).toEqual(fallback[key])
    }
  })

  test('rules that use variables, constants and keyframes from a token file', () => {
    const authored: Record<string, unknown> = {}
    for (const [key, text] of Object.entries(TOKEN_CASES)) authored[key] = evaluateLiteral(text, scope)
    const fallback = compileStaticRules(authored, { fileKey: 'entry.ts', dev: true })
    // the plugin's variable ids come from the token file's path: the same here (`tokens.css.ts`, `colors`)
    for (const key of ['variables', 'constants']) expect(plugin[key], key).toEqual(fallback[key])
    // keyframes ids differ by export name (the fallback's has none): compare the rest
    const pluginKeyframes = plugin.keyframes as CompiledRule
    const fallbackKeyframes = fallback.keyframes as CompiledRule
    expect(pluginKeyframes.slots).toEqual(fallbackKeyframes.slots)
    expect((pluginKeyframes.values[0] as { steps: unknown }).steps).toEqual((fallbackKeyframes.values[0] as { steps: unknown }).steps)
  })

  test('through the public fallback `css.create`, ignoring ids and debug names', () => {
    resetFallbackState()
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const authored: Record<string, unknown> = {}
      for (const [key, text] of Object.entries(STATIC_CASES)) authored[key] = evaluateLiteral(text, scope)
      const created = fallbackCss.create(authored as never) as unknown as Record<string, CompiledRule>
      for (const key of Object.keys(STATIC_CASES)) {
        expect(withoutNames(created[key] as CompiledRule), key).toEqual(withoutNames(plugin[key] as CompiledRule))
        expect(Object.isFrozen(created[key]), `${key} frozen`).toBe(true)
      }
    } finally {
      warn.mockRestore()
    }
  })

  test('dynamic rules: the same slots, values, variants and arguments for every call', () => {
    resetFallbackState()
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    try {
      for (const [key, entry] of Object.entries(DYNAMIC_CASES)) {
        if (entry.calls.length === 0) continue
        const functionSource = entry.source.includes('\n') ? entry.source : entry.source.replace(/: (number|string|Color)/g, '').replace(/: '[^)]*?'(?=\))/g, '').replace(/\(([a-z]+): ('[a-z-]+'(?: \| '[a-z-]+')*)\)/, '($1)')
        const authoredFunction = new Function(`return (${functionSource})`)() as (...args: never[]) => object
        const created = fallbackCss.create({ rule: authoredFunction } as never) as unknown as { rule: (...args: (number | string)[]) => DynamicRule }
        const compiled = plugin[`dynamic_${key}`] as (...args: (number | string)[]) => DynamicRule
        let previous: DynamicRule | undefined
        for (const args of entry.calls) {
          const fromPlugin = compiled(...args)
          const fromFallback = created.rule(...args)
          expect(isDynamicRule(fromPlugin), key).toBe(true)
          expect(withoutNames(fromFallback), `${key}(${args.join(', ')})`).toEqual(withoutNames(fromPlugin))
          // the shape is one constant array per function, in both
          if (previous !== undefined) expect(compiled(...args).slots, key).toBe(previous.slots)
          previous = fromPlugin
          expect(sameDynamicRule(compiled(...args), compiled(...args))).toBe(true)
        }
      }
    } finally {
      warn.mockRestore()
    }
  })
})
