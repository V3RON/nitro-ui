import { ELEMENT_TABLE } from '../../shared/elements'
import { createRule } from '../../shared/rules'
import { TAG_DEFAULTS } from '../../shared/defaults'
import type { CompiledRule } from '../../shared/format'

/**
 * The rule each tag starts with (`TAG_DEFAULTS` in `shared/defaults.ts`, the data that the web
 * reset is generated from): a style that comes before everything the author writes. The box
 * defaults themselves (column, no shrink, border-box) are the layout node's initial values and
 * need no rule. Until the compiler (03) compiles `TAG_DEFAULTS`, the two that matter for box
 * elements are written here by hand, with ids below zero so they cannot collide with the hashes
 * the compiler assigns. `test/runtime/tags.test.ts` checks them against the table.
 */
const rules: (CompiledRule | null)[] = ELEMENT_TABLE.map(() => null)

function indexOfTag(tag: string): number {
  return ELEMENT_TABLE.findIndex((entry) => entry.tag === tag)
}

const BORDER_WIDTH = { shorthand: 'borderWidth' } as const
const buttonIndex = indexOfTag('button')
if (TAG_DEFAULTS.button.borderWidth === 1) {
  rules[buttonIndex] = createRule(
    -1,
    [
      { slot: 'borderTopWidth', value: 1, ...BORDER_WIDTH },
      { slot: 'borderRightWidth', value: 1, ...BORDER_WIDTH },
      { slot: 'borderBottomWidth', value: 1, ...BORDER_WIDTH },
      { slot: 'borderLeftWidth', value: 1, ...BORDER_WIDTH },
    ],
    undefined,
    'button defaults',
  )
}
const hrIndex = indexOfTag('hr')
if (TAG_DEFAULTS.hr.height === 1) {
  rules[hrIndex] = createRule(-2, [{ slot: 'height', value: 1 }, { slot: 'backgroundColor', value: 0x000000ff }], undefined, 'hr defaults')
}

/** The default rule of a tag, by its index in `ELEMENT_TABLE`. */
export function tagRuleOf(tag: number): CompiledRule | null {
  return rules[tag] ?? null
}

export { indexOfTag }
