import {
  COLOR_CURRENT,
  CONDITION_PLACEHOLDER,
  ENTRY_KEY_MASK,
  FLAG_HAS_INHERITED,
  FLAG_HAS_MEDIA,
  FLAG_HAS_PSEUDO,
  FLAG_IS_DYNAMIC,
  SLOT_ID_MASK,
  STATE_MASK,
  UNIT_MASK,
  UNIT_SHIFT,
  UnitTag,
  ValueKind,
  sameDynamicRule,
  unitOf,
  type CompiledRule,
  type CompiledTheme,
  type DynamicRule,
  type Variant,
  type VarRef,
} from '../../shared/format'
import { slotPriority } from '../../shared/rules'
import { encodeVarValue, resolveVariable } from '../../shared/vars'
import { slotId } from '../../shared/properties'
import { matchesQuery, environment } from './environment'
import { Inherited } from './scope'
import type { Scope } from './scope'
import {
  APPLIED,
  DEFAULT_VALUE,
  DEPENDENT_FLAGS,
  ENC,
  Encoding,
  FLAG_HAS_THEME,
  FLAG_USES_CURRENT_COLOR,
  INHERITED_INDEX,
  INHERITED_SLOTS,
  PHYSICAL_LTR,
  PHYSICAL_RTL,
  SLOT_COUNT,
  WRITES_LAYOUT,
  WRITES_PAINT,
} from './tables'

/** What `style` accepts, compiled: rules, themes, and arrays of them with the usual empty values. */
export type StyleInput = CompiledRule | CompiledTheme | null | undefined | false | readonly StyleInput[]

export const stats = {
  /** Calls of the `style` prop setter. */
  styleSets: 0,
  /** Style inputs that were the same as the last one and cost no work. */
  styleSame: 0,
  /** Sequences of rules merged: a cache miss, or a dynamic rule. */
  merges: 0,
  /** Resolutions of a merged style against a state and an element. */
  resolves: 0,
  /** Elements taken off the dirty list and resolved. */
  elementsFlushed: 0,
  /** Flushes that found work. */
  flushes: 0,
  /** Slot values written to native, counted once per slot. */
  slotWrites: 0,
}

export function resetStats(): void {
  stats.styleSets = 0
  stats.styleSame = 0
  stats.merges = 0
  stats.resolves = 0
  stats.elementsFlushed = 0
  stats.flushes = 0
  stats.slotWrites = 0
}

//#region comparing and walking style inputs

function isEmpty(style: StyleInput): style is null | undefined | false {
  return style === null || style === undefined || style === false
}

/**
 * Whether two `style` values are the same style, which costs nothing to apply: the same object,
 * or arrays of the same entries in the same order, where a dynamic rule is the same as another
 * call of its function with the same arguments (`sameDynamicRule`). Empty values are equal to
 * each other. A rule that is not the same object is not the same rule: after a hot update the
 * id stays and the contents do not.
 */
export function sameStyle(a: StyleInput, b: StyleInput): boolean {
  if (a === b) return true
  if (isEmpty(a)) return isEmpty(b)
  if (isEmpty(b)) return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let index = 0; index < a.length; index++) {
      if (!sameStyle(a[index], b[index])) return false
    }
    return true
  }
  if (Array.isArray(b)) return false
  const left = a as CompiledRule
  const right = b as CompiledRule
  if ((left.flags & FLAG_IS_DYNAMIC) !== 0 && (right.flags & FLAG_IS_DYNAMIC) !== 0) return sameDynamicRule(left as DynamicRule, right as DynamicRule)
  return false
}

function isTheme(entry: CompiledRule | CompiledTheme): entry is CompiledTheme {
  return entry.k === ValueKind.Theme
}

/** The union of the flags of the rules in a style, plus `FLAG_HAS_THEME` for a theme (and `HAS_MEDIA` when a theme has conditions). */
export function declaredFlags(style: StyleInput): number {
  if (isEmpty(style)) return 0
  if (Array.isArray(style)) {
    let flags = 0
    for (let index = 0; index < style.length; index++) flags |= declaredFlags(style[index])
    return flags
  }
  const entry = style as CompiledRule | CompiledTheme
  if (isTheme(entry)) {
    let flags = FLAG_HAS_THEME
    for (const override of entry.overrides) {
      if (override.conditions !== undefined && override.conditions.length > 0) flags |= FLAG_HAS_MEDIA
    }
    return flags
  }
  return entry.flags
}

function flatten(style: StyleInput, rules: CompiledRule[], themes: CompiledTheme[]): void {
  if (isEmpty(style)) return
  if (Array.isArray(style)) {
    for (let index = 0; index < style.length; index++) flatten(style[index], rules, themes)
    return
  }
  const entry = style as CompiledRule | CompiledTheme
  if (isTheme(entry)) themes.push(entry)
  else rules.push(entry)
}

//#endregion

//#region resolved styles

/**
 * The values of one element at one moment, by physical slot: `slots[i]` is the slot id with the
 * unit tag of the value (points, percent, or a keyword unit) at bit 8, `values[i]` the number.
 * Ascending slot ids, one entry per slot, no `NaN`. Immutable. A static style resolves to one
 * object that every element with the same rules and state shares, and the writes that turn one
 * resolved style into another are cached on the target.
 */
export class Resolved {
  readonly slots: number[]
  readonly values: number[]
  /** Some entry is written to a layout node. */
  readonly layout: boolean
  /** Some entry is written to a native view, which then needs `afterUpdate`. */
  readonly paint: boolean
  /** Shared by every element with the same rules and state (its diffs may be cached). */
  shared = false
  diffs: Map<Resolved, Resolved> | null = null
  /**
   * The entries are in ascending slot id. A style resolved for a first mount is not sorted (the write does not need it): `canonical()`
   * sorts it, once, when a diff reads it, which is only when the element changes later.
   */
  sorted = true

  constructor(slots: number[], values: number[]) {
    this.slots = slots
    this.values = values
    let layout = false
    let paint = false
    for (let index = 0; index < slots.length; index++) {
      const id = (slots[index] ?? 0) & SLOT_ID_MASK
      if (WRITES_LAYOUT[id] === 1) layout = true
      if (WRITES_PAINT[id] === 1) paint = true
    }
    this.layout = layout
    this.paint = paint
  }
}

/** Puts the entries in ascending slot id, in place. Idempotent; the contents as a set do not change. */
export function canonical(resolved: Resolved): Resolved {
  if (resolved.sorted) return resolved
  resolved.sorted = true
  const slots = resolved.slots
  const values = resolved.values
  const size = slots.length
  for (let index = 1; index < size; index++) {
    const word = slots[index] ?? 0
    const value = values[index] ?? 0
    const id = word & SLOT_ID_MASK
    let at = index - 1
    while (at >= 0 && ((slots[at] ?? 0) & SLOT_ID_MASK) > id) {
      slots[at + 1] = slots[at] ?? 0
      values[at + 1] = values[at] ?? 0
      at--
    }
    slots[at + 1] = word
    values[at + 1] = value
  }
  return resolved
}

export const EMPTY_RESOLVED = new Resolved([], [])

/**
 * The writes that turn `from` into `to`: the entries of `to` that differ (or are new), and the
 * initial value of each slot that `from` had and `to` has not. Both lists are in ascending slot
 * order, so this is one pass.
 */
export function diffResolved(from: Resolved, to: Resolved): Resolved {
  canonical(from)
  canonical(to)
  const fromSlots = from.slots
  const fromValues = from.values
  const toSlots = to.slots
  const toValues = to.values
  const slots: number[] = []
  const values: number[] = []
  let left = 0
  let right = 0
  const leftCount = fromSlots.length
  const rightCount = toSlots.length
  while (left < leftCount || right < rightCount) {
    const leftWord = left < leftCount ? (fromSlots[left] ?? 0) : -1
    const rightWord = right < rightCount ? (toSlots[right] ?? 0) : -1
    const leftId = leftWord === -1 ? 1000 : leftWord & SLOT_ID_MASK
    const rightId = rightWord === -1 ? 1000 : rightWord & SLOT_ID_MASK
    if (rightId < leftId) {
      slots.push(rightWord)
      values.push(toValues[right] ?? 0)
      right++
    } else if (leftId < rightId) {
      slots.push(leftId)
      values.push(DEFAULT_VALUE[leftId] ?? 0)
      left++
    } else {
      const value = toValues[right] ?? 0
      if (leftWord !== rightWord || fromValues[left] !== value) {
        slots.push(rightWord)
        values.push(value)
      }
      left++
      right++
    }
  }
  return new Resolved(slots, values)
}

/** `diffResolved`, remembered on `to` when both are shared. */
export function cachedDiff(from: Resolved, to: Resolved): Resolved {
  let diffs = to.diffs
  if (diffs === null) {
    diffs = new Map()
    to.diffs = diffs
  }
  let operations = diffs.get(from)
  if (operations === undefined) {
    operations = diffResolved(from, to)
    diffs.set(from, operations)
  }
  return operations
}

//#endregion

//#region merged styles and the cache

/**
 * A sequence of rules merged (spec 01, "Style merging"; `mergeRules` in `shared/rules.ts` is the
 * reference): the entries in ascending priority, each with the variants of the rule that won it.
 * Nothing in it depends on the element, so one object serves every element with the same rules.
 */
export class Merged {
  /**
   * The entries. A shared style with no variant that nothing inherits (the common static style) lets them go once it has resolved:
   * they are not needed again, and a mount of distinct styles keeps one fewer pair of arrays per element alive for the collector to copy.
   */
  words: number[]
  values: unknown[]
  /** Variants by entry index, or null when no entry has any. */
  readonly variants: (Variant[] | undefined)[] | null
  /** Union of the flags of the rules, plus the runtime's own bits. */
  readonly flags: number
  /** The themes of the sequence, in order. */
  readonly themes: CompiledTheme[] | null
  /** Union of the state bits of the variants. */
  readonly stateMask: number
  /** The resolved style does not depend on the element but on its state: shared by every element. */
  readonly shared: boolean
  /**
   * The resolved style depends on the element only through its computed `color` (`currentcolor`, and the default colour of a
   * border), which is one number: a style is shared by every element with the same state and colour. A card with a border in a
   * list of 1,000 resolves once.
   */
  readonly colorOnly: boolean
  private base: Resolved | null = null
  private byState: (Resolved | undefined)[] | null = null
  private byColor: Map<number, Resolved> | null = null

  constructor(
    words: number[],
    values: unknown[],
    variants: (Variant[] | undefined)[] | null,
    flags: number,
    themes: CompiledTheme[] | null,
    stateMask: number,
  ) {
    this.words = words
    this.values = values
    this.variants = variants
    this.flags = flags
    this.themes = themes
    this.stateMask = stateMask
    this.shared = (flags & DEPENDENT_FLAGS) === 0
    this.colorOnly = (flags & DEPENDENT_FLAGS) === FLAG_USES_CURRENT_COLOR
  }

  /** The resolved style at a state for an element whose computed colour is `color`, for a `colorOnly` merged style: cached per state and colour. */
  resolveForColor(maskedState: number, color: number): Resolved {
    let byColor = this.byColor
    if (byColor === null) {
      byColor = new Map()
      this.byColor = byColor
    }
    // The state bits are below 64, a colour is 32 bits: one number per pair.
    const key = maskedState * 0x100000000 + color
    let resolved = byColor.get(key)
    if (resolved === undefined) {
      resolved = resolveEntries(this, maskedState, true)
      resolved.shared = true
      byColor.set(key, resolved)
    }
    return resolved
  }

  /** The resolved style at a state, for a shared merged style: cached per masked state. */
  resolveShared(maskedState: number): Resolved {
    if (maskedState === 0) {
      let base = this.base
      if (base === null) {
        base = resolveEntries(this, 0, false)
        base.shared = true
        this.base = base
        if (this.variants === null && (this.flags & FLAG_HAS_INHERITED) === 0) {
          this.words = NO_WORDS
          this.values = NO_VALUES
        }
      }
      return base
    }
    let byState = this.byState
    if (byState === null) {
      byState = []
      this.byState = byState
    }
    let resolved = byState[maskedState]
    if (resolved === undefined) {
      resolved = resolveEntries(this, maskedState, false)
      resolved.shared = true
      byState[maskedState] = resolved
    }
    return resolved
  }
}

const NO_WORDS: number[] = []
const NO_VALUES: unknown[] = []

export const EMPTY_MERGED = new Merged([], [], null, 0, null, 0)

const scratchPriorities: number[] = []
// Scratch for merging: an entry key is taken in the current merge when its stamp equals `mergeStamp`.
const KEY_SPACE = 0x7100
const keyStamp = new Int32Array(KEY_SPACE)
const keyOwner = new Int32Array(KEY_SPACE)
const keyEntry = new Int32Array(KEY_SPACE)
let mergeStamp = 0

const BORDER_WIDTH_FIRST = slotId('borderTopWidth')
const BORDER_WIDTH_LAST = slotId('borderInlineEndWidth')

/**
 * Merges rules in `style` order, last last. Later entries win per key (`ENTRY_KEY_MASK`),
 * completely: the default and the variants of the earlier entry go. The entries come out in
 * ascending `slotPriority`, stably.
 */
export function buildMerged(rules: readonly CompiledRule[], themes: CompiledTheme[]): Merged {
  stats.merges += 1
  if (rules.length === 1 && themes.length === 0) {
    const only = rules[0]
    // One rule with no variants is its own merge: its entries are unique and sorted already (the contract, `checkRule`), so the
    // arrays are shared and nothing is copied.
    if (only !== undefined && (only.variants === undefined || only.variants.length === 0)) return singleRuleMerged(only)
  }
  let total = 0
  let plain = true
  for (let index = 0; index < rules.length; index++) {
    const rule = rules[index]
    if (rule === undefined) continue
    total += rule.slots.length
    if (rule.variants !== undefined && rule.variants.length > 0) plain = false
  }
  if (plain) return buildPlainMerged(rules, themes, total)
  const stamp = ++mergeStamp
  const words: number[] = []
  const values: unknown[] = []
  let variants: (Variant[] | undefined)[] | null = null
  let flags = 0
  let stateMask = 0
  // Walk last to first, so that the first rule to take a key is the one that wins it.
  for (let ruleIndex = rules.length - 1; ruleIndex >= 0; ruleIndex--) {
    const rule = rules[ruleIndex]
    if (rule === undefined) continue
    flags |= rule.flags
    const ruleSlots = rule.slots
    const ruleValues = rule.values
    for (let index = 0; index < ruleSlots.length; index++) {
      const word = ruleSlots[index] ?? 0
      const key = word & ENTRY_KEY_MASK
      if (keyStamp[key] === stamp) continue
      keyStamp[key] = stamp
      keyOwner[key] = ruleIndex
      keyEntry[key] = words.length
      words.push(word)
      const value = ruleValues[index]
      values.push(value)
      const id = word & SLOT_ID_MASK
      if (value === COLOR_CURRENT || (id >= BORDER_WIDTH_FIRST && id <= BORDER_WIDTH_LAST)) flags |= FLAG_USES_CURRENT_COLOR
    }
    const ruleVariants = rule.variants
    if (ruleVariants !== undefined) {
      for (let index = 0; index < ruleVariants.length; index++) {
        const variant: Variant | undefined = ruleVariants[index]
        if (variant === undefined) continue
        const key = variant.slot & ENTRY_KEY_MASK
        // Only the rule that won the entry brings its variants.
        if (keyStamp[key] !== stamp || keyOwner[key] !== ruleIndex) continue
        const position = keyEntry[key] ?? 0
        if (variants === null) variants = []
        const list = variants[position]
        if (list === undefined) variants[position] = [variant]
        else list.push(variant)
        stateMask |= variant.condition & STATE_MASK
        if (variant.value === COLOR_CURRENT) flags |= FLAG_USES_CURRENT_COLOR
      }
    }
  }
  const count = words.length
  if (variants !== null) {
    variants.length = count
  }
  // Collected last rule first: restore the order of the rules, then sort by priority, stably.
  words.reverse()
  values.reverse()
  variants?.reverse()
  // Priorities once per entry, then an insertion sort on them: the entries of one rule are sorted already, so most are in place.
  const priorities = scratchPriorities
  priorities.length = count
  let sorted = true
  for (let index = 0; index < count; index++) {
    const priority = slotPriority(words[index] ?? 0)
    priorities[index] = priority
    if (index > 0 && priority < (priorities[index - 1] ?? 0)) sorted = false
  }
  if (!sorted) {
    for (let index = 1; index < count; index++) {
      const word = words[index] ?? 0
      const value = values[index]
      const list = variants === null ? undefined : variants[index]
      const priority = priorities[index] ?? 0
      let position = index - 1
      while (position >= 0 && (priorities[position] ?? 0) > priority) {
        words[position + 1] = words[position] ?? 0
        values[position + 1] = values[position]
        priorities[position + 1] = priorities[position] ?? 0
        if (variants !== null) variants[position + 1] = variants[position]
        position--
      }
      words[position + 1] = word
      values[position + 1] = value
      priorities[position + 1] = priority
      if (variants !== null) variants[position + 1] = list
    }
  }
  if (themes.length > 0) flags |= FLAG_HAS_THEME
  return new Merged(words, values, variants, flags, themes.length === 0 ? null : themes.slice(), stateMask)
}

// The slot priority of an entry key, computed once per key: `slotPriority` is a function with branches and two table reads, and a
// merge asks for it once per entry. 0 means not computed yet (no priority is 0).
const priorityOfKey = new Int16Array(KEY_SPACE)

/**
 * The merge of rules that have no variants, which is every rule of a plain style: the same result as the general path below, with
 * the arrays allocated at their final size and filled from the end (so there is no reversal), and the priority of an entry read
 * from a table. Entries of one rule are sorted already, so only the order between rules is left to fix.
 */
function buildPlainMerged(rules: readonly CompiledRule[], themes: CompiledTheme[], total: number): Merged {
  void total
  const stamp = ++mergeStamp
  const words: number[] = []
  const values: unknown[] = []
  let flags = 0
  // Rules in order, entries in order, so that nothing is reversed afterwards. A later rule wins a key completely: the entry it
  // beats is dropped, and a drop is marked in place (-1, no slot word is negative) and removed once, at the end, if there was one.
  // Duplicate keys are the exception, so the stamp check is the only per-entry cost besides the two pushes.
  let dropped = 0
  for (let ruleIndex = 0; ruleIndex < rules.length; ruleIndex++) {
    const rule = rules[ruleIndex]
    if (rule === undefined) continue
    flags |= rule.flags
    const ruleSlots = rule.slots
    const ruleValues = rule.values
    for (let index = 0; index < ruleSlots.length; index++) {
      const word = ruleSlots[index] ?? 0
      const key = word & ENTRY_KEY_MASK
      if (keyStamp[key] === stamp) {
        // The same key in an earlier rule or earlier in this one: the earlier entry loses.
        for (let earlier = 0; earlier < words.length; earlier++) {
          const other = words[earlier] ?? -1
          if (other !== -1 && (other & ENTRY_KEY_MASK) === key) {
            words[earlier] = -1
            dropped++
            break
          }
        }
      } else {
        keyStamp[key] = stamp
      }
      words.push(word)
      values.push(ruleValues[index])
    }
  }
  let count = words.length
  if (dropped > 0) {
    let kept = 0
    for (let index = 0; index < count; index++) {
      const word = words[index] ?? -1
      if (word === -1) continue
      words[kept] = word
      values[kept] = values[index]
      kept++
    }
    words.length = kept
    values.length = kept
    count = kept
  }
  const priorities = scratchPriorities
  priorities.length = count
  let sorted = true
  for (let index = 0; index < count; index++) {
    const word = words[index] ?? 0
    const key = word & ENTRY_KEY_MASK
    let priority = priorityOfKey[key] ?? 0
    if (priority === 0) {
      priority = slotPriority(word)
      priorityOfKey[key] = priority
    }
    priorities[index] = priority
    if (index > 0 && priority < (priorities[index - 1] ?? 0)) sorted = false
    const id = word & SLOT_ID_MASK
    if (id >= BORDER_WIDTH_FIRST && id <= BORDER_WIDTH_LAST) flags |= FLAG_USES_CURRENT_COLOR
    else if (values[index] === COLOR_CURRENT) flags |= FLAG_USES_CURRENT_COLOR
  }
  if (!sorted) {
    for (let index = 1; index < count; index++) {
      const word = words[index] ?? 0
      const value = values[index]
      const priority = priorities[index] ?? 0
      let at = index - 1
      while (at >= 0 && (priorities[at] ?? 0) > priority) {
        words[at + 1] = words[at] ?? 0
        values[at + 1] = values[at]
        priorities[at + 1] = priorities[at] ?? 0
        at--
      }
      words[at + 1] = word
      values[at + 1] = value
      priorities[at + 1] = priority
    }
  }
  if (themes.length > 0) flags |= FLAG_HAS_THEME
  return new Merged(words, values, null, flags, themes.length === 0 ? null : themes.slice(), 0)
}

function singleRuleMerged(rule: CompiledRule): Merged {
  let flags = rule.flags
  const words = rule.slots
  const values = rule.values
  for (let index = 0; index < words.length; index++) {
    const id = (words[index] ?? 0) & SLOT_ID_MASK
    if (id >= BORDER_WIDTH_FIRST && id <= BORDER_WIDTH_LAST) flags |= FLAG_USES_CURRENT_COLOR
    else if (values[index] === COLOR_CURRENT) flags |= FLAG_USES_CURRENT_COLOR
  }
  return new Merged(words, values, null, flags, null, 0)
}

class TrieNode {
  /**
   * The rule or theme this node was created for. Ids are stable across a hot update while the
   * contents are not, so a hit also has to be the same object.
   */
  readonly entry: CompiledRule | CompiledTheme | null
  merged: Merged | null = null
  /** The first child is kept in two fields, and a map only from the second on: most nodes of a list of distinct rules have one. */
  firstId = 0
  firstChild: TrieNode | null = null
  next: Map<number, TrieNode> | null = null

  constructor(entry: CompiledRule | CompiledTheme | null) {
    this.entry = entry
  }
}

let trieRoot = new TrieNode(null)

/** Empties the merge cache, so the next mount of any rule merges from scratch. For benchmarks of a cold cache and for tests. */
export function resetMergeCache(): void {
  trieRoot = new TrieNode(null)
}

function childNode(node: TrieNode, entry: CompiledRule | CompiledTheme): TrieNode {
  const id = entry.id
  const first = node.firstChild
  if (first === null) {
    const created = new TrieNode(entry)
    node.firstId = id
    node.firstChild = created
    return created
  }
  if (node.firstId === id) {
    // A different object with a known id is a hot-updated rule. Replacing the node also drops
    // everything merged from the old rule after this prefix.
    if (first.entry === entry) return first
    const replaced = new TrieNode(entry)
    node.firstChild = replaced
    return replaced
  }
  let next = node.next
  if (next === null) {
    next = new Map()
    node.next = next
  }
  let child = next.get(id)
  if (child === undefined || child.entry !== entry) {
    child = new TrieNode(entry)
    next.set(id, child)
  }
  return child
}

/** The node of a sequence, or null when it holds a dynamic rule, which stays out of the cache. */
function walkTrie(node: TrieNode | null, style: StyleInput): TrieNode | null {
  if (node === null || isEmpty(style)) return node
  if (Array.isArray(style)) {
    let current: TrieNode | null = node
    for (let index = 0; index < style.length && current !== null; index++) current = walkTrie(current, style[index])
    return current
  }
  const entry = style as CompiledRule | CompiledTheme
  if (!isTheme(entry) && (entry.flags & FLAG_IS_DYNAMIC) !== 0) return null
  return childNode(node, entry)
}

/**
 * The merged style of a `style` value, after the tag's own rule if it has one. Cached on the
 * identity sequence of the rules, so a list of 1,000 rows with the same rules merges once. A
 * sequence with a dynamic rule is merged every time: its values change with its arguments.
 */
export function mergedFor(declared: StyleInput, tagRule: CompiledRule | null): Merged {
  const start = tagRule === null ? trieRoot : childNode(trieRoot, tagRule)
  if (isEmpty(declared)) {
    if (tagRule === null) return EMPTY_MERGED
    return nodeMerged(start, declared, tagRule)
  }
  const node = walkTrie(start, declared)
  if (node === null) return mergeUncached(declared, tagRule)
  return nodeMerged(node, declared, tagRule)
}

// Scratch for flattening a style: the arrays are emptied after use, so a merge allocates only what it keeps.
const scratchRules: CompiledRule[] = []
const scratchThemes: CompiledTheme[] = []

function mergeFlattened(declared: StyleInput, tagRule: CompiledRule | null): Merged {
  scratchRules.length = 0
  scratchThemes.length = 0
  if (tagRule !== null) scratchRules.push(tagRule)
  flatten(declared, scratchRules, scratchThemes)
  const merged = buildMerged(scratchRules, scratchThemes)
  scratchRules.length = 0
  scratchThemes.length = 0
  return merged
}

function nodeMerged(node: TrieNode, declared: StyleInput, tagRule: CompiledRule | null): Merged {
  let merged = node.merged
  if (merged === null) {
    merged = mergeFlattened(declared, tagRule)
    node.merged = merged
  }
  return merged
}

function mergeUncached(declared: StyleInput, tagRule: CompiledRule | null): Merged {
  return mergeFlattened(declared, tagRule)
}

//#endregion

//#region resolution

/** What resolving a style for one element reads about the element. A singleton the flush fills in. */
export interface ResolveContext {
  scope: Scope | null
  rtl: boolean
  /** The element's computed font size, for `em`. */
  fontSize: number
  /** The parent's computed font size, for `em` in `fontSize`. */
  parentFontSize: number
  /** The element's computed `color`, for `currentcolor`. */
  color: number
}
export const context: ResolveContext = { scope: null, rtl: false, fontSize: 16, parentFontSize: 16, color: 0x000000ff }

const SLOT_FONT_SIZE = slotId('fontSize')
const SLOT_COLOR = slotId('color')
const SLOT_BORDER_COLOR_FIRST = slotId('borderTopColor')

// The outputs of evalEntry and finalize, to avoid allocating a result per entry.
let rawValue: unknown = 0
let rawUnit = 0
let finalValue = 0
let finalUnit = 0

/**
 * Picks the value of entry `index` for a state: its default, then each matching variant in list
 * order, the last match winning. Returns 0 when the entry yields nothing (a `NaN` default and no
 * matching variant), 1 when it yields `rawValue` with `rawUnit`, and 2 when a variant matched
 * with `NaN`, which is the keyword `none` and removes the slot's earlier result.
 */
function evalEntry(merged: Merged, index: number, state: number, withContext: boolean): number {
  let value = merged.values[index]
  let unit = ((merged.words[index] ?? 0) >> UNIT_SHIFT) & 0xf
  let yielded = !(typeof value === 'number' && value !== value)
  const list = merged.variants === null ? undefined : merged.variants[index]
  if (list !== undefined) {
    for (let at = 0; at < list.length; at++) {
      const variant: Variant | undefined = list[at]
      if (variant === undefined) continue
      const condition = variant.condition
      if ((condition & CONDITION_PLACEHOLDER) !== 0) continue
      const needed = condition & STATE_MASK
      if ((state & needed) !== needed) continue
      if (variant.media !== undefined && (!withContext || !matchesQuery(variant.media))) continue
      value = variant.value
      unit = unitOf(variant.slot)
      yielded = true
    }
  }
  if (!yielded) return 0
  if (typeof value === 'number' && value !== value) return 2
  rawValue = value
  rawUnit = unit
  return 1
}

/**
 * Turns `rawValue` and `rawUnit` of an entry of slot `entrySlot` into the number written for the
 * physical slot `target`: variables are looked up in the element's scope and encoded for the
 * property, `rem`, `em` and viewport units become points, `currentcolor` becomes the element's
 * colour. Returns false when there is no value to write (a structured value that a later
 * milestone handles, a keyword the property does not take). Sets `finalValue` and `finalUnit`.
 */
function finalize(target: number, entrySlot: number): boolean {
  let value = rawValue
  let unit = rawUnit
  if (typeof value === 'object') {
    if (value === null) return false
    const reference = value as VarRef
    if (reference.k !== ValueKind.Var) return false
    const table = context.scope === null ? undefined : context.scope.table
    const found = resolveVariable(reference, table, matchesQuery)
    const encoded = encodeVarValue(entrySlot, reference.def.kind, found)
    if (encoded === undefined) return false
    value = encoded.value
    unit = encoded.unit
  }
  if (typeof value !== 'number') return false
  let result: number = value
  switch (ENC[target]) {
    case Encoding.Length:
      switch (unit) {
        case UnitTag.Points:
        case UnitTag.Percent:
          break
        case UnitTag.Rem:
          result = result * 16 * environment.fontScale
          unit = UnitTag.Points
          break
        case UnitTag.Em:
          result = result * (entrySlot === SLOT_FONT_SIZE ? context.parentFontSize : context.fontSize)
          unit = UnitTag.Points
          break
        case UnitTag.Vw:
          result = (result / 100) * environment.width
          unit = UnitTag.Points
          break
        case UnitTag.Vh:
          result = (result / 100) * environment.height
          unit = UnitTag.Points
          break
        case UnitTag.Vmin:
          result = (result / 100) * Math.min(environment.width, environment.height)
          unit = UnitTag.Points
          break
        case UnitTag.Vmax:
          result = (result / 100) * Math.max(environment.width, environment.height)
          unit = UnitTag.Points
          break
        case UnitTag.Auto:
        case UnitTag.MaxContent:
        case UnitTag.FitContent:
          result = 0
          break
        default:
          return false
      }
      break
    case Encoding.Color:
      if (result === COLOR_CURRENT) result = context.color
      unit = UnitTag.Points
      break
    default:
      unit = UnitTag.Points
      break
  }
  if (result !== result) return false
  finalValue = result
  finalUnit = unit
  return true
}

// Scratch for a resolution, by physical slot: an entry is set in the current resolution when its stamp equals `resolveStamp`.
const resultStamp = new Int32Array(SLOT_COUNT)
const resultWord = new Int32Array(SLOT_COUNT)
const resultValue = new Float64Array(SLOT_COUNT)
const touched: number[] = []
let resolveStamp = 0

/**
 * Resolves a merged style to one value per physical slot (`resolveStyle` in `shared/rules.ts` is
 * the reference). Entries are taken in ascending priority, and each one that yields a value
 * replaces the earlier result for its physical slot, which is how a logical slot and a physical
 * one compete. Only the slots this milestone writes are resolved.
 *
 * `withContext` is false for a shared style, which reads nothing from the element: the media
 * queries do not match and no scope exists. Otherwise `context` is read.
 */
export function resolveEntries(merged: Merged, state: number, withContext: boolean): Resolved {
  stats.resolves += 1
  if (!withContext && merged.variants === null) {
    const fast = resolveSimple(merged)
    if (fast !== null) return fast
  }
  const stamp = ++resolveStamp
  touched.length = 0
  const words = merged.words
  const rtl = withContext && context.rtl
  const simple = !withContext && merged.variants === null
  for (let index = 0; index < words.length; index++) {
    const word = words[index] ?? 0
    const entrySlot = word & SLOT_ID_MASK
    const target = rtl ? (PHYSICAL_RTL[entrySlot] ?? entrySlot) : (PHYSICAL_LTR[entrySlot] ?? entrySlot)
    if (APPLIED[target] === 0) continue
    if (simple) {
      // A shared style with no variant: every value is a finished number (`rem`, `em`, viewport units, variables and
      // `currentcolor` make a style dependent). Nothing to evaluate or finalize but the unit of a length.
      const plain = merged.values[index]
      if (typeof plain !== 'number' || plain !== plain) continue
      if (resultStamp[target] !== stamp) {
        resultStamp[target] = stamp
        touched.push(target)
      }
      resultWord[target] = target | (ENC[target] === Encoding.Length ? word & UNIT_MASK : 0)
      resultValue[target] = ENC[target] === Encoding.Length && ((word >> UNIT_SHIFT) & 0xf) >= UnitTag.Auto ? 0 : plain
      continue
    }
    const status = evalEntry(merged, index, state, withContext)
    if (status === 0) continue
    if (status === 2 || !finalize(target, entrySlot)) {
      // `none`, or a value this milestone cannot write: the slot has no value from this entry on.
      if (resultStamp[target] === stamp) resultWord[target] = -1
      continue
    }
    if (resultStamp[target] !== stamp) {
      resultStamp[target] = stamp
      touched.push(target)
    }
    resultWord[target] = target | (finalUnit << UNIT_SHIFT)
    resultValue[target] = finalValue
  }
  if (withContext && (merged.flags & FLAG_USES_CURRENT_COLOR) !== 0) addDefaultBorderColors(stamp)
  // Canonical order: ascending slot id.
  for (let index = 1; index < touched.length; index++) {
    const id = touched[index] ?? 0
    let position = index - 1
    while (position >= 0 && (touched[position] ?? 0) > id) {
      touched[position + 1] = touched[position] ?? 0
      position--
    }
    touched[position + 1] = id
  }
  const slots: number[] = []
  const values: number[] = []
  for (let index = 0; index < touched.length; index++) {
    const id = touched[index] ?? 0
    const word = resultWord[id] ?? -1
    if (word === -1) continue
    slots.push(word)
    values.push(resultValue[id] ?? 0)
  }
  return new Resolved(slots, values)
}

/**
 * `resolveEntries` for a shared style with no variant, where every value is a finished number: the entries are collected as they
 * are, sorted by slot id, and checked for two entries of one physical slot (a longhand and a shorthand, a logical and a physical
 * slot), which is the only case that needs the priority walk of the general path. Returns null for that case, and the caller
 * takes the general path.
 */
function resolveSimple(merged: Merged): Resolved | null {
  const words = merged.words
  const entries = merged.values
  const count = words.length
  const slots: number[] = []
  const values: number[] = []
  const seen = seenTargets
  seen[0] = 0
  seen[1] = 0
  seen[2] = 0
  seen[3] = 0
  let ordered = true
  let previous = -1
  for (let index = 0; index < count; index++) {
    const word = words[index] ?? 0
    const entrySlot = word & SLOT_ID_MASK
    const target = PHYSICAL_LTR[entrySlot] ?? entrySlot
    if (APPLIED[target] === 0) continue
    const plain = entries[index]
    if (typeof plain !== 'number' || plain !== plain) continue
    // Two entries for one physical slot (a longhand and a shorthand, a logical and a physical slot) need the priority walk.
    const bit = 1 << (target & 31)
    const group = target >> 5
    if (((seen[group] ?? 0) & bit) !== 0) return null
    seen[group] = (seen[group] ?? 0) | bit
    if (target < previous) ordered = false
    previous = target
    if (ENC[target] === Encoding.Length) {
      slots.push(target | (word & UNIT_MASK))
      values.push(((word >> UNIT_SHIFT) & 0xf) >= UnitTag.Auto ? 0 : plain)
    } else {
      slots.push(target)
      values.push(plain)
    }
  }
  const resolved = new Resolved(slots, values)
  resolved.sorted = ordered
  return resolved
}

// One bit per physical slot (there are fewer than 128), for `resolveSimple`.
const seenTargets = new Int32Array(4)

/** A border whose colour is not set takes the element's `color` (the initial `border-color` is `currentcolor`). */
function addDefaultBorderColors(stamp: number): void {
  for (let edge = 0; edge < 4; edge++) {
    const width = BORDER_WIDTH_FIRST + edge
    // The four border widths are consecutive in the table: top, right, bottom, left.
    if (resultStamp[width] !== stamp || (resultWord[width] ?? -1) === -1 || (resultValue[width] ?? 0) <= 0) continue
    const color = SLOT_BORDER_COLOR_FIRST + edge
    if (resultStamp[color] === stamp && (resultWord[color] ?? -1) !== -1) continue
    if (resultStamp[color] !== stamp) {
      resultStamp[color] = stamp
      touched.push(color)
    }
    resultWord[color] = color
    resultValue[color] = context.color
  }
}

/**
 * The inherited values of an element: the parent's, with the element's own entries on top. Returns
 * the parent's object itself when the element sets nothing that differs, so that elements share
 * one record until one of them changes an inherited property. `context.parentFontSize` and
 * `context.color` must hold the parent's computed values; this sets `context.fontSize` and
 * `context.color` to the element's.
 */
export function computeInherited(merged: Merged, state: number, parent: Inherited): Inherited {
  context.fontSize = parent.fontSize
  context.parentFontSize = parent.fontSize
  context.color = parent.color
  if ((merged.flags & FLAG_HAS_INHERITED) === 0) return parent
  const count = INHERITED_SLOTS.length
  let values: unknown[] | null = null
  let units: number[] | null = null
  const words = merged.words
  // The font size first, because `em` in the other lengths is relative to it, then the colour.
  for (let pass = 0; pass < 3; pass++) {
    for (let index = 0; index < words.length; index++) {
      const slot = (words[index] ?? 0) & SLOT_ID_MASK
      const position = INHERITED_INDEX[slot] ?? -1
      if (position < 0) continue
      const isFontSize = slot === SLOT_FONT_SIZE
      const isColor = slot === SLOT_COLOR
      if (pass === 0 ? !isFontSize : pass === 1 ? !isColor : isFontSize || isColor) continue
      const status = evalEntry(merged, index, state, true)
      if (status === 0) continue
      let value: unknown
      let unit = 0
      if (status === 2) {
        value = undefined
      } else if (typeof rawValue === 'string') {
        value = rawValue
      } else if (finalizeInherited(slot)) {
        value = finalValue
        unit = finalUnit
      } else {
        continue
      }
      if (values === null) {
        values = parent.values.slice()
        units = parent.units.slice()
      }
      values[position] = value
      if (units !== null) units[position] = unit
      if (isFontSize) context.fontSize = typeof value === 'number' ? value : parent.fontSize
      if (isColor) context.color = typeof value === 'number' ? value : parent.color
      // The colour of `color: currentcolor` is the parent's, which `context.color` still is at this point.
    }
  }
  if (values === null || units === null) return parent
  let same = true
  for (let index = 0; index < count; index++) {
    if (values[index] !== parent.values[index] || units[index] !== parent.units[index]) {
      same = false
      break
    }
  }
  return same ? parent : new Inherited(values, units)
}

/** `finalize` for an inherited slot, which keeps the keyword units a length can have (`lineHeight: normal`, a unitless multiplier). */
function finalizeInherited(slot: number): boolean {
  if (ENC[slot] === Encoding.Length && (rawUnit === UnitTag.Unitless || rawUnit === UnitTag.Normal)) {
    if (typeof rawValue !== 'number') return false
    finalValue = rawValue
    finalUnit = rawUnit
    return true
  }
  const wasApplied = APPLIED[slot]
  // `finalize` only needs the encoding of the target slot, which the inherited slots have.
  void wasApplied
  return finalize(slot, slot)
}

//#endregion

//#region the style setter's cheap view of a merged style

export function usesPseudo(flags: number): boolean {
  return (flags & FLAG_HAS_PSEUDO) !== 0
}

//#endregion
