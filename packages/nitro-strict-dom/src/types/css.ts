import type { Conditional, Keyframes, MediaKey, PseudoKey, StyleObject, StyleRule, StyleVar, Theme, VarValueOf } from './style'

//#region create

/**
 * A dynamic rule: an arrow function with identifier parameters and an object literal body. Its
 * parameters are numbers or strings (a union of string literals for a keyword, `Color` or `string`
 * for a colour): `ValidParams` below rejects anything else, because an argument is compared by
 * value to decide whether the style changed (format.ts, "Dynamic rules"). What the body may do with
 * them is checked by the compiler.
 */
type DynamicRuleFunction = (...args: never[]) => StyleObject

/** A parameter of a dynamic rule: a number, or a string type. A union of both is rejected: it would change the unit per call. */
type ValidParam<P> = [P] extends [number] ? true : [P] extends [string] ? true : false

type ValidParams<A extends readonly unknown[]> = A extends readonly []
  ? true
  : A extends readonly [infer Head, ...infer Tail]
    ? ValidParam<Head> extends true
      ? ValidParams<Tail>
      : false
    : false

export type RuleInput = StyleObject | DynamicRuleFunction

/** Keys of a condition object that are not `default`, a pseudo-class or a media query become `never`. */
type NoExtraCondition<V> = V extends { readonly default: unknown }
  ? { readonly [K in Exclude<keyof V, 'default' | PseudoKey | MediaKey>]: never } & { readonly [K in keyof V]: NoExtraCondition<V[K]> }
  : unknown

/**
 * Names in a rule that are not style properties become `never`, so they are errors. The check is
 * written out because `css.create` is generic and TypeScript does not report extra properties of
 * an inferred type argument.
 */
type NoExtra<R> = { readonly [K in Exclude<keyof R, keyof StyleObject>]: never } & { readonly [K in keyof R]: NoExtraCondition<R[K]> }

/**
 * Validates each rule of `css.create`: a rule is a `StyleObject`, a dynamic rule returns one, and
 * both may contain no other names. It is a mapped type over the inferred argument, because the
 * constraint of `create` cannot say it: when a rule is wrong, TypeScript would drop the inferred
 * type and the checks written against it, and report nothing for a dynamic rule.
 */
type CheckedRules<S> = {
  readonly [K in keyof S]: S[K] extends (...args: infer A) => infer R
    ? ValidParams<A> extends true
      ? (...args: A) => StyleObject & NoExtra<R>
      : never // a dynamic rule parameter that is not a number or a string type
    : StyleObject & NoExtra<S[K]>
}

/** What `css.create` returns: a rule per key, and a function returning a rule per dynamic key. */
export type CreatedStyles<S> = {
  readonly [K in keyof S]: S[K] extends (...args: infer A) => unknown ? (...args: A) => StyleRule : StyleRule
}

//#endregion

//#region variables and themes

type VarLeaf = string | number

/** A variable's value, or one value per media query. Pseudo-classes are not accepted. */
export type VarInput = VarLeaf | VarCondition

export interface VarCondition {
  readonly default: VarInput
  readonly [media: MediaKey]: VarInput | undefined
}

export type VarsDefinition = Readonly<Record<string, VarInput>>

type VarLeaves<V> = V extends VarLeaf
  ? V
  : V extends { readonly default: infer D }
    ? VarLeaves<D> | MediaLeaves<V>
    : never

type MediaLeaves<V> = { [K in keyof V & MediaKey]: VarLeaves<V[K]> }[keyof V & MediaKey]

/** The result of `css.defineVars`: one `StyleVar` per variable. */
export type StyleVars<V extends VarsDefinition> = {
  readonly [K in keyof V]: StyleVar<VarLeaves<V[K]>>
}

type Widen<T> = T extends string ? string : T extends number ? number : T

/**
 * The override of one variable: a value of the same primitive type, or one per media query. A
 * literal type is widened, so an override of `'royalblue'` can be any string; the compiler checks
 * the override against the variable's real type.
 */
export type ThemeInput<L> = Widen<L> | ThemeCondition<Widen<L>>

export interface ThemeCondition<T> {
  readonly default: T
  readonly [media: MediaKey]: T | undefined
}

/** Any group of variables, as the constraint of `createTheme`. */
export type AnyStyleVars = { readonly [name: string]: StyleVar<VarLeaf> }

export type ThemeOverrides<V extends AnyStyleVars> = {
  readonly [K in keyof V]?: ThemeInput<VarValueOf<V[K]>>
}

//#endregion

//#region keyframes

type Unconditional<T> = T extends { readonly default: unknown } ? never : T

/** The properties that can animate in v1 (spec 12). Values are not conditional. */
type AnimatableProperty =
  | 'opacity'
  | 'transform'
  | 'backgroundColor'
  | 'color'
  | 'borderColor'
  | 'borderTopColor'
  | 'borderRightColor'
  | 'borderBottomColor'
  | 'borderLeftColor'
  | 'borderWidth'
  | 'borderTopWidth'
  | 'borderRightWidth'
  | 'borderBottomWidth'
  | 'borderLeftWidth'
  | 'borderRadius'
  | 'borderTopLeftRadius'
  | 'borderTopRightRadius'
  | 'borderBottomRightRadius'
  | 'borderBottomLeftRadius'

export type KeyframeStyle = {
  readonly [K in AnimatableProperty]?: Unconditional<NonNullable<StyleObject[K]>>
}

export type KeyframesDefinition = {
  readonly from?: KeyframeStyle
  readonly to?: KeyframeStyle
} & {
  readonly [K in `${number}%`]?: KeyframeStyle
}

//#endregion

/** The `css` object (spec 01, "Package shape"). Arguments are static: see spec 03, "Web-facing shape". */
export interface Css {
  /**
   * Compiled at build time. A rule is an object of style properties, or a function of identifier
   * parameters that returns one (a dynamic rule).
   */
  create<const S extends Readonly<Record<string, object | DynamicRuleFunction>>>(rules: S & CheckedRules<NoInfer<S>>): CreatedStyles<S>
  /** Named export of a `*.css.ts` file. */
  defineVars<const V extends VarsDefinition>(vars: V): StyleVars<V>
  /** Named export of a `*.css.ts` file. Constants work as values and as condition keys. */
  defineConsts<const C extends Readonly<Record<string, string | number>>>(consts: C): C
  createTheme<const V extends AnyStyleVars>(vars: V, overrides: ThemeOverrides<V>): Theme<V>
  keyframes(frames: KeyframesDefinition): Keyframes
  /** The first value the platform supports. The compiler picks it at build time. */
  firstThatWorks<const T extends string | number>(...values: readonly T[]): T
}

export type { Conditional }
