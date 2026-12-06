/**
 * The compiler (03) and the runtime (04) are built in parallel against `src/shared`, and compiled
 * rules can be shipped in libraries. `slot-ids.json` pins the slot ids; this pins everything else
 * that is a number or an index in compiled output: unit tags, value kinds, flag bits, state bits,
 * condition priorities, shorthand classes, the keyword list (index) of every enum slot, the unit
 * and keyword lists of every length slot, and the sentinels. If this fails you changed the format:
 * read `scripts/contract-tables.ts`, then `bun scripts/update-contract-tables.ts`, and bump
 * `FORMAT_VERSION` unless the change only appends.
 */
import { describe, expect, test } from 'bun:test'
import { contractTables } from '../scripts/contract-tables'
import { FORMAT_VERSION } from '../src/shared'

const pinned: Record<string, unknown> = JSON.parse(await Bun.file(new URL('fixtures/contract-tables.json', import.meta.url)).text())
// JSON has no `undefined` and no NaN: compare what survives a round trip
const current: Record<string, unknown> = JSON.parse(JSON.stringify(contractTables()))

describe('contract tables are pinned', () => {
  for (const name of Object.keys(pinned)) {
    test(name, () => {
      expect(current[name], `${name} changed: see the comment at the top of test/contract-tables.test.ts`).toEqual(pinned[name])
    })
  }

  test('nothing was added without being pinned', () => {
    expect(Object.keys(current).sort()).toEqual(Object.keys(pinned).sort())
  })

  test('the pinned format version is the current one', () => {
    expect(pinned.formatVersion).toBe(FORMAT_VERSION)
  })

  test('the pinned tables contain what the compiler and the runtime must agree on', () => {
    const slots = pinned.slots as { name: string; values?: string[] }[]
    expect(slots.find((slot) => slot.name === 'justifyContent')?.values).toEqual(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'])
    expect(slots.find((slot) => slot.name === 'alignItems')?.values?.indexOf('center')).toBe(4)
    expect(pinned.unitTags).toMatchObject({ Points: 0, Percent: 1, Rem: 2, Em: 3, Auto: 8, Unitless: 11, Normal: 12 })
    expect((pinned.ruleFlags as Record<string, number>).FLAG_IS_DYNAMIC).toBe(512)
  })
})
