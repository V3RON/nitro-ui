import type {
  ALIAS_TABLE,
  ColorSpec,
  EnumSpec,
  FlagsSpec,
  IterationCountSpec,
  LengthSpec,
  NumberSpec,
  SHORTHAND_TABLE,
  ShorthandDef,
  SlotEntryOf,
  SlotName,
  SlotTable,
  ValueSpec,
} from '../shared/properties'
import type { Color, EasingString, MultiValue, TimeString, TransformFunction } from './values'

//#region brands

declare const styleRuleBrand: unique symbol
declare const keyframesBrand: unique symbol
declare const themeBrand: unique symbol
declare const varBrand: unique symbol

/**
 * One rule of `css.create`, or one call of a dynamic rule. Opaque: at run time it is a compiled
 * rule (`CompiledRule` in `nitro-strict-dom/shared`), and nothing about it is public API.
 */
export interface StyleRule {
  readonly [styleRuleBrand]: true
}

/** The result of `css.keyframes`. Use it as the value of `animationName`. */
export interface Keyframes {
  readonly [keyframesBrand]: true
}

/** The result of `css.createTheme`. Put it in `style` to override variables for the subtree. */
export interface Theme<Vars = unknown> {
  readonly [themeBrand]: Vars
}

/**
 * A variable from `css.defineVars`. It is a subtype of its value, so it goes wherever the value
 * goes: a variable that holds `'royalblue'` is accepted by `color` and not by `opacity`.
 */
export type StyleVar<V> = V & { readonly [varBrand]: V }

/** The value type a `StyleVar` carries. */
export type VarValueOf<T> = T extends { readonly [varBrand]: infer L } ? L : never

/**
 * What `style` accepts: a rule, a theme, nothing, or an array of those, nested to any depth.
 * Later entries win over earlier ones per property (spec 01, "Style merging").
 */
export type Styles = StyleRule | Theme | null | undefined | false | readonly Styles[]

//#endregion

//#region value types, derived from the property table

type LengthString<U extends string> = `${number}${U}`

type LengthValue<S extends LengthSpec> =
  | number
  | LengthString<S['units'][number]>
  | S['keywords'][number]
  | (S['calc'] extends true ? `calc(${string})` : never)

type FlagsValue<S extends FlagsSpec> = S['none'] | S['flags'][number] | `${S['flags'][number]} ${S['flags'][number]}`

type FontWeightValue = 'normal' | 'bold' | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | `${100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900}`

type TimeList = TimeString | `${TimeString}, ${string}`
type EasingList = EasingString | `${EasingString}, ${string}`

/**
 * The TypeScript type of a value specification. Approximate where a template literal cannot say
 * more, and every approximation is validated by the compiler instead:
 *
 * - `Color`: the form of the string, not its arguments;
 * - `calc(...)`: any string in `calc()`; the compiler accepts `calc(<percent> +- <length>)` only;
 * - shadows, transforms and `transformOrigin`: the form of the first function or term;
 * - `transitionProperty`: any string.
 */
export type ValueOfSpec<S extends ValueSpec> = S extends LengthSpec
  ? LengthValue<S>
  : S extends NumberSpec
    ? number
    : S extends IterationCountSpec
      ? number | 'infinite'
      : S extends { readonly enc: 'z-index' }
        ? number | 'auto'
        : S extends ColorSpec
          ? Color
          : S extends EnumSpec<infer V, infer A, infer R>
            ? Exclude<V[number], R[number]> | keyof A
            : S extends FlagsSpec
              ? FlagsValue<S>
              : S extends { readonly enc: 'string' }
                ? string
                : S extends { readonly enc: 'font-weight' }
                  ? FontWeightValue
                  : S extends { readonly enc: 'aspect-ratio' }
                    ? number | `${number}` | `${number} / ${number}`
                    : S extends { readonly enc: 'time-list' }
                      ? TimeList
                      : S extends { readonly enc: 'time' }
                        ? TimeString
                        : S extends { readonly enc: 'easing-list' }
                          ? EasingList
                          : S extends { readonly enc: 'easing' }
                            ? EasingString
                            : S extends { readonly enc: 'transition-property' }
                              ? string
                              : S extends { readonly enc: 'shadow-list' }
                                ? 'none' | `${number}${string}` | `inset ${string}`
                                : S extends { readonly enc: 'transform' }
                                  ? 'none' | `${TransformFunction}(${string})` | `${TransformFunction}(${string}) ${string}`
                                  : S extends { readonly enc: 'transform-origin' }
                                    ? string
                                    : S extends { readonly enc: 'gradient' }
                                      ? 'none' | `linear-gradient(${string})`
                                      : S extends { readonly enc: 'keyframes' }
                                        ? 'none' | Keyframes
                                        : never

//#endregion

//#region conditions

/** Pseudo-classes and the placeholder pseudo-element of spec 11. */
export type PseudoKey = ':hover' | ':active' | ':focus' | ':focus-visible' | ':focus-within' | ':disabled' | '::placeholder'
/** A media query of spec 11. Constants from `css.defineConsts` work as keys. */
export type MediaKey = `@media ${string}`

/**
 * A value that depends on a condition. Keys can nest: a pseudo-class inside a media query and the
 * reverse. `default` is required, as in StyleX; `null` removes the property.
 */
export type ConditionObject<T> = {
  readonly default: Conditional<T> | null
} & {
  readonly [K in PseudoKey]?: Conditional<T> | null
} & {
  readonly [K in MediaKey]?: Conditional<T> | null
}

export type Conditional<T> = T | null | ConditionObject<T>

//#endregion

//#region properties

type Slots = SlotTable[number]

/** Every longhand slot, with its value. */
export type StyleLonghands = {
  readonly [S in Slots as S['name']]?: Conditional<ValueOfSpec<S['value']>>
}

type ShorthandComponent<S extends ShorthandDef> = SlotEntryOf<S['slots'][number]>['value']

type MultiOf<V> = MultiValue<Extract<V, string> | `${number}`>

type FlexValue = number | 'auto' | 'none' | 'initial' | `${number} ${string}` | `${number}${string}`

type ShorthandValueOf<S extends ShorthandDef> = S['form'] extends 'flex'
  ? FlexValue
  : ShorthandComponent<S> extends ColorSpec
    ? ValueOfSpec<ShorthandComponent<S>>
    : ValueOfSpec<ShorthandComponent<S>> | MultiOf<ValueOfSpec<ShorthandComponent<S>>>

type Shorthands = (typeof SHORTHAND_TABLE)[number]

/**
 * Shorthands. `flex` and `placeContent` follow the CSS grammar. Two to four values are checked for
 * their first two terms only; the compiler validates the rest.
 */
export type StyleShorthands = {
  readonly [S in Shorthands as S['name']]?: Conditional<ShorthandValueOf<S>>
}

type SlotValueByName<N extends SlotName> = ValueOfSpec<SlotEntryOf<N>['value']>

/** Names that compile to another slot, with the value rules of that slot. */
export type StyleAliases = {
  readonly [A in keyof typeof ALIAS_TABLE]?: Conditional<SlotValueByName<(typeof ALIAS_TABLE)[A]>>
}

/**
 * The style properties of v1, which is what the compiler accepts. A property outside it, or a
 * value outside the property's type, is a type error here and a build error in `css.create`.
 */
export type StyleObject = StyleLonghands & StyleShorthands & StyleAliases

export type StylePropertyName = keyof StyleObject

//#endregion
