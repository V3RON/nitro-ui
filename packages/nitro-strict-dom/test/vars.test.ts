/**
 * Variables and themes: the compiled form (format.ts, "Variables and themes") and the reference
 * encoding and resolution that the compiler and the runtime share.
 */
import { describe, expect, test } from 'bun:test'
import {
  MediaFeature,
  MediaInput,
  MediaOp,
  SLOT_TABLE,
  UnitTag,
  VARIABLE_ENCODINGS,
  ValueKind,
  VarKind,
  createRule,
  encodeKeyword,
  encodeVarValue,
  isTheme,
  resolveVariable,
  slotId,
  themeScope,
  type CompiledTheme,
  type MediaQuery,
  type VarDefinition,
  type VarRef,
} from '../src/shared'

const dark: MediaQuery = { id: 1, inputs: MediaInput.ColorScheme, alternatives: [{ not: false, terms: [{ feature: MediaFeature.PrefersColorScheme, op: MediaOp.Eq, value: 1 }] }] }
const isDark = (query: MediaQuery): boolean => query === dark
const never = (): boolean => false

/** `css.defineVars({ bg: { default: 'white', '@media (prefers-color-scheme: dark)': '#111' }, accent: 'royalblue' })`, compiled. */
const bg: VarDefinition = {
  k: ValueKind.VarDefinition,
  id: 100,
  kind: VarKind.Color,
  default: { value: 0xffffffff, unit: UnitTag.Points },
  conditions: [{ media: dark, value: { value: 0x111111ff, unit: UnitTag.Points } }],
}
const accent: VarDefinition = { k: ValueKind.VarDefinition, id: 101, kind: VarKind.Color, default: { value: 0x4169e1ff, unit: UnitTag.Points } }
const refOf = (def: VarDefinition): VarRef => ({ k: ValueKind.Var, id: def.id, def: def })

/** `css.createTheme(colors, { accent: 'crimson', bg: { default: '#fff7ed', '@media dark': '#222' } })`, compiled. */
const brand: CompiledTheme = {
  k: ValueKind.Theme,
  id: 200,
  group: [bg, accent],
  overrides: [
    { id: 101, default: { value: 0xdc143cff, unit: UnitTag.Points } },
    { id: 100, default: { value: 0xfff7edff, unit: UnitTag.Points }, conditions: [{ media: dark, value: { value: 0x222222ff, unit: UnitTag.Points } }] },
  ],
}

describe('keywords are stored as strings and encoded per property', () => {
  test('the same keyword is a different index in different properties', () => {
    const justify = encodeKeyword(slotId('justifyContent'), 'center')
    const align = encodeKeyword(slotId('alignItems'), 'center')
    expect(justify?.value).toBe(1)
    expect(align?.value).toBe(4)
    expect(justify?.value).not.toBe(align?.value)
  })

  test('aliases and reserved values', () => {
    expect(encodeKeyword(slotId('justifyContent'), 'start')?.value).toBe(0)
    expect(encodeKeyword(slotId('alignItems'), 'auto')).toBeUndefined()
    expect(encodeKeyword(slotId('alignSelf'), 'auto')?.value).toBe(0)
    expect(encodeKeyword(slotId('flexDirection'), 'row')?.value).toBe(1)
    expect(encodeKeyword(slotId('flexDirection'), 'diagonal')).toBeUndefined()
  })

  test('the keyword `auto` is a unit tag, an index or no value, by property', () => {
    expect(encodeKeyword(slotId('width'), 'auto')).toEqual({ value: 0, unit: UnitTag.Auto })
    expect(encodeKeyword(slotId('width'), 'max-content')).toEqual({ value: 0, unit: UnitTag.MaxContent })
    expect(Number.isNaN(encodeKeyword(slotId('zIndex'), 'auto')?.value)).toBe(true)
    expect(Number.isNaN(encodeKeyword(slotId('maxWidth'), 'none')?.value)).toBe(true)
    expect(encodeKeyword(slotId('lineHeight'), 'normal')).toEqual({ value: 0, unit: UnitTag.Normal })
    expect(encodeKeyword(slotId('minWidth'), 'auto')).toBeUndefined()
  })

  test('font weight and decoration keywords, font families', () => {
    expect(encodeKeyword(slotId('fontWeight'), 'bold')?.value).toBe(700)
    expect(encodeKeyword(slotId('textDecorationLine'), 'underline line-through')?.value).toBe(3)
    expect(encodeKeyword(slotId('textDecorationLine'), 'none')?.value).toBe(0)
    expect(encodeKeyword(slotId('fontFamily'), 'Inter, sans-serif')?.value).toBe('Inter, sans-serif')
  })

  test('encodings that cannot take a variable do not take a keyword either', () => {
    expect(encodeKeyword(slotId('backgroundColor'), 'red')).toBeUndefined()
    expect(encodeKeyword(slotId('transitionDuration'), '200ms')).toBeUndefined()
    expect(encodeKeyword(slotId('transform'), 'none')).toBeUndefined()
  })
})

describe('a variable value is encoded for the property it is used in', () => {
  test('Number: the plain-number unit of the property', () => {
    expect(encodeVarValue(slotId('width'), VarKind.Number, { value: 16, unit: UnitTag.Points })).toEqual({ value: 16, unit: UnitTag.Points })
    expect(encodeVarValue(slotId('lineHeight'), VarKind.Number, { value: 1.5, unit: UnitTag.Points })).toEqual({ value: 1.5, unit: UnitTag.Unitless })
    expect(encodeVarValue(slotId('opacity'), VarKind.Number, { value: 0.5, unit: UnitTag.Points })?.value).toBe(0.5)
    expect(encodeVarValue(slotId('flexDirection'), VarKind.Number, { value: 1, unit: UnitTag.Points })).toBeUndefined()
  })

  test('Length keeps its own unit tag, in any length property', () => {
    expect(encodeVarValue(slotId('paddingTop'), VarKind.Length, { value: 1.5, unit: UnitTag.Rem })).toEqual({ value: 1.5, unit: UnitTag.Rem })
    expect(encodeVarValue(slotId('width'), VarKind.Length, { value: 50, unit: UnitTag.Percent })).toEqual({ value: 50, unit: UnitTag.Percent })
    expect(encodeVarValue(slotId('opacity'), VarKind.Length, { value: 50, unit: UnitTag.Percent })).toBeUndefined()
  })

  test('Color only in colour properties; the sentinel is passed through', () => {
    expect(encodeVarValue(slotId('backgroundColor'), VarKind.Color, { value: 0x111111ff, unit: UnitTag.Points })?.value).toBe(0x111111ff)
    expect(encodeVarValue(slotId('width'), VarKind.Color, { value: 0x111111ff, unit: UnitTag.Points })).toBeUndefined()
  })

  test('String: keywords by property, so one variable can serve two properties', () => {
    const center = { value: 'center', unit: UnitTag.Points }
    expect(encodeVarValue(slotId('justifyContent'), VarKind.String, center)?.value).toBe(1)
    expect(encodeVarValue(slotId('alignItems'), VarKind.String, center)?.value).toBe(4)
    expect(encodeVarValue(slotId('flexDirection'), VarKind.String, center)).toBeUndefined()
  })

  test('only the encodings listed are accepted at all', () => {
    for (const entry of SLOT_TABLE) {
      const accepted = (VARIABLE_ENCODINGS as readonly string[]).includes(entry.value.enc)
      const attempts = [
        encodeVarValue(slotId(entry.name), VarKind.Number, { value: 1, unit: UnitTag.Points }),
        encodeVarValue(slotId(entry.name), VarKind.Length, { value: 1, unit: UnitTag.Points }),
        encodeVarValue(slotId(entry.name), VarKind.Color, { value: 1, unit: UnitTag.Points }),
        encodeVarValue(slotId(entry.name), VarKind.String, { value: 'x', unit: UnitTag.Points }),
      ]
      if (!accepted) expect(attempts.every((attempt) => attempt === undefined), entry.name).toBe(true)
    }
    expect([...VARIABLE_ENCODINGS].sort()).toEqual(['color', 'enum', 'flags', 'font-weight', 'length', 'number', 'string', 'z-index'])
  })
})

describe('themes', () => {
  test('a theme in `style` is recognised by its kind, a rule is not', () => {
    const rule = createRule(1, [{ slot: 'width', value: 1 }])
    expect(isTheme(brand)).toBe(true)
    expect(isTheme(rule)).toBe(false)
    expect(rule.k).toBeUndefined()
    expect(brand.k).toBe(ValueKind.Theme)
  })

  test('the root scope has no table: a reference reads its definition, with the last matching media condition winning', () => {
    expect(resolveVariable(refOf(bg), undefined, never).value).toBe(0xffffffff)
    expect(resolveVariable(refOf(bg), undefined, isDark).value).toBe(0x111111ff)
    expect(resolveVariable(refOf(accent), undefined, isDark).value).toBe(0x4169e1ff)
  })

  test('a theme overrides for its element and subtree, and replaces the whole value list of a variable', () => {
    const scope = themeScope(undefined, [brand])
    expect(resolveVariable(refOf(accent), scope, never).value).toBe(0xdc143cff)
    expect(resolveVariable(refOf(bg), scope, never).value).toBe(0xfff7edff)
    expect(resolveVariable(refOf(bg), scope, isDark).value).toBe(0x222222ff)
    // an override without conditions ignores the root's dark value (a custom property set on the element beats the inherited one)
    const plain: CompiledTheme = { k: ValueKind.Theme, id: 201, group: [bg, accent], overrides: [{ id: 100, default: { value: 0xff0000ff, unit: UnitTag.Points } }] }
    expect(resolveVariable(refOf(bg), themeScope(undefined, [plain]), isDark).value).toBe(0xff0000ff)
  })

  /** `css.createTheme(colors, { accent: 'gold' })`: the same group as `brand`. */
  const gold: CompiledTheme = { k: ValueKind.Theme, id: 202, group: [bg, accent], overrides: [{ id: 101, default: { value: 0xffd700ff, unit: UnitTag.Points } }] }

  test('a theme nested in a theme of the same group resets the group: what it does not set is the default, not the outer value', () => {
    const outer = themeScope(undefined, [brand])
    const nested = themeScope(outer, [gold])
    expect(resolveVariable(refOf(accent), nested, never).value).toBe(0xffd700ff)
    expect(resolveVariable(refOf(bg), nested, never).value).toBe(0xffffffff)
    // the default's own media conditions apply again
    expect(resolveVariable(refOf(bg), nested, isDark).value).toBe(0x111111ff)
    expect(resolveVariable(refOf(bg), outer, never).value).toBe(0xfff7edff)
  })

  test('of two themes of one group in one style array the later replaces the earlier as a whole', () => {
    const goldLast = themeScope(undefined, [brand, gold])
    expect(resolveVariable(refOf(accent), goldLast, never).value).toBe(0xffd700ff)
    expect(resolveVariable(refOf(bg), goldLast, never).value).toBe(0xffffffff)
    const brandLast = themeScope(undefined, [gold, brand])
    expect(resolveVariable(refOf(accent), brandLast, never).value).toBe(0xdc143cff)
    expect(resolveVariable(refOf(bg), brandLast, never).value).toBe(0xfff7edff)
  })

  test('themes of two groups compose, nested or in one array', () => {
    const space: VarDefinition = { k: ValueKind.VarDefinition, id: 110, kind: VarKind.Number, default: { value: 8, unit: UnitTag.Points } }
    const roomy: CompiledTheme = { k: ValueKind.Theme, id: 203, group: [space], overrides: [{ id: 110, default: { value: 16, unit: UnitTag.Points } }] }
    for (const scope of [themeScope(themeScope(undefined, [brand]), [roomy]), themeScope(undefined, [brand, roomy]), themeScope(undefined, [roomy, brand])]) {
      expect(resolveVariable(refOf(accent), scope, never).value).toBe(0xdc143cff)
      expect(resolveVariable(refOf(space), scope, never).value).toBe(16)
    }
  })

  test('a variable that holds a length keeps the unit of the value in force', () => {
    const space: VarDefinition = {
      k: ValueKind.VarDefinition,
      id: 102,
      kind: VarKind.Length,
      default: { value: 8, unit: UnitTag.Points },
      conditions: [{ media: dark, value: { value: 1, unit: UnitTag.Rem } }],
    }
    expect(resolveVariable(refOf(space), undefined, never)).toEqual({ value: 8, unit: UnitTag.Points })
    expect(resolveVariable(refOf(space), undefined, isDark)).toEqual({ value: 1, unit: UnitTag.Rem })
  })
})
