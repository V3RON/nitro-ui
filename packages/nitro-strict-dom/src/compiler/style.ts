import {
  CONDITION_PLACEHOLDER,
  STATE_ACTIVE,
  STATE_DISABLED,
  STATE_FOCUS,
  STATE_FOCUS_VISIBLE,
  STATE_FOCUS_WITHIN,
  STATE_HOVER,
  UnitTag,
  ValueKind,
  type CompiledRule,
  type MediaQuery,
  type UnitTagValue,
  type VarDefinition,
  type VarRef,
} from '../shared/format'
import { SHORTHAND_TABLE, SLOT_TABLE, resolveProperty, slotEntry, type ShorthandDef, type SlotName } from '../shared/properties'
import { createRule, type RuleEntry, type VariantEntry } from '../shared/rules'
import { VARIABLE_ENCODINGS, encodeVarValue } from '../shared/vars'
import { DynamicTemplate, DynamicValue, FirstThatWorks } from './dynamic-values'
import { DiagnosticCode, StyleDiagnostic, closest, show } from './diagnostics'
import { HOLE_END, HOLE_START } from './transform'
import { parseNumberToken, splitTopLevel } from './lexical'
import { andMediaQueries, parseMediaQuery } from './media'
import { ellipticalRadius, normalizeValue, splitShorthand, templateText } from './values'

/**
 * An authored style object (the value of one key of `css.create`) to a `CompiledRule`:
 * shorthand expansion with the priority classes of format.ts, conditions to variants, variables
 * to `VarRef`. The plugin and the runtime fallback both call `compileStyleObject`.
 */

/** Where an authored object's keys and values are in the source, when it came from source. */
export type Locator = (container: object, key: string, part: 'key' | 'value') => number | undefined

export interface StyleOptions {
  /** `CompiledRule.id`. */
  readonly id: number
  /** Development builds: `Button.tsx:root`. */
  readonly debugName?: string
  readonly locate?: Locator
  /** Development builds: media queries keep their text as `debugName`. */
  readonly dev?: boolean
  /** The rule is a dynamic rule: transforms are operation lists, never a matrix (format.ts, "Dynamic rules"). */
  readonly inDynamicRule?: boolean
  /**
   * The runtime fallback of a dynamic rule: the compiled function checks nothing per call (a colour
   * that is not valid is `NaN`, a value out of range is passed on), so the fallback does not either.
   */
  readonly lenient?: boolean
}

const PSEUDO_KEYS: Readonly<Record<string, number>> = {
  ':hover': STATE_HOVER,
  ':active': STATE_ACTIVE,
  ':focus': STATE_FOCUS,
  ':focus-visible': STATE_FOCUS_VISIBLE,
  ':focus-within': STATE_FOCUS_WITHIN,
  ':disabled': STATE_DISABLED,
  '::placeholder': CONDITION_PLACEHOLDER,
}

const slotNames: readonly string[] = SLOT_TABLE.map((entry) => entry.name)
const ALL_PROPERTY_NAMES: readonly string[] = [...slotNames, ...SHORTHAND_TABLE.map((entry) => entry.name)]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A plain object that has a `default` key: a condition object. */
function isConditionObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || 'k' in value) return false
  if (value instanceof DynamicValue || value instanceof DynamicTemplate || value instanceof FirstThatWorks) return false
  return Object.hasOwn(value, 'default')
}

function isVarDefinition(value: unknown): value is VarDefinition {
  return isRecord(value) && value.k === ValueKind.VarDefinition
}

//#region conditions

interface Leaf {
  readonly state: number
  readonly media: MediaQuery | undefined
  readonly mediaCount: number
  readonly value: unknown
  /** Where the value was written, for locating errors. */
  readonly container: object
  readonly key: string
}

const CONDITION_KEYS = [...Object.keys(PSEUDO_KEYS), '@media <query>']

function collectLeaves(property: string, node: unknown, container: object, key: string, state: number, media: MediaQuery | undefined, mediaCount: number, out: Leaf[], options: StyleOptions): void {
  if (!isConditionObject(node)) {
    if (isRecord(node) && !('k' in node) && !(node instanceof DynamicValue) && !(node instanceof DynamicTemplate) && !(node instanceof FirstThatWorks)) {
      const keys = Object.keys(node)
      const conditions = keys.some((candidate) => candidate in PSEUDO_KEYS || candidate.startsWith('@media'))
      const conditionKey = keys.find((candidate) => candidate in PSEUDO_KEYS || candidate.startsWith('@media'))
      throw new StyleDiagnostic(
        conditions ? DiagnosticCode.UnsupportedCondition : DiagnosticCode.InvalidValue,
        conditions
          ? `\`${property}\` has conditions but no \`default\`. Write \`{ default: ..., '${conditionKey ?? ':hover'}': ... }\`.`
          : `\`${property}: ${show(node)}\` is not a value. Use a number, a string, a variable, or a condition object with a \`default\` key.`,
        { property: property },
      ).locate(options.locate?.(container, key, 'value'))
    }
    out.push({ state: state, media: media, mediaCount: mediaCount, value: node, container: container, key: key })
    return
  }
  for (const [childKey, child] of Object.entries(node)) {
    if (child === undefined) continue
    if (childKey === 'default') {
      collectLeaves(property, child, node, childKey, state, media, mediaCount, out, options)
    } else if (Object.hasOwn(PSEUDO_KEYS, childKey)) {
      collectLeaves(property, child, node, childKey, state | (PSEUDO_KEYS[childKey] ?? 0), media, mediaCount, out, options)
    } else if (childKey.startsWith('@media')) {
      let query: MediaQuery
      try {
        const parsed = parseMediaQuery(childKey.slice('@media'.length), { debugName: options.dev === true })
        query = media === undefined ? parsed : andMediaQueries(media, parsed)
      } catch (error) {
        if (error instanceof StyleDiagnostic) error.locate(options.locate?.(node, childKey, 'key'))
        throw error
      }
      collectLeaves(property, child, node, childKey, state, query, mediaCount + 1, out, options)
    } else {
      const near = closest(childKey, CONDITION_KEYS)
      throw new StyleDiagnostic(
        DiagnosticCode.UnsupportedCondition,
        `\`${childKey}\` is not a supported condition of \`${property}\`. Supported: ${CONDITION_KEYS.join(', ')}.${near === undefined ? '' : ` Did you mean \`${near}\`?`}`,
        { property: property },
      ).locate(options.locate?.(node, childKey, 'key'))
    }
  }
}

//#endregion

//#region values to slot targets

interface Target {
  readonly slot: SlotName
  readonly value: unknown
  readonly unit: UnitTagValue
}

function makeVarRef(definition: VarDefinition): VarRef {
  return Object.freeze({ k: ValueKind.Var, id: definition.id, def: definition })
}

function describeVar(definition: VarDefinition): string {
  return definition.debugName ?? `variable ${definition.id}`
}

/** A variable as a whole value of slot `slotId`: every value it can have must encode for the property. */
function checkVariable(slotId: number, property: string, definition: VarDefinition): void {
  const entry = slotEntry(slotId)
  if (entry === undefined) return
  const encoding: string = entry.value.enc
  if (!(VARIABLE_ENCODINGS as readonly string[]).includes(encoding)) {
    throw new StyleDiagnostic(
      DiagnosticCode.InvalidVariableUse,
      `\`${property}\` cannot take a variable (${describeVar(definition)}). Variables work in lengths, numbers, colours, keywords, strings, font weights and z-index; not in ${encoding.replace('-', ' ')} values.`,
      { property: property },
    )
  }
  const kinds = ['a number', 'a length', 'a colour', 'a string']
  const values = [definition.default, ...(definition.conditions ?? []).map((condition) => condition.value)]
  for (const value of values) {
    if (encodeVarValue(slotId, definition.kind, value) === undefined) {
      throw new StyleDiagnostic(
        DiagnosticCode.InvalidVariableUse,
        `\`${property}\` cannot use ${describeVar(definition)}: its value ${show(value.value)} is ${kinds[definition.kind] ?? 'a value'} that ${property} does not accept.`,
        { property: property },
      )
    }
  }
}

function targetsOfValue(slotName: SlotName, property: string, value: unknown, options: StyleOptions): Target {
  const slotId = SLOT_TABLE.findIndex((entry) => entry.name === slotName)
  if (isVarDefinition(value)) {
    checkVariable(slotId, property, value)
    return { slot: slotName, value: makeVarRef(value), unit: UnitTag.Points }
  }
  if (value instanceof FirstThatWorks) {
    const failures: string[] = []
    for (const candidate of value.values) {
      try {
        return targetsOfValue(slotName, property, candidate, options)
      } catch (error) {
        if (!(error instanceof StyleDiagnostic)) throw error
        failures.push(`${show(candidate)}: ${error.message.replace(/^`[^`]*` /, '')}`)
      }
    }
    throw new StyleDiagnostic(
      DiagnosticCode.UnsupportedValue,
      `None of the values of css.firstThatWorks is supported for \`${property}\`. ${failures.join(' ')}`,
      { property: property },
    )
  }
  const encoded = normalizeValue(slotId, property, value, options)
  return { slot: slotName, value: encoded.value, unit: encoded.unit }
}

/** The terms of a shorthand value, `undefined` if the value is a single thing that applies to every slot. */
function termsOf(value: unknown): unknown[] {
  if (typeof value === 'string') return splitShorthand(value)
  if (value instanceof DynamicTemplate) {
    const text = templateText(value)
    const terms = splitShorthand(text)
    const pattern = new RegExp(`${HOLE_START}(\\d+)${HOLE_END}`, 'g')
    return terms.map((term) => {
      if (!term.includes(HOLE_START)) return term
      const holes: DynamicValue[] = []
      const quasis: string[] = []
      let last = 0
      for (const match of term.matchAll(pattern)) {
        quasis.push(term.slice(last, match.index))
        const hole = value.holes[Number(match[1])]
        if (hole === undefined) throw new Error('nitro-strict-dom: a template hole is missing')
        holes.push(hole)
        last = match.index + match[0].length
      }
      quasis.push(term.slice(last))
      return new DynamicTemplate(quasis, holes)
    })
  }
  return [value]
}

function shorthandCountError(shorthand: ShorthandDef, property: string, value: unknown, most: number): never {
  throw new StyleDiagnostic(DiagnosticCode.InvalidValue, `\`${property}: ${show(value)}\` is invalid. ${shorthand.name} takes 1 to ${most} values.`, { property: property })
}

function expandFlex(shorthand: ShorthandDef, property: string, value: unknown, options: StyleOptions): Target[] {
  const [grow, shrink, basis] = shorthand.slots
  if (grow === undefined || shrink === undefined || basis === undefined) throw new Error('nitro-strict-dom: flex shorthand slots are missing')
  const auto = (): Target => targetsOfValue(basis, property, 'auto', options)
  const percentZero: Target = { slot: basis, value: 0, unit: UnitTag.Percent }
  if (typeof value === 'number') {
    return [targetsOfValue(grow, property, value, options), { slot: shrink, value: 1, unit: UnitTag.Points }, percentZero]
  }
  if (typeof value !== 'string') {
    throw new StyleDiagnostic(DiagnosticCode.InvalidValue, `\`${property}: ${show(value)}\` is invalid. flex takes a number or a string such as \`1 1 0%\`.`, { property: property })
  }
  const text = value.trim()
  const keywordTargets = (g: number, s: number): Target[] => [
    { slot: grow, value: g, unit: UnitTag.Points },
    { slot: shrink, value: s, unit: UnitTag.Points },
    auto(),
  ]
  if (text === 'auto') return keywordTargets(1, 1)
  if (text === 'none') return keywordTargets(0, 0)
  if (text === 'initial') return keywordTargets(0, 1)
  const terms = splitTopLevel(text, ' ')
  const numbers = terms.map((term) => parseNumberToken(term))
  if (terms.length === 1) {
    const first = numbers[0]
    if (first !== undefined) return [targetsOfValue(grow, property, first, options), { slot: shrink, value: 1, unit: UnitTag.Points }, percentZero]
    return [{ slot: grow, value: 1, unit: UnitTag.Points }, { slot: shrink, value: 1, unit: UnitTag.Points }, targetsOfValue(basis, property, terms[0], options)]
  }
  if (terms.length === 2) {
    const [first, second] = numbers
    if (first === undefined) shorthandCountError(shorthand, property, value, 3)
    if (second !== undefined) return [targetsOfValue(grow, property, first, options), targetsOfValue(shrink, property, second, options), percentZero]
    return [targetsOfValue(grow, property, first, options), { slot: shrink, value: 1, unit: UnitTag.Points }, targetsOfValue(basis, property, terms[1], options)]
  }
  if (terms.length === 3) {
    const [first, second, third] = numbers
    if (first === undefined || second === undefined || third !== undefined) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidValue, `\`${property}: ${show(value)}\` is invalid. Write flex as <grow> <shrink> <basis>.`, { property: property })
    }
    return [targetsOfValue(grow, property, first, options), targetsOfValue(shrink, property, second, options), targetsOfValue(basis, property, terms[2], options)]
  }
  return shorthandCountError(shorthand, property, value, 3)
}

function expandShorthand(shorthand: ShorthandDef, property: string, value: unknown, options: StyleOptions): Target[] {
  if (shorthand.form === 'flex') {
    if (value instanceof DynamicValue || value instanceof DynamicTemplate) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidDynamicRule, '`flex` cannot use a parameter. Set flexGrow, flexShrink and flexBasis separately.', { property: property })
    }
    if (isVarDefinition(value)) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidVariableUse, '`flex` cannot take a variable. Set flexGrow, flexShrink and flexBasis separately.', { property: property })
    }
    return expandFlex(shorthand, property, value, options)
  }
  const slots = shorthand.slots
  if (isVarDefinition(value) || value instanceof FirstThatWorks) return slots.map((slot) => targetsOfValue(slot, property, value, options))
  if (shorthand.name === 'borderRadius' && typeof value === 'string' && value.includes('/')) return ellipticalRadius(property, value)
  const terms = termsOf(value)
  const most = shorthand.form === 'pair' ? 2 : 4
  if (terms.length < 1 || terms.length > most) return shorthandCountError(shorthand, property, value, most)
  const pick = (index: number): unknown => {
    if (shorthand.form === 'pair') return terms[terms.length === 1 ? 0 : index]
    // CSS box rule: 1 value all, 2 vertical horizontal, 3 top horizontal bottom, 4 each
    const map = terms.length === 1 ? [0, 0, 0, 0] : terms.length === 2 ? [0, 1, 0, 1] : terms.length === 3 ? [0, 1, 2, 1] : [0, 1, 2, 3]
    return terms[map[index] ?? 0]
  }
  return slots.map((slot, index) => targetsOfValue(slot, property, pick(index), options))
}

//#endregion

/** The result of compiling one authored property: its default entries and its variants. */
function compileProperty(
  name: string,
  authored: unknown,
  container: object,
  entries: RuleEntry[],
  variants: VariantEntry[],
  options: StyleOptions,
): void {
  const resolved = resolveProperty(name)
  if (resolved === undefined) {
    if (name.startsWith(':') || name.startsWith('@media')) {
      const example = name.startsWith(':') ? name : '@media (min-width: 768px)'
      throw new StyleDiagnostic(
        DiagnosticCode.UnsupportedCondition,
        `\`${name}\` cannot be a key of a rule: conditions go inside the property they change. Write \`color: { default: ..., '${example}': ... }\`.`,
        { property: name },
      ).locate(options.locate?.(container, name, 'key'))
    }
    const near = closest(name, [...ALL_PROPERTY_NAMES, 'transition', 'animation', 'border', 'outline', 'font', 'background', 'textDecoration'])
    const extra =
      near === 'transition' || near === 'animation' || near === 'border' || near === 'outline' || near === 'font' || near === 'background' || near === 'textDecoration'
        ? ` The \`${near}\` shorthand is not supported; write the longhand properties.`
        : near === undefined
          ? ''
          : ` Did you mean \`${near}\`?`
    throw new StyleDiagnostic(DiagnosticCode.UnknownProperty, `\`${name}\` is not a supported style property.${extra}`, { property: name }).locate(options.locate?.(container, name, 'key'))
  }
  const leaves: Leaf[] = []
  collectLeaves(name, authored, container, name, 0, undefined, 0, leaves, options)
  const shorthandName = resolved.type === 'shorthand' ? (resolved.shorthand.name as RuleEntry['shorthand']) : undefined
  for (const leaf of leaves) {
    const isDefault = leaf.state === 0 && leaf.media === undefined
    let targets: Target[]
    if (leaf.value === null) {
      if (!isDefault) continue
      const slotsOf = resolved.type === 'shorthand' ? resolved.shorthand.slots : [SLOT_TABLE[resolved.slot]?.name as SlotName]
      targets = slotsOf.map((slot) => ({ slot: slot, value: Number.NaN, unit: UnitTag.Points }))
    } else {
      try {
        targets =
          resolved.type === 'shorthand'
            ? expandShorthand(resolved.shorthand, name, leaf.value, options)
            : [targetsOfValue(SLOT_TABLE[resolved.slot]?.name as SlotName, name, leaf.value, options)]
      } catch (error) {
        if (error instanceof StyleDiagnostic) error.locate(options.locate?.(leaf.container, leaf.key, 'value'))
        throw error
      }
    }
    for (const target of targets) {
      if (isDefault) {
        entries.push({ slot: target.slot, value: target.value, unit: target.unit, ...(shorthandName === undefined ? {} : { shorthand: shorthandName }) })
      } else {
        variants.push({
          slot: target.slot,
          value: target.value,
          unit: target.unit,
          condition: leaf.state,
          ...(leaf.media === undefined ? {} : { media: leaf.media, mediaCount: leaf.mediaCount }),
          ...(shorthandName === undefined ? {} : { shorthand: shorthandName }),
        })
      }
    }
  }
}

/**
 * Compiles an object of style properties. Throws `StyleDiagnostic` for the first invalid
 * property. Properties are processed in source order.
 */
export function compileStyleObject(style: object, options: StyleOptions): CompiledRule {
  const entries: RuleEntry[] = []
  const variants: VariantEntry[] = []
  for (const [name, authored] of Object.entries(style)) {
    if (authored === undefined) continue
    compileProperty(name, authored, style, entries, variants, options)
  }
  // an explicit default and a variant-only slot would both be fine; createRule adds the missing `NaN` entries
  return createRule(options.id, entries, variants.length === 0 ? undefined : variants, options.debugName)
}

