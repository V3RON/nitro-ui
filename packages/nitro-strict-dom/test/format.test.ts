import { describe, expect, test } from 'bun:test'
import {
  CONDITION_PLACEHOLDER,
  COLOR_CURRENT,
  FLAG_HAS_EM,
  FLAG_HAS_INHERITED,
  FLAG_HAS_LAYOUT,
  FLAG_HAS_LOGICAL,
  FLAG_HAS_MEDIA,
  FLAG_HAS_PAINT,
  FLAG_HAS_PSEUDO,
  FLAG_HAS_REM,
  FLAG_HAS_TEXT,
  FLAG_HAS_TRANSITION,
  FLAG_HAS_VARS,
  FLAG_HAS_VIEWPORT_UNITS,
  FLAG_IS_DYNAMIC,
  MediaFeature,
  MediaInput,
  MediaOp,
  PERCENT,
  SHORTHAND_FLAG,
  STATE_ACTIVE,
  STATE_DISABLED,
  STATE_FOCUS,
  STATE_FOCUS_VISIBLE,
  STATE_FOCUS_WITHIN,
  STATE_HOVER,
  STATE_MASK,
  UnitTag,
  ValueKind,
  createDynamicRule,
  createRule,
  deriveFlags,
  isDynamicRule,
  isShorthandWord,
  sameDynamicRule,
  slotId,
  slotIdOf,
  slotWord,
  unitOf,
  type MediaQuery,
  VarKind,
  type VarDefinition,
  type VarRef,
} from '../src/shared'

/** A variable definition and a reference to it, as the compiler emits them. */
function variable(id: number, defaultValue = 0xff0000ff): VarRef {
  const def: VarDefinition = { k: ValueKind.VarDefinition, id: id, kind: VarKind.Color, default: { value: defaultValue, unit: UnitTag.Points } }
  return { k: ValueKind.Var, id: id, def: def }
}

const FLAGS = {
  FLAG_HAS_LAYOUT,
  FLAG_HAS_PAINT,
  FLAG_HAS_TEXT,
  FLAG_HAS_INHERITED,
  FLAG_HAS_VARS,
  FLAG_HAS_MEDIA,
  FLAG_HAS_PSEUDO,
  FLAG_HAS_TRANSITION,
  FLAG_HAS_VIEWPORT_UNITS,
  FLAG_IS_DYNAMIC,
  FLAG_HAS_LOGICAL,
  FLAG_HAS_REM,
  FLAG_HAS_EM,
}

describe('flags', () => {
  test('each flag is one distinct bit, and the nine of spec 03 come first, in its order', () => {
    const values = Object.values(FLAGS)
    for (const value of values) expect(value & (value - 1)).toBe(0)
    expect(new Set(values).size).toBe(values.length)
    expect(values.slice(0, 9)).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256])
  })

  test('state bits fit STATE_MASK and the placeholder condition is not a state bit', () => {
    const states = [STATE_HOVER, STATE_ACTIVE, STATE_FOCUS, STATE_FOCUS_VISIBLE, STATE_FOCUS_WITHIN, STATE_DISABLED]
    expect(states.reduce((all, bit) => all | bit, 0)).toBe(STATE_MASK)
    expect(CONDITION_PLACEHOLDER & STATE_MASK).toBe(0)
  })
})

describe('slot word', () => {
  test('percent is the slot id with bit 8 set, as in spike 02', () => {
    const width = slotId('width')
    expect(slotWord(width, UnitTag.Percent)).toBe(width | 0x100)
    expect(PERCENT).toBe(0x100)
  })

  test('id, unit and shorthand flag round trip for every unit tag', () => {
    for (const unit of Object.values(UnitTag)) {
      for (const shorthand of [false, true]) {
        const word = slotWord(slotId('marginTop'), unit, shorthand)
        expect(slotIdOf(word)).toBe(slotId('marginTop'))
        expect(unitOf(word)).toBe(unit)
        expect(isShorthandWord(word)).toBe(shorthand)
        expect((word & SHORTHAND_FLAG) !== 0).toBe(shorthand)
      }
    }
  })
})

describe('createRule and deriveFlags', () => {
  test('layout, paint and text slots set their flags; inherited ones set hasInherited', () => {
    const rule = createRule(1, [
      { slot: 'width', value: 10 },
      { slot: 'backgroundColor', value: 0xff0000ff },
      { slot: 'color', value: 0x000000ff },
    ])
    expect(rule.flags).toBe(FLAG_HAS_LAYOUT | FLAG_HAS_PAINT | FLAG_HAS_TEXT | FLAG_HAS_INHERITED)
  })

  test('units set their flags', () => {
    const rule = createRule(2, [
      { slot: 'width', value: 10, unit: UnitTag.Vw },
      { slot: 'height', value: 2, unit: UnitTag.Rem },
      { slot: 'paddingTop', value: 1, unit: UnitTag.Em },
      { slot: 'marginTop', value: 50, unit: UnitTag.Percent },
    ])
    expect(rule.flags).toBe(FLAG_HAS_LAYOUT | FLAG_HAS_VIEWPORT_UNITS | FLAG_HAS_REM | FLAG_HAS_EM)
  })

  test('a variable reference sets hasVars, a logical slot sets hasLogical, a transition sets hasTransition', () => {
    const rule = createRule(3, [
      { slot: 'backgroundColor', value: variable(7) },
      { slot: 'marginInlineStart', value: 4 },
      { slot: 'transitionDuration', value: [150] },
    ])
    expect(rule.flags & FLAG_HAS_VARS).toBe(FLAG_HAS_VARS)
    expect(rule.flags & FLAG_HAS_LOGICAL).toBe(FLAG_HAS_LOGICAL)
    expect(rule.flags & FLAG_HAS_TRANSITION).toBe(FLAG_HAS_TRANSITION)
  })

  test('variants set hasPseudo for state bits and hasMedia for a query', () => {
    const media: MediaQuery = {
      id: 1,
      inputs: MediaInput.Size,
      alternatives: [{ not: false, terms: [{ feature: MediaFeature.Width, op: MediaOp.Min, value: 768 }] }],
    }
    const hover = createRule(4, [{ slot: 'backgroundColor', value: 1 }], [{ slot: 'backgroundColor', value: 2, condition: STATE_HOVER }])
    expect(hover.flags).toBe(FLAG_HAS_PAINT | FLAG_HAS_PSEUDO)
    const query = createRule(5, [{ slot: 'flexDirection', value: 0 }], [{ slot: 'flexDirection', value: 1, condition: 0, media: media }])
    expect(query.flags).toBe(FLAG_HAS_LAYOUT | FLAG_HAS_MEDIA)
    expect(query.variants?.[0]?.media).toBe(media)
  })

  test('shorthand-derived entries come first and keep their order; a rule is frozen', () => {
    const rule = createRule(6, [
      { slot: 'marginTop', value: 4 },
      { slot: 'marginRight', value: 8, shorthand: true },
      { slot: 'marginLeft', value: 8, shorthand: true },
      { slot: 'width', value: 1 },
    ])
    expect(rule.slots.map((word) => slotIdOf(word))).toEqual([slotId('marginRight'), slotId('marginLeft'), slotId('marginTop'), slotId('width')])
    expect(rule.slots.map((word) => isShorthandWord(word))).toEqual([true, true, false, false])
    expect(Object.isFrozen(rule)).toBe(true)
    expect(Object.isFrozen(rule.slots)).toBe(true)
    expect(Object.isFrozen(rule.values)).toBe(true)
  })

  test('NaN is "no value" and survives in values', () => {
    const rule = createRule(7, [{ slot: 'maxWidth', value: Number.NaN }])
    expect(Number.isNaN(rule.values[0])).toBe(true)
  })

  test('deriveFlags agrees with createRule', () => {
    const rule = createRule(8, [{ slot: 'fontSize', value: 2, unit: UnitTag.Rem }])
    expect(deriveFlags(rule.slots, rule.values, rule.variants)).toBe(rule.flags)
  })

  test('the colour sentinel is outside the colour range', () => {
    expect(COLOR_CURRENT).toBeLessThan(0)
  })
})

describe('dynamic rules (decided 2026-12-06)', () => {
  const width = createDynamicRule(20, [{ slot: 'width' }, { slot: 'height' }], (value: number, other: number) => [value, other])

  test('a call returns a new rule with the function id, the shared slots and the arguments', () => {
    const a = width(10, 20)
    const b = width(10, 20)
    expect(a).not.toBe(b)
    expect(a.id).toBe(20)
    expect(a.flags & FLAG_IS_DYNAMIC).toBe(FLAG_IS_DYNAMIC)
    expect(isDynamicRule(a)).toBe(true)
    expect(a.slots).toBe(b.slots)
    expect(a.values).not.toBe(b.values)
    expect(a.args).toEqual([10, 20])
    expect(Object.isFrozen(a)).toBe(true)
  })

  test('two calls with equal arguments are the same style, different arguments are not', () => {
    expect(sameDynamicRule(width(10, 20), width(10, 20))).toBe(true)
    expect(sameDynamicRule(width(10, 20), width(10, 21))).toBe(false)
    expect(sameDynamicRule(width(Number.NaN, 1), width(Number.NaN, 1))).toBe(true)
  })

  test('another function, or another version of the same function, is another style', () => {
    const other = createDynamicRule(21, [{ slot: 'width' }, { slot: 'height' }], (value: number, again: number) => [value, again])
    expect(sameDynamicRule(width(1, 2), other(1, 2))).toBe(false)
    const reloaded = createDynamicRule(20, [{ slot: 'width' }, { slot: 'height' }], (value: number, again: number) => [value, again])
    expect(sameDynamicRule(width(1, 2), reloaded(1, 2))).toBe(false)
  })

  test('string arguments compare by value, and a number is not its string', () => {
    const colour = createDynamicRule(22, [{ slot: 'backgroundColor' }], (value: string) => [value.length])
    expect(sameDynamicRule(colour('#fff'), colour('#fff'))).toBe(true)
    expect(sameDynamicRule(colour('#fff'), colour('#ffffff'))).toBe(false)
    const mixed = createDynamicRule(24, [{ slot: 'opacity' }], (value: number | string) => [Number(value)])
    expect(sameDynamicRule(mixed(1), mixed('1'))).toBe(false)
  })

  test('a variable that is a static value sets hasVars on every call', () => {
    const fixed = variable(1)
    const themed = createDynamicRule(23, [{ slot: 'width' }, { slot: 'backgroundColor' }], (value: number) => [value, fixed])
    expect(themed(1).flags & FLAG_HAS_VARS).toBe(FLAG_HAS_VARS)
    expect(themed(1).flags).toBe(themed(2).flags)
  })
})
