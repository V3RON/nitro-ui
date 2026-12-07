/**
 * The web column of the support table and of the report: the fixtures through nitro-strict-dom's web target, compared with plain DOM.
 * Only a web run fills the `web` statuses; a fixture that differs from plain DOM fails the report.
 */
import { describe, expect, test } from 'bun:test'
import { fixture, n } from '../src/builders'
import { allFixtures } from '../src/fixtures'
import { emptyExpectations } from '../src/expectations'
import { buildReport } from '../src/host/report'
import { runWeb, type WebFixtureResult, type WebRunFile } from '../src/host/web-run'
import { buildSupport, mergeSupport, type SupportFile } from '../src/support'

const wrap = fixture('wrap', 'basic', n('root', { flexWrap: 'wrap', width: 100 }))
const shrink = fixture('shrink', 'basic', n('root', { flexShrink: 1, width: 100 }))
const ok: WebFixtureResult = { ok: true, maxDelta: 0, differences: [] }
const bad: WebFixtureResult = { ok: false, maxDelta: 12, differences: ['chromium @3x root: browsers [x 0 y 0 w 100 h 10] actual [x 0 y 0 w 88 h 10] max delta 12'] }

describe('support: the web column', () => {
  test('is `supported` where every fixture of the feature is equal to plain DOM, `partial` where one differs, and says so', () => {
    const support = buildSupport({ rows: {}, known: {}, browserExcluded: new Set(), fixtures: [wrap, shrink], web: { fixtures: { [wrap.name]: ok, [shrink.name]: bad } } })
    expect(support.entries['property:flexWrap']!.web).toBe('supported')
    expect(support.entries['property:flexShrink']!.web).toBe('partial')
    expect(support.entries['property:flexShrink']!.notes).toContain('web: 1 fixture differ from plain DOM')
    // the devices are not touched by a web run
    expect(support.entries['property:flexWrap']!.ios).toBe('planned')
  })

  test('without a web run the column is `planned`, or what the previous file had', () => {
    const none = buildSupport({ rows: {}, known: {}, browserExcluded: new Set(), fixtures: [wrap] })
    expect(none.entries['property:flexWrap']!.web).toBe('planned')
    const previous: SupportFile = { version: 1, entries: { 'property:flexWrap': { web: 'supported', ios: 'planned', android: 'planned', spec: '07' } } }
    expect(buildSupport({ rows: {}, known: {}, browserExcluded: new Set(), fixtures: [wrap], previous: previous }).entries['property:flexWrap']!.web).toBe('supported')
  })

  test('merging writes the web column from the generated file and leaves the device columns alone', () => {
    const generated = buildSupport({ rows: {}, known: {}, browserExcluded: new Set(), fixtures: [wrap], web: { fixtures: { [wrap.name]: ok } } })
    const existing: SupportFile = { version: 1, entries: { 'property:flexWrap': { web: 'planned', ios: 'supported', android: 'partial', spec: '07', notes: 'by hand' } } }
    const merged = mergeSupport(existing, generated).support.entries['property:flexWrap']!
    expect(merged).toMatchObject({ web: 'supported', ios: 'supported', android: 'partial', notes: 'by hand' })
  })
})

describe('report: the web column', () => {
  const input = (web: WebRunFile) => ({ runs: [], expectations: emptyExpectations(), header: [], supportRenderer: 'nitro-view', fixtureCount: allFixtures.length, web: web })
  const file = (fixtures: Record<string, WebFixtureResult>): WebRunFile => ({ meta: { generatedAt: 'now', dprs: [3], chromium: 'c', webkit: 'w', fixtureCount: Object.keys(fixtures).length }, renderer: 'nitro-strict-dom-web', fixtures: fixtures })
  const all = (value: WebFixtureResult) => Object.fromEntries(allFixtures.map((item) => [item.name, value]))

  test('all fixtures equal to plain DOM: no problem from the web, and the section says so', () => {
    const report = buildReport(input(file(all(ok))))
    expect(report.reasons.filter((reason) => reason.startsWith('web:'))).toEqual([])
    expect(report.text).toContain('## Web column (nitro-strict-dom, react-dom, StyleX)')
    expect(report.text).toContain(`- Equal to plain DOM: ${allFixtures.length}`)
    expect(report.text).toContain('- Different: 0')
  })

  test('one fixture that differs fails the run and is listed with its frames', () => {
    const fixtures = all(ok)
    const first = allFixtures[0]!.name
    fixtures[first] = bad
    const report = buildReport(input(file(fixtures)))
    expect(report.failed).toBe(true)
    expect(report.reasons).toContain('web: 1 fixtures differ from plain DOM')
    expect(report.text).toContain(`#### ${first} (max 12)`)
  })

  test('a web run with a missing fixture fails the run (a stale web.json)', () => {
    const fixtures = all(ok)
    delete fixtures[allFixtures[0]!.name]
    const report = buildReport(input(file(fixtures)))
    expect(report.reasons.some((reason) => reason.startsWith(`web: ${allFixtures.length - 1} fixtures in the web run`))).toBe(true)
  })
})

describe('the web run (acceptance 3 of spec 06: every fixture renders on the web runner)', () => {
  test('all fixtures through nitro-strict-dom equal the plain-DOM frames in Chromium and WebKit at 3x', async () => {
    const run = await runWeb({ dprs: [3] })
    expect(Object.keys(run.fixtures)).toHaveLength(allFixtures.length)
    const different = Object.entries(run.fixtures).filter(([, result]) => !result.ok).map(([name, result]) => `${name}: ${result.differences[0]}`)
    expect(different).toEqual([])
    expect(run.renderer).toBe('nitro-strict-dom-web')
  }, 120_000)

  test('control: with a wrong reset (rows instead of columns) the run reports differences, so the check can fail', async () => {
    const breakReset = {
      name: 'break-the-reset',
      enforce: 'pre' as const,
      transform(code: string, id: string) {
        return id.endsWith('web/reset.css') ? code.replace('flex-direction: column;', 'flex-direction: row;') : null
      },
    }
    const run = await runWeb({ dprs: [3], plugins: [breakReset] })
    const different = Object.values(run.fixtures).filter((result) => !result.ok).length
    expect(different).toBeGreaterThan(100)
  }, 120_000)
})
