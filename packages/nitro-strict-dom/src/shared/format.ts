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
 * bit  0..7   slot id          dense integer of the property table (properties.ts), 0..255
 * bit  8..11  unit tag         how to read `values[i]`, see UnitTag (0 for slots that are not lengths)
 * bit  12     shorthand        the entry came from a shorthand (`margin`, `gap`, `flex`, ...)
 * bit  13..14 shorthand class  only with bit 12: 0 `margin`, `padding`, `inset`; 1 every other
 *                              shorthand; 2 `borderBlockWidth`, `borderBlockColor`, `borderBlockStyle`
 * ```
 *
 * Percent is `slot | 0x100` as in spike 02.
 *
 * # Entries, units and merging
 *
 * The *key* of a slot word is `word & ENTRY_KEY_MASK`: id, shorthand bit and shorthand class, not
 * the unit tag. An entry is a **unit of merging**: the default value in `values[i]` together with
 * every `Variant` whose `slot` has the same key. Merging never splits it.
 *
 * Why the class: StyleX in `property-specificity` mode (what spec 01 and spec 06 require) gives
 * each authored property a base priority, and a higher base beats a lower one whatever the order
 * and whatever the conditions (conditions add at most a few hundred). Measured in StyleX 0.19.2's
 * `property-priorities.js`: `margin`, `padding`, `inset` 1000; every other shorthand 2000;
 * `borderBlockWidth` and its two siblings 3000; a logical longhand 3000; a physical longhand 4000.
 * `slotPriority(word)` (rules.ts) returns that number for an entry. The consequences, all StyleX's:
 *
 * - `[{ marginInline: 4 }, { margin: 8 }]` leaves the left edge at 4: the narrower shorthand wins
 *   although it is earlier. A logical longhand (`marginInlineStart`) beats `margin` and
 *   `marginInline` and loses to a physical longhand (`marginLeft`) for the same edge.
 * - Within one slot, an entry replaces an earlier entry with the *same key* (same priority), in
 *   the same rule or in a later rule: the whole unit, default and variants. A later
 *   `{ color: 'green' }` removes an earlier `{ color: { default: 'red', ':hover': 'blue' } }` entirely.
 * - An entry of a lower priority is not removed by one of a higher priority. The runtime resolves a
 *   slot by taking the entries in ascending priority, and each entry that *yields a value* in the
 *   current state replaces the earlier result. An entry yields a value when one of its matching
 *   variants does (the last match wins), otherwise when its default is not `NaN`. So a `NaN`
 *   default never hides a lower priority entry: `[{ margin: 8 }, { marginTop: null }]` still has
 *   `marginTop` 8, as on the web (checked in StyleX 0.19.2, `delivery/logs/01-contract/stylex-priorities-check.out`),
 *   and `{ marginTop: { default: null, ':hover': 4 } }` over `margin: 8` is 8, and 4 on hover.
 *   Spec 01's sentence "`null` removes the property" holds within one key.
 * - A rule has at most one entry per (slot id, priority). `slots` is sorted by ascending
 *   `slotPriority`, stably, so shorthand-derived entries come first as spec 03 says.
 *
 * Variants belong to their entry:
 *
 * - a variant's `slot` has the same key as its entry's word (shorthand bit and class included),
 *   with the unit tag of the variant's own value. `margin: { default: 8, ':hover': 16 }` gives four
 *   entries and four variants, all with the shorthand bit and class 0.
 * - every slot that has a variant has an entry in `slots`; with no default of its own the entry's
 *   value is `NaN` (`{ default: null, ':hover': x }`).
 * - the compiler emits no variant for `null` (no class exists for it on the web, so the default
 *   stays when the condition matches). A variant whose value is `NaN` is the keyword `none`
 *   (`':hover': 'none'` for `transform`): the condition matches and the slot has no value.
 * - the runtime may ignore the shorthand bits of a variant and use its entry's. `checkRule`
 *   (rules.ts) reports a variant without an entry.
 *
 * `mergeRules` (rules.ts) is the reference implementation of all of this, and the tests of the
 * compiler's fallback and of the runtime can compare against it. The runtime may be faster, not
 * different.
 *
 * # Value encodings
 *
 * `NaN` means "no value": the property is removed and a default or inherited value applies
 * (`null` in the source, and the keywords that mean "none", for example
 * `maxWidth: 'none'`). A later `NaN` entry with the same key removes an earlier value of that key in
 * a merge; it does not remove the value of an entry of a lower priority (see above).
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
 * | `var(--x)` from `defineVars`             | ignored         | `VarRef`                       | the variable's value in the element's scope, encoded for the slot (see Variables) |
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
 * ## Variables and themes
 *
 * `css.defineVars` compiles to one frozen `VarDefinition` per variable; `css.createTheme`
 * compiles to one frozen `CompiledTheme`. `css.defineConsts` has no compiled form: constants are
 * inlined at build time.
 *
 * **A variable.** `VarDefinition`: `id` (a hash of file path, export name and variable name, stable
 * across rebuilds), `kind`, `default` (a `VarValue`) and `conditions`, a list of `{ media, value }`
 * in ascending precedence (the later matching entry wins, as for variants). All values of one
 * variable have the same `kind`; the compiler rejects a variable that mixes a colour and a length.
 * Pseudo-classes are not allowed in variables (the types agree). Nested conditions are flattened:
 * `{ default: { default: 'a', '@media A': 'b' }, '@media B': 'c' }` is default `a`, then `A`
 * gives `b`, then `B` gives `c`; a media key inside a media key joins the two queries with "and"
 * and sorts after the single ones.
 *
 * **The kind** says how the authored value was classified, by its syntax alone, so nothing is
 * parsed at run time:
 *
 * | Kind | Authored | `VarValue.value` | `VarValue.unit` |
 * |---|---|---|---|
 * | `Number` | a JS number | the number | `Points`, standing for "plain": the use site's slot decides (a plain number is `Unitless` on `lineHeight`, points on a length, itself on `opacity`) |
 * | `Length` | `'16px'`, `'50%'`, `'1.5rem'`, `'10vw'`, ... | the number | its unit tag |
 * | `Color` | anything the colour parser accepts | `0xRRGGBBAA`, or `COLOR_CURRENT` | `Points`, ignored |
 * | `String` | every other string, keywords included | the authored string | `Points`, ignored |
 *
 * A `String` variable is how a keyword (`'row'`, `'center'`, `'auto'`, `'bold'`) or a font family
 * is stored. **Decision:** the string is kept and encoded for the property where it is used, at the
 * time the variable is resolved for an element (cached per scope and rule), by `encodeVarValue`
 * (vars.ts), because the same keyword is a different index in different properties (`'center'` is 1
 * for `justifyContent` and 4 for `alignItems`) and a `Length` keyword is a unit tag (`auto`).
 * Keyword variables are not restricted. A variable can be used in properties with the encodings
 * `VARIABLE_ENCODINGS` lists (length, number, colour, enum, flags, string, font weight, z-index),
 * not in time, easing, shadow, transform, gradient, aspect ratio or keyframe values (compiler error).
 * The compiler checks, for every use site it sees, that each value of the variable encodes for the
 * property. It cannot see the use sites from a theme file, so a theme override that is a wrong
 * keyword for a use site is found at run time: `encodeVarValue` returns `undefined`, the slot gets
 * no value and development builds log it once.
 *
 * **A use.** A variable that is a *whole* property value (or a whole conditional value) compiles to
 * a `VarRef` in `values` or in `Variant.value`: `{ k: Var, id, def }`, where `def` is the variable's
 * `VarDefinition` (the object exported by the token module, so no registry and no import order
 * matter). The slot word's unit tag is ignored for a `VarRef`; the unit comes from the resolved
 * `VarValue`. Variables inside `calc()` or inside a composite value (shadow, transform, gradient)
 * are a build error in v1. A rule that contains a `VarRef` has `FLAG_HAS_VARS`, and also
 * `FLAG_HAS_MEDIA` when the variable has `conditions`.
 *
 * **A theme.** `CompiledTheme`: `{ k: Theme, id, group, overrides }`. `group` is every variable of the
 * `css.defineVars` group the theme was made from (the `VarDefinition`s themselves, taken from the first
 * argument of `css.createTheme`), `overrides` what the theme sets: each a variable id with a `default`
 * and `conditions` of the same shape. It is recognised in `style` by `k === ValueKind.Theme`
 * (`isTheme`); a rule has no `k`. The compiler checks each override against the variable's kind
 * (`createTheme`'s own types only check the primitive type).
 *
 * (`group` was added after milestone 03, by milestone 04: a contract change. Output compiled without
 * it is not readable by a runtime that expects it.)
 *
 * **Resolution.** The root scope has no table: a `VarRef` with no entry in its element's scope
 * reads `def`. A theme in `style` gives its element a scope (the element and its subtree), and a
 * theme applies to its **whole variable group**, as on the web, where StyleX declares every variable
 * of the group at its default on the element that has the theme: first every variable of the group
 * takes its definition (its media conditions apply again), then the theme's overrides are laid on
 * top. So a theme nested in another theme of the same group does not inherit the outer one's
 * overrides, and of two themes of one group in one `style` array the later one replaces the earlier
 * as a whole. Variables of other groups are untouched: themes of different groups compose, nested or
 * in one array. An override replaces the variable's *whole* value list: with an override the
 * variable's own `conditions` no longer apply, the override's do (CSS: a custom property declared on
 * the element beats the inherited one, whatever media the root declaration had). A theme or a
 * definition with `conditions` makes what reads the variable depend on those queries: the runtime
 * resolves such elements again when the environment changes. Within a value list, the matching media
 * conditions are applied in order and the last match wins. A `Variant`'s own conditions are separate:
 * they pick which of the rule's values is used, the variable picks what the value is.
 *
 * ## Conditions and precedence
 *
 * `Variant.condition` is a mask of `STATE_*` bits plus `CONDITION_PLACEHOLDER`; `Variant.media` is a
 * query. A variant matches when every state bit is set on the element and the query (if any)
 * matches. Nested conditions are a conjunction: `{ ':hover': { ':focus': x } }` is `STATE_HOVER |
 * STATE_FOCUS`, a media key inside a media key is one query joined with "and", a pseudo-class inside
 * a media key is both.
 *
 * Precedence is StyleX's, measured in 0.19.2's `property-priorities.js` and by compiling a probe
 * (`delivery/logs/01-contract/stylex-priorities-check.out`): the priority of a variant is the
 * **sum** of one number per condition in it, and the matching variant with the highest sum wins.
 *
 * | Condition | Number |
 * |---|---|
 * | `:disabled` | 92 |
 * | `:hover` | 130 |
 * | `:focus` | 150 |
 * | `:active` | 170 |
 * | `@media` (each) | 200 |
 * | `::placeholder` | 5000 |
 * | `:focus-visible`, `:focus-within` | 40 (see below) |
 *
 * So media beats any single pseudo-class, a media query plus `:hover` (330) beats a media query
 * alone (200), `:hover` plus `:focus` (280) beats `:active` alone, and equal sums keep the order of
 * the source (the compiler sorts stably; on the web the order of equal priorities follows the
 * stylesheet, so an author should not rely on it). The compiler sorts `variants` by ascending sum
 * and the runtime applies the matching ones in list order: the last match wins. `variantPriority`
 * (rules.ts) is the function.
 *
 * **`:focus-visible` and `:focus-within` are 40, not what spec 11 says.** StyleX 0.19.2 stores
 * them in its table under the camelCase keys `:focusVisible` (160) and `:focusWithin` (140), the
 * authored kebab-case keys miss, and `getPseudoClassPriority` falls back to 40. They therefore lose
 * to `:hover` on the web today, while spec 11 puts `:focus-visible` above `:focus` and `:hover`.
 * The contract follows the web as it behaves, because the web is the reference and fixtures compare
 * against it: the numbers live in `PSEUDO_PRIORITY`, one table, and `PSEUDO_PRECEDENCE` is derived
 * from it. If StyleX fixes its table (or we decide to follow spec 11), change those two numbers
 * and the fixture of milestone 02, nothing else. Recommendation in `delivery/01-contract.md`.
 *
 * ## Dynamic rules
 *
 * A dynamic rule is a function whose call returns a `DynamicRule`. **Decision:** everything about
 * the *shape* is fixed at build time and only values change per call. So `slots` is one constant
 * array shared by every call; each slot word keeps the unit tag and shorthand bits the compiler
 * chose; `values` is a new array whose entries use the encodings of
 * the table above, finished by the compiled function: no per-call slot words and no version field
 * (the identity of `slots` is the version: a hot update makes a new array). Two calls are the same
 * style when `id`, `slots` and every argument are equal (`sameDynamicRule`), which is a handful of
 * comparisons and needs no parse.
 *
 * What a dynamic value may be (anything else is the build error `dynamic-expression`; the types in
 * `src/types/css.ts` reject what they can):
 *
 * - parameters are `number`, a union of string literals (keywords), or the type `Color` (colours);
 *   an argument is a number or a string and compares with `Object.is`. A union of a number and a
 *   string, a boolean, an object and an optional parameter are type errors;
 * - a number parameter, or arithmetic on number parameters (`w * 2`), as the whole value of a number
 *   or length property: the unit is `Points`. To use another unit write a template with the unit
 *   fixed: `` `${w}%` `` is `Percent`, `` `${w}rem` `` is `Rem`; the unit tag goes into the slot word;
 * - a template of numeric terms with fixed units for a shorthand: `` `${x}px ${x * 2}px` `` for
 *   `padding` expands at build time to four slot words and four values;
 * - `transform`: a template of transform functions with numeric terms and fixed units
 *   (`` `translateX(${x}px)` ``); the compiled function builds the `TransformValue` of each call
 *   (never a `MatrixValue`, since the values are not constants);
 * - a string-literal-union parameter as the whole value of an enum property: the compiled function
 *   maps it to the index with a constant table; the compiler checks every member of the union
 *   against the property;
 * - a `Color` parameter as the whole value of a colour property: the compiled function converts it
 *   with the normalizer's colour parser (milestone 03) and writes `0xRRGGBBAA`, `COLOR_CURRENT` or,
 *   for a string that is not a colour (the type only checks its form), `NaN` plus a development
 *   warning. The parser memoizes, so a repeated colour costs one lookup; this is the only per-call
 *   parse in the format. A `string` parameter as the value of `fontFamily` is passed through;
 * - conditions: a dynamic rule may have condition objects, and an argument may appear in any
 *   condition value. The *structure* is still fixed at build time: the slot words, conditions and
 *   queries of `variants`, and their order (priorities do not depend on arguments). When no variant
 *   value depends on an argument `variants` is one constant array; otherwise it is a new array per
 *   call, built from the same constants with new `value`s. Arguments in shadows, gradients, calc,
 *   keyframes and in variables are errors.
 *
 * `FLAG_IS_DYNAMIC` keeps these rules out of the shared merge caches. The flags of a dynamic rule are
 * the same on every call (a variable can appear as a static value, never as an argument).
 *
 * ## Notes for the compiler (03) and the runtime (04)
 *
 * - `COLOR_CURRENT` is -1, which is also opaque white (`0xFFFFFFFF`) as a signed 32-bit integer.
 *   Check for the sentinel *before* any conversion to a native colour int.
 * - `fontFamily` is the authored string, not a list. Splitting it at commas, dropping quotes and
 *   mapping the generic names (`sans-serif`, `serif`, `monospace`, `system-ui`) per platform is the
 *   text milestone's job (09), not the compiler's.
 * - Gradient stop positions are 0 to 1 (`GradientStop.position`) while a percentage everywhere else
 *   is 0 to 100 (`'50%'` is 50). Convert deliberately.
 * - A variant that has only `CONDITION_PLACEHOLDER` (and no state bit or media) needs no registration
 *   and sets no `FLAG_HAS_PSEUDO` (`deriveFlags`): it is a static style of the input's placeholder.
 * - When an inherited `fontSize` changes, every descendant whose resolved rules have `FLAG_HAS_EM`
 *   (any `Em` slot, and `lineHeight` with `Unitless`) must be marked dirty, as well as the
 *   element itself; `HAS_EM` is not limited to elements that set `fontSize`.
 *
 * [07]: ../../../../specs/07-layout.md
 * [08]: ../../../../specs/08-paint.md
 */

//#region slot word

export const SLOT_ID_MASK = 0xff
export const UNIT_SHIFT = 8
export const UNIT_MASK = 0xf00
/** The entry was produced by a shorthand. An entry of a higher `slotPriority` for the same slot wins, whatever the order. */
export const SHORTHAND_FLAG = 0x1000
/** Bits 13..14: the class of the shorthand, only meaningful with `SHORTHAND_FLAG`. */
export const SHORTHAND_CLASS_SHIFT = 13
export const SHORTHAND_CLASS_MASK = 0x6000
/** What identifies an entry of a rule: slot id, shorthand bit and shorthand class (everything but the unit tag). */
export const ENTRY_KEY_MASK = SLOT_ID_MASK | SHORTHAND_FLAG | SHORTHAND_CLASS_MASK

/**
 * StyleX's base priority of each shorthand class (0.19.2, `property-priorities.js`), indexed by
 * the class in bits 13..14. A logical longhand is 3000 and a physical longhand 4000.
 */
export const SHORTHAND_CLASS_PRIORITY = [1000, 2000, 3000] as const
export const LONGHAND_LOGICAL_PRIORITY = 3000
export const LONGHAND_PHYSICAL_PRIORITY = 4000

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

/** `shorthandClass`: 0, 1 or 2, see the module comment; ignored unless `shorthand`. */
export function slotWord(slot: number, unit: UnitTagValue = UnitTag.Points, shorthand = false, shorthandClass = 0): number {
  return slot | (unit << UNIT_SHIFT) | (shorthand ? SHORTHAND_FLAG | (shorthandClass << SHORTHAND_CLASS_SHIFT) : 0)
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
/** The shorthand class of a shorthand word (0 for a longhand word). */
export function shorthandClassOf(word: number): number {
  return (word & SHORTHAND_CLASS_MASK) >> SHORTHAND_CLASS_SHIFT
}

//#endregion

//#region flags

/**
 * `CompiledRule.flags`. The first nine are the ones spec 03 lists, in its order. The last four are
 * additions: `IS_DYNAMIC` (decided 2026-12-06: dynamic rules stay out of shared caches),
 * `HAS_LOGICAL` (a direction change re-resolves only rules that have logical slots, spec 07),
 * `HAS_REM` and `HAS_EM` (a font scale or font size change re-resolves only rules that use them).
 * `HAS_EM` is also set by a `Unitless` slot (`lineHeight: 1.5` is a multiple of the font size).
 * `HAS_PSEUDO` means "some variant needs a `STATE_*` bit"; a variant that is only
 * `CONDITION_PLACEHOLDER` does not set it. `HAS_MEDIA` is also set by a variable that has media
 * conditions.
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
 * StyleX's number for each pseudo-class (see the module comment, "Conditions and precedence").
 * `:focus-visible` and `:focus-within` are 40 because StyleX 0.19.2 does not find them in its table.
 */
export const PSEUDO_PRIORITY = {
  [STATE_HOVER]: 130,
  [STATE_ACTIVE]: 170,
  [STATE_FOCUS]: 150,
  [STATE_FOCUS_VISIBLE]: 40,
  [STATE_FOCUS_WITHIN]: 40,
  [STATE_DISABLED]: 92,
} as const satisfies Record<number, number>

/** Added once for each `@media` in a variant. */
export const MEDIA_PRIORITY = 200
/** Added by `CONDITION_PLACEHOLDER`: StyleX's pseudo-element priority. */
export const PLACEHOLDER_PRIORITY = 5000

/**
 * The state bits by ascending priority. Equal numbers (`:focus-visible`, `:focus-within`) are in
 * source order in a real variant list; here `:focus-visible` is first. Derived from `PSEUDO_PRIORITY`.
 */
export const PSEUDO_PRECEDENCE = [STATE_FOCUS_VISIBLE, STATE_FOCUS_WITHIN, STATE_DISABLED, STATE_HOVER, STATE_FOCUS, STATE_ACTIVE] as const

/** The sum of the numbers of the conditions in a variant: its precedence. `mediaCount` is how many `@media` conditions were merged into the variant's query. */
export function variantPriority(condition: number, mediaCount: number): number {
  let total = mediaCount * MEDIA_PRIORITY
  for (const bit of PSEUDO_PRECEDENCE) {
    if ((condition & bit) !== 0) total += PSEUDO_PRIORITY[bit] ?? 0
  }
  if ((condition & CONDITION_PLACEHOLDER) !== 0) total += PLACEHOLDER_PRIORITY
  return total
}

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
  /** `CompiledTheme`. */
  Theme: 9,
  /** `VarDefinition`. */
  VarDefinition: 10,
} as const

/** How a variable's values were classified. See "Variables and themes" in the module comment. */
export const VarKind = { Number: 0, Length: 1, Color: 2, String: 3 } as const
export type VarKindValue = (typeof VarKind)[keyof typeof VarKind]

/** One value of a variable. `unit` is the unit tag of a `Length`, and `Points` for the other kinds. */
export interface VarValue {
  readonly value: unknown
  readonly unit: UnitTagValue
}

/** A value that applies while a media query matches. */
export interface VarConditionalValue {
  readonly media: MediaQuery
  readonly value: VarValue
}

/** A default and the media-conditional values on top of it, in ascending precedence (the last match wins). */
export interface VarValues {
  readonly default: VarValue
  readonly conditions?: readonly VarConditionalValue[]
}

/** The compiled form of one variable of `css.defineVars`. Frozen, exported by the token module. */
export interface VarDefinition extends VarValues {
  readonly k: typeof ValueKind.VarDefinition
  /** A hash of file path, export name and variable name, stable across rebuilds. */
  readonly id: number
  readonly kind: VarKindValue
  /** Development builds only: `tokens.css.ts:colors.bg`. */
  readonly debugName?: string
}

/**
 * `var(--x)` as a whole value. `def` is the variable's definition, so resolving needs no registry:
 * the element's scope has an entry for `id` when a theme overrides it, and `def` is the answer
 * otherwise.
 */
export interface VarRef {
  readonly k: typeof ValueKind.Var
  readonly id: number
  readonly def: VarDefinition
}

/** What a theme sets for one variable. It replaces the variable's whole value list. */
export interface ThemeOverride extends VarValues {
  /** The `id` of the variable. */
  readonly id: number
}

/** The compiled form of `css.createTheme(vars, overrides)`. Frozen. In `style` it is recognised by `isTheme`. */
export interface CompiledTheme {
  readonly k: typeof ValueKind.Theme
  /** A hash of file path and export name. */
  readonly id: number
  /** Every variable of the group the theme was made from: applying the theme resets them all to their definitions first. */
  readonly group: readonly VarDefinition[]
  readonly overrides: readonly ThemeOverride[]
  readonly debugName?: string
}

/** Is this entry of a `style` array a theme (and not a rule)? Rules have no `k`. */
export function isTheme(style: CompiledRule | CompiledTheme): style is CompiledTheme {
  return style.k === ValueKind.Theme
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
 * A conditional value for one slot. `slot` is a slot word with the unit tag of *this* value and the
 * same key (`ENTRY_KEY_MASK`) as the entry of `slots` it belongs to, which must exist: the default
 * value is `values` of that entry, `NaN` when the source had none. A variant replaces the default
 * while its condition matches, and the entry with its variants is one unit when rules merge.
 * Variants are sorted by `variantPriority`, lowest first, so a runtime applies the matching ones in
 * list order and the last match wins. There is no variant for `null`; a `NaN` value means `none`.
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
  /** Rules have no `k`; a theme in `style` has `ValueKind.Theme`. */
  readonly k?: undefined
  /** Stable per build, a hash of file path and export name. Does not identify content after a hot update: compare objects too. */
  readonly id: number
  /** `FLAG_*` bit set. */
  readonly flags: number
  /** Slot words, ascending `slotPriority`, stably: shorthand-derived entries first. At most one per slot id and priority. */
  readonly slots: number[]
  /** Encoded values, parallel to `slots`. `NaN` is no value. */
  readonly values: unknown[]
  /** Conditional values, in precedence order. */
  readonly variants?: Variant[]
  /** Development builds only: `Button.tsx:root`. */
  readonly debugName?: string
}

/**
 * The result of calling a dynamic rule function (`(w: number) => ({ width: w })`). What a dynamic
 * rule may contain is in the module comment, "Dynamic rules".
 *
 * The compiled function returns a new object per call whose `slots` is the function's own constant
 * array (shared by every call, unit tags and shorthand bits included), whose `values` is a new
 * array of finished encodings, whose `variants` is constant or rebuilt (see "Dynamic rules"), and
 * whose `args` are the arguments of the call. `id` is the id of the compiled *function*, equal for every call and unique among all rule
 * ids.
 *
 * The style setter treats two dynamic rules as the same style, and skips the merge and the diff,
 * when all hold:
 *
 * 1. `a.id === b.id`,
 * 2. `a.slots === b.slots` (same array object: the same version of the function after a hot update),
 * 3. `a.args.length === b.args.length` and every `Object.is(a.args[i], b.args[i])`.
 *
 * Arguments are numbers and strings, so this is a few primitive comparisons. The function must be
 * pure in its arguments.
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
