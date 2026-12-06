import { SHORTHAND_FLAG, SLOT_ID_MASK, SLOT_TABLE, checkRule, shorthandClassOf, unitOf, type CompiledRule, type UnitTagValue } from '../src/shared'
import { StyleDiagnostic, formatDiagnostic } from '../src/compiler/diagnostics'
import { compileStyleObject } from '../src/compiler/style'

export interface Row {
  readonly name: string
  readonly value: unknown
  readonly unit: UnitTagValue
  /** The shorthand class (0, 1, 2) of a shorthand-derived entry. */
  readonly shorthand: number | undefined
}

/** Compiles a style object and checks the contract on the result. */
export function compile(style: object, options: { id?: number } = {}): CompiledRule {
  const rule = compileStyleObject(style, { id: options.id ?? 1 })
  expectValid(rule)
  return rule
}

export function expectValid(rule: CompiledRule): void {
  const problems = checkRule(rule)
  if (problems.length > 0) throw new Error(`the compiled rule breaks the contract: ${problems.join('; ')}`)
}

/** The entries of a rule by slot name. */
export function rows(rule: CompiledRule): Row[] {
  return rule.slots.map((word, index) => ({
    name: SLOT_TABLE[word & SLOT_ID_MASK]?.name ?? '?',
    value: rule.values[index],
    unit: unitOf(word),
    shorthand: (word & SHORTHAND_FLAG) !== 0 ? shorthandClassOf(word) : undefined,
  }))
}

/** The one entry of a rule that has exactly one. */
export function only(style: object): Row {
  const list = rows(compile(style))
  if (list.length !== 1) throw new Error(`expected one entry, got ${list.map((row) => row.name).join(', ')}`)
  return list[0] as Row
}

/** The message of the diagnostic a style throws. */
export function errorOf(style: object): string {
  try {
    compileStyleObject(style, { id: 1 })
  } catch (error) {
    return error instanceof StyleDiagnostic ? formatDiagnostic(error) : (error as Error).message
  }
  throw new Error('expected a diagnostic')
}
