import { existsSync } from 'node:fs'
import type { Expectations, FixtureRow } from '../expectations'
import type { Platform } from '../fixture'
import type { RendererRun } from './report'
import { judgeLog, loadDeviceLog, logProblems } from './results'

export type Loaded = { runs: RendererRun[]; problems: string[]; rows: FixtureRow[] }

/**
 * Reads and judges the logs of every requested (renderer, platform). A log that does not exist for a platform that was asked
 * for is a problem (it used to pass with the other platform only), and so is a log of another renderer, a log that mixes
 * renderers, and a log whose pixel ratio is not the one of the browser frames it is compared with.
 */
export function loadRuns(options: {
  renderers: string[]
  platforms: Platform[]
  expectations: Expectations
  pathOf: (platform: Platform, renderer: string) => string
  /** The renderer name the log must carry, when it differs from the one whose expectations judge it (the sabotaged renderer). */
  logRenderer?: (renderer: string) => string
  allowUnknownRenderer?: boolean
}): Loaded {
  const problems: string[] = []
  const runs: RendererRun[] = []
  for (const renderer of options.renderers) {
    const run: RendererRun = { renderer: renderer, rows: {}, logs: {} }
    for (const platform of options.platforms) {
      const path = options.pathOf(platform, renderer)
      if (!existsSync(path)) {
        problems.push(`No ${platform} log for ${renderer} at ${path}. A platform that is asked for and has no log fails the run: run \`device --platform ${platform}\` or drop it from --platforms.`)
        continue
      }
      const log = loadDeviceLog(platform, path)
      problems.push(...logProblems(log, { renderer: options.logRenderer?.(renderer) ?? renderer, allowUnknownRenderer: options.allowUnknownRenderer }))
      run.logs[platform] = log
      run.rows[platform] = judgeLog(log, options.expectations, renderer)
    }
    runs.push(run)
  }
  return { runs: runs, problems: problems, rows: runs.flatMap((run) => Object.values(run.rows).flat()) }
}
