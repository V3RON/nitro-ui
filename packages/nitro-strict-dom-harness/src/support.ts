import { blamedFeatures, featuresOf, type FeatureKey } from './features'
import { isKnown, type Expectations, type FixtureRow } from './expectations'
import { allFixtures } from './fixtures'
import type { Fixture, Platform } from './fixture'

export type SupportStatus = 'supported' | 'partial' | 'unsupported' | 'planned'
export type SupportEntry = { web: SupportStatus; ios: SupportStatus; android: SupportStatus; spec: string; notes?: string }
/** The schema milestone 01 writes to `packages/nitro-strict-dom/support.json`. The two must stay identical. */
export type SupportFile = { version: 1; entries: Record<string, SupportEntry> }

/** The spec number a layout feature belongs to. Every property the parity fixtures cover is in spec 07 today. */
export const layoutSpec = '07'

type Tally = { pass: number; fail: number; findings: Map<string, number> }

function tallyFor(map: Map<FeatureKey, Tally>, key: FeatureKey): Tally {
  let tally = map.get(key)
  if (tally === undefined) {
    tally = { pass: 0, fail: 0, findings: new Map() }
    map.set(key, tally)
  }
  return tally
}

/**
 * Per-platform status of every feature key, from judged rows.
 * - A matching fixture (verdict `pass` or `fixed`) counts for every feature it speaks for.
 * - A differing fixture (`known` or `regression`) counts against the features its finding blames (`blamedFeatures`), so one
 *   difference does not taint every property the fixture happens to set. A recorded difference without a finding counts for nothing.
 * - `supported`: it has matching fixtures and no differing one. `partial`: at least one differing fixture. `planned`: no fixture ran.
 */
export function tallyPlatform(rows: FixtureRow[], expectations: Expectations): Map<FeatureKey, Tally> {
  const map = new Map<FeatureKey, Tally>()
  for (const row of rows) {
    if (row.verdict === 'excluded' || row.verdict === 'missing') continue
    if (row.verdict === 'pass' || row.verdict === 'fixed') {
      for (const key of featuresOf(row.fixture)) tallyFor(map, key).pass++
      continue
    }
    const known = isKnown(expectations, row.fixture.name, row.platform)
    // A recorded difference with no finding is a property of the measurement (a control, a browser rounding quirk, a tolerance
    // the pixel grid cannot meet), not of a feature. It counts for no feature.
    if (known !== undefined && known.finding === null) continue
    const label = known === undefined || known.finding === null ? (known === undefined ? 'unexpected difference' : known.cause) : `finding ${known.finding}`
    for (const key of blamedFeatures(known?.finding ?? null, row.fixture)) {
      const tally = tallyFor(map, key)
      tally.fail++
      tally.findings.set(label, (tally.findings.get(label) ?? 0) + 1)
    }
  }
  return map
}

function statusOf(tally: Tally | undefined): SupportStatus {
  if (tally === undefined) return 'planned'
  if (tally.fail > 0) return 'partial'
  return tally.pass > 0 ? 'supported' : 'planned'
}

export type SupportInput = {
  /** Judged rows per platform. A platform that was not run is absent and keeps its previous status, or is `planned`. */
  rows: Partial<Record<Platform, FixtureRow[]>>
  expectations: Expectations
  /** Fixtures the browsers disagree on, per fixture name, at either pixel ratio. */
  browserExcluded: Set<string>
  /** A previous generated file, for platforms that were not run. */
  previous?: SupportFile
  fixtures?: Fixture[]
}

export function buildSupport(input: SupportInput): SupportFile {
  const fixtures = input.fixtures ?? allFixtures
  const tallies: Partial<Record<Platform, Map<FeatureKey, Tally>>> = {}
  for (const platform of ['ios', 'android'] as const) {
    const rows = input.rows[platform]
    if (rows !== undefined) tallies[platform] = tallyPlatform(rows, input.expectations)
  }
  const webTally = new Map<FeatureKey, { total: number; excluded: number }>()
  for (const fixture of fixtures) {
    for (const key of featuresOf(fixture)) {
      const entry = webTally.get(key) ?? { total: 0, excluded: 0 }
      entry.total++
      if (input.browserExcluded.has(fixture.name)) entry.excluded++
      webTally.set(key, entry)
    }
  }
  const entries: Record<string, SupportEntry> = {}
  for (const key of [...webTally.keys()].sort()) {
    const web = webTally.get(key)!
    const notes: string[] = []
    // The web is the reference. A disagreement between Chromium and WebKit in some fixture is a caveat, not a lack of support.
    const entry: SupportEntry = { web: 'supported', ios: 'planned', android: 'planned', spec: layoutSpec }
    if (web.excluded > 0) notes.push(`web: Chromium and WebKit disagree in ${web.excluded} of ${web.total} fixtures, which are left out of the counts`)
    for (const platform of ['ios', 'android'] as const) {
      const tally = tallies[platform]
      if (tally === undefined) {
        const old = input.previous?.entries[key]
        if (old !== undefined) entry[platform] = old[platform]
        continue
      }
      const one = tally.get(key)
      entry[platform] = statusOf(one)
      if (one !== undefined && one.findings.size > 0) {
        notes.push(`${platform}: ${[...one.findings].map(([label, count]) => `${label} in ${count} fixture${count === 1 ? '' : 's'}`).join(', ')}`)
      }
    }
    if (notes.length > 0) entry.notes = `Parity harness, ${notes.join('; ')}.`
    entries[key] = entry
  }
  return { version: 1, entries: entries }
}

const rank: Record<SupportStatus, number> = { unsupported: 0, partial: 1, supported: 2, planned: 3 }

/**
 * Merges generated statuses into a `support.json` written by milestone 01 (or an older generated file).
 * - A key only one file has is kept as it is.
 * - Per platform, `planned` in the generated file means "not measured here" and never overwrites. An old `planned` is replaced.
 *   An old `unsupported` stays (the compiler rejects it, nothing here can see that).
 * - Otherwise the worse of the two wins, so a caveat recorded by hand (`partial`, with its note) is not erased by fixtures
 *   that happen not to cover it. Pass `raise` to let a generated `supported` replace an old `partial`, for the run that follows a
 *   deliberate fix.
 * - The old `spec` stays (milestone 01 knows which spec owns a key). Notes of the old entry stay and the generated notes are
 *   appended, unless they are already there.
 */
export function mergeSupport(existing: SupportFile, generated: SupportFile, options: { raise?: boolean } = {}): SupportFile {
  if (existing.version !== 1) throw new Error(`Cannot merge into support.json version ${String(existing.version)}`)
  const entries: Record<string, SupportEntry> = { ...existing.entries }
  for (const [key, next] of Object.entries(generated.entries)) {
    const old = existing.entries[key]
    if (old === undefined) {
      entries[key] = next
      continue
    }
    const merged: SupportEntry = { web: old.web, ios: old.ios, android: old.android, spec: old.spec }
    for (const platform of ['web', 'ios', 'android'] as const) {
      const before = old[platform]
      const after = next[platform]
      if (after === 'planned' || before === 'unsupported') continue
      if (before === 'planned' || options.raise === true) merged[platform] = after
      else merged[platform] = rank[after] < rank[before] ? after : before
    }
    const notes = [old.notes, next.notes].filter((note): note is string => note !== undefined && note !== '')
    const unique = notes.filter((note, index) => !notes.slice(0, index).some((earlier) => earlier.includes(note)))
    if (unique.length > 0) merged.notes = unique.join(' ')
    entries[key] = merged
  }
  return { version: 1, entries: entries }
}
