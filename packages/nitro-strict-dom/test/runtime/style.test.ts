import { beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { STATE_ACTIVE, STATE_HOVER, type CompiledRule } from '../../src/shared/format'
import { slotId, SLOT_TABLE, type SlotName } from '../../src/shared/properties'
import { createRule, mergeRules, resolveStyle, type RuleEntry, type VariantEntry } from '../../src/shared/rules'
import { style, tags } from './harness'
import * as rules from './rules'

beforeEach(() => {
  style.resetMergeCache()
  style.resetStats()
})

//#region the const enum of apply.ts

test('the slot ids written in apply.ts are the contract ids', () => {
  const source = readFileSync(join(import.meta.dir, '../../src/native/runtime/apply.ts'), 'utf8')
  const block = /export const enum Slot \{([\s\S]*?)\n\}/.exec(source)
  if (block === null) throw new Error('no Slot enum')
  const entries = [...(block[1] ?? '').matchAll(/^\s*(\w+) = (\d+),?$/gm)]
  expect(entries.length).toBeGreaterThan(40)
  const names = new Map<string, number>(SLOT_TABLE.map((entry, id) => [entry.name, id]))
  const aliases: Record<string, string> = { TopLeftRadius: 'borderTopLeftRadius', TopRightRadius: 'borderTopRightRadius', BottomRightRadius: 'borderBottomRightRadius', BottomLeftRadius: 'borderBottomLeftRadius' }
  for (const [, member, value] of entries) {
    if (member === undefined) continue
    const name = aliases[member] ?? member.charAt(0).toLowerCase() + member.slice(1)
    expect(names.get(name), member).toBe(Number(value))
  }
})

//#endregion

//#region differential test against the reference

function generator(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

interface Shape {
  slot: SlotName
  /** Shorthands that can produce it, by the name `createRule` takes. */
  shorthands: readonly string[]
  values: readonly number[]
  unit?: number
}
const POOL: readonly Shape[] = [
  { slot: 'width', shorthands: [], values: [10, 20, 30] },
  { slot: 'marginTop', shorthands: ['margin', 'marginBlock'], values: [1, 2, 3] },
  { slot: 'marginLeft', shorthands: ['margin'], values: [4, 5, 6] },
  { slot: 'marginInlineStart', shorthands: ['marginInline'], values: [7, 8, 9] },
  { slot: 'marginInlineEnd', shorthands: ['marginInline'], values: [10, 11] },
  { slot: 'paddingLeft', shorthands: ['padding'], values: [2, 3] },
  { slot: 'paddingInlineStart', shorthands: ['paddingInline'], values: [5, 6] },
  { slot: 'opacity', shorthands: [], values: [0.25, 0.5, 1] },
  { slot: 'backgroundColor', shorthands: [], values: [0xff0000ff, 0x00ff00ff, Number.NaN] },
  { slot: 'flexGrow', shorthands: [], values: [0, 1, 2] },
  { slot: 'borderTopWidth', shorthands: ['borderWidth', 'borderBlockWidth'], values: [1, 2] },
  { slot: 'top', shorthands: ['inset'], values: [3, 4] },
]
const CONDITIONS = [STATE_HOVER, STATE_ACTIVE, STATE_HOVER | STATE_ACTIVE]

function randomRule(next: () => number, id: number): CompiledRule {
  const used = new Set<string>()
  const entries: RuleEntry[] = []
  const count = 1 + Math.floor(next() * 4)
  for (let index = 0; index < count; index++) {
    const shape = POOL[Math.floor(next() * POOL.length)]
    if (shape === undefined) continue
    const shorthand = shape.shorthands.length > 0 && next() < 0.5 ? shape.shorthands[Math.floor(next() * shape.shorthands.length)] : undefined
    const key = `${shape.slot}/${shorthand ?? ''}`
    if (used.has(key)) continue
    used.add(key)
    const value = shape.values[Math.floor(next() * shape.values.length)] ?? 0
    entries.push({ slot: shape.slot, value: next() < 0.15 ? Number.NaN : value, ...(shorthand === undefined ? {} : { shorthand: shorthand as 'margin' }) })
  }
  const variants: VariantEntry[] = []
  for (const entry of entries) {
    if (next() < 0.4) {
      const shape = POOL.find((candidate) => candidate.slot === entry.slot)
      variants.push({
        slot: entry.slot,
        value: shape?.values[Math.floor(next() * shape.values.length)] ?? 0,
        condition: CONDITIONS[Math.floor(next() * CONDITIONS.length)] ?? STATE_HOVER,
        ...(entry.shorthand === undefined ? {} : { shorthand: entry.shorthand }),
      })
    }
  }
  return createRule(id, entries, variants.length === 0 ? undefined : variants)
}

test('the runtime resolves any sequence of rules to what the reference does', () => {
  const next = generator(20260612)
  let compared = 0
  for (let round = 0; round < 600; round++) {
    const list: CompiledRule[] = []
    const length = 1 + Math.floor(next() * 4)
    for (let index = 0; index < length; index++) list.push(randomRule(next, 100 + index + round * 10))
    const merged = style.buildMerged(list, [])
    for (const state of [0, STATE_HOVER, STATE_ACTIVE, STATE_HOVER | STATE_ACTIVE]) {
      for (const rtl of [false, true]) {
        style.context.rtl = rtl
        const resolved = style.resolveEntries(merged, state & merged.stateMask, true)
        const reference = resolveStyle(mergeRules(list), { state: state, rtl: rtl })
        const actual = new Map<number, [number, number]>()
        resolved.slots.forEach((word, index) => actual.set(word & 0xff, [resolved.values[index] ?? 0, (word >> 8) & 0xf]))
        const expected = new Map<number, [number, number]>()
        for (const [id, result] of reference) {
          if (typeof result.value !== 'number' || Number.isNaN(result.value)) continue
          // Only the slots the runtime writes.
          if (!appliedByRuntime(id)) continue
          expected.set(id, [result.value, result.unit])
        }
        // The default border colours the runtime adds for a border with no colour are not in the reference.
        for (const id of [...actual.keys()]) if (id >= 49 && id <= 52 && !expected.has(id)) actual.delete(id)
        expect(Object.fromEntries(actual), JSON.stringify({ round: round, state: state, rtl: rtl })).toEqual(Object.fromEntries(expected))
        // The shared resolution (a style that depends only on state, with a fast path for one without variants) gives the same.
        if (merged.shared && !rtl) {
          // A shared style gives up its entries once resolved, so it is resolved from a merge of its own.
          const shared = style.buildMerged(list, []).resolveShared(state & merged.stateMask)
          style.canonical(shared)
          style.canonical(resolved)
          expect({ slots: shared.slots, values: shared.values }, JSON.stringify({ shared: round, state: state })).toEqual({ slots: resolved.slots, values: resolved.values })
        }
        compared++
      }
    }
  }
  expect(compared).toBe(600 * 8)
})

function appliedByRuntime(id: number): boolean {
  return [slotId('width'), slotId('marginTop'), slotId('marginLeft'), slotId('marginRight'), slotId('paddingLeft'), slotId('paddingRight'), slotId('opacity'), slotId('backgroundColor'), slotId('flexGrow'), slotId('borderTopWidth'), slotId('top'), slotId('marginBottom'), slotId('borderBottomWidth')].includes(id)
}

//#endregion

//#region cache

test('a list of rows with the same three rules merges once, and a hot-updated rule with the same id merges again', () => {
  const sequence = [rules.card, rules.row, rules.grow]
  for (let row = 0; row < 1000; row++) style.mergedFor(sequence, null)
  expect(style.stats.merges).toBe(1)
  // A flat array of the same rules in a new array object still hits.
  style.mergedFor([rules.card, rules.row, rules.grow], null)
  expect(style.stats.merges).toBe(1)
  // The same id, other contents: not the same rule.
  const updated = createRule(rules.card.id, [{ slot: 'width', value: 999 }])
  const merged = style.mergedFor([updated, rules.row, rules.grow], null)
  expect(style.stats.merges).toBe(2)
  const resolved = merged.resolveShared(0)
  expect(resolved.values[resolved.slots.findIndex((word) => (word & 0xff) === slotId('width'))]).toBe(999)
})

test('dynamic rules stay out of the cache and compare by function id and arguments', () => {
  const first = rules.sized(10)
  const same = rules.sized(10)
  const other = rules.sized(11)
  expect(first === same).toBe(false)
  expect(style.sameStyle(first, same)).toBe(true)
  expect(style.sameStyle(first, other)).toBe(false)
  expect(style.sameStyle([rules.card, first], [rules.card, same])).toBe(true)
  expect(style.sameStyle([rules.card, first], [rules.card, other])).toBe(false)
  expect(style.sameStyle([rules.card, false, null], [rules.card, null, undefined])).toBe(true)
  style.mergedFor([rules.card, first], null)
  style.mergedFor([rules.card, same], null)
  // Both merged: nothing was cached.
  expect(style.stats.merges).toBe(2)
  // A static rule after a dynamic one is still found in the cache on its own.
  style.mergedFor(rules.card, null)
  style.mergedFor(rules.card, null)
  expect(style.stats.merges).toBe(3)
})

test('a shared resolved style is the same object for the same sequence and state', () => {
  const a = style.mergedFor(rules.hoverable, null)
  const b = style.mergedFor(rules.hoverable, null)
  expect(a).toBe(b)
  expect(a.resolveShared(0)).toBe(b.resolveShared(0))
  expect(a.resolveShared(STATE_HOVER)).toBe(b.resolveShared(STATE_HOVER))
  expect(a.resolveShared(STATE_HOVER)).not.toBe(a.resolveShared(0))
  expect(a.shared).toBe(true)
  expect(style.mergedFor(rules.sized(1), null).shared).toBe(false)
})

test('the writes between two shared resolved styles are cached on the target', () => {
  const merged = style.mergedFor(rules.hoverable, null)
  const idle = merged.resolveShared(0)
  const hovered = merged.resolveShared(STATE_HOVER)
  const first = style.cachedDiff(idle, hovered)
  expect(first).toBe(style.cachedDiff(idle, hovered))
  expect(first.slots.length).toBe(1)
  expect(first.values[0]).toBe(0x00ff00ff)
  // And back, where a slot the target does not have gets its initial value.
  const empty = style.EMPTY_RESOLVED
  const removed = style.diffResolved(hovered, empty)
  expect(removed.slots[0]).toBe(slotId('backgroundColor'))
  expect(Number.isNaN(removed.values[0])).toBe(true)
})

//#endregion

//#region tag rules

test('the tag rules are the contract defaults, and only the tags that have some get one', () => {
  const entries = (tag: string) => {
    const rule = tags.tagRuleOf(tags.indexOfTag(tag))
    if (rule === null) return null
    style.context.rtl = false
    style.context.color = 0x112233ff
    const resolved = style.resolveEntries(style.buildMerged([rule], []), 0, true)
    return Object.fromEntries(resolved.slots.map((word, index) => [SLOT_TABLE[word & 0xff]?.name, resolved.values[index]]))
  }
  expect(entries('div')).toBeNull()
  // `borderWidth: 1`, and the initial `border-color`, `currentcolor`.
  expect(entries('button')).toEqual({
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderLeftWidth: 1,
    borderTopColor: 0x112233ff,
    borderRightColor: 0x112233ff,
    borderBottomColor: 0x112233ff,
    borderLeftColor: 0x112233ff,
  })
  expect(entries('hr')).toEqual({ height: 1, backgroundColor: 0x000000ff })
})

//#endregion

//#region styles resolved for a first mount are not sorted

test('a shared style resolved without a sort diffs against another as if both were sorted', () => {
  const margin = { shorthand: 'margin' } as const
  // Priority order is not slot id order (shorthand entries come first), so the first resolution is out of order.
  const first = createRule(900, [
    { slot: 'marginTop', value: 2, ...margin },
    { slot: 'marginLeft', value: 2, ...margin },
    { slot: 'width', value: 40 },
    { slot: 'height', value: 16 },
    { slot: 'backgroundColor', value: 0x112233ff },
  ])
  const second = createRule(901, [
    { slot: 'marginTop', value: 2, ...margin },
    { slot: 'marginLeft', value: 4, ...margin },
    { slot: 'width', value: 40 },
    { slot: 'opacity', value: 0.5 },
  ])
  const from = style.buildMerged([first, createRule(902, [{ slot: 'flexGrow', value: 1 }])], []).resolveShared(0)
  const to = style.buildMerged([second, createRule(902, [{ slot: 'flexGrow', value: 1 }])], []).resolveShared(0)
  expect(from.sorted).toBe(false)
  const operations = style.diffResolved(from, to)
  const names = Object.fromEntries(operations.slots.map((word, index) => [SLOT_TABLE[word & 0xff]?.name, operations.values[index]]))
  // marginLeft changed, opacity is new, height and backgroundColor go back to their initial values, the rest is unchanged.
  expect(Object.keys(names).sort()).toEqual(['backgroundColor', 'height', 'marginLeft', 'opacity'])
  expect(names.marginLeft).toBe(4)
  expect(names.opacity).toBe(0.5)
  expect(from.sorted).toBe(true)
})

test('two entries for one physical slot take the priority walk, whichever way they were written', () => {
  const margin = { shorthand: 'margin' } as const
  // A shorthand margin and a longhand margin-top: the longhand wins whatever the order.
  const rule = createRule(903, [
    { slot: 'marginTop', value: 9 },
    { slot: 'marginTop', value: 2, ...margin },
    { slot: 'marginLeft', value: 2, ...margin },
  ])
  const resolved = style.buildMerged([rule], []).resolveShared(0)
  const result = Object.fromEntries(resolved.slots.map((word, index) => [SLOT_TABLE[word & 0xff]?.name, resolved.values[index]]))
  expect(result).toEqual({ marginTop: 9, marginLeft: 2 })
})

//#endregion
