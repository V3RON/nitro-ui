import { relative, sep } from 'node:path'
import { FLAG_IS_DYNAMIC, type CompiledRule } from '../shared/format'
import { DiagnosticCode, StyleDiagnostic } from './diagnostics'
import { Computed } from './dynamic-values'
import { ModuleEvaluator, isTokenFileId, unwrap, type TokenModule } from './evaluate'
import { hash32 } from './hash'
import type { CompilerHost, Node, TransformOptions } from './host'
import { ruleDebugName, ruleId } from './create'
import { serialize, type SerializeOptions } from './serialize'
import { compileStyleObject } from './style'

/**
 * The module transform of the style compiler: one source file in, the same file with every
 * `css.*` call replaced by a hoisted, frozen module-level constant out (native), or `null` after
 * checking everything (validate, for the web). The same function runs in NitroUI's bundler and
 * in Vite.
 */

const PACKAGE = 'nitro-strict-dom'

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asNode(value: unknown): Node | undefined {
  return typeof value === 'object' && value !== null && 'type' in value ? (value as Node) : undefined
}

function nodes(value: unknown): Node[] {
  return Array.isArray(value) ? value.filter((entry): entry is Node => asNode(entry) !== undefined) : []
}

//#region state shared by the modules of one build

interface TokenEntry {
  readonly module: TokenModule
  /** The source hash of the file and of each token file it depends on, to tell whether the entry is still good. */
  readonly hashes: ReadonlyMap<string, number>
}

/** Caches of one plugin instance. Token files are compared by content, so a stale entry is never used. */
export class CompilerState {
  private readonly tokenEntries = new Map<string, TokenEntry>()
  private readonly ruleIds = new Map<string, number>()
  private readonly idOwners = new Map<number, string>()

  /** The id of a rule, a hash of file and key; bumped when two rules would share one. */
  uniqueRuleId(fileKey: string, key: string): number {
    const name = `${fileKey}:${key}`
    const known = this.ruleIds.get(name)
    if (known !== undefined) return known
    let id = ruleId(fileKey, key)
    let salt = 0
    while (this.idOwners.has(id) && this.idOwners.get(id) !== name) id = hash32(`${name}#${++salt}`)
    this.ruleIds.set(name, id)
    this.idOwners.set(id, name)
    return id
  }

  clear(): void {
    this.tokenEntries.clear()
  }

  async tokenModule(host: CompilerHost, id: string, importedFrom: string, options: TransformOptions, stack: readonly string[]): Promise<TokenModule> {
    if (stack.includes(id)) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidImport, `Token files import each other in a cycle: ${[...stack, id].map((entry) => relativeTo(options.root, entry)).join(' -> ')}.`)
    }
    const code = await host.readFile(id)
    const hash = hash32(code)
    const entry = this.tokenEntries.get(id)
    if (entry !== undefined && (await this.isFresh(host, entry, id, hash))) return entry.module
    const program = host.parse(code, id)
    const fileKey = relativeTo(options.root, id)
    const { names: cssNames, namespaces } = cssNamesOf(program)
    const tokens = new Map<string, TokenModule>()
    const evaluator = new ModuleEvaluator({ id: id, fileKey: fileKey, code: code, program: program, dev: options.mode === 'development', tokens: tokens, cssNames: cssNames, namespaces: namespaces })
    const reExports = evaluator.reExportEntries()
    // a file that only re-exports has no `css` import; it is reported at the import that uses it
    if (cssNames.size === 0 && namespaces.size === 0 && reExports.length === 0) {
      throw new StyleDiagnostic(
        DiagnosticCode.InvalidTokenFile,
        `${fileKey} is imported from ${relativeTo(options.root, importedFrom)} as a token file, but it does not import \`css\` from '${PACKAGE}', so it defines no variables or constants.`,
      )
    }
    // name the original file of each re-export, for the message that says it is not followed
    for (const reExport of reExports) {
      const resolved = await host.resolve(reExport.source, id)
      reExport.file = resolved === null || resolved.external === true ? undefined : relativeTo(options.root, resolved.id)
    }
    const dependencies = new Set<string>([id])
    const hashes = new Map<string, number>([[id, hash]])
    const roots = evaluator.allBindingInits()
    try {
      await this.resolveImports(host, evaluator, roots, id, tokens, options, [...stack, id])
    } catch (error) {
      if (error instanceof StyleDiagnostic && error.source === undefined) error.source = { file: id, text: code }
      throw error
    }
    for (const token of tokens.values()) {
      for (const dependency of token.dependencies) dependencies.add(dependency)
    }
    for (const dependency of dependencies) {
      if (dependency !== id) hashes.set(dependency, hash32(await host.readFile(dependency)))
    }
    const module: TokenModule = {
      id: id,
      fileKey: fileKey,
      dependencies: dependencies,
      exportValue: (name) => withSource(id, code, () => evaluator.exportValue(name)),
      hasExport: (name) => evaluator.hasExport(name),
      exportedNames: () => evaluator.exportedNames(),
      isDefinitionExport: (name) => evaluator.isDefinitionExport(name),
      reExportOf: (name) => evaluator.reExportOf(name),
    }
    this.tokenEntries.set(id, { module: module, hashes: hashes })
    return module
  }

  private async isFresh(host: CompilerHost, entry: TokenEntry, id: string, hash: number): Promise<boolean> {
    if (entry.hashes.get(id) !== hash) return false
    for (const [dependency, known] of entry.hashes) {
      if (dependency === id) continue
      try {
        if (hash32(await host.readFile(dependency)) !== known) return false
      } catch {
        return false
      }
    }
    return true
  }

  /** Resolves the imports `roots` refer to; the token files among them are loaded into `tokens`. */
  async resolveImports(host: CompilerHost, evaluator: ModuleEvaluator, roots: readonly Node[], importer: string, tokens: Map<string, TokenModule>, options: TransformOptions, stack: readonly string[]): Promise<void> {
    for (const local of evaluator.referencedImports(roots)) {
      const binding = evaluator.imports.get(local)
      if (binding === undefined || binding.typeOnly) continue
      const resolved = await host.resolve(binding.source, importer)
      if (resolved === null || resolved.external === true) continue
      if (!isTokenFileId(resolved.id)) continue
      const token = await this.tokenModule(host, resolved.id, importer, options, stack)
      tokens.set(local, token)
    }
  }
}

function withSource<T>(id: string, text: string, run: () => T): T {
  try {
    return run()
  } catch (error) {
    if (error instanceof StyleDiagnostic && error.source === undefined) error.source = { file: id, text: text }
    throw error
  }
}

//#endregion

function relativeTo(root: string, id: string): string {
  const path = id.split('?')[0] ?? id
  const relativePath = relative(root, path)
  return (relativePath === '' ? path : relativePath).split(sep).join('/')
}

/** The local names of `css` (`import { css }`) and of namespace imports of the package (`import * as nsd`, used as `nsd.css.create`). */
function cssNamesOf(program: Node): { names: Set<string>; namespaces: Set<string> } {
  const names = new Set<string>()
  const namespaces = new Set<string>()
  for (const statement of nodes(program.body)) {
    if (statement.type !== 'ImportDeclaration' || str(asNode(statement.source)?.value) !== PACKAGE || statement.importKind === 'type') continue
    for (const specifier of nodes(statement.specifiers)) {
      if (specifier.type === 'ImportNamespaceSpecifier') namespaces.add(str(asNode(specifier.local)?.name))
      if (specifier.type !== 'ImportSpecifier' || specifier.importKind === 'type') continue
      const imported = asNode(specifier.imported)
      if (str(imported?.name ?? imported?.value) === 'css') names.add(str(asNode(specifier.local)?.name))
    }
  }
  return { names: names, namespaces: namespaces }
}

/** The `css.*` calls of a file, outermost only, in source order, and whether each is at the top level of the module. */
function findCssCalls(evaluator: ModuleEvaluator, program: Node): { node: Node; topLevel: boolean }[] {
  const found: { node: Node; topLevel: boolean }[] = []
  const visit = (value: unknown, topLevel: boolean): void => {
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, topLevel)
      return
    }
    const node = asNode(value)
    if (node === undefined) return
    if (node.type === 'CallExpression' && evaluator.cssCallOf(node) !== undefined) {
      found.push({ node: node, topLevel: topLevel })
      return
    }
    const nested = topLevel && !/^(?:Function|ArrowFunction|Class|Method)/.test(node.type) && node.type !== 'TSModuleBlock'
    for (const [key, child] of Object.entries(node)) {
      if (key === 'typeAnnotation' || key === 'returnType' || key === 'typeParameters') continue
      visit(child, nested)
    }
  }
  visit(program.body, true)
  return found
}

interface Replacement {
  readonly start: number
  readonly end: number
  readonly text: string
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

function propertyKey(key: string): string {
  return IDENTIFIER.test(key) ? key : JSON.stringify(key)
}

function usesOf(value: unknown, found: Set<string>): void {
  if (value instanceof Computed) {
    for (const name of value.uses) found.add(name)
  } else if (Array.isArray(value)) {
    for (const entry of value) usesOf(entry, found)
  } else if (typeof value === 'object' && value !== null) {
    for (const entry of Object.values(value)) usesOf(entry, found)
  }
}

function hasComputed(value: unknown): boolean {
  if (value instanceof Computed) return true
  if (Array.isArray(value)) return value.some(hasComputed)
  if (typeof value === 'object' && value !== null) return Object.values(value).some(hasComputed)
  return false
}

export interface TransformResult {
  readonly code: string
  /** The line count of the code is unchanged, so the original source map still applies line by line. */
  readonly map: null
}

/**
 * Compiles one module. Returns `null` when there is nothing to do (the file does not import `css`
 * from the package, or the target is `validate`). Throws `StyleDiagnostic`; its `offset` is in
 * `code`, unless `source` says another file.
 */
export async function transformModule(host: CompilerHost, state: CompilerState, code: string, id: string, options: TransformOptions): Promise<TransformResult | null> {
  // two string tests before the parse: the package and a `css` identifier
  if (!code.includes(PACKAGE) || !/\bcss\b/.test(code)) return null
  const program = host.parse(code, id)
  const { names: cssNames, namespaces } = cssNamesOf(program)
  if (cssNames.size === 0 && namespaces.size === 0) return null
  const dev = options.mode === 'development'
  const fileKey = relativeTo(options.root, id)
  const tokens = new Map<string, TokenModule>()
  const evaluator = new ModuleEvaluator({ id: id, fileKey: fileKey, code: code, program: program, dev: dev, tokens: tokens, cssNames: cssNames, namespaces: namespaces })
  const misuse = evaluator.namespaceMisuse()
  if (misuse !== undefined) throw new StyleDiagnostic(DiagnosticCode.InvalidCall, misuse.message, { offset: misuse.offset })
  const found = findCssCalls(evaluator, program)
  if (found.length === 0) return null
  const calls = found.map((entry) => entry.node)
  for (const entry of found) {
    if (!entry.topLevel) {
      const method = evaluator.cssCallOf(entry.node)
      throw new StyleDiagnostic(
        DiagnosticCode.InvalidCall,
        `css.${method} must be called at the top level of a module, not inside a function or a class: the compiler replaces the call with a constant.`,
        { offset: entry.node.start },
      )
    }
  }

  // top-level `const name = css.x(...)`: the binding names the call
  const bindingOf = new Map<number, string>()
  for (const statement of nodes(program.body)) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? asNode(statement.declaration) : statement
    if (declaration?.type !== 'VariableDeclaration') continue
    for (const declarator of nodes(declaration.declarations)) {
      const init = asNode(declarator.init)
      const name = str(asNode(declarator.id)?.name)
      if (init !== undefined && name !== '') bindingOf.set(unwrap(init).start, name)
    }
  }

  await state.resolveImports(host, evaluator, calls.flatMap((call) => nodes(call.arguments)), id, tokens, options, [])
  const watched = new Set<string>()
  for (const token of tokens.values()) {
    for (const dependency of token.dependencies) {
      if (!watched.has(dependency)) {
        watched.add(dependency)
        host.addWatchFile(dependency)
      }
    }
    if (host.load !== undefined) await host.load(token.id)
  }

  const replacements: Replacement[] = []
  const rules: { name: string; code: string }[] = []
  const queries = new Map<number, string>()
  const imports = new Set<string>()
  let ruleCount = 0

  const refOf: SerializeOptions['refOf'] = (object) => {
    const named = evaluator.refs.get(object)
    if (named !== undefined) return named
    if ('alternatives' in object && 'inputs' in object && 'id' in object) {
      const queryId = (object as { id: number }).id
      const name = `__nsd_q${queryId}`
      if (!queries.has(queryId)) queries.set(queryId, `const ${name}=Object.freeze(${serialize(object, { refOf: () => undefined })});`)
      return name
    }
    return undefined
  }
  const write = (value: unknown): string => serialize(value, { refOf: refOf })
  const writeDefinition = (value: unknown): string => serialize(value, { refOf: refOf }, true)

  function emitStatic(rule: CompiledRule): string {
    const fields = [`id:${rule.id}`, `flags:${rule.flags}`, `slots:Object.freeze(${write(rule.slots)})`, `values:Object.freeze(${write(rule.values)})`]
    if (rule.variants !== undefined) fields.push(`variants:Object.freeze(${write(rule.variants)})`)
    if (rule.debugName !== undefined) fields.push(`debugName:${JSON.stringify(rule.debugName)}`)
    return `/*@__PURE__*/Object.freeze({${fields.join(',')}})`
  }

  function emitDynamic(rule: CompiledRule, params: readonly string[]): string {
    usesOf(rule.values, imports)
    usesOf(rule.variants, imports)
    const variantsComputed = hasComputed(rule.variants)
    const perCall = [`id:${rule.id}`, `flags:${rule.flags | FLAG_IS_DYNAMIC}`, 'slots:__nsd_slots', `values:${write(rule.values)}`]
    const setup = [`const __nsd_slots=Object.freeze(${write(rule.slots)});`]
    if (rule.variants !== undefined) {
      if (variantsComputed) perCall.push(`variants:${write(rule.variants)}`)
      else {
        setup.push(`const __nsd_variants=Object.freeze(${write(rule.variants)});`)
        perCall.push('variants:__nsd_variants')
      }
    }
    perCall.push(`args:[${params.join(',')}]`)
    if (rule.debugName !== undefined) perCall.push(`debugName:${JSON.stringify(rule.debugName)}`)
    return `/*@__PURE__*/(()=>{${setup.join('')}return (${params.join(',')})=>({${perCall.join(',')}})})()`
  }

  function compileRuleValue(key: string, valueNode: Node, authored: unknown, positionNode: Node): string {
    if (typeof authored !== 'object' || authored === null || Array.isArray(authored)) {
      throw new StyleDiagnostic(
        DiagnosticCode.InvalidCall,
        `The rule \`${key}\` must be an object of style properties, or an arrow function that returns one.`,
        { offset: valueNode.start },
      )
    }
    const name = `__nsd_r${ruleCount++}`
    try {
      const rule = compileStyleObject(authored, {
        id: state.uniqueRuleId(fileKey, key),
        ...(dev ? { debugName: ruleDebugName(fileKey, key), dev: true } : {}),
        locate: evaluator.locate,
      })
      rules.push({ name: name, code: emitStatic(rule) })
    } catch (error) {
      if (error instanceof StyleDiagnostic) error.locate(positionNode.start)
      throw error
    }
    return name
  }

  function compileDynamic(key: string, arrow: Node): string {
    const analysis = evaluator.analyzeDynamicRule(arrow, key)
    const authored = evaluator.evaluateDynamicBody(analysis.body, analysis.params)
    const name = `__nsd_r${ruleCount++}`
    try {
      const rule = compileStyleObject(authored, {
        id: state.uniqueRuleId(fileKey, key),
        inDynamicRule: true,
        ...(dev ? { debugName: ruleDebugName(fileKey, key), dev: true } : {}),
        locate: evaluator.locate,
      })
      rules.push({ name: name, code: emitDynamic(rule, analysis.params.map((param) => param.name)) })
    } catch (error) {
      if (error instanceof StyleDiagnostic) error.locate(arrow.start)
      throw error
    }
    return name
  }

  function compileCreate(call: Node): string {
    const args = nodes(call.arguments)
    const first = args[0] === undefined ? undefined : unwrap(args[0])
    if (args.length !== 1 || first?.type !== 'ObjectExpression') {
      throw new StyleDiagnostic(DiagnosticCode.InvalidCall, 'css.create takes one argument, an object literal: `css.create({ name: { ...style } })`.', { offset: (args[0] ?? call).start })
    }
    const members = new Map<string, string>()
    for (const property of nodes(first.properties)) {
      if (property.type === 'SpreadElement') {
        const argument = asNode(property.argument) as Node
        const spread = evaluator.evaluate(argument)
        if (typeof spread !== 'object' || spread === null || Array.isArray(spread)) {
          throw new StyleDiagnostic(DiagnosticCode.NotStatic, 'Only objects of rules can be spread into css.create.', { offset: argument.start })
        }
        for (const [key, value] of Object.entries(spread)) members.set(key, compileRuleValue(key, argument, value, argument))
        continue
      }
      const keyNode = asNode(property.key) as Node
      let key: unknown
      if (property.computed === true) key = evaluator.evaluate(keyNode)
      else key = keyNode.type === 'Identifier' ? str(keyNode.name) : (keyNode as { value?: unknown }).value
      if (typeof key !== 'string' && typeof key !== 'number') {
        throw new StyleDiagnostic(DiagnosticCode.NotStatic, 'The name of a rule must be a string.', { offset: keyNode.start })
      }
      const valueNode = unwrap(asNode(property.value) as Node)
      if (property.kind !== 'init' || property.method === true) {
        throw new StyleDiagnostic(DiagnosticCode.NotStatic, 'A rule cannot be a getter, a setter or a method.', { offset: property.start })
      }
      if (valueNode.type === 'ArrowFunctionExpression') members.set(String(key), compileDynamic(String(key), valueNode))
      else if (valueNode.type === 'FunctionExpression') {
        throw new StyleDiagnostic(DiagnosticCode.InvalidDynamicRule, 'A dynamic rule is an arrow function: `(w: number) => ({ width: w })`.', { offset: valueNode.start })
      } else {
        members.set(String(key), compileRuleValue(String(key), valueNode, evaluator.evaluate(valueNode), valueNode))
      }
    }
    return `/*@__PURE__*/Object.freeze({${[...members].map(([key, name]) => `${propertyKey(key)}:${name}`).join(',')}})`
  }

  try {
    for (const call of calls) {
      const method = evaluator.cssCallOf(call)
      if (method === undefined) continue
      const unwrapped = unwrap(call)
      const text =
        method === 'create'
          ? compileCreate(unwrapped)
          : method === 'firstThatWorks'
            ? undefined
            : (evaluator.evaluateCssCall(unwrapped, method, bindingOf.get(unwrapped.start)), undefined)
      if (method === 'create' && text !== undefined) replacements.push({ start: unwrapped.start, end: unwrapped.end, text: text })
    }
  } catch (error) {
    if (error instanceof StyleDiagnostic && error.source === undefined && error.offset === undefined) error.offset = 0
    throw error
  }

  if (options.target === 'validate') return null

  // definitions (variables, themes, keyframes, constants) are hoisted too
  const definitionCode: string[] = []
  const insideCreate = (position: number): boolean => replacements.some((replacement) => position >= replacement.start && position < replacement.end)
  for (const definition of evaluator.definitions) {
    // a definition written inside a css.create call is replaced with the call
    if (!insideCreate(definition.node.start)) replacements.push({ start: definition.node.start, end: definition.node.end, text: definition.name })
    definitionCode.push(`const ${definition.name}=${emitDefinition(definition.kind, definition.value, write, writeDefinition)};`)
  }
  const hoisted = [
    ...(imports.has('compileColorArgument') ? [`import {compileColorArgument as __nsd_compileColorArgument} from '${PACKAGE}/shared';`] : []),
    ...queries.values(),
    ...definitionCode,
    ...rules.map((rule) => `const ${rule.name}=${rule.code};`),
  ].join('')

  // apply the edits from the end so offsets stay valid; keep the line count of each replaced call
  let out = code
  for (const replacement of [...replacements].sort((a, b) => b.start - a.start)) {
    const original = code.slice(replacement.start, replacement.end)
    const lines = original.split('\n').length - 1
    out = out.slice(0, replacement.start) + replacement.text + '\n'.repeat(lines) + out.slice(replacement.end)
  }
  let insertAt = 0
  for (const statement of nodes(program.body)) {
    if (statement.type === 'ImportDeclaration') insertAt = Math.max(insertAt, statement.end)
  }
  const shift = replacements.filter((replacement) => replacement.start < insertAt).length
  if (shift > 0) throw new StyleDiagnostic(DiagnosticCode.InvalidCall, 'A css.* call inside an import statement.', { offset: insertAt })
  out = out.slice(0, insertAt) + (insertAt === 0 ? '' : ';') + hoisted + out.slice(insertAt)
  return { code: out, map: null }
}

function emitDefinition(kind: string, value: unknown, write: (value: unknown) => string, writeRoot: (value: unknown) => string): string {
  if (kind === 'defineVars') {
    const group = value as Record<string, unknown>
    return `/*@__PURE__*/Object.freeze({${Object.entries(group).map(([name, definition]) => `${propertyKey(name)}:Object.freeze(${writeRoot(definition)})`).join(',')}})`
  }
  void write
  return `/*@__PURE__*/Object.freeze(${writeRoot(value)})`
}
