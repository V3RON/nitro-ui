import { describe, expect, test } from 'bun:test'
import type { Expectations } from '../src/expectations'
import { fixture, n } from '../src/builders'
import type { FixtureResult } from '../src/compare'
import { verdictOf } from '../src/expectations'
import type { FixtureRow } from '../src/expectations'
import { buildSupport, mergeSupport, type SupportFile } from '../src/support'

const shrink = fixture('finding-4', 'padding', n('root', { flexShrink: 1, padding: 20, width: 100 }))
const plain = fixture('wrap', 'basic', n('root', { flexWrap: 'wrap', width: 100 }))

function row(item: typeof plain, outcome: FixtureResult['outcome'], expectations: Expectations): FixtureRow {
  const result: FixtureResult = { name: item.name, outcome: outcome, maxDelta: 0, boundary: false, chromium: null, webkit: null }
  return { fixture: item, platform: 'ios', result: result, verdict: verdictOf(expectations, 'ios', result) }
}

describe('buildSupport', () => {
  const expectations: Expectations = { version: 1, known: { [shrink.name]: { finding: 4, cause: 'shrink weighted by border box' } } }
  const support = buildSupport({
    rows: { ios: [row(shrink, 'diff', expectations), row(plain, 'match', expectations)] },
    expectations: expectations,
    browserExcluded: new Set(),
    fixtures: [shrink, plain],
  })

  test('a known difference blames only the features its finding names', () => {
    expect(support.entries['property:flexShrink']!.ios).toBe('partial')
    expect(support.entries['property:flexShrink']!.notes).toContain('finding 4 in 1 fixture')
    expect(support.entries['property:padding']!.ios).toBe('planned')
    expect(support.entries['property:flexWrap']!.ios).toBe('supported')
  })

  test('a platform that was not run is planned, and web is supported where the browsers agree', () => {
    expect(support.entries['property:flexWrap']!.android).toBe('planned')
    expect(support.entries['property:flexWrap']!.web).toBe('supported')
    expect(support.version).toBe(1)
  })

  test('a disagreement between the browsers is a note on the web column, not a downgrade', () => {
    const disagree = buildSupport({ rows: {}, expectations: expectations, browserExcluded: new Set([plain.name]), fixtures: [plain] })
    expect(disagree.entries['property:flexWrap']!.web).toBe('supported')
    expect(disagree.entries['property:flexWrap']!.notes).toContain('Chromium and WebKit disagree in 1 of 1')
  })

  test('a web-only control speaks for no feature', () => {
    const control = fixture('reset', 'x-browser-auto-min', n('root', { flexGrow: 1 }), { webResetWithoutMinSize: true })
    expect(buildSupport({ rows: {}, expectations: expectations, browserExcluded: new Set(), fixtures: [control] }).entries).toEqual({})
  })

  test('every entry follows the schema of support.json', () => {
    const statuses = new Set(['supported', 'partial', 'unsupported', 'planned'])
    for (const [key, entry] of Object.entries(support.entries)) {
      expect(key).toMatch(/^(property|value|element|attribute|event|member):/)
      for (const platform of ['web', 'ios', 'android'] as const) expect(statuses.has(entry[platform])).toBe(true)
      expect(entry.spec).toMatch(/^\d\d$/)
      if (entry.notes !== undefined) expect(typeof entry.notes).toBe('string')
    }
  })
})

describe('mergeSupport', () => {
  const existing: SupportFile = {
    version: 1,
    entries: {
      'property:gap': { web: 'supported', ios: 'planned', android: 'planned', spec: '07', notes: 'from milestone 01' },
      'property:color': { web: 'planned', ios: 'planned', android: 'planned', spec: '08' },
    },
  }
  const generated: SupportFile = {
    version: 1,
    entries: {
      'property:gap': { web: 'supported', ios: 'supported', android: 'planned', spec: '07', notes: 'ios: none' },
      'property:flexWrap': { web: 'supported', ios: 'supported', android: 'supported', spec: '07' },
    },
  }
  const merged = mergeSupport(existing, generated)

  test('keeps keys only the existing file has and adds new ones', () => {
    expect(merged.entries['property:color']).toEqual(existing.entries['property:color']!)
    expect(merged.entries['property:flexWrap']).toEqual(generated.entries['property:flexWrap']!)
  })

  test('a measured status replaces planned, planned never overwrites, notes accumulate', () => {
    expect(merged.entries['property:gap']!.ios).toBe('supported')
    expect(merged.entries['property:gap']!.android).toBe('planned')
    expect(merged.entries['property:gap']!.notes).toBe('from milestone 01 ios: none')
  })

  test('a caveat recorded by hand is not erased by fixtures that do not cover it, unless asked', () => {
    const hand: SupportFile = { version: 1, entries: { 'property:alignItems': { web: 'supported', ios: 'partial', android: 'partial', spec: '07', notes: 'Finding 12.' } } }
    const measured: SupportFile = { version: 1, entries: { 'property:alignItems': { web: 'supported', ios: 'supported', android: 'partial', spec: '07' } } }
    expect(mergeSupport(hand, measured).entries['property:alignItems']!.ios).toBe('partial')
    expect(mergeSupport(hand, measured, { raise: true }).entries['property:alignItems']!.ios).toBe('supported')
    const worse: SupportFile = { version: 1, entries: { 'property:alignItems': { web: 'supported', ios: 'partial', android: 'partial', spec: '07' } } }
    const was: SupportFile = { version: 1, entries: { 'property:alignItems': { web: 'supported', ios: 'supported', android: 'supported', spec: '07' } } }
    expect(mergeSupport(was, worse).entries['property:alignItems']!.android).toBe('partial')
  })
})

describe('differences without a finding', () => {
  test('a recorded artifact of the measurement counts against no feature', () => {
    const item = fixture('v2-tolerance', 'control-tolerance-0.001-exact-box', n('root', { width: 100 }))
    const expectations: Expectations = { version: 1, known: { [item.name]: { finding: null, cause: 'pixel grid' } } }
    const support = buildSupport({ rows: { android: [{ ...row(item, 'diff', expectations), platform: 'android' }] }, expectations: expectations, browserExcluded: new Set(), fixtures: [item] })
    expect(support.entries['property:width']!.android).toBe('planned')
  })

  test('an unexplained difference is blamed on every feature the fixture uses', () => {
    const item = fixture('wrap', 'new-one', n('root', { width: 100, gap: 4 }))
    const expectations: Expectations = { version: 1, known: {} }
    const support = buildSupport({ rows: { ios: [row(item, 'diff', expectations)] }, expectations: expectations, browserExcluded: new Set(), fixtures: [item] })
    expect(support.entries['property:width']!.ios).toBe('partial')
    expect(support.entries['property:gap']!.ios).toBe('partial')
  })
})
