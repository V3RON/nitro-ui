import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { judge, type ReferenceFixture } from '../compare'
import { verdictOf, emptyExpectations, knownFor, type Expectations, type FixtureRow } from '../expectations'
import { allFixtures } from '../fixtures'
import { rendererTolerance } from '../device/names'
import { platformDpr, type Fixture, type Frames, type Platform } from '../fixture'
import { isRendererName } from '../device/names'
import { expectedPath, type ExpectedFile } from './browser-run'
import { packageRoot } from './paths'

export function loadExpected(dpr: number): ExpectedFile {
  const path = expectedPath(dpr)
  if (!existsSync(path)) throw new Error(`No browser frames for device pixel ratio ${dpr} at ${path}. Run \`bun run parity browser\`.`)
  return JSON.parse(readFileSync(path, 'utf8')) as ExpectedFile
}

export const expectationsPath = resolve(packageRoot, 'expectations.json')

export function loadExpectations(path: string = expectationsPath): Expectations {
  if (!existsSync(path)) return emptyExpectations()
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { version?: number }
  if (parsed.version !== 2) throw new Error(`${path} is version ${String(parsed.version)}; this harness reads version 2 (known differences with per-node records, pinned exclusions, one table per renderer).`)
  return parsed as Expectations
}

/** The key under which `excluded` pins a pixel ratio: `3`, `2.625`. */
export const dprKey = (dpr: number) => String(dpr)

export type DeviceLine = { name: string; platform: string; renderer: string; frames: Frames; polls?: number; firstReadEqualsFinal?: boolean; pixelRatio?: number }

export type DeviceLog = {
  platform: Platform
  path: string
  /** Every renderer name that appears in the log. One is expected; more is a mixed log. */
  renderers: string[]
  lines: Map<string, DeviceLine>
  /** Lines of the test summary that name a failure, for the report when frames are missing. */
  failures: string[]
  /** `PARITY` lines that were not valid JSON, or that say another platform than the log's. */
  badLines: string[]
}

/** Reads the `PARITY {json}` lines of a `nitro-ui test` log. The last line for a name wins, as a rerun of one fixture replaces it. */
export function parseDeviceLog(platform: Platform, path: string, text: string): DeviceLog {
  const lines = new Map<string, DeviceLine>()
  const failures: string[] = []
  const badLines: string[] = []
  const renderers = new Set<string>()
  for (const line of text.split('\n')) {
    const at = line.indexOf('PARITY {')
    if (at >= 0) {
      let parsed: DeviceLine
      try {
        parsed = JSON.parse(line.slice(at + 'PARITY '.length)) as DeviceLine
      } catch {
        badLines.push(`not JSON: ${line.slice(at, at + 100)}`)
        continue
      }
      if (typeof parsed.name !== 'string' || typeof parsed.frames !== 'object' || parsed.frames === null) {
        badLines.push(`no name or frames: ${line.slice(at, at + 100)}`)
        continue
      }
      if (parsed.platform !== platform) badLines.push(`${parsed.name}: the line says platform ${String(parsed.platform)}, the log is ${platform}`)
      renderers.add(String(parsed.renderer))
      lines.set(parsed.name, parsed)
    } else if (/^\s*(✗|×|FAIL|✕)/.test(line) || /^\s*Tests\s/.test(line)) failures.push(line.trim())
  }
  return { platform: platform, path: path, renderers: [...renderers], lines: lines, failures: failures, badLines: badLines }
}

export function loadDeviceLog(platform: Platform, path: string): DeviceLog {
  return parseDeviceLog(platform, path, readFileSync(path, 'utf8'))
}

export type LogExpectation = {
  /** The renderer the log must come from. */
  renderer: string
  /** Allow a renderer name that is not in `rendererNames` (the acceptance check's sabotaged renderer). */
  allowUnknownRenderer?: boolean
}

/**
 * What is wrong with a log as a whole, before any frame is judged: no frames, a line that is not valid or says another platform,
 * a renderer other than the one asked for, more than one renderer in one log, a renderer name nobody registered, or a pixel
 * ratio that is not the one of the browser frames the log is compared with (or not recorded at all).
 */
export function logProblems(log: DeviceLog, expect: LogExpectation, expectedDpr: number = platformDpr[log.platform]): string[] {
  const problems: string[] = []
  const where = `${log.platform} log ${log.path}`
  if (log.lines.size === 0) problems.push(`${where}: no PARITY lines`)
  for (const bad of log.badLines.slice(0, 5)) problems.push(`${where}: ${bad}`)
  if (log.badLines.length > 5) problems.push(`${where}: ${log.badLines.length - 5} more bad lines`)
  if (log.renderers.length > 1) problems.push(`${where}: mixed renderers in one log (${log.renderers.join(', ')}); run each renderer into its own log`)
  for (const name of log.renderers) {
    if (name !== expect.renderer) problems.push(`${where}: the renderer is "${name}", expected "${expect.renderer}"`)
    else if (expect.allowUnknownRenderer !== true && !isRendererName(name)) problems.push(`${where}: "${name}" is not a registered renderer`)
  }
  const ratios = new Set<string>()
  let unrecorded = 0
  for (const line of log.lines.values()) {
    if (typeof line.pixelRatio !== 'number' || !Number.isFinite(line.pixelRatio)) unrecorded++
    else if (Math.abs(line.pixelRatio - expectedDpr) > 0.001) ratios.add(String(line.pixelRatio))
  }
  if (unrecorded > 0) problems.push(`${where}: ${unrecorded} lines do not record the pixel ratio`)
  if (ratios.size > 0) problems.push(`${where}: pixel ratio ${[...ratios].join(', ')} but the browser frames it is compared with are for ${expectedDpr}x`)
  return problems
}

/** Judges every fixture of the log's platform against the browser frames at that platform's pixel ratio, with one renderer's expectations. */
export function judgeLog(log: DeviceLog, expectations: Expectations, renderer: string, fixtures: Fixture[] = allFixtures): FixtureRow[] {
  const expected = loadExpected(platformDpr[log.platform])
  const known = knownFor(expectations, renderer)
  return fixtures.map((fixture) => {
    const line = log.lines.get(fixture.name)
    const tolerance = fixture.tolerance ?? rendererTolerance(renderer, log.platform)
    const result = judge(fixture.name, expected.fixtures[fixture.name] as ReferenceFixture | undefined, line?.frames, tolerance)
    const judged = verdictOf(known, log.platform, result, tolerance)
    return { fixture: fixture, platform: log.platform, renderer: renderer, result: result, verdict: judged.verdict, reasons: judged.reasons, tolerance: tolerance, polls: line?.polls }
  })
}
