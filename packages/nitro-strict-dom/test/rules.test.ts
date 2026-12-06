/**
 * The semantics of format.ts that two milestones build against in parallel: what an entry is, how
 * variants belong to it, how rules merge, which condition wins, and how dynamic rules are shaped.
 * The reference functions of rules.ts (`mergeRules`, `resolveStyle`, `checkRule`) are the executable
 * form of the contract; the compiler's fallback and the runtime must agree with them.
 */
import { describe, expect, test } from 'bun:test'
import {
  CONDITION_PLACEHOLDER,
  ENTRY_KEY_MASK,
  FLAG_HAS_EM,
  FLAG_HAS_MEDIA,
  FLAG_HAS_PSEUDO,
  FLAG_HAS_VARS,
  FLAG_IS_DYNAMIC,
  MEDIA_PRIORITY,
  MediaFeature,
  MediaInput,
  MediaOp,
  PLACEHOLDER_PRIORITY,
  PSEUDO_PRECEDENCE,
  PSEUDO_PRIORITY,
  SHORTHAND_FLAG,
  STATE_ACTIVE,
  STATE_DISABLED,
  STATE_FOCUS,
  STATE_FOCUS_VISIBLE,
  STATE_FOCUS_WITHIN,
  STATE_HOVER,
  UnitTag,
  ValueKind,
  VarKind,
  checkRule,
  createDynamicRule,
  createRule,
  deriveFlags,
  mergeRules,
  resolveStyle,
  sameDynamicRule,
  shorthandClassOf,
  slotId,
  slotPriority,
  slotWord,
  variantPriority,
  type CompiledRule,
  type MediaQuery,
  type VarDefinition,
  type VarRef,
} from '../src/shared'

const wide: MediaQuery = { id: 1, inputs: MediaInput.Size, alternatives: [{ not: false, terms: [{ feature: MediaFeature.Width, op: MediaOp.Min, value: 768 }] }] }
const dark: MediaQuery = { id: 2, inputs: MediaInput.ColorScheme, alternatives: [{ not: false, terms: [{ feature: MediaFeature.PrefersColorScheme, op: MediaOp.Eq, value: 1 }] }] }
const matchesWide = (query: MediaQuery): boolean => query === wide

/** `resolveStyle` of a merge, as `{ slot name: value }`, for readable assertions. */
function resolved(rules: readonly CompiledRule[], environment: Parameters<typeof resolveStyle>[1] = {}): Record<number, unknown> {
  const map = resolveStyle(mergeRules(rules), environment)
  return Object.fromEntries([...map].map(([id, entry]) => [id, entry.value]))
}
const id = slotId

describe('priorities (StyleX 0.19.2, delivery/logs/01-contract/stylex-priorities-check.out)', () => {
  test('the number of each condition is pinned', () => {
    expect(PSEUDO_PRIORITY[STATE_DISABLED]).toBe(92)
    expect(PSEUDO_PRIORITY[STATE_HOVER]).toBe(130)
    expect(PSEUDO_PRIORITY[STATE_FOCUS]).toBe(150)
    expect(PSEUDO_PRIORITY[STATE_ACTIVE]).toBe(170)
    expect(MEDIA_PRIORITY).toBe(200)
    expect(PLACEHOLDER_PRIORITY).toBe(5000)
    // spec 11 says focus-visible and focus-within sit above :focus, StyleX 0.19.2 looks up the wrong key and gives 40
    expect(PSEUDO_PRIORITY[STATE_FOCUS_VISIBLE]).toBe(40)
    expect(PSEUDO_PRIORITY[STATE_FOCUS_WITHIN]).toBe(40)
  })

  test('PSEUDO_PRECEDENCE lists every state bit by ascending number', () => {
    const numbers = PSEUDO_PRECEDENCE.map((bit) => PSEUDO_PRIORITY[bit] ?? 0)
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b))
    expect(new Set(PSEUDO_PRECEDENCE).size).toBe(6)
  })

  test('priorities of a variant are the sum of its conditions, as StyleX adds them', () => {
    expect(variantPriority(STATE_HOVER, 0)).toBe(130)
    expect(variantPriority(0, 1)).toBe(200)
    expect(variantPriority(STATE_HOVER, 1)).toBe(330)
    expect(variantPriority(STATE_HOVER | STATE_FOCUS, 0)).toBe(280)
    expect(variantPriority(0, 2)).toBe(400)
    expect(variantPriority(CONDITION_PLACEHOLDER, 0)).toBe(5000)
    expect(variantPriority(0, 0)).toBe(0)
  })

  test('media beats any single pseudo-class; media plus a pseudo beats media alone; nested pseudo-classes add', () => {
    for (const bit of PSEUDO_PRECEDENCE) expect(variantPriority(0, 1)).toBeGreaterThan(variantPriority(bit, 0))
    expect(variantPriority(STATE_FOCUS_VISIBLE, 1)).toBeGreaterThan(variantPriority(0, 1))
    expect(variantPriority(STATE_HOVER | STATE_FOCUS, 0)).toBeGreaterThan(variantPriority(STATE_ACTIVE, 0))
  })

  test('slot priorities: shorthand classes, logical and physical longhands', () => {
    const word = (name: Parameters<typeof slotId>[0], shorthand?: Parameters<typeof createRule>[1][number]['shorthand']): number => {
      const rule = createRule(0, [{ slot: name, value: 1, shorthand }])
      return rule.slots[0] ?? 0
    }
    expect(slotPriority(word('marginTop', 'margin'))).toBe(1000)
    expect(slotPriority(word('marginTop', 'marginBlock'))).toBe(2000)
    expect(slotPriority(word('borderTopWidth', 'borderBlockWidth'))).toBe(3000)
    expect(slotPriority(word('marginInlineStart'))).toBe(3000)
    expect(slotPriority(word('marginLeft'))).toBe(4000)
    expect(slotPriority(word('width'))).toBe(4000)
    expect(shorthandClassOf(word('top', 'inset'))).toBe(0)
    expect(shorthandClassOf(word('rowGap', 'gap'))).toBe(1)
    expect(shorthandClassOf(word('borderTopColor', 'borderBlockColor'))).toBe(2)
  })
})

describe('entries and variants (createRule)', () => {
  test('a variant belongs to an entry with its key; a slot with only variants gets a NaN default', () => {
    const rule = createRule(1, [{ slot: 'color', value: 0xff0000ff }], [
      { slot: 'color', value: 0x0000ffff, condition: STATE_HOVER },
      { slot: 'backgroundColor', value: 0x00ff00ff, condition: STATE_HOVER },
    ])
    expect(rule.slots.map((word) => word & 0xff)).toEqual([id('color'), id('backgroundColor')])
    expect(rule.values[0]).toBe(0xff0000ff)
    expect(Number.isNaN(rule.values[1])).toBe(true)
    expect(checkRule(rule)).toEqual([])
  })

  test('the shorthand bits go to the variants: margin with a hover value is four entries and four variants', () => {
    const edges = ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const
    const rule = createRule(
      2,
      edges.map((slot) => ({ slot: slot, value: 8, shorthand: 'margin' as const })),
      edges.map((slot) => ({ slot: slot, value: 16, shorthand: 'margin' as const, condition: STATE_HOVER })),
    )
    expect(rule.slots).toHaveLength(4)
    for (const word of rule.slots) {
      expect(word & SHORTHAND_FLAG).toBe(SHORTHAND_FLAG)
      expect(shorthandClassOf(word)).toBe(0)
    }
    expect(rule.variants?.map((variant) => variant.slot & ENTRY_KEY_MASK)).toEqual(rule.slots.map((word) => word & ENTRY_KEY_MASK))
    expect(checkRule(rule)).toEqual([])
  })

  test('a variant for a shorthand-derived slot does not create a longhand entry: it adds a NaN shorthand-derived one', () => {
    const rule = createRule(3, [], [{ slot: 'marginTop', value: 16, shorthand: 'margin', condition: STATE_HOVER }])
    expect(rule.slots).toHaveLength(1)
    expect(shorthandClassOf(rule.slots[0] ?? 0)).toBe(0)
    expect(Number.isNaN(rule.values[0])).toBe(true)
    expect(rule.variants?.[0]?.slot).toBe(rule.slots[0])
  })

  test('entries are ordered by ascending slotPriority, stably: margin, then marginBlock, then longhands', () => {
    const rule = createRule(4, [
      { slot: 'width', value: 1 },
      { slot: 'marginTop', value: 4, shorthand: 'marginBlock' },
      { slot: 'marginRight', value: 8, shorthand: 'margin' },
      { slot: 'marginTop', value: 8, shorthand: 'margin' },
      { slot: 'height', value: 2 },
    ])
    expect(rule.slots.map((word) => slotPriority(word))).toEqual([1000, 1000, 2000, 4000, 4000])
    expect(rule.slots.map((word) => word & 0xff)).toEqual([id('marginRight'), id('marginTop'), id('marginTop'), id('width'), id('height')])
    expect(checkRule(rule)).toEqual([])
  })

  test('two entries with one key throw; one slot with two priorities is fine', () => {
    expect(() => createRule(5, [{ slot: 'width', value: 1 }, { slot: 'width', value: 2 }])).toThrow('two entries')
    expect(() => createRule(5, [{ slot: 'marginTop', value: 1, shorthand: 'margin' }, { slot: 'marginTop', value: 2 }])).not.toThrow()
  })

  test('variants are sorted by variantPriority, ties keep source order', () => {
    const rule = createRule(6, [{ slot: 'color', value: 1 }], [
      { slot: 'color', value: 'active', condition: STATE_ACTIVE },
      { slot: 'color', value: 'media-hover', condition: STATE_HOVER, media: wide },
      { slot: 'color', value: 'hover', condition: STATE_HOVER },
      { slot: 'color', value: 'media', condition: 0, media: wide },
      { slot: 'color', value: 'focus-within', condition: STATE_FOCUS_WITHIN },
      { slot: 'color', value: 'focus-visible', condition: STATE_FOCUS_VISIBLE },
      { slot: 'color', value: 'disabled', condition: STATE_DISABLED },
      { slot: 'color', value: 'placeholder', condition: CONDITION_PLACEHOLDER },
    ])
    expect(rule.variants?.map((variant) => variant.value)).toEqual(['focus-within', 'focus-visible', 'disabled', 'hover', 'active', 'media', 'media-hover', 'placeholder'])
    expect(checkRule(rule)).toEqual([])
  })

  test('nested media (merged into one query) sorts above a single query through mediaCount', () => {
    const both: MediaQuery = { id: 3, inputs: MediaInput.Size | MediaInput.ColorScheme, alternatives: [] }
    const rule = createRule(7, [{ slot: 'color', value: 1 }], [
      { slot: 'color', value: 'both', condition: 0, media: both, mediaCount: 2 },
      { slot: 'color', value: 'wide-hover', condition: STATE_HOVER, media: wide },
    ])
    expect(rule.variants?.map((variant) => variant.value)).toEqual(['wide-hover', 'both'])
  })

  test('checkRule reports a variant without an entry, out-of-order slots and variants, wrong flags and mismatched lengths', () => {
    const word = slotWord(id('color'))
    const base = createRule(8, [{ slot: 'color', value: 1 }])
    expect(checkRule({ ...base, variants: [{ slot: slotWord(id('width')), condition: STATE_HOVER, value: 1 }] }).join('\n')).toContain('a variant of width has no entry in slots')
    expect(checkRule({ ...base, slots: [slotWord(id('width')), slotWord(id('marginTop'), UnitTag.Points, true)], values: [1, 2] }).join('\n')).toContain('out of order')
    expect(checkRule({ ...base, slots: [word, word], values: [1, 2] }).join('\n')).toContain('two entries')
    expect(checkRule({ ...base, values: [] }).join('\n')).toContain('slots has 1 entries and values 0')
    expect(checkRule({ ...base, flags: 0 }).join('\n')).toContain('flags are')
    expect(
      checkRule({
        ...base,
        variants: [
          { slot: word, condition: STATE_ACTIVE, value: 1 },
          { slot: word, condition: STATE_HOVER, value: 2 },
        ],
        flags: FLAG_HAS_PSEUDO | base.flags,
      }).join('\n'),
    ).toContain('out of order')
  })
})

describe('flags', () => {
  test('a ::placeholder-only variant does not set hasPseudo; one with a state bit does', () => {
    const only = createRule(1, [{ slot: 'color', value: 1 }], [{ slot: 'color', value: 2, condition: CONDITION_PLACEHOLDER }])
    expect(only.flags & FLAG_HAS_PSEUDO).toBe(0)
    const hovered = createRule(2, [{ slot: 'color', value: 1 }], [{ slot: 'color', value: 2, condition: CONDITION_PLACEHOLDER | STATE_HOVER }])
    expect(hovered.flags & FLAG_HAS_PSEUDO).toBe(FLAG_HAS_PSEUDO)
    const plain = createRule(3, [{ slot: 'color', value: 1 }], [{ slot: 'color', value: 2, condition: STATE_FOCUS_WITHIN }])
    expect(plain.flags & FLAG_HAS_PSEUDO).toBe(FLAG_HAS_PSEUDO)
  })

  test('a unitless lineHeight depends on the font size like an em does', () => {
    const rule = createRule(4, [{ slot: 'lineHeight', value: 1.5, unit: UnitTag.Unitless }])
    expect(rule.flags & FLAG_HAS_EM).toBe(FLAG_HAS_EM)
  })

  test('a variable with media conditions sets hasMedia as well as hasVars', () => {
    const def: VarDefinition = {
      k: ValueKind.VarDefinition,
      id: 9,
      kind: VarKind.Color,
      default: { value: 1, unit: UnitTag.Points },
      conditions: [{ media: dark, value: { value: 2, unit: UnitTag.Points } }],
    }
    const ref: VarRef = { k: ValueKind.Var, id: 9, def: def }
    const rule = createRule(5, [{ slot: 'backgroundColor', value: ref }])
    expect(rule.flags & (FLAG_HAS_VARS | FLAG_HAS_MEDIA)).toBe(FLAG_HAS_VARS | FLAG_HAS_MEDIA)
    const flat = createRule(6, [{ slot: 'backgroundColor', value: { ...ref, def: { ...def, conditions: undefined } } }])
    expect(flat.flags & FLAG_HAS_MEDIA).toBe(0)
    expect(deriveFlags(rule.slots, rule.values)).toBe(rule.flags)
  })
})

describe('merging: a default and its variants are one unit', () => {
  test('a later rule with only a default removes the earlier hover variant (StyleX: last wins per key)', () => {
    const first = createRule(1, [{ slot: 'color', value: 'red' }], [{ slot: 'color', value: 'blue', condition: STATE_HOVER }])
    const second = createRule(2, [{ slot: 'color', value: 'green' }])
    const merged = mergeRules([first, second])
    expect(merged.variants).toEqual([])
    expect(merged.values).toEqual(['green'])
    expect(resolved([first, second], { state: STATE_HOVER })[id('color')]).toBe('green')
    expect(resolved([second, first], { state: STATE_HOVER })[id('color')]).toBe('blue')
    expect(resolved([second, first])[id('color')]).toBe('red')
  })

  test('a later rule that has its own variants replaces all of the earlier ones', () => {
    const first = createRule(1, [{ slot: 'color', value: 'red' }], [{ slot: 'color', value: 'blue', condition: STATE_HOVER }, { slot: 'color', value: 'pink', condition: STATE_ACTIVE }])
    const second = createRule(2, [{ slot: 'color', value: 'green' }], [{ slot: 'color', value: 'lime', condition: STATE_FOCUS }])
    expect(resolved([first, second], { state: STATE_HOVER })[id('color')]).toBe('green')
    expect(resolved([first, second], { state: STATE_FOCUS })[id('color')]).toBe('lime')
    expect(mergeRules([first, second]).variants).toHaveLength(1)
  })

  test('a null color (NaN) replaces the unit too: no value, so an inherited one applies', () => {
    const first = createRule(1, [{ slot: 'color', value: 'red' }], [{ slot: 'color', value: 'blue', condition: STATE_HOVER }])
    const second = createRule(2, [{ slot: 'color', value: Number.NaN }])
    expect(resolved([first, second], { state: STATE_HOVER })[id('color')]).toBeUndefined()
  })

  test('other slots are untouched', () => {
    const first = createRule(1, [{ slot: 'color', value: 'red' }, { slot: 'width', value: 1 }], [{ slot: 'width', value: 2, condition: STATE_HOVER }])
    const second = createRule(2, [{ slot: 'color', value: 'green' }])
    expect(resolved([first, second], { state: STATE_HOVER })).toEqual({ [id('color')]: 'green', [id('width')]: 2 })
  })

  test('a dynamic rule merges like any other', () => {
    const bar = createDynamicRule(3, [{ slot: 'width' }], (w: number) => [w])
    const first = createRule(1, [{ slot: 'width', value: 1 }], [{ slot: 'width', value: 2, condition: STATE_HOVER }])
    expect(resolved([first, bar(10)], { state: STATE_HOVER })[id('width')]).toBe(10)
  })
})

describe('merging: shorthand classes follow StyleX property-specificity', () => {
  const margin = (value: unknown, variant?: unknown): CompiledRule =>
    createRule(
      10,
      (['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const).map((slot) => ({ slot: slot, value: value, shorthand: 'margin' as const })),
      variant === undefined ? undefined : (['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const).map((slot) => ({ slot: slot, value: variant, shorthand: 'margin' as const, condition: STATE_HOVER })),
    )

  test('a longhand beats a shorthand whatever the order (spec 01 rule 2)', () => {
    const top = createRule(11, [{ slot: 'marginTop', value: 4 }])
    expect(resolved([top, margin(8)])[id('marginTop')]).toBe(4)
    expect(resolved([margin(8), top])[id('marginTop')]).toBe(4)
    expect(resolved([margin(8), top])[id('marginLeft')]).toBe(8)
  })

  test('a null longhand removes the longhand only: the shorthand still applies, as on the web', () => {
    const top = createRule(12, [{ slot: 'marginTop', value: Number.NaN }])
    expect(resolved([margin(8), top])[id('marginTop')]).toBe(8)
    // and a null shorthand removes the shorthand only
    const none = createRule(13, [{ slot: 'marginTop', value: Number.NaN, shorthand: 'margin' }])
    expect(resolved([createRule(14, [{ slot: 'marginTop', value: 4 }]), none])[id('marginTop')]).toBe(4)
    expect(resolved([margin(8), none])[id('marginTop')]).toBeUndefined()
  })

  test('marginBlock (2000) beats margin (1000) even when margin is later', () => {
    const block = createRule(15, [{ slot: 'marginTop', value: 4, shorthand: 'marginBlock' }, { slot: 'marginBottom', value: 4, shorthand: 'marginBlock' }])
    expect(resolved([block, margin(8)])[id('marginTop')]).toBe(4)
    expect(resolved([block, margin(8)])[id('marginRight')]).toBe(8)
  })

  test('a longhand with a null default and a hover value: the shorthand shows through, then the hover value wins', () => {
    const top = createRule(16, [{ slot: 'marginTop', value: Number.NaN }], [{ slot: 'marginTop', value: 4, condition: STATE_HOVER }])
    expect(resolved([margin(8), top])[id('marginTop')]).toBe(8)
    expect(resolved([margin(8), top], { state: STATE_HOVER })[id('marginTop')]).toBe(4)
  })

  test('a longhand default beats the hover value of a shorthand (4000 against 1130 on the web)', () => {
    const top = createRule(17, [{ slot: 'marginTop', value: 2 }])
    expect(resolved([margin(8, 10), top], { state: STATE_HOVER })[id('marginTop')]).toBe(2)
    expect(resolved([margin(8, 10)], { state: STATE_HOVER })[id('marginTop')]).toBe(10)
  })

  test('logical and physical slots of one edge compete by priority, not by name', () => {
    const inlineStart = createRule(18, [{ slot: 'marginInlineStart', value: 4 }])
    const left = createRule(19, [{ slot: 'marginLeft', value: 6 }])
    const inline = createRule(20, [{ slot: 'marginInlineStart', value: 3, shorthand: 'marginInline' }])
    // logical longhand (3000) beats `margin` (1000) and a physical longhand (4000) beats a logical one
    expect(resolved([margin(8), inlineStart])[id('marginLeft')]).toBe(4)
    expect(resolved([inlineStart, left])[id('marginLeft')]).toBe(6)
    expect(resolved([left, inlineStart])[id('marginLeft')]).toBe(6)
    // marginInline (2000) beats margin (1000) and loses to marginLeft
    expect(resolved([inline, margin(8)])[id('marginLeft')]).toBe(3)
    expect(resolved([inline, left])[id('marginLeft')]).toBe(6)
    // rtl: the inline start edge is the right one
    expect(resolved([margin(8), inlineStart], { rtl: true })[id('marginRight')]).toBe(4)
    expect(resolved([margin(8), inlineStart], { rtl: true })[id('marginLeft')]).toBe(8)
  })

  test('mergeRules output is ordered by slotPriority and passes checkRule as a rule', () => {
    const merged = mergeRules([createRule(21, [{ slot: 'marginTop', value: 4 }]), margin(8, 10), createRule(22, [{ slot: 'width', value: 3 }])])
    const priorities = merged.slots.map((word) => slotPriority(word))
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b))
    expect(checkRule({ id: 0, flags: deriveFlags(merged.slots, merged.values, merged.variants), ...merged })).toEqual([])
  })
})

describe('resolving conditions (the order of StyleX 0.19.2)', () => {
  const rule = (variants: { value: string; condition: number; media?: MediaQuery; mediaCount?: number }[]): CompiledRule =>
    createRule(30, [{ slot: 'color', value: 'default' }], variants.map((variant) => ({ slot: 'color', ...variant })))
  const colour = (style: CompiledRule, environment: Parameters<typeof resolveStyle>[1]): unknown => resolved([style], environment)[id('color')]

  test('a matching media query beats hover; media plus hover beats media alone', () => {
    const style = rule([
      { value: 'hover', condition: STATE_HOVER },
      { value: 'wide', condition: 0, media: wide },
      { value: 'wide-hover', condition: STATE_HOVER, media: wide },
    ])
    expect(colour(style, { state: STATE_HOVER })).toBe('hover')
    expect(colour(style, { state: STATE_HOVER, matches: matchesWide })).toBe('wide-hover')
    expect(colour(style, { matches: matchesWide })).toBe('wide')
    expect(colour(style, {})).toBe('default')
  })

  test('hover then focus then active, by their numbers, whatever the source order', () => {
    const style = rule([
      { value: 'active', condition: STATE_ACTIVE },
      { value: 'focus', condition: STATE_FOCUS },
      { value: 'hover', condition: STATE_HOVER },
    ])
    expect(colour(style, { state: STATE_HOVER })).toBe('hover')
    expect(colour(style, { state: STATE_HOVER | STATE_FOCUS })).toBe('focus')
    expect(colour(style, { state: STATE_HOVER | STATE_FOCUS | STATE_ACTIVE })).toBe('active')
  })

  test(':focus-visible loses to :hover, as on the web today (spec 11 says the opposite: see delivery/01-contract.md)', () => {
    const style = rule([
      { value: 'focus-visible', condition: STATE_FOCUS_VISIBLE },
      { value: 'hover', condition: STATE_HOVER },
    ])
    expect(colour(style, { state: STATE_HOVER | STATE_FOCUS_VISIBLE })).toBe('hover')
    expect(colour(style, { state: STATE_FOCUS_VISIBLE })).toBe('focus-visible')
  })

  test(':disabled is above :focus-visible and :focus-within and below :hover', () => {
    const style = rule([
      { value: 'disabled', condition: STATE_DISABLED },
      { value: 'within', condition: STATE_FOCUS_WITHIN },
      { value: 'hover', condition: STATE_HOVER },
    ])
    expect(colour(style, { state: STATE_DISABLED | STATE_FOCUS_WITHIN })).toBe('disabled')
    expect(colour(style, { state: STATE_DISABLED | STATE_HOVER })).toBe('hover')
  })

  test('equal numbers keep the order of the source: :focus-visible and :focus-within', () => {
    const visibleFirst = rule([
      { value: 'visible', condition: STATE_FOCUS_VISIBLE },
      { value: 'within', condition: STATE_FOCUS_WITHIN },
    ])
    const withinFirst = rule([
      { value: 'within', condition: STATE_FOCUS_WITHIN },
      { value: 'visible', condition: STATE_FOCUS_VISIBLE },
    ])
    const both = { state: STATE_FOCUS_VISIBLE | STATE_FOCUS_WITHIN }
    expect(colour(visibleFirst, both)).toBe('within')
    expect(colour(withinFirst, both)).toBe('visible')
  })

  test('among media queries the later key wins (equal numbers), and a nested pair beats a single one', () => {
    const style = rule([
      { value: 'dark', condition: 0, media: dark },
      { value: 'wide', condition: 0, media: wide },
    ])
    expect(colour(style, { matches: () => true })).toBe('wide')
    expect(colour(style, { matches: (query) => query === dark })).toBe('dark')
    const nested = rule([
      { value: 'both', condition: 0, media: { ...wide, id: 4 }, mediaCount: 2 },
      { value: 'wide', condition: 0, media: wide },
    ])
    expect(colour(nested, { matches: () => true })).toBe('both')
  })

  test('::placeholder values are a separate target: the element ignores them, the placeholder has no default', () => {
    const style = rule([
      { value: 'gray', condition: CONDITION_PLACEHOLDER },
      { value: 'hover', condition: STATE_HOVER },
    ])
    expect(colour(style, { state: STATE_HOVER })).toBe('hover')
    expect(colour(style, {})).toBe('default')
    expect(colour(style, { placeholder: true })).toBe('gray')
    expect(colour(rule([{ value: 'hover', condition: STATE_HOVER }]), { placeholder: true })).toBeUndefined()
  })

  test('a NaN variant is an explicit none, and null produces no variant at all', () => {
    const style = createRule(31, [{ slot: 'transform', value: 'rotate' }], [{ slot: 'transform', value: Number.NaN, condition: STATE_HOVER }])
    const value = resolved([style], { state: STATE_HOVER })[id('transform')]
    expect(Number.isNaN(value)).toBe(true)
    expect(resolved([style])[id('transform')]).toBe('rotate')
  })
})

describe('dynamic rules (B: shape fixed at build time, only values change)', () => {
  const rem = createDynamicRule(40, [{ slot: 'width', unit: UnitTag.Rem }, { slot: 'height', unit: UnitTag.Percent }], (w: number) => [w, w * 2])

  test('the unit tags are in the shared slot words and never change per call', () => {
    const a = rem(1)
    const b = rem(3)
    expect(a.slots).toBe(b.slots)
    expect(a.slots.map((word) => (word >> 8) & 0xf)).toEqual([UnitTag.Rem, UnitTag.Percent])
    expect(b.values).toEqual([3, 6])
    expect(checkRule(a)).toEqual([])
  })

  test('the function id, the slots array and the arguments decide equality; no value is looked at', () => {
    expect(sameDynamicRule(rem(1), rem(1))).toBe(true)
    expect(sameDynamicRule(rem(1), rem(2))).toBe(false)
  })

  test('a string argument for a colour or a keyword', () => {
    const paint = createDynamicRule(41, [{ slot: 'flexDirection' }, { slot: 'backgroundColor' }], (direction: 'row' | 'column', colour: string) => [direction === 'row' ? 1 : 0, colour === 'red' ? 0xff0000ff : Number.NaN])
    expect(paint('row', 'red').values).toEqual([1, 0xff0000ff])
    expect(sameDynamicRule(paint('row', 'red'), paint('row', 'red'))).toBe(true)
    expect(sameDynamicRule(paint('row', 'red'), paint('column', 'red'))).toBe(false)
  })

  test('constant variants are shared by every call', () => {
    const hover = createDynamicRule(42, [{ slot: 'width' }], (w: number) => [w], { variants: [{ slot: 'width', value: 5, condition: STATE_HOVER }] })
    expect(hover(1).variants).toBe(hover(2).variants)
    expect(checkRule(hover(1))).toEqual([])
    expect(resolved([hover(1)], { state: STATE_HOVER })[id('width')]).toBe(5)
  })

  test('variant values that use an argument are rebuilt per call, with the same slot words and order', () => {
    const hover = createDynamicRule(43, [{ slot: 'width' }], (w: number) => [w], {
      variants: [
        { slot: 'width', value: (w: number) => w + 1, condition: STATE_HOVER },
        { slot: 'width', value: 100, condition: STATE_ACTIVE },
      ],
    })
    const a = hover(10)
    const b = hover(20)
    expect(a.variants).not.toBe(b.variants)
    expect(a.variants?.map((variant) => variant.slot)).toEqual(b.variants?.map((variant) => variant.slot))
    expect(a.variants?.map((variant) => variant.value)).toEqual([11, 100])
    expect(b.variants?.map((variant) => variant.value)).toEqual([21, 100])
    expect(checkRule(a)).toEqual([])
    expect(resolved([b], { state: STATE_HOVER })[id('width')]).toBe(21)
    expect(sameDynamicRule(hover(10), hover(10))).toBe(true)
  })

  test('the slots of a dynamic rule are in priority order, a value count that does not match throws', () => {
    expect(() => createDynamicRule(44, [{ slot: 'width' }, { slot: 'marginTop', shorthand: 'margin' }], (w: number) => [w, w])).toThrow('ascending slotPriority')
    const bad = createDynamicRule(45, [{ slot: 'width' }], (w: number) => [w, w])
    expect(() => bad(1)).toThrow('computed 2 values for 1 slots')
  })

  test('hasDynamic is set on every call and no other flag changes between calls', () => {
    expect(rem(1).flags & FLAG_IS_DYNAMIC).toBe(FLAG_IS_DYNAMIC)
    expect(rem(1).flags).toBe(rem(99).flags)
  })
})
