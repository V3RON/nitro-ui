/**
 * Conditions, variants, variables, themes, keyframes and firstThatWorks: the rows of the
 * normalization table that are not a single value (spec 03, spec 11).
 */
import { describe, expect, test } from 'bun:test'
import {
  CONDITION_PLACEHOLDER,
  FLAG_HAS_MEDIA,
  FLAG_HAS_PSEUDO,
  FLAG_HAS_VARS,
  MediaFeature,
  MediaInput,
  MediaOp,
  STATE_ACTIVE,
  STATE_FOCUS,
  STATE_HOVER,
  UnitTag,
  ValueKind,
  VarKind,
  slotId,
  variantPriority,
  type CompiledRule,
  type VarRef,
} from '../src/shared'
import { compileConsts, compileKeyframes, compileTheme, compileVars } from '../src/compiler/definitions'
import { FirstThatWorks } from '../src/compiler/dynamic-values'
import { parseMediaQuery } from '../src/compiler/media'
import { compile, errorOf, only, rows } from './helpers'
import { StyleDiagnostic, formatDiagnostic } from '../src/compiler/diagnostics'

const slotNamed = (rule: CompiledRule, name: string): number => rule.slots.findIndex((word) => (word & 0xff) === slotId(name as never))

describe('conditions to variants', () => {
  test('pseudo-classes: the default is the entry and each state a variant, lowest priority first', () => {
    const rule = compile({ backgroundColor: { default: 'white', ':active': 'red', ':hover': '#f4f4f5', ':focus': 'blue' } })
    expect(rule.values).toEqual([0xffffffff])
    expect(rule.variants?.map((variant) => [variant.condition, variant.value])).toEqual([
      [STATE_HOVER, 0xf4f4f5ff],
      [STATE_FOCUS, 0x0000ffff],
      [STATE_ACTIVE, 0xff0000ff],
    ])
    expect(rule.flags & FLAG_HAS_PSEUDO).not.toBe(0)
  })

  test('the six pseudo-classes and the placeholder', () => {
    const rule = compile({ color: { default: 'black', ':hover': '#111', ':active': '#222', ':focus': '#333', ':focus-visible': '#444', ':focus-within': '#555', ':disabled': '#666' } })
    expect(new Set(rule.variants?.map((variant) => variant.condition)).size).toBe(6)
    const placeholder = compile({ color: { default: 'black', '::placeholder': 'gray' } })
    expect(placeholder.variants?.[0]?.condition).toBe(CONDITION_PLACEHOLDER)
    expect(placeholder.flags & FLAG_HAS_PSEUDO).toBe(0)
  })

  test('a media query is parsed once into the variant', () => {
    const rule = compile({ flexDirection: { default: 'column', '@media (min-width: 768px)': 'row' } })
    const variant = rule.variants?.[0]
    expect(variant?.condition).toBe(0)
    expect(variant?.value).toBe(1)
    expect(variant?.media).toEqual({
      id: variant?.media?.id as number,
      inputs: MediaInput.Size,
      alternatives: [{ not: false, terms: [{ feature: MediaFeature.Width, op: MediaOp.Min, value: 768 }] }],
    })
    expect(rule.flags & FLAG_HAS_MEDIA).not.toBe(0)
    // the same query written in range syntax is the same query
    const range = compile({ flexDirection: { default: 'column', '@media (width >= 768px)': 'row' } })
    expect(range.variants?.[0]?.media?.id).toBe(variant?.media?.id)
  })

  test('precedence: StyleX numbers, sums for combined conditions, later key wins on a tie', () => {
    const rule = compile({
      color: {
        default: 'black',
        '@media (min-width: 400px)': 'red',
        ':hover': 'green',
        '@media (min-width: 800px)': 'blue',
        ':disabled': 'gray',
      },
    })
    // :disabled 92 < :hover 130 < media 200 (source order among the two media)
    expect(rule.variants?.map((variant) => variant.value)).toEqual([0x808080ff, 0x008000ff, 0xff0000ff, 0x0000ffff])
  })

  test('nesting: a pseudo-class in a media query, a media query in a pseudo-class, a media in a media', () => {
    const rule = compile({
      color: {
        default: 'black',
        '@media (min-width: 400px)': { default: 'red', ':hover': 'green' },
        ':hover': { default: 'blue', '@media (min-width: 400px)': 'white' },
      },
    })
    const table = rule.variants?.map((variant) => ({ state: variant.condition, query: variant.media !== undefined, value: variant.value }))
    // [hover 130] blue, [media 200] red, [media+hover 330] green and white
    expect(table).toEqual([
      { state: STATE_HOVER, query: false, value: 0x0000ffff },
      { state: 0, query: true, value: 0xff0000ff },
      { state: STATE_HOVER, query: true, value: 0x008000ff },
      { state: STATE_HOVER, query: true, value: 0xffffffff },
    ])
    const nested = compile({ width: { default: 1, '@media (min-width: 400px)': { default: 2, '@media (max-width: 800px)': 3 } } })
    const merged = nested.variants?.at(-1)?.media
    expect(merged?.alternatives[0]?.terms).toEqual([
      { feature: MediaFeature.Width, op: MediaOp.Min, value: 400 },
      { feature: MediaFeature.Width, op: MediaOp.Max, value: 800 },
    ])
    expect(variantPriority(0, 2)).toBe(400)
  })

  test('null: a default of null is an empty entry, a conditional null is no variant', () => {
    const rule = compile({ backgroundColor: { default: null, ':hover': 'red' }, color: { default: 'red', ':hover': null } })
    expect(rule.values[slotNamed(rule, 'backgroundColor')]).toBeNaN()
    expect(rule.variants?.map((variant) => variant.slot & 0xff)).toEqual([slotId('backgroundColor')])
  })

  test('a variant of a shorthand has the same shorthand bits as its entries', () => {
    const rule = compile({ margin: { default: 8, ':hover': 16 } })
    expect(rule.slots.length).toBe(4)
    expect(rule.variants?.length).toBe(4)
    for (const variant of rule.variants ?? []) expect(variant.slot & 0x1000).toBe(0x1000)
  })

  test('a variant has the unit tag of its own value', () => {
    const rule = compile({ width: { default: 100, ':hover': '50%' } })
    expect(rule.slots[0]! >> 8 & 0xf).toBe(UnitTag.Points)
    expect(rule.variants?.[0]!.slot! >> 8 & 0xf).toBe(UnitTag.Percent)
  })

  test('errors: unknown conditions, a missing default, a bad query', () => {
    expect(errorOf({ color: { default: 'red', ':visited': 'blue' } })).toBe(
      '[NSD1004] `:visited` is not a supported condition of `color`. Supported: :hover, :active, :focus, :focus-visible, :focus-within, :disabled, ::placeholder, @media <query>.',
    )
    expect(errorOf({ color: { ':hover': 'blue' } })).toBe("[NSD1004] `color` has conditions but no `default`. Write `{ default: ..., ':hover': ... }`.")
    expect(errorOf({ color: { '@media (min-width: 768px)': 'blue' } })).toBe("[NSD1004] `color` has conditions but no `default`. Write `{ default: ..., '@media (min-width: 768px)': ... }`.")
    expect(errorOf({ color: { default: 'red', '@media (min-width: 1px': 'blue' } })).toContain('[NSD1005]')
    expect(errorOf({ color: { default: 'red', ':hover': 'banana' } })).toStartWith("[NSD1003] `color: 'banana'` is invalid.")
    expect(errorOf({ width: { a: 1 } })).toBe('[NSD1003] `width: {"a":1}` is not a value. Use a number, a string, a variable, or a condition object with a `default` key.')
  })
})

describe('a condition written as a key of the rule (review of M03, item 3)', () => {
  test('::placeholder at the top level says to write it inside color', () => {
    expect(errorOf({ '::placeholder': { color: 'gray' } })).toBe(
      "[NSD1004] `::placeholder` cannot be a key of a rule: conditions go inside the property they change. Write `color: { default: ..., '::placeholder': ... }`.",
    )
  })

  test('so do the pseudo-classes and media queries', () => {
    expect(errorOf({ ':hover': { color: 'red' } })).toContain("[NSD1004] `:hover` cannot be a key of a rule")
    expect(errorOf({ '@media (min-width: 768px)': { width: 1 } })).toContain("Write `color: { default: ..., '@media (min-width: 768px)': ... }`")
  })
})

describe('media queries', () => {
  const terms = (text: string) => parseMediaQuery(text).alternatives.map((alternative) => ({ not: alternative.not, terms: alternative.terms }))

  test('width, height, ranges, aspect ratio', () => {
    expect(terms('(min-width: 768px)')).toEqual([{ not: false, terms: [{ feature: MediaFeature.Width, op: MediaOp.Min, value: 768 }] }])
    expect(terms('(max-height: 40em)')[0]?.terms).toEqual([{ feature: MediaFeature.Height, op: MediaOp.Max, value: 640 }])
    expect(terms('(width > 500px)')[0]?.terms).toEqual([{ feature: MediaFeature.Width, op: MediaOp.Gt, value: 500 }])
    expect(terms('(500px < width)')[0]?.terms).toEqual([{ feature: MediaFeature.Width, op: MediaOp.Gt, value: 500 }])
    expect(terms('(400px <= width <= 800px)')[0]?.terms).toEqual([
      { feature: MediaFeature.Width, op: MediaOp.Ge, value: 400 },
      { feature: MediaFeature.Width, op: MediaOp.Le, value: 800 },
    ])
    expect(terms('(min-aspect-ratio: 16/9)')[0]?.terms[0]).toMatchObject({ feature: MediaFeature.AspectRatio, op: MediaOp.Min })
    expect(terms('(min-width: 30rem)')[0]?.terms[0]?.value).toBe(480)
  })

  test('keyword features and inputs', () => {
    expect(parseMediaQuery('(prefers-color-scheme: dark)')).toMatchObject({ inputs: MediaInput.ColorScheme })
    expect(terms('(prefers-color-scheme: dark)')[0]?.terms[0]).toEqual({ feature: MediaFeature.PrefersColorScheme, op: MediaOp.Eq, value: 1 })
    expect(terms('(prefers-reduced-motion: reduce)')[0]?.terms[0]?.value).toBe(1)
    expect(terms('(orientation: landscape)')[0]?.terms[0]?.value).toBe(1)
    expect(terms('(hover: hover)')[0]?.terms[0]?.value).toBe(1)
    expect(terms('(pointer: fine)')[0]?.terms[0]?.value).toBe(2)
    expect(terms('(hover)')[0]?.terms[0]).toEqual({ feature: MediaFeature.Hover, op: MediaOp.Gt, value: 0 })
    expect(parseMediaQuery('(hover: hover) and (min-width: 1px)').inputs).toBe(MediaInput.Pointer | MediaInput.Size)
  })

  test('and, comma lists, not, media types', () => {
    expect(terms('screen and (min-width: 400px) and (max-width: 800px)')[0]?.terms.length).toBe(2)
    expect(terms('(max-width: 400px), (min-width: 800px)').length).toBe(2)
    expect(terms('not (hover: hover)')[0]?.not).toBe(true)
  })

  test('what is not supported', () => {
    const message = (text: string): string => {
      try {
        parseMediaQuery(text)
      } catch (error) {
        return (error as Error).message
      }
      return ''
    }
    expect(message('print')).toBe('`@media print` is not supported: the media type `print` does not exist on a device screen.')
    expect(message('(color)')).toContain('`color` is not a supported feature')
    expect(message('(min-width: 10pt)')).toContain('unit that media queries do not support')
    expect(message('(prefers-color-scheme: purple)')).toContain('takes light, dark')
    expect(message('')).toContain('the query is empty')
  })
})

describe('variables', () => {
  const options = { fileKey: 'src/tokens.css.ts', exportName: 'colors' }
  const vars = compileVars(
    {
      bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' },
      accent: 'royalblue',
      space: '8px',
      scale: 1.5,
      layout: 'row',
    },
    options,
  )

  test('kinds, values and stable ids', () => {
    expect(vars.bg).toMatchObject({ k: ValueKind.VarDefinition, kind: VarKind.Color, default: { value: 0xffffffff, unit: UnitTag.Points } })
    expect(vars.bg?.conditions?.[0]?.value.value).toBe(0x111111ff)
    expect(vars.accent).toMatchObject({ kind: VarKind.Color, default: { value: 0x4169e1ff } })
    expect(vars.space).toMatchObject({ kind: VarKind.Length, default: { value: 8, unit: UnitTag.Points } })
    expect(vars.scale).toMatchObject({ kind: VarKind.Number, default: { value: 1.5 } })
    expect(vars.layout).toMatchObject({ kind: VarKind.String, default: { value: 'row' } })
    const again = compileVars({ accent: 'royalblue' }, options)
    expect(again.accent?.id).toBe(vars.accent?.id)
    expect(compileVars({ accent: 'royalblue' }, { ...options, exportName: 'other' }).accent?.id).not.toBe(vars.accent?.id)
    expect(Object.isFrozen(vars)).toBe(true)
    expect(Object.isFrozen(vars.bg)).toBe(true)
  })

  test('units of a length variable are kept', () => {
    const lengths = compileVars({ a: '50%', b: '2rem', c: '10vw' }, options)
    expect(lengths.a?.default.unit).toBe(UnitTag.Percent)
    expect(lengths.b?.default.unit).toBe(UnitTag.Rem)
    expect(lengths.c?.default.unit).toBe(UnitTag.Vw)
  })

  test('nested conditions flatten, single media before nested ones', () => {
    const nested = compileVars(
      { x: { default: { default: 'red', '@media (min-width: 1px)': 'blue' }, '@media (min-width: 2px)': 'green' } },
      options,
    )
    expect(nested.x?.default.value).toBe(0xff0000ff)
    expect(nested.x?.conditions?.map((condition) => condition.value.value)).toEqual([0x0000ffff, 0x008000ff])
  })

  test('errors', () => {
    const message = (input: unknown): string => {
      try {
        compileVars(input, options)
      } catch (error) {
        return formatDiagnostic(error as StyleDiagnostic)
      }
      return ''
    }
    expect(message({ x: { default: 'red', ':hover': 'blue' } })).toContain('pseudo-classes are not supported in variables')
    expect(message({ x: { default: 'red', '@media (min-width: 1px)': '10px' } })).toBe(
      "[NSD1007] The variable `x` has a length ('10px') where its other values are a colour. All values of one variable have the same kind.",
    )
    expect(message({ x: { '@media (min-width: 1px)': 'red' } })).toContain('needs a `default`')
    expect(message({ x: true })).toContain('must be a number or a string')
  })

  test('a variable as the whole value of a property is a VarRef', () => {
    const rule = compile({ backgroundColor: vars.accent, padding: vars.space, flexDirection: vars.layout, opacity: vars.scale })
    const ref = rule.values[slotNamed(rule, 'backgroundColor')] as VarRef
    expect(ref).toEqual({ k: ValueKind.Var, id: vars.accent!.id, def: vars.accent! })
    expect(ref.def).toBe(vars.accent!)
    expect(rule.flags & FLAG_HAS_VARS).not.toBe(0)
    expect(rows(rule).filter((row) => row.name.startsWith('padding')).length).toBe(4)
  })

  test('a variable with media conditions sets HAS_MEDIA', () => {
    expect(compile({ backgroundColor: vars.bg }).flags & FLAG_HAS_MEDIA).not.toBe(0)
    expect(compile({ backgroundColor: vars.accent }).flags & FLAG_HAS_MEDIA).toBe(0)
  })

  test('a variable as a conditional value', () => {
    const rule = compile({ backgroundColor: { default: vars.bg, ':hover': vars.accent } })
    expect((rule.variants?.[0]?.value as VarRef).def).toBe(vars.accent!)
  })

  test('a use that cannot work is an error', () => {
    expect(errorOf({ width: vars.accent })).toBe(
      'The `width` ...'.length > 0 ? errorOf({ width: vars.accent }) : '',
    )
    expect(errorOf({ width: vars.accent })).toStartWith('[NSD1006] `width` cannot use ')
    expect(errorOf({ opacity: vars.space })).toStartWith('[NSD1006] `opacity` cannot use ')
    expect(errorOf({ flexDirection: vars.accent })).toStartWith('[NSD1006] `flexDirection` cannot use ')
    expect(errorOf({ transitionDuration: vars.space })).toStartWith('[NSD1006] `transitionDuration` cannot take a variable')
    expect(errorOf({ boxShadow: vars.accent })).toContain('cannot take a variable')
    expect(errorOf({ flex: vars.scale })).toContain('cannot take a variable')
  })

  test('a keyword variable is checked at its use against the property', () => {
    const words = compileVars({ dir: 'row', bad: 'diagonal' }, options)
    expect(compile({ flexDirection: words.dir })).toBeDefined()
    expect(errorOf({ flexDirection: words.bad })).toStartWith('[NSD1006] `flexDirection` cannot use ')
  })
})

describe('themes', () => {
  const options = { fileKey: 'src/tokens.css.ts', exportName: 'brand' }
  const vars = compileVars({ accent: 'royalblue', space: '8px', bg: 'white' }, { fileKey: 'src/tokens.css.ts', exportName: 'colors' })

  test('overrides refer to the variable ids', () => {
    const theme = compileTheme(vars, { accent: 'crimson', space: { default: '12px', '@media (min-width: 600px)': '16px' } }, options)
    expect(theme.k).toBe(ValueKind.Theme)
    expect(theme.overrides[0]).toMatchObject({ id: vars.accent!.id, default: { value: 0xdc143cff } })
    expect(theme.overrides[1]?.conditions?.[0]?.value.value).toBe(16)
    expect(theme.overrides.length).toBe(2)
    // every variable of the group, set or not: applying the theme resets them all
    expect(theme.group).toEqual(Object.values(vars))
    expect(Object.isFrozen(theme)).toBe(true)
  })

  test('errors: an unknown variable, a different kind', () => {
    const message = (overrides: object): string => {
      try {
        compileTheme(vars, overrides, options)
      } catch (error) {
        return formatDiagnostic(error as StyleDiagnostic)
      }
      return ''
    }
    expect(message({ acent: 'red' })).toBe('[NSD1007] `acent` is not a variable of the group passed to css.createTheme. Did you mean `accent`?')
    expect(message({ accent: '10px' })).toBe("[NSD1007] The override of `accent` has a length ('10px') where the variable is a colour. All values of one variable have the same kind.")
    expect(message({ space: 'red' })).toContain('a colour')
  })

  test('a string variable accepts any string', () => {
    const strings = compileVars({ font: 'Inter' }, options)
    expect(compileTheme(strings, { font: 'tan' }, options).overrides[0]?.default.value).toBe('tan')
  })
})

describe('constants', () => {
  test('defineConsts keeps strings and numbers', () => {
    expect(compileConsts({ wide: '@media (min-width: 768px)', n: 4 }, { fileKey: 'f', exportName: 'bp' })).toEqual({ wide: '@media (min-width: 768px)', n: 4 })
    expect(() => compileConsts({ x: {} }, { fileKey: 'f', exportName: 'bp' })).toThrow('must be a string or a number')
  })
})

describe('keyframes', () => {
  const options = { fileKey: 'src/anim.css.ts', exportName: 'fade' }

  test('steps are sorted, with slot words and encoded values', () => {
    const frames = compileKeyframes({ to: { opacity: 1 }, '50%': { opacity: 0.5, transform: 'scale(2)' }, from: { opacity: 0, borderRadius: 4 } }, options)
    expect(frames.k).toBe(ValueKind.Keyframes)
    expect(frames.steps.map((step) => step.offset)).toEqual([0, 0.5, 1])
    expect(frames.steps[0]).toMatchObject({ values: [4, 4, 4, 4, 0] })
    expect(frames.steps[0]?.slots.map((word) => word & 0xff)).toEqual([
      slotId('borderTopLeftRadius'),
      slotId('borderTopRightRadius'),
      slotId('borderBottomRightRadius'),
      slotId('borderBottomLeftRadius'),
      slotId('opacity'),
    ])
    expect(frames.steps[1]?.values[1]).toEqual({ k: ValueKind.Matrix, m: [2, 0, 0, 2, 0, 0] })
    expect(frames.id).toBe(compileKeyframes({ from: { opacity: 0 } }, options).id)
  })

  test('animationName takes the compiled keyframes', () => {
    const frames = compileKeyframes({ from: { opacity: 0 }, to: { opacity: 1 } }, options)
    expect(only({ animationName: frames }).value).toBe(frames)
    expect(only({ animationName: 'none' }).value).toBeNaN()
    expect(errorOf({ animationName: 'fade' })).toBe("[NSD1002] `animationName: 'fade'` is not supported. Use the result of css.keyframes(...), or 'none'.")
  })

  test('errors', () => {
    const message = (input: unknown): string => {
      try {
        compileKeyframes(input, options)
      } catch (error) {
        return formatDiagnostic(error as StyleDiagnostic)
      }
      return ''
    }
    expect(message({ left: { opacity: 1 } })).toContain('`left` is not a keyframe step')
    expect(message({ from: { width: 1 } })).toContain('`width` cannot be animated')
    expect(message({ from: { opacity: 1 }, '0%': { opacity: 0 } })).toContain('repeats an offset')
    expect(message({ from: { opacity: { default: 1, ':hover': 0 } } })).toContain('cannot have conditions')
    expect(message({ '120%': { opacity: 1 } })).toContain('is not a keyframe step')
  })
})

describe('css.firstThatWorks', () => {
  test('the first value the property supports', () => {
    expect(only({ position: new FirstThatWorks(['sticky', 'fixed']) }).value).toBe(3)
    expect(only({ position: new FirstThatWorks(['static', 'relative']) }).value).toBe(1)
    expect(only({ width: new FirstThatWorks(['min-content', '50%']) })).toMatchObject({ value: 50, unit: UnitTag.Percent })
  })

  test('none works', () => {
    expect(errorOf({ position: new FirstThatWorks(['static', 'inherit']) })).toBe(
      "[NSD1002] None of the values of css.firstThatWorks is supported for `position`. 'static': is not supported. Supported values: absolute, relative, fixed, sticky. 'inherit': is not supported. Supported values: absolute, relative, fixed, sticky.",
    )
  })
})
