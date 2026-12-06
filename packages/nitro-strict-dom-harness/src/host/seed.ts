import { emptyExpectations, type Expectations, type FixtureRow, type Known } from '../expectations'
import type { Platform, Rect } from '../fixture'
import { findingOf } from './findings'

const round = (value: number) => Math.round(value * 1000) / 1000
const roundRect = (rect: Rect): Rect => ({ x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) })

/** The record of one platform's difference: for each node beyond tolerance, its signed distance from the browser envelope. */
function recordOf(row: FixtureRow): Record<string, Rect> {
  const diffs: Record<string, Rect> = {}
  for (const diff of row.result.comparison?.diffs ?? []) {
    if (diff.delta === null) throw new Error(`${row.fixture.name} on ${row.platform}: ${diff.id} has no frame (${diff.invalid ?? 'missing'}), so its difference cannot be recorded as an expectation`)
    diffs[diff.id] = roundRect(diff.delta)
  }
  return diffs
}

/**
 * Builds the expected-difference record of one renderer from judged rows.
 * - `seed`: every row that differs, on any platform, becomes a known difference, with the finding that `findingOf` assigns.
 *   Used for the first complete run and after a deliberate reset.
 * - `update`: keeps the old record and re-records the platforms of every row that differs (a deliberate acceptance of a new or
 *   changed difference), and drops the platforms of rows that now match. Reviewed in the diff of `expectations.json` like any other change.
 * The `excluded` pins are not touched here: they follow the browser files (`pinExclusions`).
 */
export function seedExpectations(rows: FixtureRow[], renderer: string, old: Expectations, mode: 'seed' | 'update'): Expectations {
  const known: Record<string, Known> = mode === 'update' ? structuredClone(old.renderers[renderer]?.known ?? {}) : {}
  for (const row of rows) {
    if (row.verdict === 'excluded' || row.verdict === 'missing') continue
    const name = row.fixture.name
    if (row.result.outcome === 'diff') {
      const found = findingOf(row.fixture)
      const existing = known[name]
      const diffs: Known['diffs'] = { ...(existing?.diffs ?? {}), [row.platform]: recordOf(row) }
      known[name] = { finding: existing?.finding ?? found.finding, cause: existing?.cause ?? found.cause, diffs: sortPlatforms(diffs) }
    } else if (mode === 'update') {
      const existing = known[name]
      if (existing === undefined || existing.diffs[row.platform] === undefined) continue
      const { [row.platform]: _gone, ...left } = existing.diffs
      if (Object.keys(left).length === 0) delete known[name]
      else known[name] = { ...existing, diffs: left }
    }
  }
  const sorted = Object.fromEntries(Object.entries(known).sort(([a], [b]) => a.localeCompare(b)))
  return { ...old, version: 2, renderers: { ...old.renderers, [renderer]: { known: sorted } } }
}

function sortPlatforms(diffs: Known['diffs']): Known['diffs'] {
  const result: Known['diffs'] = {}
  for (const platform of ['ios', 'android'] as const satisfies Platform[]) if (diffs[platform] !== undefined) result[platform] = diffs[platform]
  return result
}

/** Replaces the pinned exclusions with what the browser runner excluded, for the pixel ratios given. */
export function pinExclusions(old: Expectations, excludedByDpr: Record<string, string[]>): Expectations {
  return { ...old, excluded: { ...old.excluded, ...Object.fromEntries(Object.entries(excludedByDpr).map(([dpr, names]) => [dpr, [...names].sort()])) } }
}

export { emptyExpectations }
