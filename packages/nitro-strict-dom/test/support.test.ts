import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  ARIA_TABLE,
  ATTRIBUTE_TABLE,
  ELEMENT_TABLE,
  EVENT_TABLE,
  MEMBER_TABLE,
  SHORTHAND_TABLE,
  SLOT_TABLE,
  SUPPORT_KINDS,
  VALUE_GROUPS,
  createSupportFile,
  mergeSupportFile,
  type SupportEntry,
} from '../src/shared'
import { supportFileSchema } from '../scripts/support-schema'

const root = join(import.meta.dir, '..')
const schemaJson: unknown = JSON.parse(readFileSync(join(root, 'support.schema.json'), 'utf8'))
const fileJson: unknown = JSON.parse(readFileSync(join(root, 'support.json'), 'utf8'))
// The JSON schema file is the authority; zod reads it and validates against it.
const schema = z.fromJSONSchema(z.record(z.string(), z.unknown()).parse(schemaJson))

describe('support.json', () => {
  test('validates against support.schema.json', () => {
    expect(schema.safeParse(fileJson).success).toBe(true)
  })

  test('the schema rejects what it must', () => {
    const entry = { web: 'planned', ios: 'planned', android: 'planned', spec: '07' }
    expect(schema.safeParse({ version: 1, entries: { 'property:width': entry } }).success).toBe(true)
    expect(schema.safeParse({ version: 2, entries: {} }).success).toBe(false)
    expect(schema.safeParse({ version: 1, entries: { 'banana:width': entry } }).success).toBe(false)
    expect(schema.safeParse({ version: 1, entries: { width: entry } }).success).toBe(false)
    expect(schema.safeParse({ version: 1, entries: { 'property:width': { ...entry, ios: 'maybe' } } }).success).toBe(false)
    expect(schema.safeParse({ version: 1, entries: { 'property:width': { web: 'planned', ios: 'planned', spec: '07' } } }).success).toBe(false)
    expect(schema.safeParse({ version: 1, entries: { 'property:width': { ...entry, extra: 1 } } }).success).toBe(false)
    expect(schema.safeParse({ version: 1, entries: { 'property:width': { ...entry, spec: '7' } } }).success).toBe(false)
    expect(schema.safeParse({ version: 1, entries: {}, extra: true }).success).toBe(false)
  })

  test('the runtime schema of the generator agrees with the file', () => {
    expect(supportFileSchema.safeParse(fileJson).success).toBe(true)
  })

  test('is the file `bun run generate` writes', () => {
    expect(supportFileSchema.parse(fileJson)).toEqual(mergeSupportFile(supportFileSchema.parse(fileJson)))
    expect(Object.keys(supportFileSchema.parse(fileJson).entries).sort()).toEqual(Object.keys(createSupportFile().entries).sort())
  })

  test('lists every property, value group, element, attribute, event and instance member', () => {
    const keys = new Set(Object.keys(supportFileSchema.parse(fileJson).entries))
    const expected: string[] = [
      ...SLOT_TABLE.map((entry) => `property:${entry.name}`),
      ...SHORTHAND_TABLE.map((entry) => `property:${entry.name}`),
      ...VALUE_GROUPS.map((entry) => `value:${entry.name}`),
      ...ELEMENT_TABLE.map((entry) => `element:${entry.tag}`),
      ...ATTRIBUTE_TABLE.map((entry) => `attribute:${entry.name}`),
      ...ARIA_TABLE.map((entry) => `attribute:${entry.name}`),
      ...EVENT_TABLE.map((entry) => `event:${entry.prop}`),
      ...MEMBER_TABLE.map((entry) => `member:${entry.name}`),
      'member:nativeView',
    ]
    for (const key of expected) expect(keys.has(key), key).toBe(true)
    for (const kind of SUPPORT_KINDS) expect([...keys].some((key) => key.startsWith(`${kind}:`)), kind).toBe(true)
  })

  test('starts as planned, except the known differences, which are partial with a note naming the spec finding', () => {
    const entries = supportFileSchema.parse(fileJson).entries
    for (const [key, entry] of Object.entries(entries)) {
      const statuses = [entry.web, entry.ios, entry.android]
      if (entry.notes === undefined) {
        // the web column is written by the harness's web run (milestone 06): `supported` where fixtures cover the feature
        expect(['planned', 'supported']).toContain(statuses[0] as string)
        expect(statuses.slice(1), key).toEqual(['planned', 'planned'])
        continue
      }
      expect(entry.notes, key).toMatch(/Spec \d\d/)
    }
    expect(entries['property:justifyContent']).toMatchObject({ ios: 'partial', android: 'partial' })
    expect(['planned', 'supported']).toContain(entries['property:justifyContent']?.web as string)
    expect(entries['property:justifyContent']?.notes).toContain('finding 3')
    expect(entries['property:flexShrink']?.notes).toContain('finding 4')
    expect(entries['property:width']?.notes).toContain('finding 20')
    expect(entries['property:minWidth']?.notes).toContain('finding 17')
    expect(entries['property:aspectRatio']?.notes).toContain('finding 14')
    expect(entries['property:marginTop']?.notes).toContain('finding 18')
    expect(entries['property:position']?.notes).toContain('finding 19')
    expect(entries['attribute:aria-controls']).toMatchObject({ ios: 'partial', android: 'partial' })
    expect(entries['member:nativeView']).toMatchObject({ web: 'unsupported' })
    const statuses = new Set(Object.values(entries).flatMap((entry) => [entry.web, entry.ios, entry.android]))
    expect([...statuses].sort()).toEqual(['partial', 'planned', 'supported', 'unsupported'])
  })

  test('a merge keeps statuses the harness wrote, adds new keys and drops removed ones', () => {
    const fresh = createSupportFile()
    const entries: Record<string, SupportEntry> = {
      ...fresh.entries,
      'property:width': { web: 'supported', ios: 'supported', android: 'partial', spec: '07', notes: 'from the harness' },
      'property:gone': { web: 'planned', ios: 'planned', android: 'planned', spec: '07' },
    }
    delete entries['property:opacity']
    const merged = mergeSupportFile({ version: 1, entries: entries })
    expect(merged.entries['property:width']?.web).toBe('supported')
    expect(merged.entries['property:opacity']?.web).toBe('planned')
    expect(merged.entries['property:gone']).toBeUndefined()
  })
})
