import { formatDiffs } from '../compare'
import { checkExclusions, exclusionCap, isKnown, knownFor, type Expectations, type FixtureRow, type Verdict } from '../expectations'
import { rendererTolerance } from '../device/names'
import { platformDpr, type Platform } from '../fixture'
import { buildSupport, type SupportFile } from '../support'
import type { DeviceLog } from './results'
import { dprKey, loadExpected } from './results'

const verdicts: Verdict[] = ['pass', 'known', 'regression', 'fixed', 'excluded', 'missing']

export type RendererRun = {
  renderer: string
  rows: Partial<Record<Platform, FixtureRow[]>>
  logs: Partial<Record<Platform, DeviceLog>>
}

export type Report = {
  text: string
  /** True when anything makes the run fail: a problem with a log, an exclusion that is not pinned, a regression, a missing fixture, or (with `strict`) a fix. */
  failed: boolean
  /** Why it failed, one line each, for the exit message. */
  reasons: string[]
  /** Verdict counts by `<renderer>:<platform>`. */
  counts: Record<string, Record<Verdict, number>>
  /** The support table from `supportRenderer`'s rows, when that renderer was part of the run. */
  support: SupportFile | undefined
}

function table(header: string[], rows: string[][]): string {
  const all = [header, ...rows]
  const widths = header.map((_, column) => Math.max(...all.map((row) => (row[column] ?? '').length)))
  const line = (row: string[]) => `| ${row.map((cell, column) => cell.padEnd(widths[column]!)).join(' | ')} |`
  return [line(header), `|${widths.map((width) => '-'.repeat(width + 2)).join('|')}|`, ...rows.map(line)].join('\n')
}

function count(rows: FixtureRow[], verdict: Verdict): number {
  return rows.filter((row) => row.verdict === verdict).length
}

const round = (value: number) => Math.round(value * 1000) / 1000

export type ReportInput = {
  runs: RendererRun[]
  expectations: Expectations
  header: string[]
  /** Also list every value key, not only the property keys. */
  values?: boolean
  /** A fixture that is expected to differ and now matches fails the run. CI sets it. */
  strict?: boolean
  /** The renderer the support table comes from. */
  supportRenderer: string
  /** Problems found before judging (a missing or inconsistent log). Each one fails the run. */
  problems?: string[]
  fixtureCount: number
}

export function buildReport(input: ReportInput): Report {
  const out: string[] = ['# Parity report', '', ...input.header, '']
  const counts: Report['counts'] = {}
  const reasons: string[] = [...(input.problems ?? [])]

  // The browser frames each platform is compared with, and what was excluded from them.
  const dprs = new Set<number>()
  for (const run of input.runs) for (const platform of Object.keys(run.rows) as Platform[]) dprs.add(platformDpr[platform])
  const excludedByDpr: Record<string, string[]> = {}
  for (const dpr of dprs) excludedByDpr[dprKey(dpr)] = loadExpected(dpr).excluded
  reasons.push(...checkExclusions(input.expectations, excludedByDpr, input.fixtureCount))

  out.push('## Checks', '')
  out.push(`- Exclusions (the browsers disagree by more than 0.5 px): ${Object.entries(excludedByDpr).map(([dpr, names]) => `${names.length} at ${dpr}x`).join(', ')}; the cap is ${exclusionCap(input.fixtureCount)} (2% of ${input.fixtureCount}); each must be pinned in expectations.json`)
  out.push(`- Mode: ${input.strict === true ? 'strict (a fixed difference fails the run)' : 'default (a fixed difference is reported)'}`)
  out.push('', ...(reasons.length === 0 ? [] : ['### Problems (each fails the run)', '', ...reasons.map((reason) => `- ${reason}`), '']))

  const lists: string[] = []
  for (const run of input.runs) {
    const platforms = (['ios', 'android'] as const).filter((platform) => run.rows[platform] !== undefined)
    const known = knownFor(input.expectations, run.renderer)
    out.push(`## Renderer ${run.renderer}`, '', '### Totals', '')
    const totalRows: string[][] = []
    for (const platform of platforms) {
      const rows = run.rows[platform]!
      const c = Object.fromEntries(verdicts.map((verdict) => [verdict, count(rows, verdict)])) as Record<Verdict, number>
      counts[`${run.renderer}:${platform}`] = c
      const boundary = rows.filter((row) => row.result.boundary && row.verdict !== 'excluded').length
      totalRows.push([platform, `${rendererTolerance(run.renderer, platform)} px`, `${platformDpr[platform]}x`, String(rows.length), String(c.pass), String(c.known), String(c.regression), String(c.fixed), String(c.excluded), String(c.missing), String(boundary)])
      if (c.regression > 0) reasons.push(`${run.renderer} on ${platform}: ${c.regression} regressions`)
      if (c.missing > 0) reasons.push(`${run.renderer} on ${platform}: ${c.missing} fixtures without usable frames`)
      if (input.strict === true && c.fixed > 0) reasons.push(`${run.renderer} on ${platform}: ${c.fixed} fixtures were expected to differ and no longer do (strict): update expectations.json`)
    }
    out.push(table(['platform', 'tolerance', 'browser dpr', 'fixtures', 'pass', 'known difference', 'REGRESSION', 'fixed', 'excluded', 'missing', 'boundary'], totalRows), '')

    out.push('### Per group', '')
    const groups = [...new Set((run.rows[platforms[0] ?? 'ios'] ?? []).map((row) => row.fixture.group))]
    const groupRows = groups.map((group) => {
      const cells = [group]
      for (const platform of platforms) {
        const rows = run.rows[platform]!.filter((row) => row.fixture.group === group)
        const c = (verdict: Verdict) => count(rows, verdict)
        cells.push(`${rows.length - c('excluded')}`, `${c('pass')} / ${c('known')} / ${c('regression')} / ${c('fixed')}`)
      }
      return cells
    })
    out.push(table(['group', ...platforms.flatMap((platform) => [`${platform} n`, `${platform} pass / known / REGRESSION / fixed`])], groupRows), '')

    out.push('### Known differences by finding', '')
    const byFinding = new Map<string, Map<Platform, number>>()
    for (const platform of platforms) {
      for (const row of run.rows[platform]!) {
        if (row.verdict !== 'known') continue
        const entry = isKnown(known, row.fixture.name, platform)
        const label = entry === undefined ? 'none: unexplained' : entry.finding === null ? `none: ${entry.cause}` : `${entry.finding}: ${entry.cause}`
        const perPlatform = byFinding.get(label) ?? new Map<Platform, number>()
        perPlatform.set(platform, (perPlatform.get(platform) ?? 0) + 1)
        byFinding.set(label, perPlatform)
      }
    }
    out.push(
      table(['finding: cause', ...platforms], [...byFinding].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([label, perPlatform]) => [label, ...platforms.map((platform) => String(perPlatform.get(platform) ?? 0))])),
      '',
    )

    for (const platform of platforms) {
      const rows = run.rows[platform]!
      const regressions = rows.filter((row) => row.verdict === 'regression')
      if (regressions.length > 0) {
        lists.push(`### REGRESSIONS of ${run.renderer} on ${platform} (${regressions.length}): expected to match, or expected to differ as recorded, and do not`, '')
        for (const row of regressions) {
          lists.push(`#### ${row.fixture.name} (max ${round(row.result.maxDelta)})`, '', '```')
          for (const reason of row.reasons) lists.push(reason)
          if (row.result.comparison !== null && row.reasons.length === 0) lists.push(formatDiffs('browsers', row.result.comparison))
          lists.push('```', '')
        }
      }
      const fixed = rows.filter((row) => row.verdict === 'fixed')
      if (fixed.length > 0) lists.push(`### FIXED, ${run.renderer} on ${platform} (${fixed.length}): expected to differ, now match or differ less. Run \`expectations update\` to record it.`, '', ...fixed.map((row) => `- ${row.fixture.name}${row.reasons.length === 0 ? '' : `: ${row.reasons.join('; ')}`}`), '')
      const missing = rows.filter((row) => row.verdict === 'missing')
      if (missing.length > 0) {
        lists.push(`### MISSING, ${run.renderer} on ${platform} (${missing.length}): no usable frames came back`, '', ...missing.slice(0, 60).map((row) => `- ${row.fixture.name}: ${row.reasons.join('; ')}`), '')
        const failures = run.logs[platform]?.failures ?? []
        if (failures.length > 0) lists.push('Log lines naming failures:', '', '```', ...failures.slice(0, 40), '```', '')
      }
      const boundary = rows.filter((row) => row.result.boundary && row.verdict !== 'excluded')
      if (boundary.length > 0) lists.push(`### Boundary, ${run.renderer} on ${platform} (${boundary.length}): a number sits within 0.001 px of the ${rendererTolerance(run.renderer, platform)} px tolerance, so the verdict depends on the last digits`, '', ...boundary.map((row) => `- ${row.fixture.name} (${row.verdict}, max ${round(row.result.maxDelta)})`), '')
    }
  }

  // The support table is generated from one renderer.
  const supportRun = input.runs.find((run) => run.renderer === input.supportRenderer)
  let support: SupportFile | undefined
  if (supportRun !== undefined) {
    const browserExcluded = new Set(Object.values(excludedByDpr).flat())
    support = buildSupport({ rows: supportRun.rows, known: knownFor(input.expectations, supportRun.renderer), browserExcluded: browserExcluded })
    const entries = Object.entries(support.entries).filter(([key]) => input.values === true || key.startsWith('property:'))
    out.push(`## Per feature (from ${supportRun.renderer}; ${input.values === true ? 'properties and values' : 'properties; pass --values for values'})`, '', 'Status from the fixtures that speak for the feature: supported = all match, partial = some differ, planned = nothing measured. The web column stays planned: the harness compares plain DOM, not the web output of nitro-strict-dom.', '')
    out.push(table(['feature', 'web', 'ios', 'android', 'notes'], entries.map(([key, entry]) => [key, entry.web, entry.ios, entry.android, entry.notes ?? ''])), '')
  }

  const excluded = [...new Set(Object.values(excludedByDpr).flat())].sort()
  lists.push(`### Excluded: Chromium and WebKit disagree by more than 0.5 px (${excluded.length}, at either pixel ratio, all pinned in expectations.json)`, '', ...excluded.map((name) => `- ${name}`), '')
  out.push('## Details', '', ...lists)

  const failed = reasons.length > 0
  if (failed) out.push('### Why the run failed', '', ...reasons.map((reason) => `- ${reason}`), '')
  out.push(`Result: ${failed ? 'FAILED' : 'passed'}`)
  return { text: `${out.join('\n')}\n`, failed: failed, reasons: reasons, counts: counts, support: support }
}
