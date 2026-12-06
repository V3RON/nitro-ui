import { formatDiffs } from '../compare'
import { isKnown, type Expectations, type Verdict } from '../expectations'
import { platformDpr, platformTolerance, type Platform } from '../fixture'
import { buildSupport, type SupportFile, type SupportStatus } from '../support'
import type { FixtureRow } from '../expectations'
import type { DeviceLog } from './results'
import { loadExpected } from './results'

const verdicts: Verdict[] = ['pass', 'known', 'regression', 'fixed', 'excluded', 'missing']

export type Report = {
  text: string
  /** True when a regression or a missing fixture exists on a platform that was run. */
  failed: boolean
  counts: Record<Platform, Record<Verdict, number> | undefined>
  support: SupportFile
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

function symbol(status: SupportStatus): string {
  return status
}

export type ReportInput = {
  rows: Partial<Record<Platform, FixtureRow[]>>
  logs: Partial<Record<Platform, DeviceLog>>
  expectations: Expectations
  header: string[]
  /** Also list every value key, not only the property keys. */
  values?: boolean
  previousSupport?: SupportFile
}

export function buildReport(input: ReportInput): Report {
  const platforms = (['ios', 'android'] as const).filter((platform) => input.rows[platform] !== undefined)
  const out: string[] = ['# Parity report', '', ...input.header, '']
  const counts: Report['counts'] = { ios: undefined, android: undefined }

  const browserExcluded = new Set<string>()
  for (const dpr of new Set(Object.values(platformDpr))) for (const name of loadExpected(dpr).excluded) browserExcluded.add(name)

  // Totals.
  out.push('## Totals', '')
  const totalRows: string[][] = []
  for (const platform of platforms) {
    const rows = input.rows[platform]!
    const c = Object.fromEntries(verdicts.map((verdict) => [verdict, count(rows, verdict)])) as Record<Verdict, number>
    counts[platform] = c
    const boundary = rows.filter((row) => row.result.boundary && row.verdict !== 'excluded').length
    totalRows.push([platform, `${platformTolerance[platform]} px`, `${platformDpr[platform]}x`, String(rows.length), String(c.pass), String(c.known), String(c.regression), String(c.fixed), String(c.excluded), String(c.missing), String(boundary)])
  }
  out.push(table(['platform', 'tolerance', 'browser dpr', 'fixtures', 'pass', 'known difference', 'REGRESSION', 'fixed', 'excluded', 'missing', 'boundary'], totalRows), '')

  // Per group.
  out.push('## Per group', '')
  const groups = [...new Set((input.rows[platforms[0] ?? 'ios'] ?? []).map((row) => row.fixture.group))]
  const groupRows = groups.map((group) => {
    const cells = [group]
    for (const platform of platforms) {
      const rows = input.rows[platform]!.filter((row) => row.fixture.group === group)
      const c = (verdict: Verdict) => count(rows, verdict)
      cells.push(`${rows.length - c('excluded')}`, `${c('pass')} / ${c('known')} / ${c('regression')} / ${c('fixed')}`)
    }
    return cells
  })
  out.push(table(['group', ...platforms.flatMap((platform) => [`${platform} n`, `${platform} pass / known / REGRESSION / fixed`])], groupRows), '')

  // Per finding.
  out.push('## Known differences by finding', '')
  const byFinding = new Map<string, Map<Platform, number>>()
  for (const platform of platforms) {
    for (const row of input.rows[platform]!) {
      if (row.verdict !== 'known') continue
      const known = isKnown(input.expectations, row.fixture.name, platform)
      const label = known?.finding === null || known === undefined ? `none: ${known?.cause ?? 'unexplained'}` : `${known.finding}: ${known.cause}`
      const entry = byFinding.get(label) ?? new Map<Platform, number>()
      entry.set(platform, (entry.get(platform) ?? 0) + 1)
      byFinding.set(label, entry)
    }
  }
  out.push(
    table(['finding: cause', ...platforms], [...byFinding].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([label, entry]) => [label, ...platforms.map((platform) => String(entry.get(platform) ?? 0))])),
    '',
  )

  // Per feature.
  const support = buildSupport({ rows: input.rows, expectations: input.expectations, browserExcluded: browserExcluded, previous: input.previousSupport })
  const entries = Object.entries(support.entries).filter(([key]) => input.values === true || key.startsWith('property:'))
  out.push(`## Per feature (${input.values === true ? 'properties and values' : 'properties; pass --values for values'})`, '', 'Status from the fixtures that speak for the feature: supported = all match, partial = some differ, planned = nothing measured.', '')
  out.push(table(['feature', 'web', ...(['ios', 'android'] as const).map((platform) => platform), 'notes'], entries.map(([key, entry]) => [key, symbol(entry.web), symbol(entry.ios), symbol(entry.android), entry.notes ?? ''])), '')

  // Regressions, fixes, boundary, excluded, missing.
  const lists: string[] = []
  for (const platform of platforms) {
    const rows = input.rows[platform]!
    const regressions = rows.filter((row) => row.verdict === 'regression')
    if (regressions.length > 0) {
      lists.push(`### REGRESSIONS on ${platform} (${regressions.length}): expected to match, differ`, '')
      for (const row of regressions) {
        lists.push(`#### ${row.fixture.name} (max ${Math.round(row.result.maxDelta * 1000) / 1000})`, '', '```')
        if (row.result.chromium !== null) lists.push(formatDiffs('chromium', row.result.chromium))
        if (row.result.webkit !== null && !row.result.webkit.ok) lists.push(formatDiffs('webkit', row.result.webkit))
        lists.push('```', '')
      }
    }
    const fixed = rows.filter((row) => row.verdict === 'fixed')
    if (fixed.length > 0) lists.push(`### FIXED on ${platform} (${fixed.length}): expected to differ, now match. Run \`report --update-expectations\` to record it.`, '', ...fixed.map((row) => `- ${row.fixture.name}`), '')
    const missing = rows.filter((row) => row.verdict === 'missing')
    if (missing.length > 0) {
      lists.push(`### MISSING on ${platform} (${missing.length}): no frames came back`, '', ...missing.map((row) => `- ${row.fixture.name}`), '')
      const failures = input.logs[platform]?.failures ?? []
      if (failures.length > 0) lists.push('Log lines naming failures:', '', '```', ...failures.slice(0, 40), '```', '')
    }
    const boundary = rows.filter((row) => row.result.boundary && row.verdict !== 'excluded')
    if (boundary.length > 0) lists.push(`### Boundary on ${platform} (${boundary.length}): a number sits within 0.001 px of the ${platformTolerance[platform]} px tolerance, so the verdict depends on the last digits`, '', ...boundary.map((row) => `- ${row.fixture.name} (${row.verdict}, max ${Math.round(row.result.maxDelta * 1000) / 1000})`), '')
  }
  const excluded = [...browserExcluded].sort()
  lists.push(`### Excluded: Chromium and WebKit disagree by more than 0.5 px (${excluded.length}, at either pixel ratio)`, '', ...excluded.map((name) => `- ${name}`), '')
  out.push('## Details', '', ...lists)

  const failed = platforms.some((platform) => (counts[platform]?.regression ?? 0) > 0 || (counts[platform]?.missing ?? 0) > 0)
  out.push(`Result: ${failed ? 'FAILED' : 'passed'}`)
  return { text: `${out.join('\n')}\n`, failed: failed, counts: counts, support: support }
}
