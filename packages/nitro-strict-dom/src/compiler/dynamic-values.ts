/**
 * Compile-time stand-ins for the parts of a dynamic rule that are known only per call
 * (format.ts, "Dynamic rules"). The plugin's evaluator produces `DynamicValue`s and
 * `DynamicTemplate`s for parameters and expressions over them, and the normalizer turns them into
 * `Computed`: JavaScript source of the finished encoding, which the plugin writes into the
 * compiled function. The runtime fallback never sees these: it calls the real function.
 */

/** What a parameter of a dynamic rule is, from its type annotation. */
export type DynamicType =
  | { readonly kind: 'number' }
  | { readonly kind: 'string' }
  | { readonly kind: 'color' }
  | { readonly kind: 'keywords'; readonly members: readonly string[] }

/** A parameter, or arithmetic on number parameters. `code` is a JavaScript expression of the parameters. */
export class DynamicValue {
  readonly code: string
  readonly type: DynamicType
  constructor(code: string, type: DynamicType) {
    this.code = code
    this.type = type
  }
}

/** A template literal with `DynamicValue`s in it: `` `${x}px ${x * 2}px` ``. */
export class DynamicTemplate {
  readonly quasis: readonly string[]
  readonly holes: readonly DynamicValue[]
  constructor(quasis: readonly string[], holes: readonly DynamicValue[]) {
    this.quasis = quasis
    this.holes = holes
  }
}

/** A finished value, as JavaScript source for the compiled function. `uses` are names imported from `nitro-strict-dom/shared`. */
export class Computed {
  readonly code: string
  readonly uses: readonly string[]
  constructor(code: string, uses: readonly string[] = []) {
    this.code = code
    this.uses = uses
  }
}

export function isDynamic(value: unknown): value is DynamicValue | DynamicTemplate {
  return value instanceof DynamicValue || value instanceof DynamicTemplate
}

/** The marker `css.firstThatWorks(...)` returns before the property it is the value of picks one. */
export class FirstThatWorks {
  readonly values: readonly unknown[]
  constructor(values: readonly unknown[]) {
    this.values = values
  }
}
