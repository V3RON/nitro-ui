import { FLAG_IS_DYNAMIC, type CompiledRule, type DynamicRule } from '../shared/format'
import { hash32 } from './hash'
import { compileStyleObject, type Locator } from './style'

/** What the compiler and the runtime fallback share for `css.create`: rule ids, and a dynamic rule as a function. */

export interface CreateOptions {
  /** The file the call is in, relative to the project root, with `/`. Rule ids are a hash of it and the rule's key. */
  readonly fileKey: string
  readonly dev?: boolean
  readonly locate?: Locator
}

/** The `id` of a rule: a hash of the file and the key of the rule in `css.create`. Stable across rebuilds and hot updates. */
export function ruleId(fileKey: string, key: string): number {
  return hash32(`${fileKey}:${key}`)
}

export function ruleDebugName(fileKey: string, key: string): string {
  return `${fileKey.split('/').pop() ?? fileKey}:${key}`
}

/**
 * Compiles every rule of a `css.create` object whose values are objects (the static rules).
 * Dynamic rules (functions) are not touched: the plugin compiles them from the syntax tree, and
 * the runtime fallback with `createDynamicFallback`.
 */
export function compileStaticRules(rules: Readonly<Record<string, unknown>>, options: CreateOptions): Record<string, CompiledRule> {
  const out: Record<string, CompiledRule> = {}
  for (const [key, rule] of Object.entries(rules)) {
    if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) continue
    out[key] = compileStyleObject(rule, {
      id: ruleId(options.fileKey, key),
      ...(options.dev === true ? { debugName: ruleDebugName(options.fileKey, key), dev: true } : {}),
      ...(options.locate === undefined ? {} : { locate: options.locate }),
    })
  }
  return out
}

/**
 * The runtime fallback of a dynamic rule: calls `authored` on each call, compiles the object it
 * returns with the same normalizer, and wraps the result in the shape the plugin's compiled
 * function returns. `slots` is one array per distinct shape, so two calls are the same style
 * under `sameDynamicRule` exactly when they are for the compiled function.
 */
export function createDynamicFallback(authored: (...args: never[]) => object, id: number, debugName: string | undefined): (...args: (number | string)[]) => DynamicRule {
  const shapes = new Map<string, number[]>()
  return (...args) => {
    const raw = authored(...(args as never[]))
    const rule = compileStyleObject(raw, { id: id, lenient: true, inDynamicRule: true, ...(debugName === undefined ? {} : { debugName: debugName, dev: true }) })
    const key = rule.slots.join(',')
    let slots = shapes.get(key)
    if (slots === undefined) {
      slots = Object.freeze([...rule.slots]) as number[]
      shapes.set(key, slots)
    }
    return Object.freeze({
      id: id,
      flags: rule.flags | FLAG_IS_DYNAMIC,
      slots: slots,
      values: rule.values,
      ...(rule.variants === undefined ? {} : { variants: rule.variants }),
      args: Object.freeze([...args]),
      ...(debugName === undefined ? {} : { debugName: debugName }),
    })
  }
}
