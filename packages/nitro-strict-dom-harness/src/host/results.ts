import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { judge, type FixtureResult, type ReferenceFixture } from '../compare'
import { verdictOf, type Expectations, type Verdict } from '../expectations'
import { allFixtures } from '../fixtures'
import { platformDpr, platformTolerance, type Fixture, type Frames, type Platform } from '../fixture'
import { expectedPath, type ExpectedFile } from './browser-run'
import { packageRoot } from './paths'

export function loadExpected(dpr: number): ExpectedFile {
  const path = expectedPath(dpr)
  if (!existsSync(path)) throw new Error(`No browser frames for device pixel ratio ${dpr} at ${path}. Run \`bun run parity browser\`.`)
  return JSON.parse(readFileSync(path, 'utf8')) as ExpectedFile
}

export const expectationsPath = resolve(packageRoot, 'expectations.json')

export function loadExpectations(): Expectations {
  if (!existsSync(expectationsPath)) return { version: 1, known: {} }
  return JSON.parse(readFileSync(expectationsPath, 'utf8')) as Expectations
}

export type DeviceLine = { name: string; platform: string; renderer: string; frames: Frames; polls?: number; firstReadEqualsFinal?: boolean }

export type DeviceLog = {
  platform: Platform
  path: string
  renderer: string | null
  lines: Map<string, DeviceLine>
  /** Lines of the test summary that name a failure, for the report when frames are missing. */
  failures: string[]
}

/** Reads the `PARITY {json}` lines of a `nitro-ui test` log. The last line for a name wins, as a rerun of one fixture replaces it. */
export function parseDeviceLog(platform: Platform, path: string, text: string): DeviceLog {
  const lines = new Map<string, DeviceLine>()
  const failures: string[] = []
  let renderer: string | null = null
  for (const line of text.split('\n')) {
    const at = line.indexOf('PARITY {')
    if (at >= 0) {
      const parsed = JSON.parse(line.slice(at + 'PARITY '.length)) as DeviceLine
      lines.set(parsed.name, parsed)
      renderer = parsed.renderer
    } else if (/^\s*(✗|×|FAIL|✕)/.test(line) || /^\s*Tests\s/.test(line)) failures.push(line.trim())
  }
  return { platform: platform, path: path, renderer: renderer, lines: lines, failures: failures }
}

export function loadDeviceLog(platform: Platform, path: string): DeviceLog {
  return parseDeviceLog(platform, path, readFileSync(path, 'utf8'))
}

export type FixtureRow = {
  fixture: Fixture
  platform: Platform
  result: FixtureResult
  verdict: Verdict
  polls?: number
}

/** Judges every fixture of the log's platform against the browser frames at that platform's pixel ratio. */
export function judgeLog(log: DeviceLog, expectations: Expectations, fixtures: Fixture[] = allFixtures): FixtureRow[] {
  const expected = loadExpected(platformDpr[log.platform])
  return fixtures.map((fixture) => {
    const line = log.lines.get(fixture.name)
    const tolerance = fixture.tolerance ?? platformTolerance[log.platform]
    const result = judge(fixture.name, expected.fixtures[fixture.name] as ReferenceFixture | undefined, line?.frames, tolerance)
    return { fixture: fixture, platform: log.platform, result: result, verdict: verdictOf(expectations, log.platform, result), polls: line?.polls }
  })
}
