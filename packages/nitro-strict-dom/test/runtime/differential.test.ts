import { afterEach, expect, test } from 'bun:test'
import {
  COLOR_CURRENT,
  STATE_ACTIVE,
  STATE_HOVER,
  UnitTag,
  ValueKind,
  VarKind,
  type CompiledRule,
  type CompiledTheme,
  type MediaQuery,
  type UnitTagValue,
  type VarRef,
} from '../../src/shared/format'
import { slotId, type SlotName } from '../../src/shared/properties'
import { createDynamicRule, createRule, mergeRules, resolveStyle, type RuleEntry, type VariantEntry } from '../../src/shared/rules'
import { encodeVarValue, resolveVariable, themeScope, type VarScope } from '../../src/shared/vars'
import { environment, matchesQuery } from '../../src/native/runtime/environment'
import { Inherited, resetScopeCache, scopeFor } from '../../src/native/runtime/scope'
import { APPLIED, INHERITED_INDEX, INHERITED_SLOTS } from '../../src/native/runtime/tables'
import { style, tags } from './harness'
import * as rules from './rules'

// The runtime against the reference functions of the contract (`mergeRules`, `resolveStyle`, `themeScope`, `resolveVariable`,
// `encodeVarValue`) on random input, going the way a flush goes: `mergedFor` with its cache over nested arrays and the tag's
// rule, the scope of the themes, the inherited values, and then the shared, the per-colour or the per-element resolution.
// What the test adds to the reference is only the arithmetic of format.ts for relative units and `currentcolor`, and the
// default border colour.

const initial = { ...environment }
afterEach(() => {
  Object.assign(environment, initial)
})

type Random = () => number
function generator(seed: number): Random {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}
function pick<T>(next: Random, list: readonly T[]): T {
  const value = list[Math.floor(next() * list.length)]
  if (value === undefined) throw new Error('empty list')
  return value
}

//#region variables, themes and media

const wide: MediaQuery = rules.minWidth(500, 7101)
const queries = [rules.dark, wide]

const ink = rules.colorVar(500, 0x111111ff, [{ media: rules.dark, value: 0xeeeeeeff }])
const accent = rules.colorVar(501, COLOR_CURRENT)
const gap = rules.defineVar(502, VarKind.Length, 2, UnitTag.Em)
const edge = rules.defineVar(503, VarKind.Length, 1.5, UnitTag.Rem, [{ media: wide, value: 10, unit: UnitTag.Vw }])
const fade = rules.defineVar(504, VarKind.Number, 0.5)
const colorGroup = [ink, accent]
const sizeGroup = [gap, edge, fade]
const themes: readonly CompiledTheme[] = [
  rules.theme(600, [{ variable: ink, value: 0xff0000ff }, { variable: accent, value: 0x00ff00ff }], colorGroup),
  rules.theme(601, [{ variable: accent, value: 0x0000ffff, conditions: [{ media: rules.dark, value: COLOR_CURRENT }] }], colorGroup),
  rules.theme(602, [{ variable: gap, value: 12 }], sizeGroup),
  rules.theme(603, [{ variable: fade, value: 0.25 }, { variable: edge, value: 3, unit: UnitTag.Em }], sizeGroup),
]

//#endregion

//#region random rules

interface Shape {
  slot: SlotName
  shorthands: readonly string[]
  /** Values: a number with a unit, or a variable. */
  values: readonly (readonly [number, UnitTagValue] | VarRef)[]
}
const lengths: readonly (readonly [number, UnitTagValue])[] = [
  [10, UnitTag.Points],
  [50, UnitTag.Percent],
  [2, UnitTag.Em],
  [1.5, UnitTag.Rem],
  [10, UnitTag.Vw],
  [20, UnitTag.Vh],
  [5, UnitTag.Vmin],
  [5, UnitTag.Vmax],
]
const colors: readonly (readonly [number, UnitTagValue] | VarRef)[] = [
  [0xff0000ff, UnitTag.Points],
  [0x00ff00ff, UnitTag.Points],
  [COLOR_CURRENT, UnitTag.Points],
  rules.ref(ink),
  rules.ref(accent),
]
const lengthsAndVars = [...lengths, rules.ref(gap), rules.ref(edge)]
const POOL: readonly Shape[] = [
  { slot: 'width', shorthands: [], values: [...lengthsAndVars, [0, UnitTag.Auto]] },
  { slot: 'height', shorthands: [], values: lengthsAndVars },
  { slot: 'marginTop', shorthands: ['margin', 'marginBlock'], values: lengthsAndVars },
  { slot: 'marginLeft', shorthands: ['margin'], values: lengths },
  { slot: 'marginInlineStart', shorthands: ['marginInline'], values: lengthsAndVars },
  { slot: 'paddingLeft', shorthands: ['padding'], values: lengths },
  { slot: 'paddingInlineEnd', shorthands: ['paddingInline'], values: lengths },
  { slot: 'opacity', shorthands: [], values: [[0.25, UnitTag.Points], [1, UnitTag.Points], rules.ref(fade)] },
  { slot: 'backgroundColor', shorthands: [], values: colors },
  { slot: 'borderTopWidth', shorthands: ['borderWidth'], values: [[1, UnitTag.Points], [0, UnitTag.Points], [2, UnitTag.Points]] },
  { slot: 'borderLeftWidth', shorthands: ['borderWidth'], values: [[1, UnitTag.Points], [3, UnitTag.Points]] },
  { slot: 'borderTopColor', shorthands: ['borderColor'], values: colors },
  { slot: 'color', shorthands: [], values: colors },
  { slot: 'fontSize', shorthands: [], values: [[10, UnitTag.Points], [20, UnitTag.Points], [2, UnitTag.Em], [1.5, UnitTag.Rem], rules.ref(gap)] },
]

function valueOf(chosen: readonly [number, UnitTagValue] | VarRef): { value: unknown; unit?: UnitTagValue } {
  return Array.isArray(chosen) ? { value: chosen[0], unit: chosen[1] as UnitTagValue } : { value: chosen }
}

/** `plain` makes rules the runtime can share between elements, or share per colour: numbers only, no relative unit or variable. */
function randomRule(next: Random, id: number, plain: boolean): CompiledRule {
  const used = new Set<string>()
  const entries: RuleEntry[] = []
  const variants: VariantEntry[] = []
  const count = 1 + Math.floor(next() * 4)
  const choose = (shape: Shape) => {
    const values = plain ? shape.values.filter((value) => Array.isArray(value) && (value[1] === UnitTag.Points || value[1] === UnitTag.Percent)) : shape.values
    return valueOf(pick(next, values))
  }
  for (let index = 0; index < count; index++) {
    const shape = pick(next, POOL)
    if (plain && (shape.slot === 'marginInlineStart' || shape.slot === 'paddingInlineEnd')) continue
    const shorthand = shape.shorthands.length > 0 && next() < 0.4 ? pick(next, shape.shorthands) : undefined
    const key = `${shape.slot}/${shorthand ?? ''}`
    if (used.has(key)) continue
    used.add(key)
    const source = shorthand === undefined ? {} : { shorthand: shorthand as 'margin' }
    entries.push({ slot: shape.slot, ...(next() < 0.1 ? { value: Number.NaN } : choose(shape)), ...source })
    if (next() < 0.35) {
      const media = !plain && next() < 0.5 ? pick(next, queries) : undefined
      const condition = media !== undefined && next() < 0.5 ? 0 : pick(next, [STATE_HOVER, STATE_ACTIVE, STATE_HOVER | STATE_ACTIVE])
      variants.push({ slot: shape.slot, ...choose(shape), condition: condition, ...(media === undefined ? {} : { media: media }), ...source })
    }
  }
  return createRule(id, entries, variants.length === 0 ? undefined : variants)
}

const marginShorthand = { shorthand: 'margin' } as const
const dynamic = [
  createDynamicRule(900001, [{ slot: 'width' }], (width: number) => [width]),
  createDynamicRule(900002, [{ slot: 'height', unit: UnitTag.Em }], (height: number) => [height / 10]),
  createDynamicRule(900003, [{ slot: 'marginTop', ...marginShorthand }, { slot: 'marginLeft', ...marginShorthand }], (margin: number) => [margin, margin + 1]),
  createDynamicRule(900004, [{ slot: 'backgroundColor' }, { slot: 'color' }], (color: number) => [color, 0x445566ff]),
]

//#endregion

//#region the reference

interface Element {
  readonly state: number
  readonly rtl: boolean
  readonly parentColor: number
  readonly parentFontSize: number
}

function toPoints(value: number, unit: number, fontSize: number): [number, number] {
  const { width, height, fontScale } = environment
  switch (unit) {
    case UnitTag.Rem:
      return [value * 16 * fontScale, UnitTag.Points]
    case UnitTag.Em:
      return [value * fontSize, UnitTag.Points]
    case UnitTag.Vw:
      return [(value / 100) * width, UnitTag.Points]
    case UnitTag.Vh:
      return [(value / 100) * height, UnitTag.Points]
    case UnitTag.Vmin:
      return [(value / 100) * Math.min(width, height), UnitTag.Points]
    case UnitTag.Vmax:
      return [(value / 100) * Math.max(width, height), UnitTag.Points]
    case UnitTag.Auto:
      return [0, unit]
    default:
      return [value, unit]
  }
}

function reference(list: readonly CompiledRule[], themeList: readonly CompiledTheme[], element: Element) {
  const scope: VarScope | undefined = themeList.length === 0 ? undefined : themeScope(undefined, themeList)
  const resolved = resolveStyle(mergeRules(list), { state: element.state, rtl: element.rtl, matches: matchesQuery })
  /** The value of a slot after variables: a number and its unit, or nothing. */
  const read = (id: number): [number, number] | undefined => {
    const result = resolved.get(id)
    if (result === undefined) return undefined
    let { value, unit }: { value: unknown; unit: number } = result
    if (typeof value === 'object' && value !== null && (value as VarRef).k === ValueKind.Var) {
      const variable = value as VarRef
      const encoded = encodeVarValue(id, variable.def.kind, resolveVariable(variable, scope, matchesQuery))
      if (encoded === undefined) return undefined
      value = encoded.value
      unit = encoded.unit
    }
    return typeof value === 'number' && !Number.isNaN(value) ? [value, unit] : undefined
  }
  const size = read(slotId('fontSize'))
  const fontSize = size === undefined ? element.parentFontSize : toPoints(size[0], size[1], element.parentFontSize)[0]
  const own = read(slotId('color'))
  const color = own === undefined || own[0] === COLOR_CURRENT ? element.parentColor : own[0]
  const slots = new Map<number, [number, number]>()
  for (const id of resolved.keys()) {
    if (APPLIED[id] !== 1) continue
    const value = read(id)
    if (value === undefined) continue
    const isColor = COLOR_SLOTS.has(id)
    slots.set(id, isColor ? [value[0] === COLOR_CURRENT ? color : value[0], UnitTag.Points] : toPoints(value[0], value[1], fontSize))
  }
  // A border with a width and no colour takes `color`.
  const sides = ['Top', 'Right', 'Bottom', 'Left'] as const
  for (const side of sides) {
    const width = slots.get(slotId(`border${side}Width`))
    const colorSlot = slotId(`border${side}Color`)
    if (width !== undefined && width[0] > 0 && !slots.has(colorSlot)) slots.set(colorSlot, [color, UnitTag.Points])
  }
  return { slots: slots, color: color, fontSize: fontSize }
}
const COLOR_SLOTS = new Set((['backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor'] as const).map(slotId))

//#endregion

/** What `flushElement` does with a declared style, short of writing it. */
function runtime(declared: unknown, tag: CompiledRule | null, element: Element) {
  const merged = style.mergedFor(declared as never, tag)
  const state = element.state & merged.stateMask
  const values = new Array<unknown>(INHERITED_SLOTS.length).fill(undefined)
  const units = new Array<number>(INHERITED_SLOTS.length).fill(0)
  values[INHERITED_INDEX[slotId('color')] ?? -1] = element.parentColor
  values[INHERITED_INDEX[slotId('fontSize')] ?? -1] = element.parentFontSize
  values[INHERITED_INDEX[slotId('direction')] ?? -1] = element.rtl ? 1 : 0
  style.context.scope = merged.themes === null ? null : scopeFor(null, merged.themes)
  const inherited = style.computeInherited(merged, state, new Inherited(values, units))
  let resolved
  let path: 'shared' | 'color' | 'element'
  if (merged.shared) {
    path = 'shared'
    resolved = merged.resolveShared(state)
  } else if (merged.colorOnly) {
    path = 'color'
    resolved = merged.resolveForColor(state, style.context.color)
  } else {
    path = 'element'
    style.context.rtl = inherited.direction === 1
    resolved = style.resolveEntries(merged, state, true)
  }
  const slots = new Map<number, [number, number]>()
  resolved.slots.forEach((word, index) => slots.set(word & 0xff, [resolved.values[index] ?? 0, (word >> 8) & 0xf]))
  return { slots: slots, color: inherited.color, fontSize: inherited.fontSize, path: path }
}

/** The rules and themes as a style an author could write: nested arrays with the empty values in between. */
function nest(next: Random, entries: readonly (CompiledRule | CompiledTheme)[]): unknown {
  const out: unknown[] = []
  let index = 0
  while (index < entries.length) {
    if (next() < 0.15) out.push(pick(next, [false, null]))
    if (next() < 0.3) {
      const length = 1 + Math.floor(next() * (entries.length - index))
      out.push(nest(next, entries.slice(index, index + length)))
      index += length
    } else {
      out.push(entries[index])
      index++
    }
  }
  return out.length === 1 && next() < 0.5 ? out[0] : out
}

test('the runtime gives what the reference gives for random styles, elements and environments', () => {
  style.resetMergeCache()
  resetScopeCache()
  const next = generator(20261207)
  // A pool, so that the same sequences come back and the caches are hit with other elements.
  const plainRules = Array.from({ length: 12 }, (_, index) => randomRule(next, 20000 + index, true))
  const anyRules = Array.from({ length: 60 }, (_, index) => randomRule(next, 30000 + index, false))
  const tagRules = [null, null, null, tags.tagRuleOf(tags.indexOfTag('button')), tags.tagRuleOf(tags.indexOfTag('hr'))]
  const paths = { shared: 0, color: 0, element: 0 }
  let themed = 0
  let dynamicSequences = 0
  const styles: { declared: unknown; tag: CompiledRule | null; list: CompiledRule[]; themes: CompiledTheme[] }[] = []
  for (let round = 0; round < 400; round++) {
    const plain = next() < 0.4
    const entries: (CompiledRule | CompiledTheme)[] = []
    const length = 1 + Math.floor(next() * 3)
    for (let index = 0; index < length; index++) {
      if (!plain && next() < 0.2) {
        entries.push(pick(next, dynamic)(1 + Math.floor(next() * 40)))
        dynamicSequences++
      } else entries.push(pick(next, plain ? plainRules : anyRules))
      if (!plain && next() < 0.15) entries.push(pick(next, themes))
    }
    const list = entries.filter((entry): entry is CompiledRule => (entry as CompiledTheme).k !== ValueKind.Theme)
    const themeList = entries.filter((entry): entry is CompiledTheme => (entry as CompiledTheme).k === ValueKind.Theme)
    if (themeList.length > 0) themed++
    const tag = pick(next, tagRules)
    styles.push({ declared: nest(next, entries), tag: tag, list: tag === null ? list : [tag, ...list], themes: themeList })
  }
  let compared = 0
  // Twice over all styles, so that the second pass finds everything cached.
  for (let pass = 0; pass < 2; pass++) {
    for (const [round, item] of styles.entries()) {
      for (let sample = 0; sample < 4; sample++) {
        environment.colorScheme = next() < 0.5 ? 0 : 1
        environment.width = pick(next, [320, 800])
        environment.height = pick(next, [480, 700])
        environment.fontScale = pick(next, [1, 1.5])
        const element: Element = {
          state: pick(next, [0, STATE_HOVER, STATE_ACTIVE, STATE_HOVER | STATE_ACTIVE]),
          rtl: next() < 0.5,
          parentColor: pick(next, [0x000000ff, 0xabcdefff]),
          parentFontSize: pick(next, [10, 16]),
        }
        const actual = runtime(item.declared, item.tag, element)
        const expected = reference(item.list, item.themes, element)
        paths[actual.path]++
        const message = JSON.stringify({ pass: pass, round: round, sample: sample, element: element, environment: environment, path: actual.path })
        expect({ color: actual.color, fontSize: actual.fontSize }, message).toEqual({ color: expected.color, fontSize: expected.fontSize })
        expect(Object.fromEntries(actual.slots), message).toEqual(Object.fromEntries(expected.slots))
        compared++
      }
    }
  }
  expect(compared).toBe(400 * 2 * 4)
  // Every path and kind of input was really exercised.
  expect(paths.shared).toBeGreaterThan(100)
  expect(paths.color).toBeGreaterThan(100)
  expect(paths.element).toBeGreaterThan(1000)
  expect(themed).toBeGreaterThan(30)
  expect(dynamicSequences).toBeGreaterThan(30)
})
