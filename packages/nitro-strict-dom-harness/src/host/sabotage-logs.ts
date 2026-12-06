import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { knownFor, type Expectations } from '../expectations'
import { allFixtures } from '../fixtures'
import type { Platform } from '../fixture'
import { buildReport } from './report'
import { loadRuns } from './runs'

type Line = { name: string; platform: string; renderer: string; frames: Record<string, unknown>; pixelRatio?: number | null }
type Mutation = { name: string; /** Applies to every line of the log; returns the line, or undefined to drop it. */ change(line: Line, known: boolean): Line | undefined; skipLog?: Platform; strict?: boolean; expectations?: (old: Expectations) => Expectations }

const everyNode = (line: Line, make: (id: string, rect: unknown) => unknown): Line => ({ ...line, frames: Object.fromEntries(Object.entries(line.frames).map(([id, rect]) => [id, make(id, rect)])) })

/** The sabotage checks of the review of milestone 02, applied to the real device logs of a run and judged by the real report code. */
export const mutations: Mutation[] = [
  { name: 'unchanged logs (control)', change: (line) => line },
  { name: 'every frame serialised as {}', change: (line) => everyNode(line, () => ({})) },
  { name: 'NaN in every number', change: (line) => everyNode(line, () => ({ x: NaN, y: NaN, width: NaN, height: NaN })) },
  { name: 'known fixtures lose every node but the wrapper', change: (line, known) => (known ? { ...line, frames: { $wrapper: line.frames.$wrapper! } } : line) },
  { name: 'known fixtures have every node at zero size', change: (line, known) => (known ? everyNode(line, () => ({ x: 0, y: 0, width: 0, height: 0 })) : line) },
  { name: 'known fixtures shifted 300 px', change: (line, known) => (known ? everyNode(line, (_id, rect) => ({ ...(rect as object), x: (rect as { x: number }).x + 300 })) : line) },
  { name: 'garbage renderer name', change: (line) => ({ ...line, renderer: 'garbage' }) },
  { name: 'renderers mixed in one log', change: (line) => (line.name.length % 2 === 0 ? { ...line, renderer: 'html-div' } : line) },
  { name: 'pixel ratio not recorded', change: (line) => ({ ...line, pixelRatio: null }) },
  { name: 'pixel ratio 2 instead of the browser frames\'', change: (line) => ({ ...line, pixelRatio: 2 }) },
  { name: 'Android log missing (iOS only)', change: (line) => line, skipLog: 'android' },
  { name: 'iOS log missing (Android only)', change: (line) => line, skipLog: 'ios' },
  { name: 'exclusions no longer pinned', change: (line) => line, expectations: (old) => ({ ...old, excluded: {} }) },
]

export type SabotageResult = { name: string; failed: boolean; reasons: string[]; counts: string }

/**
 * Takes the logs `<dir>/<platform>.<renderer>.log` of a real run, writes a mutated copy per case into `<dir>/sabotage/<case>/`, judges
 * each with the same code the CI report step runs, and returns what happened. Every case but the control must fail.
 */
export function runSabotage(dir: string, renderer: string, expectations: Expectations): SabotageResult[] {
  const known = knownFor(expectations, renderer)
  const results: SabotageResult[] = []
  mutations.forEach((mutation, index) => {
    const caseDir = resolve(dir, 'sabotage', String(index + 1).padStart(2, '0'))
    mkdirSync(caseDir, { recursive: true })
    for (const platform of ['ios', 'android'] as const) {
      const source = resolve(dir, `${platform}.${renderer}.log`)
      const target = resolve(caseDir, `${platform}.${renderer}.log`)
      if (mutation.skipLog === platform) continue
      const lines = readFileSync(source, 'utf8').split('\n').flatMap((text) => {
        const at = text.indexOf('PARITY {')
        if (at < 0) return [text]
        const line = JSON.parse(text.slice(at + 'PARITY '.length)) as Line
        const changed = mutation.change(line, known[line.name]?.diffs[platform] !== undefined)
        return changed === undefined ? [] : [`${text.slice(0, at)}PARITY ${JSON.stringify(changed)}`]
      })
      writeFileSync(target, `${lines.join('\n')}\n`)
    }
    const used = mutation.expectations?.(expectations) ?? expectations
    const loaded = loadRuns({ renderers: [renderer], platforms: ['ios', 'android'], expectations: used, pathOf: (platform) => resolve(caseDir, `${platform}.${renderer}.log`) })
    const report = buildReport({ runs: loaded.runs, expectations: used, header: [], strict: true, supportRenderer: renderer, problems: loaded.problems, fixtureCount: allFixtures.length })
    const counts = Object.entries(report.counts).map(([key, c]) => `${key.split(':')[1]} pass ${c.pass} known ${c.known} regr ${c.regression} fixed ${c.fixed} missing ${c.missing}`).join('; ')
    writeFileSync(resolve(caseDir, 'report.md'), report.text)
    results.push({ name: mutation.name, failed: report.failed, reasons: report.reasons, counts: counts })
  })
  copyFileSync(resolve(dir, `ios.${renderer}.log`), resolve(dir, 'sabotage', 'README-source-log.txt'))
  return results
}
