import { ValueKind, type VarDefinition } from '../shared/format'
import { compileConsts, compileKeyframes, compileTheme, compileVars } from './definitions'
import { DiagnosticCode, StyleDiagnostic } from './diagnostics'
import { DynamicTemplate, DynamicValue, FirstThatWorks, type DynamicType } from './dynamic-values'
import type { Node } from './host'
import type { Locator } from './style'

/**
 * The static evaluator of spec 03 ("Pipeline"): reads the arguments of `css.*` calls from the
 * syntax tree and produces the plain values the shared normalizer takes, the same values a running
 * program would pass. What it accepts is StyleX's set minus `let`: literals, template strings,
 * constants, arithmetic, spreads of constants, computed keys, `as const` and `satisfies`, member
 * access, calls of `css.*`, and imports from `*.css.ts` files. Everything else is a diagnostic
 * with the position of the expression.
 *
 * The evaluator also understands the parameters of a dynamic rule: in a dynamic body an identifier
 * that is a parameter evaluates to a `DynamicValue`, and arithmetic and templates over those
 * evaluate to `DynamicValue` and `DynamicTemplate`.
 */

export const CSS_METHODS = ['create', 'defineVars', 'defineConsts', 'createTheme', 'keyframes', 'firstThatWorks'] as const
export type CssMethod = (typeof CSS_METHODS)[number]

export function isTokenFileId(id: string): boolean {
  return /\.css\.[cm]?[jt]sx?$/.test(id.split('?')[0] ?? id)
}

interface Binding {
  readonly id: Node
  readonly init: Node
  readonly kind: 'const' | 'let' | 'var'
  readonly exportName: string | undefined
}

interface ImportBinding {
  readonly source: string
  /** The imported name, `default` or `*`. */
  readonly imported: string
  readonly typeOnly: boolean
}

/** What the evaluator reads of another module: its exports, by name. */
export interface TokenModule {
  readonly id: string
  /** The path of the file relative to the project root, for messages. */
  readonly fileKey: string
  /** Every token file this module reads, transitively, for `addWatchFile`. */
  readonly dependencies: ReadonlySet<string>
  exportValue(name: string): unknown
  hasExport(name: string): boolean
  exportedNames(): string[]
  /** Whether the export is the result of `css.defineVars`, `defineConsts`, `createTheme` or `keyframes`: the only exports StyleX can read. */
  isDefinitionExport(name: string): boolean
  /** The file a name is re-exported from (`export { x } from`, `export { x }` of an import, `export * from`), when this file re-exports it. */
  reExportOf(name: string): ReExport | undefined
}

export interface ReExport {
  /** The module specifier as written in the re-exporting file. */
  readonly source: string
  /** The name in the original file (`*` for `export * as`). Empty for `export *`. */
  readonly imported: string
  /** The resolved file, relative to the project root, once the loader has resolved it. */
  file: string | undefined
  /** `export * from`: the name may or may not come from there. */
  readonly star: boolean
}

/** Results of these calls are what a `*.css.ts` file may export (StyleX's rule). */
const DEFINITION_METHODS: readonly CssMethod[] = ['defineVars', 'defineConsts', 'createTheme', 'keyframes']

export interface Position {
  readonly key: number
  readonly value: number
}

function asNode(value: unknown): Node | undefined {
  return typeof value === 'object' && value !== null && 'type' in value ? (value as Node) : undefined
}

function nodes(value: unknown): Node[] {
  return Array.isArray(value) ? value.filter((entry): entry is Node => asNode(entry) !== undefined) : []
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** The text of a literal-ish property key, or `undefined` for a computed one. */
function plainKey(property: Node): string | undefined {
  if (property.computed === true) return undefined
  const key = asNode(property.key)
  if (key === undefined) return undefined
  if (key.type === 'Identifier') return str(key.name)
  if (key.type === 'Literal') return String(key.value)
  return undefined
}

const TYPE_WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'ParenthesizedExpression', 'TSInstantiationExpression'])

export function unwrap(node: Node): Node {
  let current = node
  while (TYPE_WRAPPERS.has(current.type)) {
    const inner = asNode(current.expression)
    if (inner === undefined) break
    current = inner
  }
  return current
}

/** Accessor syntax for a path segment: `.name` or `["odd-name"]`. */
function accessor(key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`
}

export interface EvaluatorOptions {
  readonly id: string
  readonly fileKey: string
  readonly code: string
  readonly program: Node
  readonly dev: boolean
  /** The token modules the pre-pass resolved, by local import name. */
  readonly tokens: ReadonlyMap<string, TokenModule>
  /** Names of the local `css` bindings. */
  readonly cssNames: ReadonlySet<string>
  /** Local names of `import * as ns from 'nitro-strict-dom'`: `ns.css.create(...)` is a css call too. */
  readonly namespaces?: ReadonlySet<string>
}

export interface ParamInfo {
  readonly name: string
  readonly type: DynamicType
}

export interface DynamicBody {
  readonly params: readonly ParamInfo[]
  readonly body: object
}

export class ModuleEvaluator {
  readonly id: string
  readonly fileKey: string
  readonly code: string
  readonly dev: boolean
  readonly program: Node
  /** Names for compiled objects this module's emitted code refers to (imported bindings, hoisted definitions). */
  readonly refs = new Map<object, string>()
  /** The compiled definitions of this module's `css.*` calls, in the order they were first evaluated. */
  readonly definitions: { readonly name: string; readonly kind: CssMethod; readonly value: unknown; readonly node: Node }[] = []
  readonly imports = new Map<string, ImportBinding>()
  private readonly bindings = new Map<string, Binding>()
  private readonly typeAliases = new Map<string, Node>()
  private readonly exportLists = new Map<string, string>()
  /** Re-exports of this file: `export { x } from './a'` by exported name, and the `export *` sources. */
  private readonly reExports = new Map<string, ReExport>()
  private readonly starReExports: ReExport[] = []
  private readonly importReExports = new Map<string, ReExport>()
  /** Namespace objects made for `import * as`, with the exports they leave out and why. */
  private readonly importedNamespaces = new WeakMap<object, { readonly local: string; readonly source: string; readonly rejected: ReadonlyMap<string, string> }>()
  private readonly tokens: ReadonlyMap<string, TokenModule>
  private readonly cssNames: ReadonlySet<string>
  private readonly namespaces: ReadonlySet<string>
  private readonly evaluated = new Map<string, unknown>()
  private readonly evaluating = new Set<string>()
  private readonly callResults = new Map<number, unknown>()
  private readonly positions = new WeakMap<object, Map<string, Position>>()
  private definitionCount = 0

  constructor(options: EvaluatorOptions) {
    this.id = options.id
    this.fileKey = options.fileKey
    this.code = options.code
    this.program = options.program
    this.dev = options.dev
    this.tokens = options.tokens
    this.cssNames = options.cssNames
    this.namespaces = options.namespaces ?? new Set()
    this.scanTopLevel()
  }

  //#region analysis

  private scanTopLevel(): void {
    for (const statement of nodes(this.program.body)) {
      switch (statement.type) {
        case 'ImportDeclaration': {
          const source = str(asNode(statement.source)?.value)
          const typeOnly = statement.importKind === 'type'
          for (const specifier of nodes(statement.specifiers)) {
            const local = str(asNode(specifier.local)?.name)
            if (specifier.type === 'ImportDefaultSpecifier') this.imports.set(local, { source: source, imported: 'default', typeOnly: typeOnly })
            else if (specifier.type === 'ImportNamespaceSpecifier') this.imports.set(local, { source: source, imported: '*', typeOnly: typeOnly })
            else {
              const imported = asNode(specifier.imported)
              this.imports.set(local, {
                source: source,
                imported: str(imported?.name ?? imported?.value),
                typeOnly: typeOnly || specifier.importKind === 'type',
              })
            }
          }
          break
        }
        case 'VariableDeclaration':
          this.scanDeclaration(statement, undefined)
          break
        case 'TSTypeAliasDeclaration': {
          const name = str(asNode(statement.id)?.name)
          const annotation = asNode(statement.typeAnnotation)
          if (name !== '' && annotation !== undefined) this.typeAliases.set(name, annotation)
          break
        }
        case 'ExportNamedDeclaration': {
          const declaration = asNode(statement.declaration)
          if (declaration?.type === 'VariableDeclaration') this.scanDeclaration(declaration, true)
          else if (declaration?.type === 'TSTypeAliasDeclaration') {
            const name = str(asNode(declaration.id)?.name)
            const annotation = asNode(declaration.typeAnnotation)
            if (name !== '' && annotation !== undefined) this.typeAliases.set(name, annotation)
          } else if (statement.source === null || statement.source === undefined) {
            for (const specifier of nodes(statement.specifiers)) {
              const local = str(asNode(specifier.local)?.name)
              const exported = asNode(specifier.exported)
              this.exportLists.set(str(exported?.name ?? exported?.value), local)
            }
          } else if (statement.exportKind !== 'type') {
            const source = str(asNode(statement.source)?.value)
            for (const specifier of nodes(statement.specifiers)) {
              const exported = asNode(specifier.exported)
              const local = asNode(specifier.local)
              this.reExports.set(str(exported?.name ?? exported?.value), { source: source, imported: str(local?.name ?? local?.value), file: undefined, star: false })
            }
          }
          break
        }
        case 'ExportAllDeclaration': {
          const source = str(asNode(statement.source)?.value)
          const exported = asNode(statement.exported)
          if (exported !== undefined) this.reExports.set(str(exported.name ?? exported.value), { source: source, imported: '*', file: undefined, star: false })
          else if (statement.exportKind !== 'type') this.starReExports.push({ source: source, imported: '', file: undefined, star: true })
          break
        }
        default:
          break
      }
    }
  }

  private scanDeclaration(declaration: Node, exported: true | undefined): void {
    const kind = declaration.kind === 'const' ? 'const' : declaration.kind === 'let' ? 'let' : 'var'
    for (const declarator of nodes(declaration.declarations)) {
      const id = asNode(declarator.id)
      const init = asNode(declarator.init)
      if (id?.type !== 'Identifier' || init === undefined) continue
      const name = str(id.name)
      this.bindings.set(name, { id: id, init: init, kind: kind, exportName: exported === true ? name : undefined })
    }
  }

  /** The initializers of every top-level binding: what a token file might evaluate. */
  allBindingInits(): Node[] {
    return [...this.bindings.values()].map((binding) => binding.init)
  }

  /** Whether `name` is declared at the top level of this module as an exported or local constant. */
  hasBinding(name: string): boolean {
    return this.bindings.has(name)
  }

  /** The names this module exports that are constants it declares (`export const x`, `export { x }`). */
  exportedNames(): string[] {
    const names: string[] = []
    for (const [name, binding] of this.bindings) if (binding.exportName !== undefined) names.push(name)
    for (const exported of this.exportLists.keys()) if (!names.includes(exported)) names.push(exported)
    return names
  }

  hasExport(name: string): boolean {
    const local = this.bindings.get(name)
    if (local?.exportName !== undefined) return true
    return this.exportLists.has(name)
  }

  /** The re-exports of this file, for the loader to resolve their files. */
  reExportEntries(): ReExport[] {
    const entries = [...this.reExports.values(), ...this.starReExports]
    for (const local of this.exportLists.values()) {
      const binding = this.imports.get(local)
      if (binding !== undefined && !this.bindings.has(local)) entries.push(this.importReExport(local, binding))
    }
    return entries
  }

  /**
   * Whether `name` is the result of a definition call. `export const x = css.defineVars(...)` and
   * `const x = css.defineVars(...); export { x }` are; so is nothing else, an alias included.
   */
  isDefinitionExport(name: string): boolean {
    const local = this.bindings.get(name)?.exportName !== undefined ? name : this.exportLists.get(name)
    if (local === undefined) return false
    const binding = this.bindings.get(local)
    if (binding === undefined) return false
    const method = this.cssCallOf(binding.init)
    return method !== undefined && DEFINITION_METHODS.includes(method)
  }

  /** The re-export that provides `name`, or the first `export *` when the name is not exported here at all. */
  reExportOf(name: string): ReExport | undefined {
    const named = this.reExports.get(name)
    if (named !== undefined) return named
    const local = this.exportLists.get(name)
    if (local !== undefined && !this.bindings.has(local)) {
      const binding = this.imports.get(local)
      if (binding !== undefined) return this.importReExport(local, binding)
    }
    if (!this.hasExport(name)) return this.starReExports[0]
    return undefined
  }

  private importReExport(local: string, binding: ImportBinding): ReExport {
    let entry = this.importReExports.get(local)
    if (entry === undefined) {
      entry = { source: binding.source, imported: binding.imported, file: undefined, star: false }
      this.importReExports.set(local, entry)
    }
    return entry
  }

  /** The value of an export, evaluated on first use. */
  exportValue(name: string): unknown {
    const local = this.bindings.get(name)?.exportName !== undefined ? name : this.exportLists.get(name)
    if (local === undefined) throw new StyleDiagnostic(DiagnosticCode.InvalidImport, `\`${name}\` is not exported by ${this.fileKey}.`)
    return this.evaluateBinding(local, undefined)
  }

  /** The identifiers a set of nodes refers to, through local constants too: what the pre-pass must resolve imports for. */
  referencedImports(roots: readonly Node[]): Set<string> {
    const found = new Set<string>()
    const visited = new Set<string>()
    const queue: Node[] = [...roots]
    while (queue.length > 0) {
      const node = queue.pop() as Node
      this.collectIdentifiers(node, (name) => {
        if (this.cssNames.has(name)) return
        if (this.imports.has(name)) found.add(name)
        const binding = this.bindings.get(name)
        if (binding !== undefined && !visited.has(name)) {
          visited.add(name)
          queue.push(binding.init)
        }
      })
    }
    return found
  }

  private collectIdentifiers(node: Node, found: (name: string) => void): void {
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const entry of value) visit(entry)
        return
      }
      const child = asNode(value)
      if (child === undefined) return
      if (child.type === 'Identifier') {
        found(str(child.name))
        return
      }
      for (const [key, entry] of Object.entries(child)) {
        // types are not values, and a non-computed member name or property key is not a reference
        if (key === 'typeAnnotation' || key === 'returnType' || key === 'typeParameters' || key === 'typeArguments') continue
        if (key === 'property' && child.type === 'MemberExpression' && child.computed !== true) continue
        if (key === 'key' && child.type === 'Property' && child.computed !== true) continue
        visit(entry)
      }
    }
    visit(node)
  }

  //#endregion

  //#region errors

  private fail(code: (typeof DiagnosticCode)[keyof typeof DiagnosticCode], message: string, node: Node | undefined): never {
    throw new StyleDiagnostic(code, message, { ...(node === undefined ? {} : { offset: node.start }) })
  }

  /** The locator the shared compiler uses to point at the property or value of an object this module evaluated. */
  readonly locate: Locator = (container, key, part) => {
    const position = this.positions.get(container)?.get(key)
    return position === undefined ? undefined : part === 'key' ? position.key : position.value
  }

  //#endregion

  //#region evaluation

  /** `css` (a named import) or `ns.css` (a namespace import). */
  private isCssObject(object: Node): boolean {
    if (object.type === 'Identifier') return this.cssNames.has(str(object.name))
    if (object.type !== 'MemberExpression' || object.computed === true) return false
    const namespace = asNode(object.object)
    const member = asNode(object.property)
    return namespace?.type === 'Identifier' && this.namespaces.has(str(namespace.name)) && member?.type === 'Identifier' && str(member.name) === 'css'
  }

  /**
   * A use of `ns.css` the compiler cannot see: anything but `ns.css.<method>(...)`. It would pass
   * through unvalidated (and, natively, unoptimized), so it is an error. Types are not uses.
   */
  namespaceMisuse(): { message: string; offset: number } | undefined {
    if (this.namespaces.size === 0) return undefined
    let found: { message: string; offset: number } | undefined
    const report = (node: Node, name: string): void => {
      found ??= {
        message: `\`${this.code.slice(node.start, node.end)}\` is used in a way the style compiler cannot see: with \`import * as ${name}\`, write \`${name}.css.create(...)\` (or another css method) directly, or import \`{ css }\` by name.`,
        offset: node.start,
      }
    }
    const visit = (value: unknown, parent: Node | undefined): void => {
      if (found !== undefined) return
      if (Array.isArray(value)) {
        for (const entry of value) visit(entry, parent)
        return
      }
      const node = asNode(value)
      if (node === undefined) return
      if (node.type === 'MemberExpression') {
        const namespace = asNode(node.object)
        const member = asNode(node.property)
        if (namespace?.type === 'Identifier' && this.namespaces.has(str(namespace.name)) && (node.computed === true ? member?.value === 'css' : str(member?.name) === 'css')) {
          const calledMethod =
            node.computed !== true &&
            parent?.type === 'MemberExpression' &&
            parent.computed !== true &&
            asNode(parent.object) === node &&
            (CSS_METHODS as readonly string[]).includes(str(asNode(parent.property)?.name))
          if (!calledMethod) report(node, str(namespace.name))
        }
      } else if (node.type === 'VariableDeclarator') {
        const init = asNode(node.init)
        const pattern = asNode(node.id)
        if (init?.type === 'Identifier' && this.namespaces.has(str(init.name)) && pattern?.type === 'ObjectPattern') {
          for (const property of nodes(pattern.properties)) {
            const key = asNode(property.key)
            if (str(key?.name ?? key?.value) === 'css') report(node, str(init.name))
          }
        }
      }
      for (const [key, child] of Object.entries(node)) {
        if (key === 'typeAnnotation' || key === 'returnType' || key === 'typeParameters' || key === 'typeArguments') continue
        visit(child, node)
      }
    }
    visit(this.program.body, undefined)
    return found
  }

  /** The name of a call to `css.<method>(...)`, or `undefined`. */
  cssCallOf(node: Node): CssMethod | undefined {
    const call = unwrap(node)
    if (call.type !== 'CallExpression') return undefined
    const callee = asNode(call.callee)
    if (callee?.type !== 'MemberExpression' || callee.computed === true) return undefined
    const object = asNode(callee.object)
    const property = asNode(callee.property)
    if (property?.type !== 'Identifier' || object === undefined || !this.isCssObject(object)) return undefined
    const name = str(property.name)
    return (CSS_METHODS as readonly string[]).includes(name) ? (name as CssMethod) : undefined
  }

  /** Evaluates an expression to the value a running program would have. */
  evaluate(input: Node, params?: ReadonlyMap<string, DynamicValue>): unknown {
    const node = unwrap(input)
    switch (node.type) {
      case 'Literal':
        if ('regex' in node || 'bigint' in node) return this.fail(DiagnosticCode.NotStatic, 'Regular expressions and bigints are not static values.', node)
        return node.value
      case 'TemplateLiteral':
        return this.evaluateTemplate(node, params)
      case 'Identifier':
        return this.evaluateIdentifier(node, params)
      case 'UnaryExpression':
        return this.evaluateUnary(node, params)
      case 'BinaryExpression':
        return this.evaluateBinary(node, params)
      case 'ArrayExpression':
        return nodes(node.elements).map((element) => this.evaluate(element, params))
      case 'MemberExpression':
        return this.evaluateMember(node, params)
      case 'ObjectExpression':
        return this.evaluateObject(node, params)
      case 'CallExpression':
        return this.evaluateCall(node, params)
      default:
        return this.fail(
          DiagnosticCode.NotStatic,
          `${describeNode(node)} is not a static expression. css.* arguments can use literals, template strings without calls, constants, arithmetic, spreads of constants, and imports from *.css.ts files.`,
          node,
        )
    }
  }

  private evaluateTemplate(node: Node, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const quasis = nodes(node.quasis).map((quasi) => str((quasi.value as { cooked?: unknown } | undefined)?.cooked))
    const expressions = nodes(node.expressions).map((expression) => this.evaluate(expression, params))
    if (expressions.some((value) => value instanceof DynamicValue)) {
      // text between two parameters is merged with the constants around it
      const holes: DynamicValue[] = []
      const texts: string[] = []
      let pending = quasis[0] ?? ''
      for (const [index, value] of expressions.entries()) {
        if (value instanceof DynamicValue) {
          texts.push(pending)
          pending = ''
          holes.push(value)
        } else {
          pending += String(value)
        }
        pending += quasis[index + 1] ?? ''
      }
      texts.push(pending)
      return new DynamicTemplate(texts, holes)
    }
    let out = quasis[0] ?? ''
    for (const [index, value] of expressions.entries()) {
      if (typeof value === 'object' && value !== null) {
        return this.fail(DiagnosticCode.NotStatic, 'An object cannot be used inside a template string.', nodes(node.expressions)[index])
      }
      out += String(value) + (quasis[index + 1] ?? '')
    }
    return out
  }

  private evaluateIdentifier(node: Node, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const name = str(node.name)
    const parameter = params?.get(name)
    if (parameter !== undefined) return parameter
    if (name === 'undefined') return undefined
    if (name === 'NaN') return Number.NaN
    if (name === 'Infinity') return Infinity
    if (this.bindings.has(name)) return this.evaluateBinding(name, params)
    const imported = this.imports.get(name)
    if (imported !== undefined) return this.evaluateImport(name, imported, node)
    return this.fail(
      DiagnosticCode.NotStatic,
      `\`${name}\` is not a static value. css.* arguments can use only literals, constants declared at the top level of the file, and imports from *.css.ts files.`,
      node,
    )
  }

  private evaluateBinding(name: string, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const binding = this.bindings.get(name)
    if (binding === undefined) return this.fail(DiagnosticCode.NotStatic, `\`${name}\` is not declared at the top level of this file.`, undefined)
    if (binding.kind !== 'const') {
      return this.fail(
        DiagnosticCode.NotStatic,
        `\`${name}\` is declared with \`${binding.kind}\`. The style compiler evaluates constants only: declare it with \`const\`.`,
        binding.id,
      )
    }
    if (this.evaluated.has(name)) return this.evaluated.get(name)
    if (this.evaluating.has(name)) return this.fail(DiagnosticCode.NotStatic, `\`${name}\` refers to itself.`, binding.init)
    this.evaluating.add(name)
    try {
      const method = this.cssCallOf(binding.init)
      const value = method === undefined ? this.evaluate(binding.init, params) : this.evaluateCssCall(binding.init, method, name, params)
      // a constant that holds dynamic values depends on the parameters of one rule and is not cached
      if (!(value instanceof DynamicValue) && !(value instanceof DynamicTemplate)) this.evaluated.set(name, value)
      return value
    } finally {
      this.evaluating.delete(name)
    }
  }

  private evaluateImport(local: string, binding: ImportBinding, node: Node): unknown {
    if (binding.typeOnly) return this.fail(DiagnosticCode.NotStatic, `\`${local}\` is imported as a type and has no value.`, node)
    const cached = this.evaluated.get(`import:${local}`)
    if (cached !== undefined) return cached
    const token = this.tokens.get(local)
    if (token === undefined) {
      return this.fail(
        DiagnosticCode.InvalidImport,
        `\`${local}\` is imported from '${binding.source}', which is not a *.css.ts file. css.* arguments can use imports only from *.css.ts files.`,
        node,
      )
    }
    let value: unknown
    if (binding.imported === '*') {
      const namespace: Record<string, unknown> = {}
      const rejected = new Map<string, string>()
      for (const name of token.exportedNames()) {
        const problem = this.exportProblem(token, name, binding.source)
        if (problem !== undefined) {
          rejected.set(name, problem)
          continue
        }
        try {
          namespace[name] = token.exportValue(name)
        } catch {
          // an export that is not static cannot be used through the namespace
        }
      }
      this.importedNamespaces.set(namespace, { local: local, source: binding.source, rejected: rejected })
      value = namespace
    } else {
      const problem = this.exportProblem(token, binding.imported, binding.source)
      if (problem !== undefined) return this.fail(DiagnosticCode.InvalidImport, problem, node)
      if (!token.hasExport(binding.imported)) {
        return this.fail(DiagnosticCode.InvalidImport, `\`${binding.imported}\` is not exported by '${binding.source}' (${token.fileKey}).`, node)
      }
      value = token.exportValue(binding.imported)
    }
    this.registerRefs(value, local, 0)
    this.evaluated.set(`import:${local}`, value)
    return value
  }

  /**
   * Why an export of a token file cannot be used, or `undefined`. StyleX reads only the results of
   * `defineVars`, `defineConsts`, `createTheme` and `keyframes` from a `*.css.ts` file, so only
   * those are accepted: anything else would build on native and be dropped silently on the web.
   */
  private exportProblem(token: TokenModule, name: string, source: string): string | undefined {
    const reExport = token.reExportOf(name)
    if (reExport !== undefined) {
      const original = reExport.file ?? `'${reExport.source}'`
      const imported = reExport.star || reExport.imported === '*' || reExport.imported === '' ? name : reExport.imported
      return reExport.star
        ? `\`${name}\` is not exported by ${token.fileKey}, which has \`export * from '${reExport.source}'\`. Re-exports are not followed: if \`${name}\` comes from there, import it from ${original} directly.`
        : `\`${name}\` is re-exported by ${token.fileKey} from ${original}. Re-exports are not followed: import \`${imported}\` from ${original} directly.`
    }
    if (token.hasExport(name) && !token.isDefinitionExport(name)) {
      return `\`${name}\` imported from '${source}' is not a css.defineVars, css.defineConsts, css.createTheme or css.keyframes result; StyleX cannot read it. Anything else exported from a *.css.ts file is dropped on the web but would still apply natively.`
    }
    return undefined
  }

  /** Names compiled objects reachable from an imported binding, so emitted code can refer to them instead of copying them. */
  private registerRefs(value: unknown, expression: string, depth: number): void {
    if (typeof value !== 'object' || value === null || depth > 3) return
    if ('k' in value) {
      if (!this.refs.has(value)) this.refs.set(value, expression)
      return
    }
    if (Array.isArray(value)) return
    for (const [key, child] of Object.entries(value)) this.registerRefs(child, `${expression}${accessor(key)}`, depth + 1)
  }

  private evaluateUnary(node: Node, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const operator = str(node.operator)
    const argument = this.evaluate(asNode(node.argument) as Node, params)
    if (argument instanceof DynamicValue) {
      if (argument.type.kind !== 'number') return this.fail(DiagnosticCode.InvalidDynamicRule, `A ${argument.type.kind} parameter cannot be used in arithmetic.`, node)
      if (operator === '-') return new DynamicValue(`-(${argument.code})`, argument.type)
      if (operator === '+') return argument
      return this.fail(DiagnosticCode.InvalidDynamicRule, `The operator ${operator} cannot be used on a parameter.`, node)
    }
    if (typeof argument !== 'number') return this.fail(DiagnosticCode.NotStatic, `The unary ${operator} is for numbers.`, node)
    if (operator === '-') return -argument
    if (operator === '+') return +argument
    return this.fail(DiagnosticCode.NotStatic, `The unary operator ${operator} is not static.`, node)
  }

  private evaluateBinary(node: Node, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const operator = str(node.operator)
    const left = this.evaluate(asNode(node.left) as Node, params)
    const right = this.evaluate(asNode(node.right) as Node, params)
    if (left instanceof DynamicValue || right instanceof DynamicValue) {
      if (!['+', '-', '*', '/'].includes(operator)) return this.fail(DiagnosticCode.InvalidDynamicRule, `The operator ${operator} cannot be used on a parameter. Use + - * /.`, node)
      const operand = (value: unknown): string => {
        if (value instanceof DynamicValue) {
          if (value.type.kind !== 'number') return this.fail(DiagnosticCode.InvalidDynamicRule, `A ${value.type.kind} parameter cannot be used in arithmetic.`, node)
          return `(${value.code})`
        }
        if (typeof value !== 'number') return this.fail(DiagnosticCode.InvalidDynamicRule, 'Arithmetic on a parameter takes numbers.', node)
        return String(value)
      }
      return new DynamicValue(`${operand(left)}${operator}${operand(right)}`, { kind: 'number' })
    }
    if (typeof left === 'number' && typeof right === 'number') {
      switch (operator) {
        case '+':
          return left + right
        case '-':
          return left - right
        case '*':
          return left * right
        case '/':
          return left / right
        case '%':
          return left % right
        case '**':
          return left ** right
      }
    }
    if (operator === '+' && (typeof left === 'string' || typeof left === 'number') && (typeof right === 'string' || typeof right === 'number')) return `${left}${right}`
    return this.fail(DiagnosticCode.NotStatic, `The operator ${operator} is not static for these values.`, node)
  }

  private evaluateMember(node: Node, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const objectNode = asNode(node.object) as Node
    const object = this.evaluate(objectNode, params)
    const propertyNode = asNode(node.property) as Node
    const key = node.computed === true ? this.evaluate(propertyNode, params) : str(propertyNode.name)
    if (typeof object === 'object' && object !== null && (typeof key === 'string' || typeof key === 'number')) {
      const reason = this.importedNamespaces.get(object)?.rejected.get(String(key))
      if (reason !== undefined && !Object.hasOwn(object, key)) return this.fail(DiagnosticCode.InvalidImport, reason, node)
    }
    if (typeof object !== 'object' || object === null || (typeof key !== 'string' && typeof key !== 'number') || !Object.hasOwn(object, key)) {
      return this.fail(DiagnosticCode.NotStatic, `\`${this.code.slice(node.start, node.end)}\` is not a static value: ${typeof object === 'object' && object !== null ? `\`${String(key)}\` is not defined there` : 'the object is not static'}.`, node)
    }
    return (object as Record<string | number, unknown>)[key]
  }

  private evaluateObject(node: Node, params: ReadonlyMap<string, DynamicValue> | undefined): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    const positions = new Map<string, Position>()
    for (const property of nodes(node.properties)) {
      if (property.type === 'SpreadElement') {
        const argument = asNode(property.argument) as Node
        const spread = this.evaluate(argument, params)
        if (typeof spread !== 'object' || spread === null || Array.isArray(spread)) {
          return this.fail(DiagnosticCode.NotStatic, 'Only objects can be spread.', argument)
        }
        for (const [key, value] of Object.entries(spread)) {
          out[key] = value
          positions.set(key, { key: argument.start, value: argument.start })
        }
        continue
      }
      if (property.kind !== 'init' || property.method === true) {
        return this.fail(DiagnosticCode.NotStatic, 'Getters, setters and methods are not static.', property)
      }
      const keyNode = asNode(property.key) as Node
      const key = property.computed === true ? this.evaluate(keyNode, params) : plainKey(property)
      if (typeof key !== 'string' && typeof key !== 'number') {
        return this.fail(DiagnosticCode.NotStatic, 'A computed key must evaluate to a string or a number.', keyNode)
      }
      const valueNode = asNode(property.value) as Node
      out[String(key)] = this.evaluate(valueNode, params)
      positions.set(String(key), { key: keyNode.start, value: valueNode.start })
    }
    this.positions.set(out, positions)
    return out
  }

  private evaluateCall(node: Node, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const method = this.cssCallOf(node)
    if (method === undefined) {
      return this.fail(DiagnosticCode.NotStatic, `${describeNode(node)} is not static: function calls other than css.* are not evaluated.`, node)
    }
    return this.evaluateCssCall(node, method, undefined, params)
  }

  //#endregion

  //#region css calls

  /**
   * Evaluates one call of `css.*` and caches the result. `defineVars`, `createTheme`, `keyframes`
   * and `defineConsts` compile here and are given a hoisted name; `create` is handled by the
   * emitter, because its result is made of rules.
   */
  evaluateCssCall(input: Node, method: CssMethod, bindingName: string | undefined, params?: ReadonlyMap<string, DynamicValue>): unknown {
    const call = unwrap(input)
    if (this.callResults.has(call.start)) return this.callResults.get(call.start)
    const args = nodes(call.arguments)
    const needArgs = (count: number): void => {
      if (args.length !== count) this.fail(DiagnosticCode.InvalidCall, `css.${method} takes ${count} argument${count === 1 ? '' : 's'}, not ${args.length}.`, call)
    }
    let value: unknown
    const options = {
      fileKey: this.fileKey,
      exportName: bindingName ?? `<anonymous:${call.start}>`,
      dev: this.dev,
      locate: this.locate,
    }
    const wrapCompile = <T>(compile: () => T, at: Node): T => {
      try {
        return compile()
      } catch (error) {
        if (error instanceof StyleDiagnostic) error.locate(at.start)
        throw error
      }
    }
    switch (method) {
      case 'firstThatWorks':
        value = new FirstThatWorks(args.map((arg) => this.evaluate(arg, params)))
        return value
      case 'create':
        return this.fail(DiagnosticCode.InvalidCall, 'css.create can only be called at the top level of a file, where its result is bound or exported.', call)
      case 'defineVars': {
        needArgs(1)
        this.requireTokenFile(method, bindingName, call)
        const input = this.evaluateArgument(args[0] as Node, 'an object literal', params)
        const compiled = wrapCompile(() => compileVars(input, options), call)
        value = compiled
        this.defineHoisted(method, call, compiled, true)
        break
      }
      case 'defineConsts': {
        needArgs(1)
        this.requireTokenFile(method, bindingName, call)
        const input = this.evaluateArgument(args[0] as Node, 'an object literal', params)
        value = wrapCompile(() => compileConsts(input, options), call)
        this.defineHoisted(method, call, value, false)
        break
      }
      case 'createTheme': {
        needArgs(2)
        const vars = this.evaluate(args[0] as Node, params)
        const overrides = this.evaluateArgument(args[1] as Node, 'an object literal', params)
        value = wrapCompile(() => compileTheme(vars, overrides, options), call)
        this.defineHoisted(method, call, value, false)
        break
      }
      case 'keyframes': {
        needArgs(1)
        const input = this.evaluateArgument(args[0] as Node, 'an object literal', params)
        value = wrapCompile(() => compileKeyframes(input, options), call)
        this.defineHoisted(method, call, value, false)
        break
      }
    }
    this.callResults.set(call.start, value)
    return value
  }

  private evaluateArgument(node: Node, expected: string, params: ReadonlyMap<string, DynamicValue> | undefined): unknown {
    const value = this.evaluate(node, params)
    if (typeof value !== 'object' || value === null) {
      return this.fail(DiagnosticCode.InvalidCall, `This argument must be ${expected}.`, node)
    }
    return value
  }

  private requireTokenFile(method: CssMethod, bindingName: string | undefined, call: Node): void {
    if (!isTokenFileId(this.id)) {
      this.fail(DiagnosticCode.InvalidTokenFile, `css.${method} must be called in a *.css.ts file (for example tokens.css.ts), so other files can import the result. This file is ${this.fileKey}.`, call)
    }
    const binding = bindingName === undefined ? undefined : this.bindings.get(bindingName)
    if (binding?.exportName === undefined && !(bindingName !== undefined && [...this.exportLists.values()].includes(bindingName))) {
      this.fail(DiagnosticCode.InvalidTokenFile, `css.${method} must be the value of a named export: \`export const name = css.${method}(...)\`.`, call)
    }
  }

  /** Gives a compiled definition a hoisted name and names the objects inside it that rules refer to. */
  private defineHoisted(kind: CssMethod, node: Node, value: unknown, group: boolean): void {
    const name = `__nsd_d${this.definitionCount++}`
    this.definitions.push({ name: name, kind: kind, value: value, node: node })
    if (typeof value !== 'object' || value === null) return
    this.refs.set(value, name)
    if (group) {
      for (const [member, definition] of Object.entries(value as Record<string, VarDefinition>)) {
        if (definition.k === ValueKind.VarDefinition) this.refs.set(definition, `${name}${accessor(member)}`)
      }
    }
  }

  //#endregion

  //#region dynamic rules

  /** The parameters and the body of an arrow function that is a dynamic rule. */
  analyzeDynamicRule(arrow: Node, key: string): { params: ParamInfo[]; body: Node } {
    const params: ParamInfo[] = []
    for (const param of nodes(arrow.params)) {
      if (param.type !== 'Identifier') {
        return this.fail(DiagnosticCode.InvalidDynamicRule, `A dynamic rule takes identifier parameters. Destructuring, defaults and rest parameters are not supported (rule \`${key}\`).`, param)
      }
      if (param.optional === true) return this.fail(DiagnosticCode.InvalidDynamicRule, `The parameter \`${str(param.name)}\` is optional. Dynamic rule parameters are required: a missing argument has no value to compare.`, param)
      const annotation = asNode(asNode(param.typeAnnotation)?.typeAnnotation)
      params.push({ name: str(param.name), type: this.parameterType(str(param.name), annotation, param) })
    }
    const body = asNode(arrow.body)
    const object = body === undefined ? undefined : unwrap(body)
    if (object?.type !== 'ObjectExpression') {
      return this.fail(DiagnosticCode.InvalidDynamicRule, `A dynamic rule is an arrow function whose body is an object literal: \`(w: number) => ({ width: w })\` (rule \`${key}\`).`, arrow)
    }
    return { params: params, body: object }
  }

  private parameterType(name: string, annotation: Node | undefined, at: Node, depth = 0): DynamicType {
    const missing = (): never =>
      this.fail(
        DiagnosticCode.InvalidDynamicRule,
        `The parameter \`${name}\` needs a type the compiler can read: number, string, Color, or a union of string literals ('row' | 'column').`,
        at,
      )
    if (annotation === undefined || depth > 8) return missing()
    switch (annotation.type) {
      case 'TSNumberKeyword':
        return { kind: 'number' }
      case 'TSStringKeyword':
        return { kind: 'string' }
      case 'TSTypeReference': {
        const typeName = asNode(annotation.typeName)
        if (typeName?.type === 'TSQualifiedName') {
          const left = asNode(typeName.left)
          if (left?.type === 'Identifier' && this.namespaces.has(str(left.name)) && str(asNode(typeName.right)?.name) === 'Color') return { kind: 'color' }
          return missing()
        }
        const reference = str(typeName?.name)
        const alias = this.typeAliases.get(reference)
        if (alias !== undefined) return this.parameterType(name, alias, at, depth + 1)
        // `Color` from this package
        if (reference === 'Color' || this.imports.get(reference)?.imported === 'Color') return { kind: 'color' }
        return missing()
      }
      case 'TSImportType': {
        // `import('nitro-strict-dom').Color`
        const qualifier = asNode(annotation.qualifier)
        if (qualifier?.type === 'Identifier' && str(qualifier.name) === 'Color') return { kind: 'color' }
        return missing()
      }
      case 'TSLiteralType': {
        const literal = asNode(annotation.literal)
        if (literal?.type === 'Literal' && typeof literal.value === 'string') return { kind: 'keywords', members: [literal.value] }
        return missing()
      }
      case 'TSUnionType': {
        const members: string[] = []
        for (const member of nodes(annotation.types)) {
          const type = this.parameterType(name, member, at, depth + 1)
          if (type.kind !== 'keywords') return missing()
          members.push(...type.members)
        }
        return { kind: 'keywords', members: members }
      }
      default:
        return missing()
    }
  }

  /** Evaluates the body of a dynamic rule with its parameters as `DynamicValue`s. */
  evaluateDynamicBody(body: Node, params: readonly ParamInfo[]): Record<string, unknown> {
    const map = new Map<string, DynamicValue>(params.map((param) => [param.name, new DynamicValue(param.name, param.type)]))
    return this.evaluateObject(body, map)
  }

  //#endregion

  /** The source text of a node, for messages. */
  text(node: Node): string {
    return this.code.slice(node.start, node.end)
  }
}

function describeNode(node: Node): string {
  switch (node.type) {
    case 'CallExpression':
      return 'A function call'
    case 'ConditionalExpression':
      return 'A conditional expression'
    case 'LogicalExpression':
      return 'A logical expression'
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
      return 'A function'
    case 'AwaitExpression':
      return '`await`'
    case 'NewExpression':
      return '`new`'
    case 'TaggedTemplateExpression':
      return 'A tagged template'
    case 'SpreadElement':
      return 'A spread'
    default:
      return `A ${node.type}`
  }
}
