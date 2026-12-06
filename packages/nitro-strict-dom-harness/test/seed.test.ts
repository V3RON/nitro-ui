import { describe, expect, test } from 'bun:test'
import { fixture, n } from '../src/builders'
import type { FixtureResult } from '../src/compare'
import { verdictOf, type Expectations, type FixtureRow } from '../src/expectations'
import type { Platform } from '../src/fixture'
import { findingOf } from '../src/host/findings'
import { seedExpectations } from '../src/host/seed'

const a = fixture('finding-4', 'padding-one-item', n('root'))
const b = fixture('wrap', 'basic', n('root'))

function row(item: typeof a, platform: Platform, outcome: FixtureResult['outcome'], expectations: Expectations): FixtureRow {
  const result: FixtureResult = { name: item.name, outcome: outcome, maxDelta: 0, boundary: false, chromium: null, webkit: null }
  return { fixture: item, platform: platform, result: result, verdict: verdictOf(expectations, platform, result) }
}

describe('seedExpectations', () => {
  const empty: Expectations = { version: 1, known: {} }

  test('seeds every difference with the finding the rules assign, per platform', () => {
    const seeded = seedExpectations([row(a, 'ios', 'diff', empty), row(a, 'android', 'diff', empty), row(b, 'ios', 'diff', empty), row(b, 'android', 'match', empty)], empty, 'seed')
    expect(seeded.known[a.name]).toEqual({ finding: 4, cause: 'shrink weighted by the border-box base size' })
    expect(seeded.known[b.name]).toEqual({ finding: null, cause: 'unclassified', platforms: ['ios'] })
  })

  test('update accepts a new difference and removes a platform that was fixed', () => {
    const old: Expectations = { version: 1, known: { [a.name]: { finding: 4, cause: 'x' } } }
    const updated = seedExpectations([row(a, 'ios', 'match', old), row(a, 'android', 'diff', old), row(b, 'ios', 'diff', old)], old, 'update')
    expect(updated.known[a.name]).toEqual({ finding: 4, cause: 'x', platforms: ['android'] })
    expect(updated.known[b.name]!.platforms).toEqual(['ios'])
  })

  test('an excluded fixture is neither accepted nor removed', () => {
    const old: Expectations = { version: 1, known: { [a.name]: { finding: 4, cause: 'x' } } }
    const updated = seedExpectations([row(a, 'ios', 'excluded', old)], old, 'update')
    expect(updated.known[a.name]).toEqual({ finding: 4, cause: 'x' })
  })
})

describe('findingOf', () => {
  test('assigns the findings of spec 07 by group and name', () => {
    const named = (group: string, name: string) => findingOf(fixture(group, name, n('root'))).finding
    expect(named('finding-3', 'space-between-no-gap')).toBe(3)
    expect(named('v2-minmax', 'min-greater-than-max-grow')).toBe(17)
    expect(named('v2-absolute', 'auto-margins-horizontal-only')).toBe(18)
    expect(named('v2-absolute', 'static-position-padded-border-flex-start')).toBe(19)
    expect(named('f20-column', 'anything')).toBe(20)
    expect(named('align', 'center')).toBe(null)
  })
})
