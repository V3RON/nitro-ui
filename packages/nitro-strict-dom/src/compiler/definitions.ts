import { parseColor } from '../shared/color'
import {
  UNIT_MASK,
  SLOT_ID_MASK,
  UnitTag,
  ValueKind,
  VarKind,
  type CompiledKeyframes,
  type CompiledTheme,
  type KeyframeStep,
  type MediaQuery,
  type ThemeOverride,
  type VarConditionalValue,
  type VarDefinition,
  type VarKindValue,
  type VarValue,
} from '../shared/format'
import { DiagnosticCode, StyleDiagnostic, closest, show } from './diagnostics'
import { hash32 } from './hash'
import { isLengthUnit, parseDimension, unitTagOf } from './lexical'
import { andMediaQueries, parseMediaQuery } from './media'
import { compileStyleObject, type Locator } from './style'

/**
 * `css.defineVars`, `css.createTheme`, `css.defineConsts` and `css.keyframes`: authored values
 * to the compiled forms of format.ts ("Variables and themes"). Shared by the plugin and the
 * runtime fallback.
 */

export interface DefinitionOptions {
  /** Identifies the file: a hash of it and the export name makes the stable ids. Relative to the project root, with `/`. */
  readonly fileKey: string
  /** The name of the export or constant the call is bound to; `<anonymous>` when it is not. */
  readonly exportName: string
  readonly dev?: boolean
  readonly locate?: Locator
}

const KIND_NAMES = ['a number', 'a length', 'a colour', 'a string']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isVarDefinition(value: unknown): value is VarDefinition {
  return isRecord(value) && value.k === ValueKind.VarDefinition
}

function definitionError(message: string, offset?: number): StyleDiagnostic {
  return new StyleDiagnostic(DiagnosticCode.InvalidDefinition, message, { offset: offset })
}

//#region variable values

/** Classifies by syntax alone (format.ts, "Variables and themes"). */
function classify(value: unknown, where: string, options: DefinitionOptions, container: object, key: string): { kind: VarKindValue; value: VarValue } {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw definitionError(`${where} must be a finite number.`, options.locate?.(container, key, 'value'))
    return { kind: VarKind.Number, value: { value: value, unit: UnitTag.Points } }
  }
  if (typeof value === 'string') {
    const color = parseColor(value)
    if (color !== undefined) return { kind: VarKind.Color, value: { value: color, unit: UnitTag.Points } }
    const dimension = parseDimension(value.trim())
    if (dimension !== undefined && isLengthUnit(dimension.unit) && /[a-z%]/i.test(value) && value.trim() !== '0') {
      return { kind: VarKind.Length, value: { value: dimension.value, unit: unitTagOf(dimension.unit) } }
    }
    return { kind: VarKind.String, value: { value: value, unit: UnitTag.Points } }
  }
  throw definitionError(`${where} must be a number or a string, not ${show(value)}.`, options.locate?.(container, key, 'value'))
}

interface Leaf {
  readonly media: MediaQuery | undefined
  readonly count: number
  readonly value: unknown
  readonly container: object
  readonly key: string
}

function collect(where: string, node: unknown, container: object, key: string, media: MediaQuery | undefined, count: number, out: Leaf[], options: DefinitionOptions): void {
  if (isRecord(node) && !Object.hasOwn(node, 'default') && Object.keys(node).some((candidate) => candidate.startsWith('@media'))) {
    throw definitionError(`${where} needs a \`default\` value next to its conditions.`, options.locate?.(container, key, 'value'))
  }
  if (!(isRecord(node) && Object.hasOwn(node, 'default'))) {
    out.push({ media: media, count: count, value: node, container: container, key: key })
    return
  }
  for (const [childKey, child] of Object.entries(node)) {
    if (childKey === 'default') collect(where, child, node, childKey, media, count, out, options)
    else if (childKey.startsWith('@media')) {
      let query: MediaQuery
      try {
        const parsed = parseMediaQuery(childKey.slice('@media'.length), { debugName: options.dev === true })
        query = media === undefined ? parsed : andMediaQueries(media, parsed)
      } catch (error) {
        if (error instanceof StyleDiagnostic) error.locate(options.locate?.(node, childKey, 'key'))
        throw error
      }
      collect(where, child, node, childKey, query, count + 1, out, options)
    } else {
      throw new StyleDiagnostic(
        DiagnosticCode.UnsupportedCondition,
        `${where} has the condition \`${childKey}\`. Variables accept \`default\` and \`@media\` conditions only; pseudo-classes are not supported in variables.`,
        { offset: options.locate?.(node, childKey, 'key') },
      )
    }
  }
}

interface ClassifiedValues {
  readonly kind: VarKindValue
  readonly default: VarValue
  readonly conditions: VarConditionalValue[]
}

function classifyAll(where: string, input: unknown, container: object, key: string, options: DefinitionOptions, expectedKind?: VarKindValue): ClassifiedValues {
  const leaves: Leaf[] = []
  collect(where, input, container, key, undefined, 0, leaves, options)
  const base = leaves.find((leaf) => leaf.media === undefined)
  if (base === undefined) throw definitionError(`${where} needs a \`default\` value.`, options.locate?.(container, key, 'value'))
  let kind: VarKindValue | undefined = expectedKind
  const classified: { leaf: Leaf; kind: VarKindValue; value: VarValue }[] = []
  for (const leaf of leaves) {
    let result = classify(leaf.value, where, options, leaf.container, leaf.key)
    // a string variable accepts any string, even one that looks like a colour or a length
    if (expectedKind === VarKind.String && typeof leaf.value === 'string') result = { kind: VarKind.String, value: { value: leaf.value, unit: UnitTag.Points } }
    if (kind === undefined) kind = result.kind
    if (result.kind !== kind) {
      throw definitionError(
        `${where} has ${KIND_NAMES[result.kind]} (${show(leaf.value)}) where ${expectedKind === undefined ? 'its other values are' : 'the variable is'} ${KIND_NAMES[kind]}. All values of one variable have the same kind.`,
        options.locate?.(leaf.container, leaf.key, 'value'),
      )
    }
    classified.push({ leaf: leaf, kind: result.kind, value: result.value })
  }
  const defaultValue = classified.find((entry) => entry.leaf === base)?.value
  if (defaultValue === undefined || kind === undefined) throw definitionError(`${where} needs a \`default\` value.`)
  // single media conditions come before nested ones; ties keep source order
  const conditions = classified
    .filter((entry) => entry.leaf.media !== undefined)
    .sort((a, b) => a.leaf.count - b.leaf.count)
    .map((entry): VarConditionalValue => Object.freeze({ media: entry.leaf.media as MediaQuery, value: Object.freeze(entry.value) }))
  return { kind: kind, default: Object.freeze(defaultValue), conditions: conditions }
}

//#endregion

/** Frozen `VarDefinition`s for `css.defineVars`. */
export function compileVars(input: unknown, options: DefinitionOptions): Readonly<Record<string, VarDefinition>> {
  if (!isRecord(input)) throw definitionError('css.defineVars takes an object of variables.')
  const out: Record<string, VarDefinition> = {}
  for (const [name, authored] of Object.entries(input)) {
    const where = `The variable \`${name}\``
    const values = classifyAll(where, authored, input, name, options)
    const debugName = options.dev === true ? `${options.fileKey.split('/').pop() ?? options.fileKey}:${options.exportName}.${name}` : undefined
    out[name] = Object.freeze({
      k: ValueKind.VarDefinition,
      id: hash32(`${options.fileKey}:${options.exportName}:${name}`),
      kind: values.kind,
      default: values.default,
      ...(values.conditions.length === 0 ? {} : { conditions: Object.freeze(values.conditions) }),
      ...(debugName === undefined ? {} : { debugName: debugName }),
    })
  }
  return Object.freeze(out)
}

/** `css.defineConsts`: numbers and strings, frozen. Constants are inlined where used. */
export function compileConsts(input: unknown, options: DefinitionOptions): Readonly<Record<string, string | number>> {
  if (!isRecord(input)) throw definitionError('css.defineConsts takes an object of constants.')
  const out: Record<string, string | number> = {}
  for (const [name, value] of Object.entries(input)) {
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw definitionError(`The constant \`${name}\` must be a string or a number, not ${show(value)}.`, options.locate?.(input, name, 'value'))
    }
    out[name] = value
  }
  return Object.freeze(out)
}

/**
 * `css.createTheme(vars, overrides)`: a `CompiledTheme`. Each override is checked against its variable's kind. The theme carries
 * every variable of `vars`, because applying it resets the whole group (format.ts, "Variables and themes").
 */
export function compileTheme(vars: unknown, overrides: unknown, options: DefinitionOptions): CompiledTheme {
  if (!isRecord(vars)) throw definitionError('css.createTheme takes the variables of a css.defineVars call as its first argument.')
  if (!isRecord(overrides)) throw definitionError('css.createTheme takes an object of overrides as its second argument.')
  const out: ThemeOverride[] = []
  for (const [name, authored] of Object.entries(overrides)) {
    if (authored === undefined) continue
    const definition = vars[name]
    if (!isRecord(definition) || definition.k !== ValueKind.VarDefinition) {
      const near = closest(name, Object.keys(vars))
      throw definitionError(
        `\`${name}\` is not a variable of the group passed to css.createTheme.${near === undefined ? '' : ` Did you mean \`${near}\`?`}`,
        options.locate?.(overrides, name, 'key'),
      )
    }
    const variable = definition as unknown as VarDefinition
    const values = classifyAll(`The override of \`${name}\``, authored, overrides, name, options, variable.kind)
    out.push(
      Object.freeze({
        id: variable.id,
        default: values.default,
        ...(values.conditions.length === 0 ? {} : { conditions: Object.freeze(values.conditions) }),
      }),
    )
  }
  const debugName = options.dev === true ? `${options.fileKey.split('/').pop() ?? options.fileKey}:${options.exportName}` : undefined
  return Object.freeze({
    k: ValueKind.Theme,
    id: hash32(`${options.fileKey}:${options.exportName}`),
    group: Object.freeze(Object.values(vars).filter(isVarDefinition)),
    overrides: Object.freeze(out),
    ...(debugName === undefined ? {} : { debugName: debugName }),
  })
}

const ANIMATABLE = new Set([
  'opacity',
  'transform',
  'backgroundColor',
  'color',
  'borderColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderWidth',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderRadius',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
])

function keyframeOffset(key: string): number | undefined {
  if (key === 'from') return 0
  if (key === 'to') return 1
  const match = /^(\d+(?:\.\d+)?)%$/.exec(key)
  if (match === null) return undefined
  const percent = Number(match[1])
  return percent >= 0 && percent <= 100 ? percent / 100 : undefined
}

/**
 * `css.keyframes`: steps sorted by offset. A step's `slots` are slot words (id and unit tag, no
 * shorthand bits: `borderWidth` is expanded to its four longhands), `values` are encoded as in a rule.
 */
export function compileKeyframes(input: unknown, options: DefinitionOptions): CompiledKeyframes {
  if (!isRecord(input)) throw new StyleDiagnostic(DiagnosticCode.InvalidKeyframes, 'css.keyframes takes an object of steps: from, to and percentages.')
  const steps: KeyframeStep[] = []
  for (const [key, step] of Object.entries(input)) {
    const offset = keyframeOffset(key)
    if (offset === undefined) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidKeyframes, `\`${key}\` is not a keyframe step. Use from, to, or a percentage from 0% to 100%.`, { offset: options.locate?.(input, key, 'key') })
    }
    if (!isRecord(step)) throw new StyleDiagnostic(DiagnosticCode.InvalidKeyframes, `The step \`${key}\` must be an object of style properties.`, { offset: options.locate?.(input, key, 'value') })
    if (steps.some((existing) => existing.offset === offset)) {
      throw new StyleDiagnostic(DiagnosticCode.InvalidKeyframes, `The step \`${key}\` repeats an offset that is already defined.`, { offset: options.locate?.(input, key, 'key') })
    }
    for (const name of Object.keys(step)) {
      if (!ANIMATABLE.has(name)) {
        throw new StyleDiagnostic(
          DiagnosticCode.InvalidKeyframes,
          `\`${name}\` cannot be animated in css.keyframes. Animatable properties: ${[...ANIMATABLE].join(', ')}.`,
          { property: name, offset: options.locate?.(step, name, 'key') },
        )
      }
      const value = step[name]
      if (isRecord(value) && Object.hasOwn(value, 'default')) {
        throw new StyleDiagnostic(DiagnosticCode.InvalidKeyframes, `\`${name}\` in a keyframe step cannot have conditions.`, { property: name, offset: options.locate?.(step, name, 'value') })
      }
    }
    const rule = compileStyleObject(step, options.locate === undefined ? { id: 0 } : { id: 0, locate: options.locate })
    steps.push(
      Object.freeze({
        offset: offset,
        slots: Object.freeze(rule.slots.map((word) => word & (SLOT_ID_MASK | UNIT_MASK))) as unknown as number[],
        values: Object.freeze([...rule.values]) as unknown as unknown[],
      }),
    )
  }
  steps.sort((a, b) => a.offset - b.offset)
  const debugName = options.dev === true ? `${options.fileKey.split('/').pop() ?? options.fileKey}:${options.exportName}` : undefined
  return Object.freeze({
    k: ValueKind.Keyframes,
    id: hash32(`${options.fileKey}:${options.exportName}`),
    steps: Object.freeze(steps),
    ...(debugName === undefined ? {} : { debugName: debugName }),
  })
}
