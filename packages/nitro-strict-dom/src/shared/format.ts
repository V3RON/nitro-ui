/**
 * The compiled style format: the contract between the style compiler (milestone 03), the runtime
 * (04) and everything that writes or reads compiled rules by hand (tests, the runtime fallback).
 *
 * Written in spec 03 ("Compiled format"), refined here. Nothing in this file imports anything, so
 * it compiles ahead of time with Static Hermes and can be inlined by the compiler.
 *
 * # Rule
 *
 * A rule is a frozen module-level constant: `slots` and `values` are parallel plain arrays. A
 * `slots` entry is a *slot word* (below), a `values` entry is an *encoded value* (below).
 * Typed arrays are not part of the contract (spike 02: plain arrays are the fastest).
 *
 * # Slot word
 *
 * ```
 * bit  0..7   slot id      dense integer of the property table (properties.ts), 0..255
 * bit  8..11  unit tag     how to read `values[i]`, see UnitTag (0 for slots that are not lengths)
 * bit 12      shorthand    the entry came from a shorthand; a longhand beats it in a merge
 * ```
 *
 * Percent is `slot | 0x100` as in spike 02. Merge keys on `word & SLOT_ID_MASK`.
 *
 * # Value encodings
 *
 * `NaN` means "no value": the property is removed and a default or inherited value applies
 * (`null` in the source, and the initial-value keywords that mean "none", for example
 * `maxWidth: 'none'`). A later `NaN` entry removes an earlier value in a merge.
 *
 * | Source                                   | Slot unit tag   | `values[i]`                    | Resolved at run time                                   |
 * |------------------------------------------|-----------------|--------------------------------|--------------------------------------------------------|
 * | number, `'12px'`                         | `Points` (0)    | the number                     | not at all: CSS px = iOS point = Android dp            |
 * | `'50%'`                                  | `Percent` (1)   | `50`                           | by the layout engine against the containing block      |
 * | `'1.5rem'`                               | `Rem` (2)       | `1.5`                          | `value * 16 * fontScale` (one multiply)                |
 * | `'2em'`                                  | `Em` (3)        | `2`                            | `value * fontSize of the element` (of the parent for `fontSize` itself) |
 * | `'10vw'`, `'10vh'`, `'10vmin'`, `'10vmax'` | `Vw`..`Vmax` (4..7) | `10`                       | `value / 100 * root width, height, min or max`; re-resolved on resize |
 * | `auto`, `max-content`, `fit-content`     | `Auto`, `MaxContent`, `FitContent` (8..10) | `0` (ignored) | by the layout engine                                |
 * | unitless `lineHeight`                    | `Unitless` (11) | the multiplier                 | `value * fontSize of the element`                       |
 * | `lineHeight: 'normal'`                   | `Normal` (12)   | `0` (ignored)                  | the font's own line height                              |
 * | `calc(<percent> +- <length>)`            | `Points` (0)    | `CalcValue`                    | `fixed + base * percent / 100`, engine's calc length    |
 * | `var(--x)` from `defineVars`             | `Points` (0)    | `VarRef`                       | the variable's value in the element's scope, with the *variable's own unit tag* |
 * | colour                                   | none            | `0xRRGGBBAA`, a number in 0..0xffffffff | not at all                                     |
 * | `transparent`                            | none            | `0x00000000`                   | not at all                                              |
 * | `currentcolor`                           | none            | `COLOR_CURRENT` (-1)           | the element's computed `color`                          |
 * | keyword of an enum slot                  | none            | index in the slot's `values` list (properties.ts); an alias takes its target's index | native enum (07..09)  |
 * | `textDecorationLine`                     | none            | bit set: underline 1, line-through 2, none 0 | not at all                                |
 * | `fontWeight`                             | none            | 1..1000 (`normal` 400, `bold` 700) | not at all                                          |
 * | `aspectRatio`                            | none            | width divided by height        | not at all                                              |
 * | time (`transition*`, `animation*`)       | none            | milliseconds                   | not at all                                              |
 * | `transitionProperty`                     | none            | `number[]` of slot ids, `TRANSITION_ALL` (-1) for `all`; empty for `none` | not at all |
 * | `transitionDuration`, `transitionDelay`  | none            | `number[]` of milliseconds     | not at all                                              |
 * | `transitionTimingFunction`               | none            | `Easing[]`                     | not at all                                              |
 * | `animationName`                          | none            | the `CompiledKeyframes` object (`NaN` for none) | not at all                            |
 * | `animationIterationCount`                | none            | number, `Infinity` for `infinite` | not at all                                           |
 * | `transform`                              | none            | `MatrixValue` or `TransformValue` (`NaN` for none) | percent translations at run time        |
 * | `transformOrigin`                        | none            | `TransformOriginValue`         | against the element's size                              |
 * | `boxShadow`, `textShadow`                | none            | `ShadowListValue` (`NaN` for none) | not at all                                          |
 * | `backgroundImage`                        | none            | `GradientValue` (`NaN` for none) | not at all                                            |
 * | `fontFamily`                             | none            | the authored string            | font lookup                                             |
 *
 * ## Percent
 *
 * The value is the percentage as written (`'50%'` is `50`), not a fraction. What it is a percentage
 * of depends on the slot and is the engine's business ([07]): width, margins, padding and the
 * horizontal insets are against the containing block's width, height and the vertical insets
 * against its height, radii against the element's own frame ([08]).
 * Which slots accept it is `units` in the property table.
 *
 * ## rem, em, viewport units
 *
 * `rem` is `value * 16 * fontScale`, where `fontScale` is the OS font scale (iOS content size
 * category, Android `fontScale`). `px` never scales. `em` is relative to the element's computed
 * font size, except on the `fontSize` slot, where it is relative to the parent's. `vw`, `vh`,
 * `vmin`, `vmax` are relative to the root size of the window that hosts the element. A rule that
 * contains any of them carries a flag (`HAS_REM`, `HAS_EM`, `HAS_VIEWPORT_UNITS`) so the runtime
 * can re-resolve only those when the font scale, the font size or the root size changes.
 * In media queries `em` and `rem` are multiplied by 16 at build time, and `fontScale` is not
 * applied (a difference from the web only when the user changed the browser's default font size).
 *
 * ## Variables
 *
 * A variable can be a *whole* property value (or a whole conditional value). It cannot appear
 * inside `calc()` or inside a composite value (shadow, transform, gradient): the compiler rejects
 * that in v1. The `values` entry is a `VarRef`; its slot word carries unit tag `Points` and the
 * runtime replaces the tag with the one stored with the variable's value in the scope table
 * (`VarValue`), so a variable can hold `'1.5rem'` or `'50%'`. A theme override is checked against
 * the variable's type at build time. A rule that contains a `VarRef` has `HAS_VARS`.
 *
 * [07]: ../../../../specs/07-layout.md
 * [08]: ../../../../specs/08-paint.md
 */

//#region slot word

export const SLOT_ID_MASK = 0xff
export const UNIT_SHIFT = 8
export const UNIT_MASK = 0xf00
/** The entry was produced by a shorthand. A longhand entry for the same slot wins, whatever the order. */
export const SHORTHAND_FLAG = 0x1000

/** The unit tag of a slot word. Percent is `0x100`, as in spike 02. */
export const UnitTag = {
  Points: 0,
  Percent: 1,
  Rem: 2,
  Em: 3,
  Vw: 4,
  Vh: 5,
  Vmin: 6,
  Vmax: 7,
  Auto: 8,
  MaxContent: 9,
  FitContent: 10,
  Unitless: 11,
  Normal: 12,
} as const
export type UnitTagValue = (typeof UnitTag)[keyof typeof UnitTag]

/** Slot word flag for percent, `slot | PERCENT`, the form spike 02 used. */
export const PERCENT = UnitTag.Percent << UNIT_SHIFT

export function slotWord(slot: number, unit: UnitTagValue = UnitTag.Points, shorthand = false): number {
  return slot | (unit << UNIT_SHIFT) | (shorthand ? SHORTHAND_FLAG : 0)
}
export function slotIdOf(word: number): number {
  return word & SLOT_ID_MASK
}
const UNIT_TAGS: readonly UnitTagValue[] = [
  UnitTag.Points,
  UnitTag.Percent,
  UnitTag.Rem,
  UnitTag.Em,
  UnitTag.Vw,
  UnitTag.Vh,
  UnitTag.Vmin,
  UnitTag.Vmax,
  UnitTag.Auto,
  UnitTag.MaxContent,
  UnitTag.FitContent,
  UnitTag.Unitless,
  UnitTag.Normal,
]
/** The unit tag of a slot word. A tag outside 0..12 reads as `Points`. */
export function unitOf(word: number): UnitTagValue {
  return UNIT_TAGS[(word & UNIT_MASK) >> UNIT_SHIFT] ?? UnitTag.Points
}
export function isShorthandWord(word: number): boolean {
  return (word & SHORTHAND_FLAG) !== 0
}

//#endregion

//#region flags

/**
 * `CompiledRule.flags`. The first nine are the ones spec 03 lists, in its order. The last four are
 * additions: `IS_DYNAMIC` (decided 2026-12-06: dynamic rules stay out of shared caches),
 * `HAS_LOGICAL` (a direction change re-resolves only rules that have logical slots, spec 07),
 * `HAS_REM` and `HAS_EM` (a font scale or font size change re-resolves only rules that use them).
 */
export const FLAG_HAS_LAYOUT = 1 << 0
export const FLAG_HAS_PAINT = 1 << 1
export const FLAG_HAS_TEXT = 1 << 2
export const FLAG_HAS_INHERITED = 1 << 3
export const FLAG_HAS_VARS = 1 << 4
export const FLAG_HAS_MEDIA = 1 << 5
export const FLAG_HAS_PSEUDO = 1 << 6
export const FLAG_HAS_TRANSITION = 1 << 7
export const FLAG_HAS_VIEWPORT_UNITS = 1 << 8
export const FLAG_IS_DYNAMIC = 1 << 9
export const FLAG_HAS_LOGICAL = 1 << 10
export const FLAG_HAS_REM = 1 << 11
export const FLAG_HAS_EM = 1 << 12

//#endregion

//#region pseudo state bits

/**
 * Element state bits and `Variant.condition`. The dispatcher (10) and the focus manager (14) set
 * the state bits on elements; a variant matches when `(state & condition & STATE_MASK) === (condition & STATE_MASK)`.
 */
export const STATE_HOVER = 1 << 0
export const STATE_ACTIVE = 1 << 1
export const STATE_FOCUS = 1 << 2
export const STATE_FOCUS_VISIBLE = 1 << 3
export const STATE_FOCUS_WITHIN = 1 << 4
export const STATE_DISABLED = 1 << 5
export const STATE_MASK = 0x3f
/**
 * The variant's value is for the `::placeholder` pseudo-element of an input, not for the element.
 * It is not a state bit: it never matches against state, and combines with the other bits of the
 * same variant (`'::placeholder'` inside `':disabled'` is allowed).
 */
export const CONDITION_PLACEHOLDER = 1 << 6

/**
 * Precedence of pseudo-classes among themselves, lowest first (spec 11, StyleX order). The compiler
 * orders `variants` by this and by media precedence, so the runtime applies matching variants in
 * list order and the last match wins. A media query beats a pseudo-class; among media queries the
 * later key wins.
 */
export const PSEUDO_PRECEDENCE = [STATE_HOVER, STATE_FOCUS, STATE_FOCUS_VISIBLE, STATE_ACTIVE] as const

//#endregion

//#region structured values

/** The `k` field of every structured value. Plain numbers and arrays of numbers need none. */
export const ValueKind = {
  Var: 1,
  Calc: 2,
  Matrix: 3,
  Transform: 4,
  TransformOrigin: 5,
  ShadowList: 6,
  Gradient: 7,
  Keyframes: 8,
} as const

/** `var(--x)`. The value is read from the element's variable scope by `id`. */
export interface VarRef {
  readonly k: typeof ValueKind.Var
  /** Variable id: a hash of the file path and export name, stable across rebuilds. */
  readonly id: number
  /** Used when the scope has no value for `id`. Encoded like the property's own values. */
  readonly fallback?: unknown
  /** The slot word's unit tag of `fallback`. */
  readonly fallbackUnit?: UnitTagValue
}

/** An entry of a variable scope: a value and its unit tag, so a variable can hold a length in any unit. */
export interface VarValue {
  readonly value: unknown
  readonly unit: UnitTagValue
}

/** `calc(<percent> +- <length>)`: `points + base * percent / 100`. The fixed part is in points. */
export interface CalcValue {
  readonly k: typeof ValueKind.Calc
  readonly percent: number
  readonly points: number
}

/** All operations had constant arguments: `[a, b, c, d, tx, ty]`, origin not applied. */
export interface MatrixValue {
  readonly k: typeof ValueKind.Matrix
  readonly m: readonly [number, number, number, number, number, number]
}

export const TransformOp = {
  Translate: 0,
  Scale: 1,
  Rotate: 2,
  Skew: 3,
  Matrix: 4,
} as const
export type TransformOpcode = (typeof TransformOp)[keyof typeof TransformOp]

/**
 * One transform operation. `translate` uses `x` and `y` with their unit tags (percent is against
 * the element's own size); `scale` uses `x` and `y`; `rotate` uses `x` in degrees; `skew` uses `x`
 * and `y` in degrees; `matrix` uses `m`. Angles are converted to degrees at build time.
 */
export interface TransformOperation {
  readonly op: TransformOpcode
  readonly x: number
  readonly y: number
  readonly xUnit: UnitTagValue
  readonly yUnit: UnitTagValue
  readonly m?: readonly [number, number, number, number, number, number]
}

/** A transform list that cannot be pre-multiplied (it has percent, `em` or `rem` arguments). */
export interface TransformValue {
  readonly k: typeof ValueKind.Transform
  readonly ops: readonly TransformOperation[]
}

/** `left`, `center`, `right` and so on are 0, 50 and 100 percent. */
export interface TransformOriginValue {
  readonly k: typeof ValueKind.TransformOrigin
  readonly x: number
  readonly xUnit: UnitTagValue
  readonly y: number
  readonly yUnit: UnitTagValue
}

/** Lengths in points (v1: `px` only), colour as `0xRRGGBBAA`. `spread` is 0 for `textShadow`. */
export interface Shadow {
  readonly x: number
  readonly y: number
  readonly blur: number
  readonly spread: number
  readonly color: number
  readonly inset: boolean
}

export interface ShadowListValue {
  readonly k: typeof ValueKind.ShadowList
  readonly shadows: readonly Shadow[]
}

export interface GradientStop {
  readonly color: number
  /** 0..1 along the gradient line, `NaN` when the stop is positioned automatically. */
  readonly position: number
}

/**
 * A linear gradient. `angle` is the CSS angle in degrees (`to bottom` is 180). The conversion to
 * the start and end points that NitroUI's `setBackgroundGradient` wants depends on the box and is
 * done by the paint milestone (08). Only percent and unpositioned stops exist in v1.
 */
export interface GradientValue {
  readonly k: typeof ValueKind.Gradient
  readonly angle: number
  readonly stops: readonly GradientStop[]
}

/** Easing keyword indices, the `Easing` number form. */
export const Easing = { Linear: 0, Ease: 1, EaseIn: 2, EaseOut: 3, EaseInOut: 4 } as const
/** A keyword index, or `cubic-bezier(x1, y1, x2, y2)`. `steps()` is later work. */
export type EasingValue = number | readonly [number, number, number, number]

/** Value of `transitionProperty` for `all`. */
export const TRANSITION_ALL = -1
/** Value of a colour for `currentcolor`. Real colours are in 0..0xffffffff. */
export const COLOR_CURRENT = -1

export interface KeyframeStep {
  /** 0..1. `from` is 0 and `to` is 1. */
  readonly offset: number
  readonly slots: number[]
  readonly values: unknown[]
}

/** Result of `css.keyframes`. Frozen, module-level, referenced from `animationName` values. */
export interface CompiledKeyframes {
  readonly k: typeof ValueKind.Keyframes
  readonly id: number
  readonly steps: readonly KeyframeStep[]
  readonly debugName?: string
}

//#endregion

//#region media queries

/** What a media query reads. The runtime groups queries by input, so a resize does not re-evaluate colour scheme queries. */
export const MediaInput = {
  Size: 1 << 0,
  ColorScheme: 1 << 1,
  ReducedMotion: 1 << 2,
  Pointer: 1 << 3,
} as const

export const MediaFeature = {
  Width: 0,
  Height: 1,
  AspectRatio: 2,
  Orientation: 3,
  PrefersColorScheme: 4,
  PrefersReducedMotion: 5,
  Hover: 6,
  Pointer: 7,
} as const
export type MediaFeatureId = (typeof MediaFeature)[keyof typeof MediaFeature]

/** Comparison of a feature with a value. `Eq` is also the plain boolean form, `(hover: hover)`. */
export const MediaOp = { Eq: 0, Min: 1, Max: 2, Lt: 3, Le: 4, Gt: 5, Ge: 6 } as const
export type MediaOpId = (typeof MediaOp)[keyof typeof MediaOp]

export interface MediaTerm {
  readonly feature: MediaFeatureId
  readonly op: MediaOpId
  /**
   * Width and height in points (`em` and `rem` times 16), aspect ratio as width over height,
   * orientation 0 portrait and 1 landscape, colour scheme 0 light and 1 dark, reduced motion
   * 0 no-preference and 1 reduce, hover and pointer 0 none, 1 coarse (pointer) or hover (hover), 2 fine.
   */
  readonly value: number
}

/** A comma-separated query is a list of these, joined by "or". Terms inside one are joined by "and". */
export interface MediaAlternative {
  readonly not: boolean
  readonly terms: readonly MediaTerm[]
}

/**
 * One distinct media query, parsed once. `id` is a hash of the normalized query text, so equal
 * queries in different files share an id and the runtime keeps one boolean for them. Nested
 * `@media` conditions are merged into one query with "and" by the compiler.
 */
export interface MediaQuery {
  readonly id: number
  readonly inputs: number
  readonly alternatives: readonly MediaAlternative[]
  readonly debugName?: string
}

//#endregion

//#region rules

/**
 * A conditional value for one slot. `slot` is a slot word, with the unit tag of *this* value. The
 * default value of the slot is in the rule's `values`; a variant replaces it while its condition
 * matches. Variants are sorted by precedence, lowest first, so a runtime applies the matching ones
 * in list order and the last match wins.
 */
export interface Variant {
  readonly slot: number
  /** Pseudo state bits, `STATE_*`, and `CONDITION_PLACEHOLDER`. 0 when only a media query applies. */
  readonly condition: number
  /** The media query the variant also needs, or absent. A frozen module-level constant. */
  readonly media?: MediaQuery
  readonly value: unknown
}

/**
 * spec 03, "Compiled format", with `debugName`, which spec 03 asks for in development builds.
 */
export interface CompiledRule {
  /** Stable per build, a hash of file path and export name. Does not identify content after a hot update: compare objects too. */
  readonly id: number
  /** `FLAG_*` bit set. */
  readonly flags: number
  /** Slot words, shorthand-derived entries first. */
  readonly slots: number[]
  /** Encoded values, parallel to `slots`. `NaN` is no value. */
  readonly values: unknown[]
  /** Conditional values, in precedence order. */
  readonly variants?: Variant[]
  /** Development builds only: `Button.tsx:root`. */
  readonly debugName?: string
}

/**
 * The result of calling a dynamic rule function (`(w: number) => ({ width: w })`).
 *
 * The compiled function returns a new object per call whose `slots` is the function's own
 * constant array (shared by every call), whose `values` is a new array, and whose `args` are the
 * arguments of the call. `id` is the id of the compiled *function*, equal for every call and
 * unique among all rule ids.
 *
 * The style setter treats two dynamic rules as the same style, and skips the merge and the diff,
 * when all hold:
 *
 * 1. `a.id === b.id`,
 * 2. `a.slots === b.slots` (same array object: the same version of the function after a hot update),
 * 3. `a.args.length === b.args.length` and every `Object.is(a.args[i], b.args[i])`.
 *
 * Arguments that are objects compare by reference. The function must be pure in its arguments.
 * Dynamic rules carry `FLAG_IS_DYNAMIC` and stay out of the shared merge caches (spec 04, open
 * question 4, decided 2026-12-06).
 */
export interface DynamicRule extends CompiledRule {
  readonly args: readonly unknown[]
}

export function isDynamicRule(rule: CompiledRule): rule is DynamicRule {
  return (rule.flags & FLAG_IS_DYNAMIC) !== 0
}

/** The comparison of the doc comment on `DynamicRule`. */
export function sameDynamicRule(a: DynamicRule, b: DynamicRule): boolean {
  if (a === b) return true
  if (a.id !== b.id || a.slots !== b.slots) return false
  const length = a.args.length
  if (b.args.length !== length) return false
  for (let index = 0; index < length; index++) {
    if (!Object.is(a.args[index], b.args[index])) return false
  }
  return true
}

//#endregion

export const FORMAT_VERSION = 1
