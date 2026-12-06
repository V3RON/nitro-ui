import { CONDITION_PLACEHOLDER, STATE_ACTIVE, STATE_HOVER, UnitTag, type CompiledRule } from '../../src/shared/format'
import { createDynamicRule, createRule } from '../../src/shared/rules'

/** Compiled rules written by hand, with the builders of the contract (milestone 03 produces the same). */

let nextId = 1000
export function id(): number {
  return nextId++
}

export const card: CompiledRule = createRule(1, [
  { slot: 'width', value: 100 },
  { slot: 'height', value: 40 },
  { slot: 'backgroundColor', value: 0xff0000ff },
])
export const row: CompiledRule = createRule(2, [
  { slot: 'flexDirection', value: 1 },
  { slot: 'flexGrow', value: 1 },
])
export const grow: CompiledRule = createRule(3, [{ slot: 'flexGrow', value: 2 }])
export const percent: CompiledRule = createRule(4, [{ slot: 'width', value: 50, unit: UnitTag.Percent }])
export const hoverable: CompiledRule = createRule(
  5,
  [{ slot: 'backgroundColor', value: 0x0000ffff }],
  [{ slot: 'backgroundColor', value: 0x00ff00ff, condition: STATE_HOVER }],
)
export const pressable: CompiledRule = createRule(
  6,
  [{ slot: 'backgroundColor', value: 0x0000ffff }, { slot: 'opacity', value: 1 }],
  [
    { slot: 'backgroundColor', value: 0x00ff00ff, condition: STATE_HOVER },
    { slot: 'opacity', value: 0.5, condition: STATE_ACTIVE },
  ],
)
export const placeholderOnly: CompiledRule = createRule(7, [{ slot: 'opacity', value: 1 }], [{ slot: 'opacity', value: 0.2, condition: CONDITION_PLACEHOLDER }])

/** `(width) => ({ width })` as the compiler emits it. */
export const sized = createDynamicRule(8, [{ slot: 'width' }], (width: number) => [width])
/** `(color: Color) => ({ backgroundColor: color })` with a hand-made colour encoding. */
export const tinted = createDynamicRule(9, [{ slot: 'backgroundColor' }], (color: number) => [color])

export function rule(entries: Parameters<typeof createRule>[1], variants?: Parameters<typeof createRule>[2]): CompiledRule {
  return createRule(id(), entries, variants)
}
