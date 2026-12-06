import { describe, expect, test } from 'bun:test'
import { z } from 'zod'
import {
  ALIAS_TABLE,
  FLAG_HAS_INHERITED,
  FLAG_HAS_LAYOUT,
  FLAG_HAS_LOGICAL,
  FLAG_HAS_PAINT,
  FLAG_HAS_TEXT,
  FLAG_HAS_TRANSITION,
  SHORTHAND_TABLE,
  SLOT_COUNT,
  SLOT_FLAGS,
  SLOT_ID_MASK,
  SLOT_TABLE,
  findSlotId,
  resolveProperty,
  shorthandsOf,
  slotId,
} from '../src/shared'

const pinned = z.record(z.string(), z.number()).parse(JSON.parse(await Bun.file(new URL('fixtures/slot-ids.json', import.meta.url)).text()))

describe('slot table', () => {
  test('ids are dense, unique and fit the slot word', () => {
    expect(SLOT_COUNT).toBeLessThanOrEqual(SLOT_ID_MASK + 1)
    const names = SLOT_TABLE.map((entry) => entry.name)
    expect(new Set(names).size).toBe(names.length)
    for (const [index, entry] of SLOT_TABLE.entries()) expect(slotId(entry.name)).toBe(index)
  })

  test('ids are append-only: every pinned name keeps its id', () => {
    for (const [name, id] of Object.entries(pinned)) expect(findSlotId(name)).toBe(id)
    expect(SLOT_COUNT).toBeGreaterThanOrEqual(Object.keys(pinned).length)
  })

  test('the v1 property lists of specs 07 to 12 are all present', () => {
    const properties = [
      // 07
      'display', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems', 'alignContent', 'rowGap', 'columnGap',
      'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'order', 'width', 'height', 'minWidth', 'minHeight', 'maxWidth',
      'maxHeight', 'aspectRatio', 'position', 'top', 'right', 'bottom', 'left', 'zIndex', 'direction', 'overflowX', 'overflowY',
      // 08
      'backgroundColor', 'backgroundImage', 'borderTopColor', 'borderTopStyle', 'borderTopLeftRadius', 'boxShadow', 'opacity',
      'visibility', 'transform', 'transformOrigin', 'pointerEvents', 'cursor', 'outlineColor', 'outlineStyle', 'outlineWidth', 'outlineOffset',
      // 09
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign', 'lineClamp', 'textOverflow',
      'whiteSpace', 'textDecorationLine', 'textDecorationColor', 'textDecorationStyle', 'color', 'textTransform', 'textShadow', 'userSelect', 'verticalAlign',
      // 12
      'transitionProperty', 'transitionDuration', 'transitionTimingFunction', 'transitionDelay', 'animationName', 'animationDuration',
      'animationIterationCount', 'animationTimingFunction', 'animationDirection', 'animationFillMode', 'animationDelay', 'animationPlayState',
      // 14, 15, 16
      'caretColor', 'objectFit', 'scrollbarWidth', 'overscrollBehavior',
    ]
    for (const name of properties) expect(resolveProperty(name), name).toBeDefined()
    for (const name of ['margin', 'padding', 'inset', 'gap', 'borderRadius', 'borderWidth', 'borderColor', 'flex', 'placeContent']) {
      expect(resolveProperty(name)?.type, name).toBe('shorthand')
    }
  })

  test('properties v1 does not support do not resolve', () => {
    for (const name of ['float', 'gridTemplateColumns', 'border', 'transition', 'animation', 'boxSizing', 'filter', 'backdropFilter', 'mixBlendMode', 'zoom']) {
      expect(resolveProperty(name), name).toBeUndefined()
    }
  })

  test('every shorthand and alias points at existing slots', () => {
    for (const entry of SHORTHAND_TABLE) {
      for (const name of entry.slots) expect(findSlotId(name), `${entry.name} -> ${name}`).toBeDefined()
    }
    for (const [alias, target] of Object.entries(ALIAS_TABLE)) {
      expect(findSlotId(alias), `alias ${alias} must not also be a slot`).toBeUndefined()
      expect(findSlotId(target), `${alias} -> ${target}`).toBeDefined()
    }
    for (const entry of SHORTHAND_TABLE) {
      expect(findSlotId(entry.name), `shorthand ${entry.name} must not also be a slot`).toBeUndefined()
    }
  })

  test('shorthand forms have the right number of slots', () => {
    const counts = { box4: 4, corners4: 4, pair: 2, flex: 3 }
    for (const entry of SHORTHAND_TABLE) {
      const length: number = entry.slots.length
      expect(length, entry.name).toBe(counts[entry.form])
    }
  })

  test('a longhand lists the shorthands that can derive it', () => {
    expect(shorthandsOf('marginTop')).toEqual(['margin', 'marginBlock'])
    expect(shorthandsOf('marginInlineStart')).toEqual(['marginInline'])
    expect(shorthandsOf('flexBasis')).toEqual(['flex'])
    expect(shorthandsOf('width')).toEqual([])
  })

  test('logical slots resolve to physical slots, mirrored for rtl', () => {
    const logical = SLOT_TABLE.filter((entry) => entry.logical !== null)
    // margin, padding, inset, border width, colour and style: two each; four logical corners
    expect(logical.length).toBe(2 * 6 + 4)
    for (const entry of logical) {
      if (entry.logical === null) continue
      expect(findSlotId(entry.logical.ltr), entry.name).toBeDefined()
      expect(findSlotId(entry.logical.rtl), entry.name).toBeDefined()
      expect(entry.logical.ltr).not.toBe(entry.logical.rtl)
    }
  })

  test('enum aliases name a listed value, reserved values are listed, and values are unique', () => {
    for (const entry of SLOT_TABLE) {
      if (entry.value.enc !== 'enum') continue
      const values: readonly string[] = entry.value.values
      expect(new Set(values).size, entry.name).toBe(values.length)
      for (const target of Object.values(entry.value.aliases)) expect(values, entry.name).toContain(target)
      for (const reserved of entry.value.reserved) expect(values, entry.name).toContain(reserved)
    }
  })

  test('enum indices match the native enums of NitroLayout where one exists', () => {
    const values = (name: string): readonly string[] => {
      const entry = SLOT_TABLE.find((slot) => slot.name === name)
      if (entry === undefined || entry.value.enc !== 'enum') throw new Error(name)
      return entry.value.values
    }
    // NLFlexDirection { NLColumn, NLRow, NLRowReverse, NLColumnReverse }
    expect(values('flexDirection')).toEqual(['column', 'row', 'row-reverse', 'column-reverse'])
    // NLFlexWrap { NLNoWrap, NLWrap, NLWrapReverse }
    expect(values('flexWrap')).toEqual(['nowrap', 'wrap', 'wrap-reverse'])
    // NLAlignment { Auto, Stretch, Start, End, Center, Baseline }
    expect(values('alignItems').slice(0, 6)).toEqual(['auto', 'stretch', 'flex-start', 'flex-end', 'center', 'baseline'])
    // NLJustification { Start, Center, End, SpaceBetween, SpaceAround, SpaceEvenly }
    expect(values('justifyContent')).toEqual(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'])
    // NLPositionType { Absolute, Relative, Static }: relative and absolute keep their indices
    expect(values('position').indexOf('absolute')).toBe(0)
    expect(values('position').indexOf('relative')).toBe(1)
    // NLOverflow { Visible, Hidden, Scroll }
    expect(values('overflowX').slice(0, 3)).toEqual(['visible', 'hidden', 'scroll'])
  })

  test('only lengths take units, and keywords that mean "no value" are limited to none', () => {
    for (const entry of SLOT_TABLE) {
      if (entry.value.enc !== 'length') continue
      expect(entry.value.units.length, entry.name).toBeGreaterThan(0)
    }
    const maxWidth = SLOT_TABLE.find((slot) => slot.name === 'maxWidth')
    expect(maxWidth?.value.enc === 'length' && maxWidth.value.keywords.includes('none')).toBe(true)
  })

  test('inheritance follows spec 09 and CSS', () => {
    const inherited = new Set<string>(SLOT_TABLE.filter((entry) => entry.inherited).map((entry) => entry.name))
    for (const name of ['color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign', 'whiteSpace', 'textTransform', 'textShadow', 'userSelect', 'direction', 'visibility', 'pointerEvents', 'cursor']) {
      expect(inherited.has(name), name).toBe(true)
    }
    expect(inherited.has('lineClamp')).toBe(false)
    expect(inherited.has('width')).toBe(false)
    expect(inherited.has('backgroundColor')).toBe(false)
  })

  test('slot flags come from kind, inheritance, transitions and logical slots', () => {
    const flagsOf = (name: string): number => SLOT_FLAGS[findSlotId(name) ?? -1] ?? -1
    expect(flagsOf('width')).toBe(FLAG_HAS_LAYOUT)
    expect(flagsOf('backgroundColor')).toBe(FLAG_HAS_PAINT)
    expect(flagsOf('color')).toBe(FLAG_HAS_TEXT | FLAG_HAS_INHERITED)
    expect(flagsOf('marginInlineStart')).toBe(FLAG_HAS_LAYOUT | FLAG_HAS_LOGICAL)
    expect(flagsOf('transitionDuration')).toBe(FLAG_HAS_TRANSITION)
    expect(flagsOf('animationName')).toBe(FLAG_HAS_TRANSITION)
    expect(flagsOf('direction')).toBe(FLAG_HAS_LAYOUT | FLAG_HAS_INHERITED)
  })
})
