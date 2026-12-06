import type { Expectations, FixtureRow, Known } from '../expectations'
import type { Platform } from '../fixture'
import { findingOf } from './findings'


/**
 * Builds the expected-difference record from judged rows.
 * - `seed`: every row that differs, on any platform, becomes a known difference. Used once, from the first complete run.
 * - `update`: keeps the old record, adds the rows that now differ (a deliberate acceptance of a new difference), and removes
 *   the platforms of rows that were fixed. Reviewed in the diff of `expectations.json` like any other change.
 */
export function seedExpectations(rows: FixtureRow[], old: Expectations, mode: 'seed' | 'update'): Expectations {
  const platformsByName = new Map<string, Set<Platform>>()
  const removals = new Map<string, Set<Platform>>()
  for (const row of rows) {
    if (row.verdict === 'excluded' || row.verdict === 'missing') continue
    const differs = row.result.outcome === 'diff'
    const bucket = differs ? platformsByName : removals
    if (!differs && !(mode === 'update' && row.verdict === 'fixed')) continue
    const set = bucket.get(row.fixture.name) ?? new Set<Platform>()
    set.add(row.platform)
    bucket.set(row.fixture.name, set)
  }
  const known: Record<string, Known> = mode === 'update' ? structuredClone(old.known) : {}
  for (const [name, platforms] of platformsByName) {
    const row = rows.find((candidate) => candidate.fixture.name === name)!
    const found = findingOf(row.fixture)
    const existing = known[name]
    const merged = new Set<Platform>([...(existing?.platforms ?? (existing === undefined ? [] : (['ios', 'android'] as const))), ...platforms])
    known[name] = { finding: existing?.finding ?? found.finding, cause: existing?.cause ?? found.cause, platforms: [...merged].sort() }
  }
  for (const [name, platforms] of removals) {
    const existing = known[name]
    if (existing === undefined) continue
    const left = (existing.platforms ?? (['ios', 'android'] as const)).filter((platform) => !platforms.has(platform))
    if (left.length === 0) delete known[name]
    else known[name] = { ...existing, platforms: left }
  }
  const sorted = Object.fromEntries(Object.entries(known).sort(([a], [b]) => a.localeCompare(b)))
  // A known difference on every platform that was ever measured is written without a platform list, for readability.
  for (const entry of Object.values(sorted)) if (entry.platforms?.length === 2) delete entry.platforms
  return { version: 1, known: sorted }
}
