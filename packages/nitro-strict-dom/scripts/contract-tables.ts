/**
 * Everything in the contract that is a number or an index in compiled output, as one plain object.
 * `test/contract-tables.test.ts` compares it with `test/fixtures/contract-tables.json`, and
 * `bun scripts/update-contract-tables.ts` rewrites the fixture.
 *
 * Compiled rules (`CompiledRule`) are data that libraries may ship, so the compiler of one version
 * and the runtime of another must read them the same way. A change to anything below breaks that,
 * so the fixture makes it a deliberate act: update the fixture and bump `FORMAT_VERSION` in the same
 * commit unless the change is purely additive (a new flag bit, a new unit tag, a new keyword
 * appended to the end of an enum list, a new slot at the end of the table).
 */
import * as shared from '../src/shared'
import { ALIAS_TABLE, SHORTHAND_TABLE, SLOT_FLAGS, SLOT_TABLE, VARIABLE_ENCODINGS } from '../src/shared'

function pick<T extends Record<string, unknown>>(source: Record<string, unknown>, prefix: string): T {
  const result: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(source)) {
    if (name.startsWith(prefix) && typeof value === 'number') result[name] = value
  }
  return result as T
}

export function contractTables(): Record<string, unknown> {
  const all: Record<string, unknown> = { ...shared }
  return {
    formatVersion: shared.FORMAT_VERSION,
    slotWord: {
      SLOT_ID_MASK: shared.SLOT_ID_MASK,
      UNIT_SHIFT: shared.UNIT_SHIFT,
      UNIT_MASK: shared.UNIT_MASK,
      SHORTHAND_FLAG: shared.SHORTHAND_FLAG,
      SHORTHAND_CLASS_SHIFT: shared.SHORTHAND_CLASS_SHIFT,
      SHORTHAND_CLASS_MASK: shared.SHORTHAND_CLASS_MASK,
      ENTRY_KEY_MASK: shared.ENTRY_KEY_MASK,
      SHORTHAND_CLASS_PRIORITY: shared.SHORTHAND_CLASS_PRIORITY,
      LONGHAND_LOGICAL_PRIORITY: shared.LONGHAND_LOGICAL_PRIORITY,
      LONGHAND_PHYSICAL_PRIORITY: shared.LONGHAND_PHYSICAL_PRIORITY,
    },
    unitTags: shared.UnitTag,
    ruleFlags: pick(all, 'FLAG_'),
    stateBits: { ...pick(all, 'STATE_'), CONDITION_PLACEHOLDER: shared.CONDITION_PLACEHOLDER },
    conditionPriorities: { pseudo: shared.PSEUDO_PRIORITY, MEDIA_PRIORITY: shared.MEDIA_PRIORITY, PLACEHOLDER_PRIORITY: shared.PLACEHOLDER_PRIORITY, PSEUDO_PRECEDENCE: shared.PSEUDO_PRECEDENCE },
    valueKinds: shared.ValueKind,
    varKinds: shared.VarKind,
    transformOps: shared.TransformOp,
    easing: shared.Easing,
    media: { feature: shared.MediaFeature, input: shared.MediaInput, op: shared.MediaOp },
    sentinels: { COLOR_CURRENT: shared.COLOR_CURRENT, TRANSITION_ALL: shared.TRANSITION_ALL },
    variableEncodings: VARIABLE_ENCODINGS,
    slotFlags: SLOT_FLAGS,
    slots: SLOT_TABLE.map((entry) => {
      const spec = entry.value
      const base = { name: entry.name, enc: spec.enc, kind: entry.kind, inherited: entry.inherited, logical: entry.logical }
      switch (spec.enc) {
        case 'enum':
          return { ...base, values: spec.values, aliases: spec.aliases, reserved: spec.reserved }
        case 'flags':
          return { ...base, none: spec.none, flags: spec.flags }
        case 'length':
          return { ...base, units: spec.units, keywords: spec.keywords, calc: spec.calc, unitless: spec.unitless }
        default:
          return base
      }
    }),
    shorthands: SHORTHAND_TABLE.map((entry) => ({ name: entry.name, form: entry.form, slots: entry.slots, priorityClass: entry.priorityClass })),
    aliases: ALIAS_TABLE,
  }
}
