import { INHERITED_INDEX, INHERITED_SLOTS } from './tables'
import { slotId } from '../../shared/properties'
import { themeScope, type VarScope } from '../../shared/vars'
import type { CompiledTheme } from '../../shared/format'
import { environment } from './environment'

//#region inherited values

const COLOR_INDEX = INHERITED_INDEX[slotId('color')] ?? -1
const FONT_SIZE_INDEX = INHERITED_INDEX[slotId('fontSize')] ?? -1
const DIRECTION_INDEX = INHERITED_INDEX[slotId('direction')] ?? -1

/** Black, as a browser's initial `color`. */
export const INITIAL_COLOR = 0x000000ff

/**
 * The inherited values of an element: an immutable record that an element shares with its parent
 * unless one of its own rules sets an inherited property (spec 04, "Element records"). `values`
 * and `units` are indexed by the position of the slot among the inherited slots
 * (`INHERITED_INDEX`); `undefined` is the property's initial value. The three that the runtime
 * itself reads have fields: the computed `color`, the computed `fontSize` in points and the
 * `direction` (0 left-to-right, 1 right-to-left). Text (09) reads the others from `values`.
 */
export class Inherited {
  readonly values: readonly unknown[]
  /** The unit tag of each value that is a length (`Unitless` and `Normal` for `lineHeight`); finished lengths are points. */
  readonly units: readonly number[]
  readonly color: number
  readonly fontSize: number
  readonly direction: number

  constructor(values: readonly unknown[], units: readonly number[]) {
    this.values = values
    this.units = units
    const color = values[COLOR_INDEX]
    this.color = typeof color === 'number' ? color : INITIAL_COLOR
    const fontSize = values[FONT_SIZE_INDEX]
    this.fontSize = typeof fontSize === 'number' ? fontSize : 16 * environment.fontScale
    this.direction = values[DIRECTION_INDEX] === 1 ? 1 : 0
  }
}

/** The values of an element with no ancestor: every initial value. */
let rootInherited = new Inherited(new Array<unknown>(INHERITED_SLOTS.length).fill(undefined), new Array<number>(INHERITED_SLOTS.length).fill(0))

export function getRootInherited(): Inherited {
  return rootInherited
}

/** Replaces the root values after the font scale changed. Elements that already inherited the old ones keep them until they are resolved again. */
export function resetRootInherited(): Inherited {
  rootInherited = new Inherited(new Array<unknown>(INHERITED_SLOTS.length).fill(undefined), new Array<number>(INHERITED_SLOTS.length).fill(0))
  return rootInherited
}

/** What changed between two inherited records, as the flag bits of the rules that depend on it. */
export const InheritedChange = { FontSize: 1, Color: 2, Direction: 4, Other: 8 } as const

export function inheritedChange(from: Inherited, to: Inherited): number {
  if (from === to) return 0
  let change = 0
  if (from.fontSize !== to.fontSize) change |= InheritedChange.FontSize
  if (from.color !== to.color) change |= InheritedChange.Color
  if (from.direction !== to.direction) change |= InheritedChange.Direction
  const length = from.values.length
  for (let index = 0; index < length; index++) {
    if (index === COLOR_INDEX || index === FONT_SIZE_INDEX || index === DIRECTION_INDEX) continue
    if (from.values[index] !== to.values[index] || from.units[index] !== to.units[index]) {
      change |= InheritedChange.Other
      break
    }
  }
  return change
}

//#endregion

//#region variable scopes

/**
 * A variable scope: the overrides in force at an element, flattened (a lookup is one read). An
 * element shares its parent's scope unless its `style` holds a theme, and an element with no
 * theme above it has no scope at all (`null`: variables read their own definition). Scopes are
 * cached by their parent and the theme objects, so that the elements that apply the same themes
 * under the same scope share one object.
 */
export class Scope {
  readonly parent: Scope | null
  readonly table: VarScope
  /** Scopes made on top of this one, by the themes applied. */
  readonly chains: Map<CompiledTheme, ChainNode> = new Map()

  constructor(parent: Scope | null, themes: readonly CompiledTheme[]) {
    this.parent = parent
    this.table = themeScope(parent === null ? undefined : parent.table, themes)
  }
}

class ChainNode {
  scope: Scope | null = null
  readonly next: Map<CompiledTheme, ChainNode> = new Map()
}

let rootChains: Map<CompiledTheme, ChainNode> = new Map()

/** The scope that `themes` (at least one), in order, make on top of `parent`. The same objects give the same scope. */
export function scopeFor(parent: Scope | null, themes: readonly CompiledTheme[]): Scope {
  let level = parent === null ? rootChains : parent.chains
  let node: ChainNode | undefined
  for (let index = 0; index < themes.length; index++) {
    const theme = themes[index]
    if (theme === undefined) continue
    let found = level.get(theme)
    if (found === undefined) {
      found = new ChainNode()
      level.set(theme, found)
    }
    node = found
    level = found.next
  }
  if (node === undefined) throw new Error('nitro-strict-dom: scopeFor needs at least one theme')
  if (node.scope === null) node.scope = new Scope(parent, themes)
  return node.scope
}

/** Empties the scope cache: for tests. */
export function resetScopeCache(): void {
  rootChains = new Map()
}

//#endregion
