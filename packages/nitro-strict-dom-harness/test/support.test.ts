import { describe, expect, test } from 'bun:test'
import type { Known } from '../src/expectations'
import { fixture, n } from '../src/builders'
import { judge } from '../src/compare'
import { verdictOf, type FixtureRow } from '../src/expectations'
import { buildSupport, mergeSupport, type SupportFile, type WrittenFile } from '../src/support'

const shrink = fixture('finding-4', 'padding', n('root', { flexShrink: 1, padding: 20, width: 100 }))
const plain = fixture('wrap', 'basic', n('root', { flexWrap: 'wrap', width: 100 }))

const reference = { chromium: { root: { x: 0, y: 0, width: 100, height: 10 } }, webkit: { root: { x: 0, y: 0, width: 100, height: 10 } }, browserMaxDelta: 0 }
const frames = (width: number) => ({ root: { x: 0, y: 0, width: width, height: 10 } })

function row(item: typeof plain, outcome: 'match' | 'diff', known: Record<string, Known>): FixtureRow {
  const result = judge(item.name, reference, frames(outcome === 'match' ? 100 : 60), 1)
  const judged = verdictOf(known, 'ios', result, 1)
  return { fixture: item, platform: 'ios', renderer: 'r', result: result, verdict: judged.verdict, reasons: judged.reasons, tolerance: 1 }
}

describe('buildSupport', () => {
  const known: Record<string, Known> = { [shrink.name]: { finding: 4, cause: 'shrink weighted by border box', diffs: { ios: { root: { x: 0, y: 0, width: -40, height: 0 } } } } }
  const support = buildSupport({
    rows: { ios: [row(shrink, 'diff', known), row(plain, 'match', known)] },
    known: known,
    browserExcluded: new Set(),
    fixtures: [shrink, plain],
  })

  test('a known difference blames only the features its finding names', () => {
    expect(support.entries['property:flexShrink']!.ios).toBe('partial')
    expect(support.entries['property:flexShrink']!.notes).toContain('finding 4 in 1 fixture')
    expect(support.entries['property:padding']!.ios).toBe('planned')
    expect(support.entries['property:flexWrap']!.ios).toBe('supported')
  })

  test('a platform that was not run is planned, and web stays planned: the harness compares plain DOM, not the web output of nitro-strict-dom', () => {
    expect(support.entries['property:flexWrap']!.android).toBe('planned')
    expect(support.entries['property:flexWrap']!.web).toBe('planned')
    expect(support.version).toBe(1)
  })

  test('a disagreement between the browsers is a note on the web column, not a downgrade', () => {
    const disagree = buildSupport({ rows: {}, known: known, browserExcluded: new Set([plain.name]), fixtures: [plain] })
    expect(disagree.entries['property:flexWrap']!.web).toBe('planned')
    expect(disagree.entries['property:flexWrap']!.notes).toContain('Chromium and WebKit disagree in 1 of 1')
  })

  test('a web-only control speaks for no feature', () => {
    const control = fixture('reset', 'x-browser-auto-min', n('root', { flexGrow: 1 }), { webResetWithoutMinSize: true })
    expect(buildSupport({ rows: {}, known: known, browserExcluded: new Set(), fixtures: [control] }).entries).toEqual({})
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
  const entry = (ios: SupportFile['entries'][string]['ios'], notes?: string): SupportFile['entries'][string] => ({ web: 'planned', ios: ios, android: 'planned', spec: '07', ...(notes === undefined ? {} : { notes: notes }) })
  const file = (key: string, value: SupportFile['entries'][string]): SupportFile => ({ version: 1, entries: { [key]: value } })

  test('keeps keys only the existing file has and adds new ones', () => {
    const merged = mergeSupport(file('property:color', entry('planned')), file('property:flexWrap', entry('supported'))).support
    expect(merged.entries['property:color']).toEqual(entry('planned'))
    expect(merged.entries['property:flexWrap']).toEqual(entry('supported'))
  })

  test('a measured status replaces planned and planned never overwrites', () => {
    const merged = mergeSupport(file('property:gap', { ...entry('planned'), web: 'supported' }), file('property:gap', { ...entry('supported'), web: 'planned' })).support
    expect(merged.entries['property:gap']).toMatchObject({ web: 'supported', ios: 'supported', android: 'planned' })
  })

  test('a caveat recorded by hand is not erased by fixtures that do not cover it, unless that key is raised', () => {
    const hand = file('property:alignItems', entry('partial', 'Finding 12.'))
    const measured = file('property:alignItems', entry('supported'))
    expect(mergeSupport(hand, measured).support.entries['property:alignItems']!.ios).toBe('partial')
    expect(mergeSupport(hand, { version: 1, entries: { ...measured.entries, 'property:other': entry('supported') } }, { raise: ['property:other'] }).support.entries['property:alignItems']!.ios).toBe('partial')
    expect(mergeSupport(hand, measured, { raise: ['property:alignItems'] }).support.entries['property:alignItems']!.ios).toBe('supported')
    expect(() => mergeSupport(hand, measured, { raise: ['property:nope'] })).toThrow(/no such key/)
  })

  test('a hand-recorded overflow: partial survives a clean run, also when the harness has written other statuses before', () => {
    const hand = file('property:overflow', entry('partial', 'Spec 16: percent children differ.'))
    const written: WrittenFile = { version: 1, entries: { 'property:overflow': { android: 'supported' } } }
    const result = mergeSupport(hand, file('property:overflow', entry('supported')), { written: written })
    expect(result.support.entries['property:overflow']!.ios).toBe('partial')
    expect(result.written.entries['property:overflow']?.ios).toBeUndefined()
  })

  test('a status the harness wrote can be rewritten, up or down: a partial from a bad run does not stick', () => {
    const first = mergeSupport(file('property:gap', entry('planned')), file('property:gap', entry('partial', 'Parity harness, ios: finding 3 in 2 fixtures.')))
    expect(first.support.entries['property:gap']!.ios).toBe('partial')
    expect(first.written.entries['property:gap']!.ios).toBe('partial')
    const second = mergeSupport(first.support, file('property:gap', entry('supported')), { written: first.written })
    expect(second.support.entries['property:gap']!.ios).toBe('supported')
    expect(second.support.entries['property:gap']!.notes).toBeUndefined()
    // If a person edits it to something else in between, it is theirs again.
    const edited: SupportFile = { version: 1, entries: { 'property:gap': { ...first.support.entries['property:gap']!, ios: 'unsupported' as const } } }
    expect(mergeSupport(edited, file('property:gap', entry('supported')), { written: first.written }).support.entries['property:gap']!.ios).toBe('unsupported')
  })

  test('the harness note is replaced on a rerun, not appended; a note written by hand stays', () => {
    const hand = file('property:gap', entry('planned', 'From milestone 01.'))
    const first = mergeSupport(hand, file('property:gap', entry('partial', 'Parity harness, ios: finding 3 in 2 fixtures.')))
    expect(first.support.entries['property:gap']!.notes).toBe('From milestone 01. Parity harness, ios: finding 3 in 2 fixtures.')
    const second = mergeSupport(first.support, file('property:gap', entry('partial', 'Parity harness, ios: finding 3 in 1 fixture.')), { written: first.written })
    expect(second.support.entries['property:gap']!.notes).toBe('From milestone 01. Parity harness, ios: finding 3 in 1 fixture.')
    const third = mergeSupport(second.support, file('property:gap', entry('supported')), { written: second.written })
    expect(third.support.entries['property:gap']!.notes).toBe('From milestone 01.')
  })

  test('web is never written while the generated file says planned', () => {
    const merged = mergeSupport(file('property:gap', entry('planned')), file('property:gap', entry('supported'))).support
    expect(merged.entries['property:gap']!.web).toBe('planned')
  })
})

describe('differences without a finding', () => {
  test('a recorded artifact of the measurement counts against no feature', () => {
    const item = fixture('v2-tolerance', 'control-tolerance-0.001-exact-box', n('root', { width: 100 }))
    const known: Record<string, Known> = { [item.name]: { finding: null, cause: 'pixel grid', diffs: { android: { root: { x: 0, y: 0, width: -40, height: 0 } } } } }
    const support = buildSupport({ rows: { android: [{ ...row(item, 'diff', {}), platform: 'android', verdict: 'known' }] }, known: known, browserExcluded: new Set(), fixtures: [item] })
    expect(support.entries['property:width']!.android).toBe('planned')
  })

  test('an unexplained difference is blamed on every feature the fixture uses', () => {
    const item = fixture('wrap', 'new-one', n('root', { width: 100, gap: 4 }))
    const support = buildSupport({ rows: { ios: [row(item, 'diff', {})] }, known: {}, browserExcluded: new Set(), fixtures: [item] })
    expect(support.entries['property:width']!.ios).toBe('partial')
    expect(support.entries['property:gap']!.ios).toBe('partial')
  })
})
