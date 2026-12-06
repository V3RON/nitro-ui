import { UnitTag, FLAG_HAS_EM, FLAG_HAS_LOGICAL, FLAG_HAS_MEDIA, FLAG_HAS_REM, FLAG_HAS_VARS, FLAG_HAS_VIEWPORT_UNITS, FLAG_IS_DYNAMIC } from '../../shared/format'
import { SLOT_TABLE, slotId, type SlotName } from '../../shared/properties'

/**
 * Tables over slot ids, derived from the property table once, so that the hot paths index
 * arrays and never look at the table.
 */

export const SLOT_COUNT = SLOT_TABLE.length

/** How a slot's resolved value is read. */
export const Encoding = { None: 0, Length: 1, Color: 2, Number: 3 } as const

/** Internal flag, beyond the contract's: the element's values depend on its computed `color` (`currentcolor`, and the default border colour). */
export const FLAG_USES_CURRENT_COLOR = 1 << 20
/** Internal flag: the rules of the element set a theme. */
export const FLAG_HAS_THEME = 1 << 21

/** A merged style with any of these flags is resolved for each element, not shared. */
export const DEPENDENT_FLAGS =
  FLAG_HAS_VARS | FLAG_HAS_MEDIA | FLAG_HAS_EM | FLAG_HAS_REM | FLAG_HAS_VIEWPORT_UNITS | FLAG_HAS_LOGICAL | FLAG_IS_DYNAMIC | FLAG_USES_CURRENT_COLOR | FLAG_HAS_THEME

const APPLIED_NAMES: readonly SlotName[] = [
  'display',
  'flexDirection',
  'flexWrap',
  'justifyContent',
  'alignItems',
  'alignSelf',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'rowGap',
  'columnGap',
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'aspectRatio',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'top',
  'right',
  'bottom',
  'left',
  'position',
  'overflowX',
  'overflowY',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
  'backgroundColor',
  'opacity',
]

/** Slots this milestone writes to native. Others are resolved by later milestones (08 paint, 09 text, 10 events) and ignored here. */
export const APPLIED = new Uint8Array(SLOT_COUNT)
for (const name of APPLIED_NAMES) APPLIED[slotId(name)] = 1

/** Read encoding by slot id. */
export const ENC = new Uint8Array(SLOT_COUNT)
/** The physical slot a slot writes to, for left-to-right and right-to-left. A physical slot maps to itself. */
export const PHYSICAL_LTR = new Int16Array(SLOT_COUNT)
export const PHYSICAL_RTL = new Int16Array(SLOT_COUNT)
/** The index of an inherited slot among the inherited slots, or -1. */
export const INHERITED_INDEX = new Int16Array(SLOT_COUNT).fill(-1)
export const INHERITED_SLOTS: number[] = []
/** The write that restores a slot to its initial value, when a rule stops declaring it. */
export const DEFAULT_VALUE = new Float64Array(SLOT_COUNT)

for (const [id, entry] of SLOT_TABLE.entries()) {
  const spec = entry.value
  ENC[id] = spec.enc === 'length' ? Encoding.Length : spec.enc === 'color' ? Encoding.Color : spec.enc === 'number' || spec.enc === 'enum' ? Encoding.Number : Encoding.None
  PHYSICAL_LTR[id] = id
  PHYSICAL_RTL[id] = id
  if (entry.logical !== null) {
    PHYSICAL_LTR[id] = slotId(entry.logical.ltr as SlotName)
    PHYSICAL_RTL[id] = slotId(entry.logical.rtl as SlotName)
  }
  if (entry.inherited) {
    INHERITED_INDEX[id] = INHERITED_SLOTS.length
    INHERITED_SLOTS.push(id)
  }
}

function defaults(names: readonly SlotName[], value: number): void {
  for (const name of names) DEFAULT_VALUE[slotId(name)] = value
}
defaults(['display', 'flexDirection', 'flexWrap', 'justifyContent', 'alignSelf', 'flexGrow', 'flexShrink', 'rowGap', 'columnGap'], 0)
defaults(['marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'], 0)
defaults(['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'overflowX', 'overflowY'], 0)
defaults(['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'], 0)
// stretch
defaults(['alignItems'], 1)
// relative
defaults(['position'], 1)
defaults(['opacity'], 1)
// NaN is automatic for lengths and "none" for colours
defaults(
  ['flexBasis', 'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'aspectRatio', 'top', 'right', 'bottom', 'left'],
  Number.NaN,
)
defaults(['borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'backgroundColor'], Number.NaN)

export { UnitTag }

/** Slots whose write goes to a layout node (and so needs a layout pass), by slot id. */
export const WRITES_LAYOUT = new Uint8Array(SLOT_COUNT)
/** Slots whose write goes to a native view (and so is followed by `afterUpdate`), by slot id. */
export const WRITES_PAINT = new Uint8Array(SLOT_COUNT)
for (const name of APPLIED_NAMES) {
  const id = slotId(name)
  const entry = SLOT_TABLE[id]
  if (entry === undefined) continue
  if (entry.kind === 'layout') WRITES_LAYOUT[id] = 1
}
// A border width is a layout input and also painted; overflow also clips the view. `display` hides the view.
for (const name of ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'overflowX', 'overflowY', 'display'] as const) WRITES_PAINT[slotId(name)] = 1
for (const name of [
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
  'backgroundColor',
  'opacity',
] as const) {
  WRITES_PAINT[slotId(name)] = 1
}
