import {
  CONDITION_PLACEHOLDER,
  ENTRY_KEY_MASK,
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
  LONGHAND_LOGICAL_PRIORITY,
  LONGHAND_PHYSICAL_PRIORITY,
  SHORTHAND_CLASS_PRIORITY,
  SLOT_ID_MASK,
  STATE_MASK,
  UnitTag,
  ValueKind,
  isShorthandWord,
  shorthandClassOf,
  slotWord,
  unitOf,
  variantPriority,
  type CompiledRule,
  type DynamicRule,
  type MediaQuery,
  type UnitTagValue,
  type VarRef,
  type Variant,
} from './format'
import { SHORTHAND_TABLE, SLOT_TABLE, slotEntry, slotId, type ShorthandName, type SlotName } from './properties'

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

/**
 * Whether a slot is a logical (inline-axis) slot, indexed by slot id. Used by `slotPriority`.
 */
const LOGICAL_SLOT: readonly boolean[] = SLOT_TABLE.map((entry) => entry.logical !== null)

function unitFlags(unit: UnitTagValue): number {
  switch (unit) {
    case UnitTag.Rem:
      return FLAG_HAS_REM
    case UnitTag.Em:
    case UnitTag.Unitless:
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

function isVarRef(value: unknown): value is VarRef {
  return typeof value === 'object' && value !== null && 'k' in value && value.k === ValueKind.Var
}

/** The flags a value adds: `HAS_VARS`, and `HAS_MEDIA` too when the variable has media conditions. */
function valueFlags(value: unknown): number {
  if (!isVarRef(value)) return 0
  const conditions = value.def.conditions
  return FLAG_HAS_VARS | (conditions !== undefined && conditions.length > 0 ? FLAG_HAS_MEDIA : 0)
}

/**
 * StyleX's base priority of an entry (format.ts, "Entries, units and merging"): 1000, 2000 or
 * 3000 for a shorthand by its class, 3000 for a logical longhand and 4000 for a physical one. An
 * entry of a higher priority beats one of a lower priority for the same slot or edge, whatever
 * the order and the conditions.
 */
export function slotPriority(word: number): number {
  if (isShorthandWord(word)) return SHORTHAND_CLASS_PRIORITY[shorthandClassOf(word)] ?? SHORTHAND_CLASS_PRIORITY[1]
  return LOGICAL_SLOT[word & SLOT_ID_MASK] === true ? LONGHAND_LOGICAL_PRIORITY : LONGHAND_PHYSICAL_PRIORITY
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
    flags |= valueFlags(values[index])
  }
  if (variants !== undefined) {
    for (const variant of variants) {
      flags |= SLOT_FLAGS[variant.slot & SLOT_ID_MASK] ?? 0
      flags |= unitFlags(unitOf(variant.slot))
      if (variant.media !== undefined) flags |= FLAG_HAS_MEDIA
      // a `::placeholder`-only variant is a static style of the placeholder: nothing to register for
      if ((variant.condition & STATE_MASK) !== 0) flags |= FLAG_HAS_PSEUDO
      flags |= valueFlags(variant.value)
    }
  }
  return flags
}

//#region checking, merging and resolving (the reference semantics)

/**
 * What is wrong with a rule, as readable strings; empty when it follows the contract: parallel
 * `slots` and `values`, at most one entry per key, `slots` sorted by ascending `slotPriority`, a
 * variant for no slot without an entry, a variant whose shorthand bits differ from its entry's,
 * variants sorted by `variantPriority` (when the variant carries a query, its count of merged
 * media conditions is taken as 1), and flags equal to `deriveFlags` plus `FLAG_IS_DYNAMIC` when set.
 * The compiler's tests and the runtime's tests use it on every rule they build.
 */
export function checkRule(rule: CompiledRule): string[] {
  const problems: string[] = []
  if (rule.slots.length !== rule.values.length) problems.push(`slots has ${rule.slots.length} entries and values ${rule.values.length}`)
  const keys = new Set<number>()
  let lastPriority = 0
  for (const word of rule.slots) {
    const key = word & ENTRY_KEY_MASK
    if (keys.has(key)) problems.push(`two entries for ${describeSlotWord(word)}`)
    keys.add(key)
    const priority = slotPriority(word)
    if (priority < lastPriority) problems.push(`${describeSlotWord(word)} is out of order: slots must be sorted by ascending slotPriority`)
    lastPriority = priority
  }
  let lastVariant = 0
  for (const variant of rule.variants ?? []) {
    if (!keys.has(variant.slot & ENTRY_KEY_MASK)) problems.push(`a variant of ${describeSlotWord(variant.slot)} has no entry in slots`)
    const priority = variantPriority(variant.condition, variant.media === undefined ? 0 : 1)
    if (priority < lastVariant) problems.push(`a variant of ${describeSlotWord(variant.slot)} is out of order: variants must be sorted by ascending priority`)
    lastVariant = Math.max(lastVariant, priority)
  }
  const expected = deriveFlags(rule.slots, rule.values, rule.variants) | (rule.flags & FLAG_IS_DYNAMIC)
  if (rule.flags !== expected) problems.push(`flags are ${rule.flags}, deriveFlags says ${expected}`)
  return problems
}

/** The parts of a rule that merging produces. */
export interface MergedStyle {
  readonly slots: number[]
  readonly values: unknown[]
  readonly variants: Variant[]
}

/**
 * The reference merge of rules in `style` order, last last. Per key (`ENTRY_KEY_MASK`) the latest
 * entry replaces an earlier one completely, default and variants; entries of different priority
 * for one slot are all kept (a `NaN` default must not hide a shorthand: see `resolveStyle`). The
 * result is ordered by ascending `slotPriority`, stably by position in the input. A dynamic rule is
 * merged like any other. The runtime may cache and shortcut, and must give this result.
 */
export function mergeRules(rules: readonly CompiledRule[]): MergedStyle {
  interface Unit {
    word: number
    value: unknown
    variants: Variant[]
  }
  const units = new Map<number, Unit>()
  for (const rule of rules) {
    const own = new Map<number, Unit>()
    for (const [index, word] of rule.slots.entries()) own.set(word & ENTRY_KEY_MASK, { word: word, value: rule.values[index], variants: [] })
    for (const variant of rule.variants ?? []) own.get(variant.slot & ENTRY_KEY_MASK)?.variants.push(variant)
    for (const [key, unit] of own) {
      units.delete(key)
      units.set(key, unit)
    }
  }
  const ordered = [...units.values()].sort((a, b) => slotPriority(a.word) - slotPriority(b.word))
  return {
    slots: ordered.map((unit) => unit.word),
    values: ordered.map((unit) => unit.value),
    variants: ordered.flatMap((unit) => unit.variants),
  }
}

/** One slot's resolved value. */
export interface ResolvedValue {
  readonly value: unknown
  readonly unit: UnitTagValue
}

export interface ResolveEnvironment {
  /** The element's `STATE_*` bits. */
  readonly state?: number
  /** Whether a media query matches. Default: none does. */
  readonly matches?: (query: MediaQuery) => boolean
  /** Resolve logical slots for right-to-left. Default: left-to-right. */
  readonly rtl?: boolean
  /** Resolve the style of the `::placeholder` instead of the element's. */
  readonly placeholder?: boolean
}

/**
 * The reference resolution of a merged style (or one rule) to one value per physical slot id, with
 * the semantics of format.ts: variants match when their state bits are all set and their query
 * matches, the last matching variant of an entry wins over its default, entries are taken in
 * ascending `slotPriority`, and an entry that yields a value replaces the earlier result while one
 * that yields nothing (`NaN` default, no matching variant) leaves it. Logical slots are resolved to
 * the physical slot of the direction and compete there by priority. `VarRef` values are returned
 * as they are. A returned `NaN` is an explicit "none" (`transform: none`); a slot with no entry or
 * no result is absent.
 */
export function resolveStyle(style: Pick<MergedStyle, 'slots' | 'values'> & { readonly variants?: readonly Variant[] }, environment: ResolveEnvironment = {}): Map<number, ResolvedValue> {
  const state = environment.state ?? 0
  const matches = environment.matches ?? ((): boolean => false)
  const placeholder = environment.placeholder === true
  const candidates: { target: number; priority: number; order: number; result: ResolvedValue }[] = []
  for (const [index, word] of style.slots.entries()) {
    const key = word & ENTRY_KEY_MASK
    let result: ResolvedValue | undefined
    const own = placeholder ? undefined : { value: style.values[index], unit: unitOf(word) }
    if (own !== undefined && !Number.isNaN(own.value)) result = own
    for (const variant of style.variants ?? []) {
      if ((variant.slot & ENTRY_KEY_MASK) !== key) continue
      if (((variant.condition & CONDITION_PLACEHOLDER) !== 0) !== placeholder) continue
      const needed = variant.condition & STATE_MASK
      if ((state & needed) !== needed) continue
      if (variant.media !== undefined && !matches(variant.media)) continue
      result = { value: variant.value, unit: unitOf(variant.slot) }
    }
    if (result === undefined) continue
    const id = word & SLOT_ID_MASK
    const logical = slotEntry(id)?.logical ?? null
    const physical = logical === null ? id : (SLOT_TABLE.findIndex((entry) => entry.name === (environment.rtl === true ? logical.rtl : logical.ltr)))
    candidates.push({ target: physical, priority: slotPriority(word), order: index, result: result })
  }
  candidates.sort((a, b) => a.priority - b.priority || a.order - b.order)
  const resolved = new Map<number, ResolvedValue>()
  for (const candidate of candidates) resolved.set(candidate.target, candidate.result)
  return resolved
}

//#endregion

//#region builders for hand-written rules

/** A shorthand an entry came from: its name, or `true` for "some shorthand" (class 1, the common one). */
export type ShorthandSource = true | ShorthandName

function shorthandClassFor(source: ShorthandSource | undefined): number | undefined {
  if (source === undefined) return undefined
  if (source === true) return 1
  return SHORTHAND_TABLE.find((entry) => entry.name === source)?.priorityClass ?? 1
}

function wordFor(slot: SlotName, unit: UnitTagValue | undefined, source: ShorthandSource | undefined): number {
  const shorthandClass = shorthandClassFor(source)
  return slotWord(slotId(slot), unit ?? UnitTag.Points, shorthandClass !== undefined, shorthandClass ?? 0)
}

export interface RuleEntry {
  readonly slot: SlotName
  /** The encoded default. `NaN` for no default. */
  readonly value: unknown
  /** The unit tag of `value`. Default `Points`. */
  readonly unit?: UnitTagValue
  /** The shorthand the entry came from, if any. Entries are ordered by `slotPriority`. */
  readonly shorthand?: ShorthandSource
}

export interface VariantEntry {
  readonly slot: SlotName
  readonly value: unknown
  readonly unit?: UnitTagValue
  /** The same value as the entry it belongs to: the variant of `margin: { default: 8, ':hover': 16 }` says `'margin'`. */
  readonly shorthand?: ShorthandSource
  /** `STATE_*` bits, `CONDITION_PLACEHOLDER`, or 0 for a media-only variant. */
  readonly condition: number
  readonly media?: MediaQuery
  /** How many `@media` conditions the compiler merged into `media`. Default 1 when there is a query, else 0. */
  readonly mediaCount?: number
}

/**
 * Builds a frozen rule from named slots. This is what the compiler's output means, written by
 * hand: runtime tests and the runtime before milestone 03 lands use it.
 *
 * - entries are ordered by ascending `slotPriority` (stably), so shorthand-derived ones come first;
 * - two entries for one key throw;
 * - a variant whose slot has no entry adds one with the value `NaN`;
 * - variants are ordered by ascending `variantPriority` (stably), and carry their entry's shorthand
 *   bits;
 * - the flags come from `deriveFlags`.
 */
export function createRule(id: number, entries: readonly RuleEntry[], variants?: readonly VariantEntry[], debugName?: string): CompiledRule {
  const built = buildEntries(entries, variants)
  const flags = deriveFlags(built.slots, built.values, built.variants)
  return Object.freeze({
    id: id,
    flags: flags,
    slots: built.slots,
    values: built.values,
    ...(built.variants === undefined ? {} : { variants: built.variants }),
    ...(debugName === undefined ? {} : { debugName: debugName }),
  })
}

function buildEntries(entries: readonly RuleEntry[], variants: readonly VariantEntry[] | undefined) {
  const list: { word: number; value: unknown }[] = entries.map((entry) => ({ word: wordFor(entry.slot, entry.unit, entry.shorthand), value: entry.value }))
  const keys = new Set<number>()
  for (const entry of list) {
    const key = entry.word & ENTRY_KEY_MASK
    if (keys.has(key)) throw new Error(`nitro-strict-dom: two entries for ${describeSlotWord(entry.word)} in one rule`)
    keys.add(key)
  }
  const variantList = variants
    ?.map((entry) => ({ entry: entry, word: wordFor(entry.slot, entry.unit, entry.shorthand) }))
    .map(({ entry, word }, index) => ({ entry: entry, word: word, index: index, priority: variantPriority(entry.condition, entry.mediaCount ?? (entry.media === undefined ? 0 : 1)) }))
  for (const variant of variantList ?? []) {
    const key = variant.word & ENTRY_KEY_MASK
    if (!keys.has(key)) {
      keys.add(key)
      list.push({ word: wordFor(variant.entry.slot, undefined, variant.entry.shorthand), value: Number.NaN })
    }
  }
  const ordered = list.map((entry, index) => ({ ...entry, index: index })).sort((a, b) => slotPriority(a.word) - slotPriority(b.word) || a.index - b.index)
  const slots = ordered.map((entry) => entry.word)
  const values = ordered.map((entry) => entry.value)
  const sortedVariants = variantList
    ?.sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map(({ entry, word }): Variant =>
      Object.freeze({
        slot: word,
        condition: entry.condition,
        value: entry.value,
        ...(entry.media === undefined ? {} : { media: entry.media }),
      }),
    )
  Object.freeze(slots)
  Object.freeze(values)
  if (sortedVariants !== undefined) Object.freeze(sortedVariants)
  return { slots: slots, values: values, variants: sortedVariants }
}

/**
 * Builds a dynamic rule function the way the compiler emits one (format.ts, "Dynamic rules"):
 * `slots` and `variants` are constant arrays shared by every call, with the unit tags and
 * shorthand bits of the `entries`; `values` and `args` are new per call; `FLAG_IS_DYNAMIC` is set
 * and the other flags are the same for every call. `compute` returns the finished encodings,
 * parallel to `entries` after they are ordered by priority: pass `entries` already in that order.
 * A call whose `compute` returns another number of values throws.
 */
export function createDynamicRule<A extends readonly (number | string)[]>(
  id: number,
  entries: readonly Omit<RuleEntry, 'value'>[],
  compute: (...args: A) => unknown[],
  options?: { readonly variants?: readonly DynamicVariantEntry<A>[]; readonly debugName?: string },
): (...args: A) => DynamicRule {
  const built = buildEntries(
    entries.map((entry) => ({ ...entry, value: Number.NaN })),
    options?.variants?.map((entry) => ({ ...entry, value: typeof entry.value === 'function' ? Number.NaN : entry.value })),
  )
  const order = entries.map((entry) => built.slots.indexOf(wordFor(entry.slot, entry.unit, entry.shorthand)))
  if (order.some((position, index) => position !== index)) {
    throw new Error('nitro-strict-dom: the entries of a dynamic rule must be given in ascending slotPriority order, with variant-only slots last')
  }
  const slots = built.slots
  const constantVariants = built.variants
  // the variants as built are sorted: find, for each, the value function of its source entry
  const sources = options?.variants === undefined ? [] : sortedSources(options.variants)
  const computed = sources.some((entry) => typeof entry.value === 'function')
  const flags = deriveFlags(slots, [], constantVariants) | FLAG_IS_DYNAMIC
  const debugName = options?.debugName
  return (...args: A): DynamicRule => {
    const values = compute(...args)
    if (values.length !== slots.length) {
      throw new Error(`nitro-strict-dom: dynamic rule ${id} computed ${values.length} values for ${slots.length} slots`)
    }
    Object.freeze(values)
    let variants = constantVariants
    if (constantVariants !== undefined && computed) {
      variants = constantVariants.map((variant, index): Variant => {
        const source = sources[index]?.value
        return Object.freeze({ ...variant, value: typeof source === 'function' ? source(...args) : variant.value })
      })
      Object.freeze(variants)
    }
    return Object.freeze({
      id: id,
      flags: flags | values.reduce<number>((all, value) => all | valueFlags(value), 0),
      slots: slots,
      values: values,
      ...(variants === undefined ? {} : { variants: variants }),
      args: Object.freeze([...args]),
      ...(debugName === undefined ? {} : { debugName: debugName }),
    })
  }
}

/** A variant of a dynamic rule: `value` may be a function of the arguments, called once per call. */
export type DynamicVariantEntry<A extends readonly unknown[]> = Omit<VariantEntry, 'value'> & { readonly value: unknown | ((...args: A) => unknown) }

/** The variant entries in the order `buildEntries` sorts them: by `variantPriority`, stably. */
function sortedSources<A extends readonly unknown[]>(variants: readonly DynamicVariantEntry<A>[]): readonly DynamicVariantEntry<A>[] {
  return variants
    .map((entry, index) => ({ entry: entry, index: index, priority: variantPriority(entry.condition, entry.mediaCount ?? (entry.media === undefined ? 0 : 1)) }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map(({ entry }) => entry)
}

//#endregion

/** The entry `[name, shorthand?]` of a slot word, for debugging output. */
export function describeSlotWord(word: number): string {
  const entry = slotEntry(word & SLOT_ID_MASK)
  const name = entry?.name ?? `#${word & SLOT_ID_MASK}`
  const unit = unitOf(word)
  return `${name}${unit === UnitTag.Points ? '' : `:${unit}`}${isShorthandWord(word) ? '*' : ''}`
}
