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

//#region variables, themes and media

import {
  MediaFeature,
  MediaInput,
  MediaOp,
  ValueKind,
  VarKind,
  type CompiledTheme,
  type MediaQuery,
  type VarDefinition,
  type VarKindValue,
  type VarRef,
  type VarValue,
} from '../../src/shared/format'

export const dark: MediaQuery = {
  id: 7001,
  inputs: MediaInput.ColorScheme,
  alternatives: [{ not: false, terms: [{ feature: MediaFeature.PrefersColorScheme, op: MediaOp.Eq, value: 1 }] }],
}
export function minWidth(points: number, queryId = 7002): MediaQuery {
  return {
    id: queryId,
    inputs: MediaInput.Size,
    alternatives: [{ not: false, terms: [{ feature: MediaFeature.Width, op: MediaOp.Min, value: points }] }],
  }
}

/** A variable as `css.defineVars` compiles it. */
export function defineVar(variableId: number, kind: VarKindValue, value: unknown, unit: number = UnitTag.Points, conditions?: { media: MediaQuery; value: unknown; unit?: number }[]): VarDefinition {
  return Object.freeze({
    k: ValueKind.VarDefinition,
    id: variableId,
    kind: kind,
    default: { value: value, unit: unit } as VarValue,
    ...(conditions === undefined ? {} : { conditions: conditions.map((entry) => ({ media: entry.media, value: { value: entry.value, unit: entry.unit ?? UnitTag.Points } as VarValue })) }),
  } as VarDefinition)
}
export function colorVar(variableId: number, value: number, conditions?: { media: MediaQuery; value: number }[]): VarDefinition {
  return defineVar(variableId, VarKind.Color, value, UnitTag.Points, conditions)
}
export function ref(def: VarDefinition): VarRef {
  return Object.freeze({ k: ValueKind.Var, id: def.id, def: def })
}
/** A theme as `css.createTheme` compiles it. */
export function theme(themeId: number, overrides: { variable: VarDefinition; value: unknown; unit?: number; conditions?: { media: MediaQuery; value: unknown }[] }[], group?: VarDefinition[]): CompiledTheme {
  return Object.freeze({
    k: ValueKind.Theme,
    id: themeId,
    // Without a group given, the group is what the theme overrides.
    group: group ?? overrides.map((entry) => entry.variable),
    overrides: overrides.map((entry) => ({
      id: entry.variable.id,
      default: { value: entry.value, unit: entry.unit ?? UnitTag.Points } as VarValue,
      ...(entry.conditions === undefined ? {} : { conditions: entry.conditions.map((condition) => ({ media: condition.media, value: { value: condition.value, unit: UnitTag.Points } as VarValue })) }),
    })),
  }) as CompiledTheme
}

//#endregion
