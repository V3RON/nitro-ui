// Compiled rules written by hand with the builders of the contract (milestone 03 produces the same).
import {
  CONDITION_PLACEHOLDER,
  MediaFeature,
  MediaInput,
  MediaOp,
  STATE_ACTIVE,
  STATE_HOVER,
  UnitTag,
  ValueKind,
  VarKind,
  createDynamicRule,
  createRule,
  type CompiledRule,
  type CompiledTheme,
  type MediaQuery,
  type VarDefinition,
  type VarRef,
} from 'nitro-strict-dom/shared'

const borderWidth = { shorthand: 'borderWidth' } as const
const borderColor = { shorthand: 'borderColor' } as const
const borderRadius = { shorthand: 'borderRadius' } as const
const padding = { shorthand: 'padding' } as const

/** 120 by 48 box with a row layout, padding, a border and paint: the same values as the `View` reference in the tests. */
export const card: CompiledRule = createRule(1, [
  { slot: 'width', value: 120 },
  { slot: 'height', value: 48 },
  { slot: 'marginBottom', value: 4 },
  { slot: 'paddingTop', value: 8, ...padding },
  { slot: 'paddingRight', value: 8, ...padding },
  { slot: 'paddingBottom', value: 8, ...padding },
  { slot: 'paddingLeft', value: 8, ...padding },
  { slot: 'flexDirection', value: 1 },
  { slot: 'alignItems', value: 4 },
  { slot: 'justifyContent', value: 3 },
  { slot: 'columnGap', value: 6 },
  { slot: 'borderTopWidth', value: 1, ...borderWidth },
  { slot: 'borderRightWidth', value: 1, ...borderWidth },
  { slot: 'borderBottomWidth', value: 1, ...borderWidth },
  { slot: 'borderLeftWidth', value: 1, ...borderWidth },
  { slot: 'borderTopColor', value: 0xffffffff, ...borderColor },
  { slot: 'borderRightColor', value: 0xffffffff, ...borderColor },
  { slot: 'borderBottomColor', value: 0xffffffff, ...borderColor },
  { slot: 'borderLeftColor', value: 0xffffffff, ...borderColor },
  { slot: 'backgroundColor', value: 0x104060ff },
  { slot: 'opacity', value: 0.9 },
  { slot: 'borderTopLeftRadius', value: 8, ...borderRadius },
  { slot: 'borderTopRightRadius', value: 8, ...borderRadius },
  { slot: 'borderBottomRightRadius', value: 8, ...borderRadius },
  { slot: 'borderBottomLeftRadius', value: 8, ...borderRadius },
])
export const row: CompiledRule = createRule(2, [{ slot: 'height', value: 16 }])
export const base: CompiledRule = createRule(3, [
  { slot: 'backgroundColor', value: 0x104060ff },
  { slot: 'borderTopWidth', value: 1, ...borderWidth },
  { slot: 'borderRightWidth', value: 1, ...borderWidth },
  { slot: 'borderBottomWidth', value: 1, ...borderWidth },
  { slot: 'borderLeftWidth', value: 1, ...borderWidth },
])
export const size: CompiledRule = createRule(4, [
  { slot: 'width', value: 120 },
  { slot: 'height', value: 48 },
])
export const tone: CompiledRule = createRule(5, [{ slot: 'opacity', value: 0.9 }])
export const half: CompiledRule = createRule(6, [
  { slot: 'width', value: 50, unit: UnitTag.Percent },
  { slot: 'height', value: 20 },
])
export const hoverable: CompiledRule = createRule(
  7,
  [
    { slot: 'backgroundColor', value: 0x104060ff },
    { slot: 'height', value: 40 },
  ],
  [{ slot: 'backgroundColor', value: 0x306080ff, condition: STATE_HOVER }],
)
export const hoverGrows: CompiledRule = createRule(8, [{ slot: 'height', value: 40 }], [{ slot: 'height', value: 60, condition: STATE_HOVER }])
export const pressable: CompiledRule = createRule(9, [{ slot: 'opacity', value: 1 }], [{ slot: 'opacity', value: 0.5, condition: STATE_ACTIVE }])
export const placeholderOnly: CompiledRule = createRule(10, [{ slot: 'opacity', value: 1 }], [{ slot: 'opacity', value: 0.2, condition: CONDITION_PLACEHOLDER }])
export const rowInitial: CompiledRule = createRule(11, [
  { slot: 'height', value: 10 },
  { slot: 'backgroundColor', value: 0x104060ff },
])
export const rowUpdated: CompiledRule = createRule(11, [
  { slot: 'height', value: 20 },
  { slot: 'backgroundColor', value: 0x306080ff },
  { slot: 'opacity', value: 0.5 },
])
export const sized = createDynamicRule(12, [{ slot: 'width' }], (width: number) => [width])
export const none: CompiledRule = createRule(13, [{ slot: 'display', value: 1 }])
export const rounded: CompiledRule = createRule(
  14,
  [
    { slot: 'height', value: 40 },
    { slot: 'borderTopLeftRadius', value: 0, ...borderRadius },
    { slot: 'borderTopRightRadius', value: 0, ...borderRadius },
    { slot: 'borderBottomRightRadius', value: 0, ...borderRadius },
    { slot: 'borderBottomLeftRadius', value: 0, ...borderRadius },
  ],
  [
    { slot: 'borderTopLeftRadius', value: 12, condition: STATE_HOVER, ...borderRadius },
    { slot: 'borderTopRightRadius', value: 12, condition: STATE_HOVER, ...borderRadius },
    { slot: 'borderBottomRightRadius', value: 12, condition: STATE_HOVER, ...borderRadius },
    { slot: 'borderBottomLeftRadius', value: 12, condition: STATE_HOVER, ...borderRadius },
  ],
)
/** Reads the viewport, so an element with it registers for environment changes. */
export const reads: CompiledRule = createRule(15, [{ slot: 'minWidth', value: 10, unit: UnitTag.Vw }])
export const clip: CompiledRule = createRule(16, [
  { slot: 'overflowX', value: 1, shorthand: 'overflow' },
  { slot: 'overflowY', value: 1, shorthand: 'overflow' },
  { slot: 'width', value: 40 },
  { slot: 'height', value: 40 },
])

export const dark: MediaQuery = {
  id: 7001,
  inputs: MediaInput.ColorScheme,
  alternatives: [{ not: false, terms: [{ feature: MediaFeature.PrefersColorScheme, op: MediaOp.Eq, value: 1 }] }],
}
export const background: VarDefinition = Object.freeze({
  k: ValueKind.VarDefinition,
  id: 31,
  kind: VarKind.Color,
  default: { value: 0x111111ff, unit: UnitTag.Points },
} as VarDefinition)
export const surface: VarDefinition = Object.freeze({
  k: ValueKind.VarDefinition,
  id: 32,
  kind: VarKind.Color,
  default: { value: 0x222222ff, unit: UnitTag.Points },
  conditions: [{ media: dark, value: { value: 0xeeeeeeff, unit: UnitTag.Points } }],
} as VarDefinition)
function ref(def: VarDefinition): VarRef {
  return Object.freeze({ k: ValueKind.Var, id: def.id, def: def })
}
export const paint: CompiledRule = createRule(33, [
  { slot: 'backgroundColor', value: ref(background) },
  { slot: 'height', value: 10 },
])
export const paintSurface: CompiledRule = createRule(34, [
  { slot: 'backgroundColor', value: ref(surface) },
  { slot: 'height', value: 10 },
])
export const red: CompiledTheme = Object.freeze({
  k: ValueKind.Theme,
  id: 35,
  group: [background],
  overrides: [{ id: background.id, default: { value: 0xff0000ff, unit: UnitTag.Points } }],
} as CompiledTheme)
export const green: CompiledTheme = Object.freeze({
  k: ValueKind.Theme,
  id: 36,
  group: [background],
  overrides: [{ id: background.id, default: { value: 0x00ff00ff, unit: UnitTag.Points } }],
} as CompiledTheme)
export const colored: CompiledRule = createRule(37, [{ slot: 'color', value: 0x336699ff }])
export const bordered: CompiledRule = createRule(38, [
  { slot: 'borderTopWidth', value: 2, ...borderWidth },
  { slot: 'borderRightWidth', value: 2, ...borderWidth },
  { slot: 'borderBottomWidth', value: 2, ...borderWidth },
  { slot: 'borderLeftWidth', value: 2, ...borderWidth },
  { slot: 'height', value: 20 },
])
export const big: CompiledRule = createRule(39, [{ slot: 'fontSize', value: 20 }])
export const em: CompiledRule = createRule(40, [
  { slot: 'width', value: 2, unit: UnitTag.Em },
  { slot: 'height', value: 10 },
])
export const rtl: CompiledRule = createRule(41, [{ slot: 'direction', value: 1 }])
export const start: CompiledRule = createRule(42, [
  { slot: 'marginInlineStart', value: 7, shorthand: 'marginInline' },
  { slot: 'width', value: 30 },
  { slot: 'height', value: 10 },
])
