import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { emptyExpectations, knownFor, type Expectations } from '../src/expectations'
import { allFixtures } from '../src/fixtures'
import { platformDpr, type Frames, type Platform } from '../src/fixture'
import { buildReport } from '../src/host/report'
import { loadRuns } from '../src/host/runs'
import { loadExpectations, loadExpected, parseDeviceLog, judgeLog, logProblems } from '../src/host/results'

const dir = mkdtempSync(resolve(tmpdir(), 'nsd-report-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const renderer = 'nitro-view'
const committed = loadExpectations()
const known = knownFor(committed, renderer)
const chromium = (platform: Platform, name: string): Frames => loadExpected(platformDpr[platform]).fixtures[name]!.chromium

/** A frame set per fixture: what a device that matches Chromium exactly would measure, except where a known difference is recorded: there it measures what was recorded. */
function deviceFrames(platform: Platform, how: 'browser' | 'recorded'): Record<string, Frames> {
  const result: Record<string, Frames> = {}
  for (const fixture of allFixtures) {
    const base = JSON.parse(JSON.stringify(chromium(platform, fixture.name))) as Frames
    const recorded = how === 'recorded' ? known[fixture.name]?.diffs[platform] : undefined
    if (recorded !== undefined) for (const [id, delta] of Object.entries(recorded)) if (base[id] !== undefined) for (const key of ['x', 'y', 'width', 'height'] as const) base[id][key] += delta[key]
    result[fixture.name] = base
  }
  return result
}

function writeLog(platform: Platform, frames: Record<string, Frames>, options: { renderer?: string; pixelRatio?: number | null; file?: string; mixWith?: string } = {}): string {
  const path = resolve(dir, options.file ?? `${platform}.${options.renderer ?? renderer}.log`)
  const lines = Object.entries(frames).map(([name, value], index) => {
    const line: Record<string, unknown> = { name: name, platform: platform, renderer: options.mixWith !== undefined && index % 2 === 1 ? options.mixWith : (options.renderer ?? renderer), frames: value }
    if (options.pixelRatio !== null) line.pixelRatio = options.pixelRatio ?? platformDpr[platform]
    return `    log PARITY ${JSON.stringify(line)}`
  })
  writeFileSync(path, `${lines.join('\n')}\n`)
  return path
}

type Case = { ios?: Record<string, Frames>; android?: Record<string, Frames>; strict?: boolean; expectations?: Expectations; write?: Parameters<typeof writeLog>[2]; skipLog?: Platform[] }

/** The whole chain the CI step runs: logs from disk, `loadRuns`, `buildReport`. */
function run(input: Case) {
  const platforms = (['ios', 'android'] as const).filter((platform) => !(input.skipLog ?? []).includes(platform))
  const frames = { ios: input.ios ?? deviceFrames('ios', 'recorded'), android: input.android ?? deviceFrames('android', 'recorded') }
  const names = { ios: `${dir}/ios.${renderer}.log`, android: `${dir}/android.${renderer}.log` }
  for (const platform of ['ios', 'android'] as const) {
    if (platforms.includes(platform)) writeLog(platform, frames[platform], { ...input.write, file: `${platform}.${renderer}.log` })
    else writeFileSync(names[platform], '')
  }
  const expectations = input.expectations ?? committed
  const loaded = loadRuns({ renderers: [renderer], platforms: ['ios', 'android'], expectations: expectations, pathOf: (platform) => (input.skipLog?.includes(platform) === true ? resolve(dir, `none-${platform}.log`) : names[platform]) })
  return buildReport({ runs: loaded.runs, expectations: expectations, header: [], strict: input.strict, supportRenderer: renderer, problems: loaded.problems, fixtureCount: allFixtures.length })
}

const mapAll = (frames: Record<string, Frames>, change: (fixtureName: string, id: string, rect: Frames[string]) => unknown, only?: (name: string) => boolean): Record<string, Frames> =>
  Object.fromEntries(Object.entries(frames).map(([name, set]) => [name, only !== undefined && !only(name) ? set : (Object.fromEntries(Object.entries(set).map(([id, rect]) => [id, change(name, id, rect)])) as Frames)]))
const isKnown = (platform: Platform) => (name: string) => known[name]?.diffs[platform] !== undefined

describe('the committed expectations and a device that does what was recorded', () => {
  test('pass, in default and in strict mode', () => {
    expect(run({}).failed).toBe(false)
    expect(run({ strict: true }).failed).toBe(false)
    expect(run({}).reasons).toEqual([])
  })

  test('a device that returns the browser frames has no regressions; known differences show up as fixed, which fails only under --strict', () => {
    const perfect = { ios: deviceFrames('ios', 'browser'), android: deviceFrames('android', 'browser') }
    const lenient = run(perfect)
    expect(lenient.failed).toBe(false)
    expect(lenient.text).toContain('FIXED, nitro-view on ios')
    const strict = run({ ...perfect, strict: true })
    expect(strict.failed).toBe(true)
    expect(strict.reasons.join(' ')).toContain('no longer do (strict)')
  })
})

describe('sabotage checks: each of these once passed, and each must fail the run', () => {
  const recorded = { ios: deviceFrames('ios', 'recorded'), android: deviceFrames('android', 'recorded') }

  test('every frame serialised as {}', () => {
    const empty = (frames: Record<string, Frames>) => mapAll(frames, () => ({}))
    const report = run({ ios: empty(recorded.ios), android: empty(recorded.android), strict: true })
    expect(report.failed).toBe(true)
    expect(report.counts[`${renderer}:ios`]!.missing).toBeGreaterThan(470)
    expect(report.counts[`${renderer}:ios`]!.pass).toBe(0)
    // And it makes no feature `supported`.
    expect(Object.values(report.support!.entries).filter((entry) => entry.ios === 'supported' || entry.android === 'supported')).toEqual([])
  })

  test('NaN in every number (JSON writes it as null)', () => {
    const nan = (frames: Record<string, Frames>) => mapAll(frames, () => ({ x: NaN, y: NaN, width: NaN, height: NaN }))
    const report = run({ ios: nan(recorded.ios), android: nan(recorded.android) })
    expect(report.failed).toBe(true)
    expect(report.counts[`${renderer}:android`]!.missing).toBeGreaterThan(470)
  })

  test('a known fixture that loses every node but the wrapper', () => {
    const only = Object.fromEntries(Object.entries(recorded.ios).map(([name, set]) => [name, isKnown('ios')(name) ? { $wrapper: set.$wrapper! } : set]))
    const report = run({ ios: only })
    expect(report.failed).toBe(true)
    expect(report.counts[`${renderer}:ios`]!.regression).toBeGreaterThan(90)
  })

  test('a known fixture with every node at zero size', () => {
    const zero = mapAll(recorded.android, () => ({ x: 0, y: 0, width: 0, height: 0 }), isKnown('android'))
    const report = run({ android: zero })
    expect(report.failed).toBe(true)
    expect(report.counts[`${renderer}:android`]!.regression).toBeGreaterThan(90)
  })

  test('every known fixture shifted 300 px fails on both platforms, not only where an entry is Android-only', () => {
    const shift = (frames: Record<string, Frames>, platform: Platform) => mapAll(frames, (_name, _id, rect) => ({ ...rect, x: rect.x + 300 }), isKnown(platform))
    const report = run({ ios: shift(recorded.ios, 'ios'), android: shift(recorded.android, 'android') })
    expect(report.failed).toBe(true)
    const knownIos = Object.values(known).filter((entry) => entry.diffs.ios !== undefined).length
    expect(report.counts[`${renderer}:ios`]!.regression).toBe(knownIos)
  })

  test('a garbage renderer name', () => {
    const report = run({ write: { renderer: 'bogus-renderer' } })
    expect(report.failed).toBe(true)
    expect(report.reasons.join(' ')).toContain('the renderer is "bogus-renderer", expected "nitro-view"')
  })

  test('a renderer name that is right for the log but nobody registered', () => {
    const logPath = writeLog('ios', recorded.ios, { renderer: 'made-up', file: 'ios.made-up.log' })
    const problems = logProblems(parseDeviceLog('ios', logPath, readFileSync(logPath, 'utf8')), { renderer: 'made-up' })
    expect(problems.join(' ')).toContain('"made-up" is not a registered renderer')
  })

  test('mixed renderers in one log', () => {
    const report = run({ write: { mixWith: 'html-div' } })
    expect(report.failed).toBe(true)
    expect(report.reasons.join(' ')).toContain('mixed renderers in one log')
  })

  test('a missing Android log with iOS only', () => {
    const report = run({ skipLog: ['android'] })
    expect(report.failed).toBe(true)
    expect(report.reasons.join(' ')).toContain('No android log for nitro-view')
  })

  test('a pixel ratio that is not the one of the browser frames, or not recorded', () => {
    expect(run({ write: { pixelRatio: 2 } }).reasons.join(' ')).toContain('but the browser frames it is compared with are for')
    expect(run({ write: { pixelRatio: null } }).reasons.join(' ')).toContain('do not record the pixel ratio')
  })

  test('an exclusion that is not pinned, or too many exclusions', () => {
    const unpinned: Expectations = { ...committed, excluded: { '3': [], '2.625': [] } }
    const report = run({ expectations: unpinned })
    expect(report.failed).toBe(true)
    expect(report.reasons.join(' ')).toContain('is excluded at 3x (the browsers disagree) and is not listed')
  })

  test('a fixture that was expected to match and now differs (a wrong default) is a regression', () => {
    const flipped = JSON.parse(JSON.stringify(recorded.ios)) as Record<string, Frames>
    const set = flipped['defaults/unstyled-nested']!
    set.c = { ...set.c!, x: set.b!.width, y: 0 }
    const report = run({ ios: flipped })
    expect(report.failed).toBe(true)
    expect(report.text).toContain('REGRESSIONS of nitro-view on ios (1)')
    expect(report.text).toContain('Result: FAILED')
  })

  test('a fixture without frames is missing and fails the run', () => {
    const { 'defaults/child-of-row': _omitted, ...rest } = recorded.ios
    const report = run({ ios: rest })
    expect(report.failed).toBe(true)
    expect(report.counts[`${renderer}:ios`]!.missing).toBe(1)
  })
})

describe('tolerance and the envelope in a whole log', () => {
  test('the iOS tolerance is 1 px: whole-point snapping passes, a real difference does not', () => {
    const snapped = JSON.parse(JSON.stringify(chromium('ios', 'rounding/three-33.333-percent-in-251'))) as Frames
    for (const rect of Object.values(snapped)) rect.width = Math.round(rect.width)
    const log = (frames: Frames) => parseDeviceLog('ios', 'x.log', `    log PARITY ${JSON.stringify({ name: 'rounding/three-33.333-percent-in-251', platform: 'ios', renderer: renderer, frames: frames, pixelRatio: 3 })}`)
    const verdict = (frames: Frames) => judgeLog(log(frames), emptyExpectations(), renderer, allFixtures.filter((fixture) => fixture.name === 'rounding/three-33.333-percent-in-251'))[0]!.verdict
    expect(verdict(snapped)).toBe('pass')
    expect(verdict({ ...snapped, a: { ...snapped.a!, width: snapped.a!.width + 8 } })).toBe('regression')
  })
})
