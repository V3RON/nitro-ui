import { describe, expect, test } from 'bun:test'
import { allFixtures } from '../src/fixtures'
import type { Frames } from '../src/fixture'
import { buildReport } from '../src/host/report'
import { judgeLog, loadExpectations, loadExpected, parseDeviceLog } from '../src/host/results'

const expected = loadExpected(3)
const chromium = (name: string): Frames => expected.fixtures[name]!.chromium

function logOf(frames: Record<string, Frames>): string {
  return Object.entries(frames)
    .map(([name, value]) => `    log PARITY ${JSON.stringify({ name: name, platform: 'ios', renderer: 'test', frames: value })}`)
    .join('\n')
}

describe('device log and report', () => {
  const expectations = loadExpectations()
  // A device that returns exactly the Chromium frames for every fixture.
  const perfect = Object.fromEntries(allFixtures.map((fixture) => [fixture.name, chromium(fixture.name)]))

  test('parses PARITY lines out of a nitro-ui test log', () => {
    const log = parseDeviceLog('ios', 'x.log', `Launching\n${logOf({ 'defaults/child-of-column': perfect['defaults/child-of-column']! })}\n  ✓ done`)
    expect([...log.lines.keys()]).toEqual(['defaults/child-of-column'])
    expect(log.renderer).toBe('test')
  })

  test('a device that returns the browser frames has no regressions; known differences show up as fixed', () => {
    const rows = judgeLog(parseDeviceLog('ios', 'x.log', logOf(perfect)), expectations)
    expect(rows.filter((row) => row.verdict === 'regression')).toEqual([])
    expect(rows.filter((row) => row.verdict === 'fixed').length).toBe(Object.values(expectations.known).filter((known) => known.platforms === undefined || known.platforms.includes('ios')).length)
    const report = buildReport({ rows: { ios: rows }, logs: {}, expectations: expectations, header: [] })
    expect(report.failed).toBe(false)
    expect(report.text).toContain('FIXED on ios')
  })

  test('a wrong default fails the run: a column laid out as a row is a regression', () => {
    // `unstyled-nested` has no flexDirection. A device that defaults to row puts the children side by side.
    const flipped: Frames = { ...chromium('defaults/unstyled-nested') }
    flipped.c = { ...flipped.c!, x: flipped.b!.width, y: 0 }
    const rows = judgeLog(parseDeviceLog('ios', 'x.log', logOf({ ...perfect, 'defaults/unstyled-nested': flipped })), expectations)
    const regressions = rows.filter((row) => row.verdict === 'regression')
    expect(regressions.map((row) => row.fixture.name)).toEqual(['defaults/unstyled-nested'])
    const report = buildReport({ rows: { ios: rows }, logs: {}, expectations: expectations, header: [] })
    expect(report.failed).toBe(true)
    expect(report.text).toContain('REGRESSIONS on ios (1)')
    expect(report.text).toContain('Result: FAILED')
  })

  test('a fixture without frames is missing and fails the run', () => {
    const { 'defaults/child-of-row': _omitted, ...rest } = perfect
    const rows = judgeLog(parseDeviceLog('ios', 'x.log', logOf(rest)), expectations)
    expect(rows.find((row) => row.fixture.name === 'defaults/child-of-row')!.verdict).toBe('missing')
    expect(buildReport({ rows: { ios: rows }, logs: {}, expectations: expectations, header: [] }).failed).toBe(true)
  })

  test('the iOS tolerance is 1 px: whole-point snapping passes, a real difference does not', () => {
    const snapped: Frames = JSON.parse(JSON.stringify(chromium('rounding/three-33.333-percent-in-251')))
    for (const rect of Object.values(snapped)) rect.width = Math.round(rect.width)
    const rows = judgeLog(parseDeviceLog('ios', 'x.log', logOf({ ...perfect, 'rounding/three-33.333-percent-in-251': snapped })), expectations)
    expect(rows.find((row) => row.fixture.name === 'rounding/three-33.333-percent-in-251')!.verdict).toBe('pass')
  })
})
