/**
 * Diagnostics of the style compiler. One implementation for both platforms: the native plugin and
 * the validator that the web plugin calls produce the same message for the same input, because
 * both build the text with `formatDiagnostic` from a `StyleDiagnostic`. Every diagnostic has a
 * stable code, so documentation and tooling can link to it.
 */

export const DiagnosticCode = {
  /** A property name the v1 surface does not have. */
  UnknownProperty: 'NSD1001',
  /** A value the property does not support (a keyword, a unit, a form). */
  UnsupportedValue: 'NSD1002',
  /** A value that is malformed (a colour that does not parse, a number out of range). */
  InvalidValue: 'NSD1003',
  /** A condition key the v1 surface does not have. */
  UnsupportedCondition: 'NSD1004',
  /** A media query that does not parse or uses a feature outside the v1 set. */
  InvalidMediaQuery: 'NSD1005',
  /** A variable used where it cannot be (calc, composite values, an unsupported encoding). */
  InvalidVariableUse: 'NSD1006',
  /** A variable, a theme or a constant that is defined wrongly. */
  InvalidDefinition: 'NSD1007',
  /** A dynamic rule that does something outside the fixed forms of format.ts. */
  InvalidDynamicRule: 'NSD1008',
  /** `css.keyframes` that is defined wrongly. */
  InvalidKeyframes: 'NSD1009',
  /** An expression the static evaluator cannot evaluate. */
  NotStatic: 'NSD2001',
  /** A `css.*` call whose shape is wrong (not an object literal, wrong number of arguments). */
  InvalidCall: 'NSD2002',
  /** An import the evaluator needs and cannot use (not a `*.css.ts` file, unresolvable, a cycle). */
  InvalidImport: 'NSD2003',
  /** A `*.css.ts` file that does not import `css`, or a definition outside a `*.css.ts` file. */
  InvalidTokenFile: 'NSD2004',
  /** The plugin runs after StyleX or another plugin that removed the `css` import. */
  PluginOrder: 'NSD3001',
} as const
export type DiagnosticCodeValue = (typeof DiagnosticCode)[keyof typeof DiagnosticCode]

/** Where a diagnostic points, in the source of the module being compiled. */
export interface SourceLocation {
  readonly file: string
  readonly line: number
  readonly column: number
}

/**
 * An error in an authored style. `offset` is the character offset in the source the evaluator
 * was reading, set by the code that knows the source (the plugin, from the AST) and left unset
 * for objects that came from a running program (the runtime fallback).
 */
export class StyleDiagnostic extends Error {
  readonly code: DiagnosticCodeValue
  /** The property name, when the problem is a property's. */
  readonly property: string | undefined
  offset: number | undefined
  /** The module `offset` is in, when it is not the module being compiled (a token file the evaluator read). */
  source: { readonly file: string; readonly text: string } | undefined

  constructor(code: DiagnosticCodeValue, message: string, options?: { readonly property?: string; readonly offset?: number }) {
    super(message)
    this.name = 'StyleDiagnostic'
    this.code = code
    this.property = options?.property
    this.offset = options?.offset
  }

  /** Sets `offset` if no inner code did. */
  locate(offset: number | undefined): this {
    if (this.offset === undefined && offset !== undefined) this.offset = offset
    return this
  }
}

/** The line and column (both 1-based) of a character offset. */
export function locationOf(source: string, offset: number): { readonly line: number; readonly column: number } {
  let line = 1
  let lineStart = 0
  const end = Math.min(offset, source.length)
  for (let index = 0; index < end; index++) {
    if (source.charCodeAt(index) === 10) {
      line++
      lineStart = index + 1
    }
  }
  return { line: line, column: end - lineStart + 1 }
}

/** A code frame: the line, the lines before it and one after, and a caret under the column. */
export function codeFrame(source: string, line: number, column: number): string {
  const lines = source.split('\n')
  const first = Math.max(1, line - 2)
  const last = Math.min(lines.length, line + 1)
  const width = String(last).length
  const out: string[] = []
  for (let number = first; number <= last; number++) {
    const text = (lines[number - 1] ?? '').replace(/\r$/, '')
    out.push(`${String(number).padStart(width)} | ${text}`)
    if (number === line) out.push(`${' '.repeat(width)} | ${' '.repeat(Math.max(0, column - 1))}^`)
  }
  return out.join('\n')
}

/**
 * The text of a diagnostic, the same for the native build and the web build:
 *
 * ```
 * [NSD1002] `display: 'grid'` is not supported. Supported values: flex, none.
 *   at src/Button.tsx:12:14
 *   11 |   root: {
 *   12 |     display: 'grid',
 *      |              ^
 *   13 |   },
 * ```
 */
export function formatDiagnostic(diagnostic: StyleDiagnostic, where?: SourceLocation, source?: string): string {
  const head = `[${diagnostic.code}] ${diagnostic.message}`
  if (where === undefined) return head
  const lines = [head, `  at ${where.file}:${where.line}:${where.column}`]
  if (source !== undefined) lines.push(...codeFrame(source, where.line, where.column).split('\n').map((line) => `  ${line}`))
  return lines.join('\n')
}

/** `'row'` for a string, `12` for a number, JSON for the rest, shortened. For messages. */
export function show(value: unknown): string {
  if (typeof value === 'string') return `'${value}'`
  if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) return String(value)
  if (typeof value === 'object') {
    try {
      const text = JSON.stringify(value)
      return text.length > 40 ? `${text.slice(0, 37)}...` : text
    } catch {
      return Object.prototype.toString.call(value)
    }
  }
  return String(value)
}

/** The closest of `candidates` to `name` by edit distance, when it is close enough to be a typo. */
export function closest(name: string, candidates: readonly string[]): string | undefined {
  let best: string | undefined
  let bestDistance = Math.max(2, Math.floor(name.length / 3)) + 1
  const lower = name.toLowerCase()
  for (const candidate of candidates) {
    const distance = editDistance(lower, candidate.toLowerCase(), bestDistance)
    if (distance < bestDistance) {
      bestDistance = distance
      best = candidate
    }
  }
  return best
}

function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) >= limit) return limit
  let previous: number[] = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let row = 1; row <= a.length; row++) {
    const current: number[] = [row]
    for (let column = 1; column <= b.length; column++) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1
      current.push(Math.min((previous[column] ?? 0) + 1, (current[column - 1] ?? 0) + 1, (previous[column - 1] ?? 0) + cost))
    }
    previous = current
  }
  return previous[b.length] ?? limit
}
