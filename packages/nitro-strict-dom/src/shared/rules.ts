import {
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
  SLOT_ID_MASK,
  UnitTag,
  ValueKind,
  isShorthandWord,
  slotWord,
  unitOf,
  type CompiledRule,
  type DynamicRule,
  type MediaQuery,
  type UnitTagValue,
  type Variant,
} from './format'
import { SLOT_TABLE, slotEntry, slotId, type SlotName } from './properties'

/**
 * `FLAG_*` bits that a slot adds to any rule that has it, indexed by slot id: its kind
 * (`HAS_LAYOUT`, `HAS_PAINT`, `HAS_TEXT`), inheritance, transitions and animations
 * (`HAS_TRANSITION`) and logical slots (`HAS_LOGICAL`). Built from the property table.
 */
export const SLOT_FLAGS: readonly number[] = SLOT_TABLE.map((entry) => {
  let flags = 0
  if (entry.kind === 'layout') flags |= FLAG_HAS_LAYOUT
  else if (entry.kind === 'paint') flags |= FLAG_HAS_PAINT
  else if (entry.kind === 'text') flags |= FLAG_HAS_TEXT
  if (entry.inherited) flags |= FLAG_HAS_INHERITED
  if (entry.name.startsWith('transition') || entry.name.startsWith('animation')) flags |= FLAG_HAS_TRANSITION
  if (entry.logical !== null) flags |= FLAG_HAS_LOGICAL
  return flags
})

function unitFlags(unit: UnitTagValue): number {
  switch (unit) {
    case UnitTag.Rem:
      return FLAG_HAS_REM
    case UnitTag.Em:
      return FLAG_HAS_EM
    case UnitTag.Vw:
    case UnitTag.Vh:
    case UnitTag.Vmin:
    case UnitTag.Vmax:
      return FLAG_HAS_VIEWPORT_UNITS
    default:
      return 0
  }
}

function isVarRef(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'k' in value && value.k === ValueKind.Var
}

/**
 * The flags a rule must carry, from its content. The compiler and the runtime fallback use this,
 * so they cannot disagree. `FLAG_IS_DYNAMIC` is not derived: only a dynamic rule factory sets it.
 */
export function deriveFlags(slots: readonly number[], values: readonly unknown[], variants?: readonly Variant[]): number {
  let flags = 0
  for (const [index, word] of slots.entries()) {
    flags |= SLOT_FLAGS[word & SLOT_ID_MASK] ?? 0
    flags |= unitFlags(unitOf(word))
    if (isVarRef(values[index])) flags |= FLAG_HAS_VARS
  }
  if (variants !== undefined) {
    for (const variant of variants) {
      flags |= SLOT_FLAGS[variant.slot & SLOT_ID_MASK] ?? 0
      flags |= unitFlags(unitOf(variant.slot))
      if (variant.media !== undefined) flags |= FLAG_HAS_MEDIA
      if (variant.condition !== 0) flags |= FLAG_HAS_PSEUDO
      if (isVarRef(variant.value)) flags |= FLAG_HAS_VARS
    }
  }
  return flags
}

//#region builders for hand-written rules

export interface RuleEntry {
  readonly slot: SlotName
  readonly value: unknown
  /** The unit tag of `value`. Default `Points`. */
  readonly unit?: UnitTagValue
  /** The entry came from a shorthand. Such entries are placed first and lose to a longhand in a merge. */
  readonly shorthand?: boolean
}

export interface VariantEntry {
  readonly slot: SlotName
  readonly value: unknown
  readonly unit?: UnitTagValue
  /** `STATE_*` bits, `CONDITION_PLACEHOLDER`, or 0 for a media-only variant. */
  readonly condition: number
  readonly media?: MediaQuery
}

/**
 * Builds a frozen rule from named slots. This is what the compiler's output means, written by
 * hand: runtime tests and the runtime before milestone 03 lands use it. Shorthand-derived entries
 * are placed first, as the format requires; the order of the rest is kept.
 */
export function createRule(id: number, entries: readonly RuleEntry[], variants?: readonly VariantEntry[], debugName?: string): CompiledRule {
  const ordered = [...entries.filter((entry) => entry.shorthand === true), ...entries.filter((entry) => entry.shorthand !== true)]
  const slots = ordered.map((entry) => slotWord(slotId(entry.slot), entry.unit ?? UnitTag.Points, entry.shorthand === true))
  const values = ordered.map((entry) => entry.value)
  const variantList = variants?.map(
    (entry): Variant =>
      Object.freeze({
        slot: slotWord(slotId(entry.slot), entry.unit ?? UnitTag.Points),
        condition: entry.condition,
        value: entry.value,
        ...(entry.media === undefined ? {} : { media: entry.media }),
      }),
  )
  const flags = deriveFlags(slots, values, variantList)
  Object.freeze(slots)
  Object.freeze(values)
  if (variantList !== undefined) Object.freeze(variantList)
  return Object.freeze({
    id: id,
    flags: flags,
    slots: slots,
    values: values,
    ...(variantList === undefined ? {} : { variants: variantList }),
    ...(debugName === undefined ? {} : { debugName: debugName }),
  })
}

/**
 * Builds a dynamic rule function the way the compiler emits one: `slots` is one constant array
 * shared by every call, `values` and `args` are new per call, and `FLAG_IS_DYNAMIC` is set.
 * `compute` returns the encoded values, parallel to `entries`.
 */
export function createDynamicRule<A extends readonly unknown[]>(
  id: number,
  entries: readonly { readonly slot: SlotName; readonly unit?: UnitTagValue }[],
  compute: (...args: A) => unknown[],
  debugName?: string,
): (...args: A) => DynamicRule {
  const slots = entries.map((entry) => slotWord(slotId(entry.slot), entry.unit ?? UnitTag.Points))
  Object.freeze(slots)
  const flags = deriveFlags(slots, []) | FLAG_IS_DYNAMIC
  return (...args: A): DynamicRule => {
    const values = compute(...args)
    Object.freeze(values)
    return Object.freeze({
      id: id,
      flags: flags | (values.some(isVarRef) ? FLAG_HAS_VARS : 0),
      slots: slots,
      values: values,
      args: Object.freeze([...args]),
      ...(debugName === undefined ? {} : { debugName: debugName }),
    })
  }
}

//#endregion

/** The entry `[name, shorthand?]` of a slot word, for debugging output. */
export function describeSlotWord(word: number): string {
  const entry = slotEntry(word & SLOT_ID_MASK)
  const name = entry?.name ?? `#${word & SLOT_ID_MASK}`
  const unit = unitOf(word)
  return `${name}${unit === UnitTag.Points ? '' : `:${unit}`}${isShorthandWord(word) ? '*' : ''}`
}
