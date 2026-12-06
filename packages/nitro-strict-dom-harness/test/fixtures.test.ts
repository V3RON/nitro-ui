import { describe, expect, test } from 'bun:test'
import { fixture, n } from '../src/builders'
import { featuresOf, usedFeatures } from '../src/features'
import { allFixtures, fixtureSets } from '../src/fixtures'
import { nodeIds } from '../src/fixture'

describe('fixtures', () => {
  test('481 fixtures from spike 01 in three sets, and the fixtures of milestone 07a in a fourth', () => {
    expect(fixtureSets.core.length).toBe(208)
    expect(fixtureSets.followup.length).toBe(226)
    expect(fixtureSets.finding20.length).toBe(47)
    expect(allFixtures.length).toBe(481 + fixtureSets.engine.length)
  })

  test('names are unique and node ids are unique inside each fixture', () => {
    expect(new Set(allFixtures.map((item) => item.name)).size).toBe(allFixtures.length)
    for (const item of allFixtures) expect(new Set(nodeIds(item)).size).toBe(nodeIds(item).length)
  })

  test('the builder rejects a reused node id, which silently dropped frames on device in spike 01', () => {
    expect(() => fixture('g', 'dup', n('root', undefined, [n('a'), n('a')]))).toThrow(/Duplicate node id "a"/)
  })

  test('the finding fixtures of spec 07 exist', () => {
    const groups = new Set(allFixtures.map((item) => item.group))
    for (const group of ['finding-3', 'finding-4', 'finding-11', 'finding-14', 'v2-finding-3', 'v2-finding-11', 'v2-minmax', 'v2-absolute', 'f20-column', 'f20-row', 'f20-cross', 'f20-overflow', 'f20-root']) expect(groups.has(group)).toBe(true)
    expect(allFixtures.filter((item) => item.group.startsWith('f20-')).length).toBe(47)
  })

  test('fixture styles use web names for the logical shorthands', () => {
    const keys = new Set<string>()
    for (const item of allFixtures) for (const key of usedFeatures(item)) keys.add(key)
    for (const old of ['marginHorizontal', 'marginVertical', 'paddingHorizontal', 'paddingVertical']) expect(keys.has(`property:${old}`)).toBe(false)
    expect(keys.has('property:marginInline')).toBe(true)
  })

  test('features are the used keys, or the ones a fixture names', () => {
    const plain = fixture('g', 'p', n('root', { flexWrap: 'wrap', gap: 8, width: '50%', marginLeft: 'auto' }))
    expect(featuresOf(plain)).toEqual(['property:flexWrap', 'property:gap', 'property:marginLeft', 'property:width', 'value:keyword/auto', 'value:unit/%', 'value:unit/px'])
    expect(featuresOf(fixture('g', 'named', n('root', { gap: 8 }), { features: ['property:gap'] }))).toEqual(['property:gap'])
  })
})
