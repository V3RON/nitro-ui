import { UnitTag, VarKind, type CompiledTheme, type MediaQuery, type UnitTagValue, type VarKindValue, type VarRef, type VarValue, type VarValues } from './format'
import { slotEntry } from './properties'

/**
 * Variables hold a whole property value (format.ts, "Variables and themes"). This is how a
 * resolved `VarValue` becomes the encoded value of a slot: one implementation for the compiler
 * (to check each use site at build time) and the runtime (to resolve it once per scope and rule).
 */

/** The value encodings (`ValueSpec.enc`) a variable can be used in. Others are a build error. */
export const VARIABLE_ENCODINGS = ['length', 'number', 'color', 'enum', 'flags', 'string', 'font-weight', 'z-index'] as const

export interface EncodedValue {
  /** What goes into `values[i]`. */
  readonly value: unknown
  /** What goes into the unit bits of the slot word. */
  readonly unit: UnitTagValue
}

function encoded(value: unknown, unit: UnitTagValue = UnitTag.Points): EncodedValue {
  return { value: value, unit: unit }
}

/**
 * A keyword or other string, encoded for the property `slotId`, or `undefined` when the property
 * does not accept it. The same string encodes differently per property: `'center'` is 1 for
 * `justifyContent` and 4 for `alignItems`; `'auto'` is the unit tag `Auto` for `width`, the index 0
 * for `alignSelf` and `NaN` for `zIndex`.
 */
export function encodeKeyword(slotId: number, keyword: string): EncodedValue | undefined {
  const entry = slotEntry(slotId)
  if (entry === undefined) return undefined
  const spec = entry.value
  switch (spec.enc) {
    case 'enum': {
      const values: readonly string[] = spec.values
      const aliases: Readonly<Record<string, string>> = spec.aliases
      const reserved: readonly string[] = spec.reserved
      const target = aliases[keyword] ?? keyword
      const index = values.indexOf(target)
      return index === -1 || reserved.includes(target) ? undefined : encoded(index)
    }
    case 'length': {
      const keywords: readonly string[] = spec.keywords
      if (!keywords.includes(keyword)) return undefined
      switch (keyword) {
        case 'auto':
          return encoded(0, UnitTag.Auto)
        case 'max-content':
          return encoded(0, UnitTag.MaxContent)
        case 'fit-content':
          return encoded(0, UnitTag.FitContent)
        case 'normal':
          return encoded(0, UnitTag.Normal)
        default:
          return encoded(Number.NaN)
      }
    }
    case 'string':
      return encoded(keyword)
    case 'font-weight':
      return keyword === 'normal' ? encoded(400) : keyword === 'bold' ? encoded(700) : undefined
    case 'z-index':
      return keyword === 'auto' ? encoded(Number.NaN) : undefined
    case 'flags': {
      if (keyword === spec.none) return encoded(0)
      const flags: readonly string[] = spec.flags
      let bits = 0
      for (const word of keyword.split(' ')) {
        const index = flags.indexOf(word)
        if (index === -1) return undefined
        bits |= 1 << index
      }
      return encoded(bits)
    }
    default:
      return undefined
  }
}

/**
 * A resolved value of a variable of `kind`, encoded for the property `slotId`, or `undefined` when
 * the property does not accept it (a colour in `width`, a length in `opacity`, a keyword the
 * property does not have). A `Number` takes the property's plain-number unit: `Unitless` for
 * `lineHeight`, points for other lengths.
 */
export function encodeVarValue(slotId: number, kind: VarKindValue, variable: VarValue): EncodedValue | undefined {
  const entry = slotEntry(slotId)
  if (entry === undefined) return undefined
  const spec = entry.value
  switch (kind) {
    case VarKind.Number:
      switch (spec.enc) {
        case 'length':
          return encoded(variable.value, spec.unitless ? UnitTag.Unitless : UnitTag.Points)
        case 'number':
        case 'font-weight':
        case 'z-index':
          return encoded(variable.value)
        default:
          return undefined
      }
    case VarKind.Length:
      return spec.enc === 'length' ? encoded(variable.value, variable.unit) : undefined
    case VarKind.Color:
      return spec.enc === 'color' ? encoded(variable.value) : undefined
    case VarKind.String:
      return typeof variable.value === 'string' ? encodeKeyword(slotId, variable.value) : undefined
    default:
      return undefined
  }
}

//#region scopes (the reference semantics)

/** The value lists in force at an element: variable id to what the nearest theme of its group says. */
export type VarScope = ReadonlyMap<number, VarValues>

/**
 * The scope an element gets from the themes in its `style` on top of its parent's scope. The themes
 * are applied in array order, each to its whole variable group: every variable of the group takes
 * its definition, then the theme's overrides (format.ts, "Variables and themes"). A later theme of
 * the same group therefore replaces an earlier or an outer one as a whole, and themes of other
 * groups are left alone. Scopes are flattened: a lookup is one read.
 */
export function themeScope(parent: VarScope | undefined, themes: readonly CompiledTheme[]): VarScope {
  const scope = new Map<number, VarValues>(parent)
  for (const theme of themes) {
    for (const definition of theme.group) scope.set(definition.id, definition)
    for (const override of theme.overrides) scope.set(override.id, override)
  }
  return scope
}

/**
 * The value of a variable at an element: an override of the scope replaces the variable's whole
 * value list (its own media conditions no longer apply), otherwise the definition's list is used.
 * Within a list the matching media conditions apply in order and the last match wins.
 */
export function resolveVariable(ref: VarRef, scope: VarScope | undefined, matches: (query: MediaQuery) => boolean): VarValue {
  const values: VarValues = scope?.get(ref.id) ?? ref.def
  let result = values.default
  for (const condition of values.conditions ?? []) {
    if (matches(condition.media)) result = condition.value
  }
  return result
}

//#endregion
