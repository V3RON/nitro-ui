import { describe, expect, test } from 'bun:test'
import type { FixtureResult } from '../src/compare'
import { verdictOf, type Expectations } from '../src/expectations'

const result = (outcome: FixtureResult['outcome']): FixtureResult => ({ name: 'f', outcome: outcome, maxDelta: 0, boundary: false, chromium: null, webkit: null })
const expectations: Expectations = { version: 1, known: { f: { finding: 20, cause: 'x', platforms: ['ios'] } } }

describe('verdictOf', () => {
  test('an unlisted fixture is expected to match', () => {
    expect(verdictOf({ version: 1, known: {} }, 'ios', result('match'))).toBe('pass')
    expect(verdictOf({ version: 1, known: {} }, 'ios', result('diff'))).toBe('regression')
  })

  test('a known difference that still differs is known, and one that now matches is reported as fixed', () => {
    expect(verdictOf(expectations, 'ios', result('diff'))).toBe('known')
    expect(verdictOf(expectations, 'ios', result('match'))).toBe('fixed')
  })

  test('a known difference on one platform does not excuse the other', () => {
    expect(verdictOf(expectations, 'android', result('diff'))).toBe('regression')
  })

  test('excluded and missing stay apart from regressions and fixes', () => {
    expect(verdictOf(expectations, 'ios', result('excluded'))).toBe('excluded')
    expect(verdictOf(expectations, 'ios', result('missing'))).toBe('missing')
  })
})
