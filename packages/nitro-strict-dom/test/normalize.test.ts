/**
 * Acceptance 4 of spec 03: every row of the normalization table against expected compiled output.
 * The expected values are written by hand from format.ts, not produced by the code under test.
 */
import { describe, expect, test } from 'bun:test'
import {
  COLOR_CURRENT,
  Easing,
  TRANSITION_ALL,
  TransformOp,
  UnitTag,
  ValueKind,
  parseColor,
  slotId,
  type MatrixValue,
  type ShadowListValue,
  type TransformValue,
  type GradientValue,
} from '../src/shared'
import { compile, errorOf, only, rows } from './helpers'

describe('colours', () => {
  const cases: [string, number][] = [
    ['#f00', 0xff0000ff],
    ['#F00', 0xff0000ff],
    ['#f008', 0xff000088],
    ['#ff8800', 0xff8800ff],
    ['#ff880080', 0xff880080],
    ['rgb(255, 136, 0)', 0xff8800ff],
    ['rgb(255 136 0)', 0xff8800ff],
    ['rgba(255, 136, 0, 0.5)', 0xff880080],
    ['rgb(255 136 0 / 50%)', 0xff880080],
    ['rgb(100%, 0%, 0%)', 0xff0000ff],
    ['RGB(0,0,255)', 0x0000ffff],
    ['hsl(0, 100%, 50%)', 0xff0000ff],
    ['hsl(120deg 100% 25%)', 0x008000ff],
    ['hsla(240, 100%, 50%, 1)', 0x0000ffff],
    ['hsl(0.5turn 100% 50%)', 0x00ffffff],
    ['hsl(200 50% 50% / 0.25)', 0x4095bf40],
    ['white', 0xffffffff],
    ['rebeccapurple', 0x663399ff],
    ['RoyalBlue', 0x4169e1ff],
    ['transparent', 0x00000000],
  ]
  test.each(cases)('backgroundColor: %s', (text, expected) => {
    expect(only({ backgroundColor: text })).toMatchObject({ name: 'backgroundColor', value: expected })
  })

  test('currentcolor is the sentinel in any case', () => {
    expect(only({ color: 'currentcolor' }).value).toBe(COLOR_CURRENT)
    expect(only({ color: 'currentColor' }).value).toBe(COLOR_CURRENT)
  })

  test('every named colour agrees with Bun.color', () => {
    const names = ['aliceblue', 'darkslategray', 'lightgoldenrodyellow', 'mediumvioletred', 'yellowgreen', 'grey', 'tan', 'teal']
    for (const name of names) {
      const bun = Bun.color(name, '[rgba]') as [number, number, number, number]
      expect(parseColor(name)).toBe(((bun[0] << 24) | (bun[1] << 16) | (bun[2] << 8) | bun[3]) >>> 0)
    }
  })

  test.each(['#12', '#12345', 'rgb(1, 2)', 'rgb(1 2 3 4)', 'rgb(1, 2, 3 / 0.5)', 'rgb(banana)', 'hsl(0, 100, 50)', 'lab(50% 40 59)', 'notacolour', ''])('rejects %p', (text) => {
    expect(errorOf({ color: text })).toStartWith(`[NSD1003] \`color: '${text}'\` is invalid.`)
  })

  test('a colour is clamped and rounded', () => {
    expect(parseColor('rgb(300, -5, 127.5)')).toBe(0xff0080ff)
  })
})

describe('lengths and units', () => {
  test('numbers and px are the same value in points', () => {
    expect(only({ width: 12 })).toMatchObject({ name: 'width', value: 12, unit: UnitTag.Points })
    expect(only({ width: '12px' })).toMatchObject({ name: 'width', value: 12, unit: UnitTag.Points })
    expect(only({ width: '0' })).toMatchObject({ value: 0, unit: UnitTag.Points })
    expect(only({ width: '1.5px' })).toMatchObject({ value: 1.5 })
  })

  test.each([
    ['50%', UnitTag.Percent, 50],
    ['1.5rem', UnitTag.Rem, 1.5],
    ['2em', UnitTag.Em, 2],
    ['10vw', UnitTag.Vw, 10],
    ['10vh', UnitTag.Vh, 10],
    ['10vmin', UnitTag.Vmin, 10],
    ['10vmax', UnitTag.Vmax, 10],
  ] as const)('width: %s is a tagged unit', (text, unit, value) => {
    expect(only({ width: text })).toMatchObject({ name: 'width', value, unit })
  })

  test('keywords of a length', () => {
    expect(only({ width: 'auto' })).toMatchObject({ unit: UnitTag.Auto, value: 0 })
    expect(only({ width: 'max-content' })).toMatchObject({ unit: UnitTag.MaxContent })
    expect(only({ height: 'fit-content' })).toMatchObject({ unit: UnitTag.FitContent })
    expect(only({ marginLeft: 'auto' })).toMatchObject({ unit: UnitTag.Auto })
    expect(only({ maxWidth: 'none' }).value).toBeNaN()
    expect(only({ lineHeight: 'normal' })).toMatchObject({ unit: UnitTag.Normal })
  })

  test('lineHeight: a plain number is a multiplier, a length is a length', () => {
    expect(only({ lineHeight: 1.5 })).toMatchObject({ unit: UnitTag.Unitless, value: 1.5 })
    expect(only({ lineHeight: '24px' })).toMatchObject({ unit: UnitTag.Points, value: 24 })
    expect(only({ lineHeight: '1.2em' })).toMatchObject({ unit: UnitTag.Em, value: 1.2 })
  })

  test('calc(percent +- length)', () => {
    const calc = only({ width: 'calc(100% - 16px)' })
    expect(calc.unit).toBe(UnitTag.Points)
    expect(calc.value).toEqual({ k: ValueKind.Calc, percent: 100, points: -16 })
    expect(only({ width: 'calc(20px + 50%)' }).value).toEqual({ k: ValueKind.Calc, percent: 50, points: 20 })
    expect(only({ width: 'calc(50% + 0px)' })).toMatchObject({ unit: UnitTag.Percent, value: 50 })
    expect(only({ width: 'calc(10px + 6px)' })).toMatchObject({ unit: UnitTag.Points, value: 16 })
  })

  test('negative values are for margins and insets', () => {
    expect(only({ marginTop: -4 })).toMatchObject({ value: -4 })
    expect(only({ top: '-10%' })).toMatchObject({ value: -10, unit: UnitTag.Percent })
    expect(errorOf({ width: -4 })).toBe('[NSD1003] `width: -4` is invalid. It cannot be negative.')
    expect(errorOf({ paddingTop: '-2px' })).toBe("[NSD1003] `paddingTop: '-2px'` is invalid. It cannot be negative.")
  })

  test('the unit must be one the property supports', () => {
    expect(errorOf({ width: '10pt' })).toBe("[NSD1002] `width: '10pt'` is not supported. Supported units: px, %, rem, em, vw, vh, vmin, vmax. Supported keywords: auto, max-content, fit-content.")
    expect(errorOf({ fontSize: '120%' })).toBe("[NSD1002] `fontSize: '120%'` is not supported. Supported units: px, rem, em, vw, vh, vmin, vmax.")
    expect(errorOf({ borderTopWidth: '50%' })).toStartWith("[NSD1002] `borderTopWidth: '50%'` is not supported.")
    expect(errorOf({ width: 'min-content' })).toStartWith("[NSD1002] `width: 'min-content'` is not supported.")
    expect(errorOf({ width: 'calc(100% * 2)' })).toBe("[NSD1002] `width: 'calc(100% * 2)'` is not supported. calc() supports a sum of percentages and px lengths, such as `calc(100% - 16px)`.")
    expect(errorOf({ fontSize: 'calc(1px + 2px)' })).toStartWith('[NSD1002] `fontSize: \'calc(1px + 2px)\'` is not supported. calc() is not supported for fontSize.')
  })
})

describe('numbers and keywords', () => {
  test('numbers keep their value and are range checked', () => {
    expect(only({ opacity: 0.5 })).toMatchObject({ name: 'opacity', value: 0.5 })
    expect(only({ flexGrow: 2 }).value).toBe(2)
    expect(only({ order: -1 }).value).toBe(-1)
    expect(only({ lineClamp: 3 }).value).toBe(3)
    expect(errorOf({ opacity: 2 })).toBe('[NSD1003] `opacity: 2` is invalid. It must be between 0 and 1.')
    expect(errorOf({ flexGrow: -1 })).toBe('[NSD1003] `flexGrow: -1` is invalid. It must be at least 0.')
    expect(errorOf({ order: 1.5 })).toBe('[NSD1003] `order: 1.5` is invalid. It must be an integer.')
    expect(errorOf({ opacity: '0.5' })).toBe("[NSD1003] `opacity: '0.5'` is invalid. It must be a number.")
  })

  test('zIndex, fontWeight, aspectRatio, iteration count', () => {
    expect(only({ zIndex: 5 }).value).toBe(5)
    expect(only({ zIndex: 'auto' }).value).toBeNaN()
    expect(errorOf({ zIndex: 1.5 })).toStartWith('[NSD1003] `zIndex: 1.5`')
    expect(only({ fontWeight: 'bold' }).value).toBe(700)
    expect(only({ fontWeight: 'normal' }).value).toBe(400)
    expect(only({ fontWeight: 600 }).value).toBe(600)
    expect(only({ fontWeight: '300' }).value).toBe(300)
    expect(errorOf({ fontWeight: 'bolder' })).toBe("[NSD1002] `fontWeight: 'bolder'` is not supported. Supported values: normal, bold, or a number from 1 to 1000.")
    expect(only({ aspectRatio: 1.5 }).value).toBe(1.5)
    expect(only({ aspectRatio: '16 / 9' }).value).toBeCloseTo(16 / 9, 12)
    expect(only({ aspectRatio: '4/3' }).value).toBeCloseTo(4 / 3, 12)
    expect(only({ aspectRatio: '2' }).value).toBe(2)
    expect(only({ animationIterationCount: 'infinite' }).value).toBe(Infinity)
    expect(only({ animationIterationCount: 2 }).value).toBe(2)
  })

  test('keywords are the index in the slot list', () => {
    expect(only({ flexDirection: 'column' }).value).toBe(0)
    expect(only({ flexDirection: 'row' }).value).toBe(1)
    expect(only({ flexDirection: 'row-reverse' }).value).toBe(2)
    expect(only({ flexWrap: 'wrap' }).value).toBe(1)
    expect(only({ justifyContent: 'center' }).value).toBe(1)
    expect(only({ justifyContent: 'space-evenly' }).value).toBe(5)
    expect(only({ alignItems: 'center' }).value).toBe(4)
    expect(only({ alignItems: 'start' }).value).toBe(2)
    expect(only({ alignSelf: 'auto' }).value).toBe(0)
    expect(only({ position: 'absolute' }).value).toBe(0)
    expect(only({ position: 'fixed' }).value).toBe(2)
    expect(only({ display: 'none' }).value).toBe(1)
    expect(only({ overflowX: 'hidden' }).value).toBe(1)
    expect(only({ textAlign: 'center' }).value).toBe(4)
    expect(only({ fontStyle: 'italic' }).value).toBe(1)
    expect(only({ pointerEvents: 'none' }).value).toBe(1)
  })

  test('textDecorationLine is a bit set', () => {
    expect(only({ textDecorationLine: 'none' }).value).toBe(0)
    expect(only({ textDecorationLine: 'underline' }).value).toBe(1)
    expect(only({ textDecorationLine: 'line-through' }).value).toBe(2)
    expect(only({ textDecorationLine: 'line-through underline' }).value).toBe(3)
  })

  test('fontFamily is the authored string', () => {
    expect(only({ fontFamily: 'Inter, sans-serif' }).value).toBe('Inter, sans-serif')
    expect(errorOf({ fontFamily: '' })).toStartWith('[NSD1003]')
  })

  test('an unsupported keyword lists the supported ones and suggests a fix', () => {
    expect(errorOf({ display: 'grid' })).toBe("[NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.")
    expect(errorOf({ flexDirection: 'rows' })).toBe("[NSD1002] `flexDirection: 'rows'` is not supported. Supported values: column, row, row-reverse, column-reverse. Did you mean 'row'?")
    expect(errorOf({ alignItems: 'auto' })).toStartWith("[NSD1002] `alignItems: 'auto'` is not supported. Supported values: stretch, flex-start, flex-end, center, baseline, start, end.")
    expect(errorOf({ position: 'static' })).toBe("[NSD1002] `position: 'static'` is not supported. Supported values: absolute, relative, fixed, sticky.")
  })
})

describe('shorthands', () => {
  test('margin: 1 to 4 values', () => {
    expect(rows(compile({ margin: 8 })).map((row) => [row.name, row.value, row.shorthand])).toEqual([
      ['marginTop', 8, 0],
      ['marginRight', 8, 0],
      ['marginBottom', 8, 0],
      ['marginLeft', 8, 0],
    ])
    expect(rows(compile({ margin: '1px 2px' })).map((row) => row.value)).toEqual([1, 2, 1, 2])
    expect(rows(compile({ margin: '1px 2px 3px' })).map((row) => row.value)).toEqual([1, 2, 3, 2])
    expect(rows(compile({ margin: '1px 2px 3px 4px' })).map((row) => row.value)).toEqual([1, 2, 3, 4])
    expect(rows(compile({ margin: '1px 2% auto 4rem' })).map((row) => [row.value, row.unit])).toEqual([
      [1, UnitTag.Points],
      [2, UnitTag.Percent],
      [0, UnitTag.Auto],
      [4, UnitTag.Rem],
    ])
    expect(errorOf({ margin: '1px 2px 3px 4px 5px' })).toBe("[NSD1003] `margin: '1px 2px 3px 4px 5px'` is invalid. margin takes 1 to 4 values.")
  })

  test('padding and inset are class 0, the same class as margin', () => {
    expect(rows(compile({ padding: '4px 8px' })).map((row) => [row.name, row.value, row.shorthand])).toEqual([
      ['paddingTop', 4, 0],
      ['paddingRight', 8, 0],
      ['paddingBottom', 4, 0],
      ['paddingLeft', 8, 0],
    ])
    expect(rows(compile({ inset: 0 })).map((row) => [row.name, row.shorthand])).toEqual([['top', 0], ['right', 0], ['bottom', 0], ['left', 0]])
  })

  test('gap and placeContent are pairs, overflow too', () => {
    expect(rows(compile({ gap: 8 })).map((row) => [row.name, row.value, row.shorthand])).toEqual([['rowGap', 8, 1], ['columnGap', 8, 1]])
    expect(rows(compile({ gap: '4px 12px' })).map((row) => [row.name, row.value])).toEqual([['rowGap', 4], ['columnGap', 12]])
    // placeContent is `align-content justify-content`
    expect(rows(compile({ placeContent: 'center space-between' })).map((row) => [row.name, row.value])).toEqual([['alignContent', 2], ['justifyContent', 3]])
    expect(rows(compile({ placeContent: 'center' })).map((row) => [row.name, row.value])).toEqual([['alignContent', 2], ['justifyContent', 1]])
    expect(rows(compile({ overflow: 'hidden scroll' })).map((row) => [row.name, row.value])).toEqual([['overflowX', 1], ['overflowY', 2]])
  })

  test('borderRadius goes clockwise from the top left', () => {
    expect(rows(compile({ borderRadius: '1px 2px 3px 4px' })).map((row) => [row.name, row.value, row.shorthand])).toEqual([
      ['borderTopLeftRadius', 1, 1],
      ['borderTopRightRadius', 2, 1],
      ['borderBottomRightRadius', 3, 1],
      ['borderBottomLeftRadius', 4, 1],
    ])
    expect(rows(compile({ borderRadius: '50%' })).map((row) => [row.unit])).toEqual([[UnitTag.Percent], [UnitTag.Percent], [UnitTag.Percent], [UnitTag.Percent]])
  })

  test('border width, colour and style shorthands', () => {
    expect(rows(compile({ borderWidth: '1px 2px' })).map((row) => [row.name, row.value])).toEqual([
      ['borderTopWidth', 1],
      ['borderRightWidth', 2],
      ['borderBottomWidth', 1],
      ['borderLeftWidth', 2],
    ])
    expect(rows(compile({ borderColor: 'red rgb(0, 0, 255)' })).map((row) => [row.name, row.value])).toEqual([
      ['borderTopColor', 0xff0000ff],
      ['borderRightColor', 0x0000ffff],
      ['borderBottomColor', 0xff0000ff],
      ['borderLeftColor', 0x0000ffff],
    ])
    expect(rows(compile({ borderStyle: 'solid' })).map((row) => row.value)).toEqual([1, 1, 1, 1])
  })

  test('block-axis shorthands are class 2 for border, class 1 otherwise', () => {
    expect(rows(compile({ borderBlockWidth: 2 })).map((row) => [row.name, row.shorthand])).toEqual([['borderTopWidth', 2], ['borderBottomWidth', 2]])
    expect(rows(compile({ marginBlock: 2 })).map((row) => [row.name, row.shorthand])).toEqual([['marginTop', 1], ['marginBottom', 1]])
  })

  test('flex', () => {
    const flex = (value: unknown) => rows(compile({ flex: value })).map((row) => [row.name, row.value, row.unit])
    expect(flex(1)).toEqual([['flexGrow', 1, 0], ['flexShrink', 1, 0], ['flexBasis', 0, UnitTag.Percent]])
    expect(flex('1')).toEqual(flex(1))
    expect(flex('auto')).toEqual([['flexGrow', 1, 0], ['flexShrink', 1, 0], ['flexBasis', 0, UnitTag.Auto]])
    expect(flex('none')).toEqual([['flexGrow', 0, 0], ['flexShrink', 0, 0], ['flexBasis', 0, UnitTag.Auto]])
    expect(flex('initial')).toEqual([['flexGrow', 0, 0], ['flexShrink', 1, 0], ['flexBasis', 0, UnitTag.Auto]])
    expect(flex('2 3')).toEqual([['flexGrow', 2, 0], ['flexShrink', 3, 0], ['flexBasis', 0, UnitTag.Percent]])
    expect(flex('2 3 10px')).toEqual([['flexGrow', 2, 0], ['flexShrink', 3, 0], ['flexBasis', 10, 0]])
    expect(flex('2 30%')).toEqual([['flexGrow', 2, 0], ['flexShrink', 1, 0], ['flexBasis', 30, UnitTag.Percent]])
    expect(flex('10px')).toEqual([['flexGrow', 1, 0], ['flexShrink', 1, 0], ['flexBasis', 10, 0]])
    expect(rows(compile({ flex: 1 })).every((row) => row.shorthand === 1)).toBe(true)
  })

  test('an alias is the physical slot, not a shorthand', () => {
    expect(only({ marginBlockStart: 4 })).toMatchObject({ name: 'marginTop', shorthand: undefined })
    expect(only({ inlineSize: '50%' })).toMatchObject({ name: 'width', unit: UnitTag.Percent })
    expect(only({ insetBlockEnd: 3 })).toMatchObject({ name: 'bottom' })
  })

  test('logical properties stay logical', () => {
    expect(rows(compile({ marginInline: 4 })).map((row) => [row.name, row.shorthand])).toEqual([['marginInlineStart', 1], ['marginInlineEnd', 1]])
    expect(only({ paddingInlineStart: 4 })).toMatchObject({ name: 'paddingInlineStart', shorthand: undefined })
    expect(only({ insetInlineEnd: 4 })).toMatchObject({ name: 'insetInlineEnd' })
    expect(only({ borderInlineStartWidth: 1 })).toMatchObject({ name: 'borderInlineStartWidth' })
    expect(only({ borderStartEndRadius: 4 })).toMatchObject({ name: 'borderStartEndRadius' })
  })

  test('an invalid term names the shorthand and the term', () => {
    expect(errorOf({ margin: '1px 2pt' })).toBe("[NSD1002] `margin: '2pt'` is not supported. Supported units: px, %, rem, em, vw, vh, vmin, vmax. Supported keywords: auto.")
  })
})

describe('transform', () => {
  const matrix = (text: string): readonly number[] => (only({ transform: text }).value as MatrixValue).m
  const ops = (text: string): TransformValue['ops'] => (only({ transform: text }).value as TransformValue).ops

  test('a constant list is multiplied out into one matrix', () => {
    const result = only({ transform: 'rotate(45deg) scale(1.2)' }).value as MatrixValue
    expect(result.k).toBe(ValueKind.Matrix)
    const c = Math.cos(Math.PI / 4) * 1.2
    expect(result.m[0]).toBeCloseTo(c, 8)
    expect(result.m[1]).toBeCloseTo(c, 8)
    expect(result.m[2]).toBeCloseTo(-c, 8)
    expect(result.m[3]).toBeCloseTo(c, 8)
    expect(result.m.slice(4)).toEqual([0, 0])
  })

  test('translate, scale and the order of multiplication', () => {
    expect(matrix('translate(10px, 20px)')).toEqual([1, 0, 0, 1, 10, 20])
    expect(matrix('translateX(5px) translateY(7px)')).toEqual([1, 0, 0, 1, 5, 7])
    expect(matrix('scale(2)')).toEqual([2, 0, 0, 2, 0, 0])
    expect(matrix('scaleX(2) scaleY(3)')).toEqual([2, 0, 0, 3, 0, 0])
    // translate then scale: the translation is scaled, `scale(2) translate(10px, 0)` moves 20
    expect(matrix('scale(2) translate(10px, 0)')).toEqual([2, 0, 0, 2, 20, 0])
    expect(matrix('translate(10px, 0) scale(2)')).toEqual([2, 0, 0, 2, 10, 0])
    expect(matrix('rotate(90deg)')).toEqual([0, 1, -1, 0, 0, 0])
    expect(matrix('rotate(0.25turn)')).toEqual([0, 1, -1, 0, 0, 0])
    expect(matrix('rotate(100grad)')).toEqual([0, 1, -1, 0, 0, 0])
    expect(matrix('skewX(45deg)')[2]).toBeCloseTo(1, 9)
    expect(matrix('skewY(45deg)')[1]).toBeCloseTo(1, 9)
    expect(matrix('matrix(1, 0, 0, 1, 5, 6)')).toEqual([1, 0, 0, 1, 5, 6])
    expect(matrix('rotate(180deg)')[0]).toBe(-1)
  })

  test('percent, rem and em translations stay operations for the runtime', () => {
    expect(ops('translate(50%, 10px)')).toEqual([{ op: TransformOp.Translate, x: 50, y: 10, xUnit: UnitTag.Percent, yUnit: UnitTag.Points }])
    expect(ops('translateX(-100%) rotate(10deg)')).toEqual([
      { op: TransformOp.Translate, x: -100, y: 0, xUnit: UnitTag.Percent, yUnit: UnitTag.Points },
      { op: TransformOp.Rotate, x: 10, y: 0, xUnit: UnitTag.Points, yUnit: UnitTag.Points },
    ])
    expect(ops('translateY(2rem)')[0]).toMatchObject({ y: 2, yUnit: UnitTag.Rem })
  })

  test('none, and what is not supported', () => {
    expect(only({ transform: 'none' }).value).toBeNaN()
    expect(errorOf({ transform: 'translate3d(0, 0, 0)' })).toStartWith("[NSD1002] `transform: 'translate3d(0, 0, 0)'` is not supported. translate3d() is not supported.")
    expect(errorOf({ transform: 'rotate(45)' })).toBe("[NSD1002] `transform: 'rotate(45)'` is not supported. Angles are numbers with a unit: deg, rad, grad or turn.")
    expect(errorOf({ transform: 'rotate(45deg' })).toStartWith("[NSD1002] `transform: 'rotate(45deg'`")
  })

  test('transformOrigin', () => {
    expect(only({ transformOrigin: 'center' }).value).toEqual({ k: ValueKind.TransformOrigin, x: 50, xUnit: UnitTag.Percent, y: 50, yUnit: UnitTag.Percent })
    expect(only({ transformOrigin: 'left top' }).value).toEqual({ k: ValueKind.TransformOrigin, x: 0, xUnit: UnitTag.Percent, y: 0, yUnit: UnitTag.Percent })
    expect(only({ transformOrigin: 'top left' }).value).toEqual({ k: ValueKind.TransformOrigin, x: 0, xUnit: UnitTag.Percent, y: 0, yUnit: UnitTag.Percent })
    expect(only({ transformOrigin: 'bottom' }).value).toEqual({ k: ValueKind.TransformOrigin, x: 50, xUnit: UnitTag.Percent, y: 100, yUnit: UnitTag.Percent })
    expect(only({ transformOrigin: '10px 25%' }).value).toEqual({ k: ValueKind.TransformOrigin, x: 10, xUnit: UnitTag.Points, y: 25, yUnit: UnitTag.Percent })
    expect(errorOf({ transformOrigin: '1px 2px 3px' })).toStartWith("[NSD1002] `transformOrigin: '1px 2px 3px'` is not supported.")
  })
})

describe('shadows and gradients', () => {
  test('boxShadow: lengths, colour, inset, lists', () => {
    const shadow = only({ boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2)' }).value as ShadowListValue
    expect(shadow.k).toBe(ValueKind.ShadowList)
    expect(shadow.shadows).toEqual([{ x: 0, y: 2, blur: 4, spread: 0, color: 0x00000033, inset: false }])
    const list = only({ boxShadow: 'inset 1px 2px 3px 4px #fff, #000 5px 6px' }).value as ShadowListValue
    expect(list.shadows).toEqual([
      { x: 1, y: 2, blur: 3, spread: 4, color: 0xffffffff, inset: true },
      { x: 5, y: 6, blur: 0, spread: 0, color: 0x000000ff, inset: false },
    ])
    expect((only({ boxShadow: '1px 1px' }).value as ShadowListValue).shadows[0]?.color).toBe(COLOR_CURRENT)
    expect(only({ boxShadow: 'none' }).value).toBeNaN()
    expect(errorOf({ boxShadow: '1px' })).toStartWith("[NSD1002] `boxShadow: '1px'` is not supported. A shadow takes 2 to 4 lengths")
    expect(errorOf({ boxShadow: '1rem 1px red' })).toContain('is not a px length or a colour')
    expect(errorOf({ boxShadow: '1px 1px -2px red' })).toStartWith("[NSD1003] `boxShadow: '1px 1px -2px red'` is invalid. The blur radius cannot be negative.")
  })

  test('textShadow: one shadow, no spread, no inset', () => {
    const shadow = only({ textShadow: '1px 2px 3px rgb(255 0 0)' }).value as ShadowListValue
    expect(shadow.shadows).toEqual([{ x: 1, y: 2, blur: 3, spread: 0, color: 0xff0000ff, inset: false }])
    expect(errorOf({ textShadow: '1px 2px 3px 4px red' })).toContain('2 or 3 lengths')
    expect(errorOf({ textShadow: 'inset 1px 2px red' })).toContain('`inset` is for boxShadow only')
    expect(errorOf({ textShadow: '1px 1px red, 2px 2px blue' })).toContain('one shadow')
  })

  test('a linear gradient', () => {
    const gradient = only({ backgroundImage: 'linear-gradient(to bottom, red, blue 50%)' }).value as GradientValue
    expect(gradient.k).toBe(ValueKind.Gradient)
    expect(gradient.angle).toBe(180)
    expect(gradient.stops[0]).toEqual({ color: 0xff0000ff, position: Number.NaN })
    expect(gradient.stops[1]).toEqual({ color: 0x0000ffff, position: 0.5 })
    expect((only({ backgroundImage: 'linear-gradient(90deg, #000 0%, #fff 100%)' }).value as GradientValue).angle).toBe(90)
    expect((only({ backgroundImage: 'linear-gradient(red, blue)' }).value as GradientValue).angle).toBe(180)
    expect((only({ backgroundImage: 'linear-gradient(to right, red, blue)' }).value as GradientValue).angle).toBe(90)
    expect((only({ backgroundImage: 'linear-gradient(0.25turn, red, blue)' }).value as GradientValue).angle).toBe(90)
    expect(only({ backgroundImage: 'none' }).value).toBeNaN()
    expect(errorOf({ backgroundImage: 'radial-gradient(red, blue)' })).toStartWith("[NSD1002] `backgroundImage: 'radial-gradient(red, blue)'` is not supported. Only `linear-gradient(...)`")
    expect(errorOf({ backgroundImage: 'linear-gradient(to top right, red, blue)' })).toContain('Corner directions')
    expect(errorOf({ backgroundImage: 'linear-gradient(red)' })).toContain('at least two colour stops')
    expect(errorOf({ backgroundImage: 'linear-gradient(red, blue 10px)' })).toContain('must be a percentage')
    expect(errorOf({ backgroundImage: 'linear-gradient(45, red, blue)' })).toContain('needs a unit')
  })

  test('filter is not in the property table', () => {
    expect(errorOf({ filter: 'blur(2px)' })).toStartWith('[NSD1001] `filter` is not a supported style property.')
  })
})

describe('time, easing and transitions', () => {
  test('times are milliseconds', () => {
    expect(only({ transitionDuration: '150ms' }).value).toEqual([150])
    expect(only({ transitionDuration: '0.2s' }).value).toEqual([200])
    expect(only({ transitionDuration: '1s, 250ms' }).value).toEqual([1000, 250])
    expect(only({ transitionDelay: '-100ms' }).value).toEqual([-100])
    expect(only({ animationDuration: '2s' }).value).toBe(2000)
    expect(only({ animationDelay: '50ms' }).value).toBe(50)
    expect(errorOf({ transitionDuration: '-1s' })).toBe("[NSD1003] `transitionDuration: '-1s'` is invalid. It cannot be negative.")
    expect(errorOf({ transitionDuration: 150 })).toBe("[NSD1003] `transitionDuration: 150` is invalid. It must be a time string such as '200ms' or '0.2s'.")
    expect(errorOf({ transitionDuration: '150' })).toContain('is not a time')
    expect(errorOf({ animationDuration: '1s, 2s' })).toBe("[NSD1002] `animationDuration: '1s, 2s'` is not supported. animationDuration takes one time.")
  })

  test('easings are indices or four numbers', () => {
    expect(only({ transitionTimingFunction: 'ease-in-out' }).value).toEqual([Easing.EaseInOut])
    expect(only({ transitionTimingFunction: 'linear, ease' }).value).toEqual([Easing.Linear, Easing.Ease])
    expect(only({ transitionTimingFunction: 'cubic-bezier(0.1, 0.7, 1, 0.1)' }).value).toEqual([[0.1, 0.7, 1, 0.1]])
    expect(only({ animationTimingFunction: 'ease-out' }).value).toBe(Easing.EaseOut)
    expect(errorOf({ transitionTimingFunction: 'steps(4)' })).toContain('Step easings are later work')
    expect(errorOf({ transitionTimingFunction: 'cubic-bezier(2, 0, 1, 1)' })).toContain('x value outside 0 to 1')
    expect(errorOf({ transitionTimingFunction: 'bounce' })).toContain('is not an easing')
  })

  test('transitionProperty is slot ids', () => {
    expect(only({ transitionProperty: 'all' }).value).toEqual([TRANSITION_ALL])
    expect(only({ transitionProperty: 'none' }).value).toEqual([])
    expect(only({ transitionProperty: 'background-color' }).value).toEqual([slotId('backgroundColor')])
    expect(only({ transitionProperty: 'opacity, transform' }).value).toEqual([slotId('opacity'), slotId('transform')])
    expect(only({ transitionProperty: 'borderRadius' }).value).toEqual([slotId('borderTopLeftRadius'), slotId('borderTopRightRadius'), slotId('borderBottomRightRadius'), slotId('borderBottomLeftRadius')])
    expect(errorOf({ transitionProperty: 'colour' })).toContain('Did you mean `color`?')
    expect(errorOf({ transitionProperty: 'all, opacity' })).toContain('cannot be in a list')
  })

  test('the transition and animation shorthands are not supported', () => {
    expect(errorOf({ transition: 'opacity 1s' })).toBe('[NSD1001] `transition` is not a supported style property. The `transition` shorthand is not supported; write the longhand properties.')
    expect(errorOf({ animation: 'x 1s' })).toContain('The `animation` shorthand is not supported')
  })
})

describe('unknown properties and values', () => {
  test('a typo gets a suggestion', () => {
    expect(errorOf({ backgroundColour: 'red' })).toBe('[NSD1001] `backgroundColour` is not a supported style property. Did you mean `backgroundColor`?')
    expect(errorOf({ zzzz: 1 })).toBe('[NSD1001] `zzzz` is not a supported style property.')
  })

  test('undefined is skipped and null removes', () => {
    expect(rows(compile({ width: undefined }))).toEqual([])
    const removed = only({ width: null })
    expect(removed.value).toBeNaN()
    expect(rows(compile({ margin: null })).map((row) => row.value).every(Number.isNaN)).toBe(true)
  })
})

describe('elliptical radii (review of M03, item 6)', () => {
  const MESSAGE = (property: string, value: string) =>
    `[NSD1002] \`${property}: '${value}'\` is not supported. Elliptical radii (a horizontal and a vertical radius per corner) are not supported; give each corner one radius, as in \`'10px'\`.`

  test("borderRadius: '10px / 20px' says elliptical radii are not supported", () => {
    expect(errorOf({ borderRadius: '10px / 20px' })).toBe(MESSAGE('borderRadius', '10px / 20px'))
    expect(errorOf({ borderRadius: '10px/20px' })).toBe(MESSAGE('borderRadius', '10px/20px'))
    expect(errorOf({ borderRadius: '1px 2px 3px 4px / 5px 6px 7px 8px' })).toBe(MESSAGE('borderRadius', '1px 2px 3px 4px / 5px 6px 7px 8px'))
  })

  test('a longhand with two radii says the same', () => {
    expect(errorOf({ borderTopLeftRadius: '10px 20px' })).toBe(MESSAGE('borderTopLeftRadius', '10px 20px'))
    expect(errorOf({ borderStartEndRadius: '10px / 20px' })).toBe(MESSAGE('borderStartEndRadius', '10px / 20px'))
  })

  test('one radius per corner still works', () => {
    expect(rows(compile({ borderRadius: '10px 20px' })).map((row) => row.value)).toEqual([10, 20, 10, 20])
    expect(only({ borderTopLeftRadius: '10px' }).value).toBe(10)
  })
})
