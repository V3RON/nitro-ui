import { Computed } from './dynamic-values'

export interface SerializeOptions {
  /** A name for an object that must not be written out again (a variable definition imported from a token file, a hoisted media query). */
  readonly refOf?: (object: object) => string | undefined
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

function number(value: number): string {
  if (Number.isNaN(value)) return 'NaN'
  if (value === Infinity) return 'Infinity'
  if (value === -Infinity) return '-Infinity'
  if (Object.is(value, -0)) return '-0'
  return String(value)
}

/**
 * JavaScript source of a compiled value: numbers (`NaN`, `Infinity`), strings, arrays and plain
 * objects, with `Computed` written as its code and objects `refOf` names written as that name.
 * `undefined` properties are left out. The result is an expression. With `root`, the value itself
 * is written out even if `refOf` names it (the definition of the name).
 */
export function serialize(value: unknown, options?: SerializeOptions, root = false): string {
  if (typeof value === 'number') return number(value)
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'boolean') return String(value)
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  if (value instanceof Computed) return `(${value.code})`
  if (Array.isArray(value)) return `[${value.map((item: unknown) => serialize(item, options)).join(',')}]`
  if (typeof value === 'object') {
    const name = root ? undefined : options?.refOf?.(value)
    if (name !== undefined) return name
    const parts: string[] = []
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue
      parts.push(`${IDENTIFIER.test(key) ? key : JSON.stringify(key)}:${serialize(item, options)}`)
    }
    return `{${parts.join(',')}}`
  }
  throw new Error(`nitro-strict-dom: cannot serialize a value of type ${typeof value}`)
}

/** `Object.freeze(<expression>)`. */
export function frozen(expression: string): string {
  return `Object.freeze(${expression})`
}
