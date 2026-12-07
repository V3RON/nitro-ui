import { blamedFeatures, featuresOf, type FeatureKey } from './features'
import { isKnown, type FixtureRow, type Known } from './expectations'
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
export function tallyPlatform(rows: FixtureRow[], known: Record<string, Known>): Map<FeatureKey, Tally> {
  const map = new Map<FeatureKey, Tally>()
  for (const row of rows) {
    if (row.verdict === 'excluded' || row.verdict === 'missing') continue
    if (row.verdict === 'pass' || row.verdict === 'fixed') {
      for (const key of featuresOf(row.fixture)) tallyFor(map, key).pass++
      continue
    }
    const entry = isKnown(known, row.fixture.name, row.platform)
    // A recorded difference with no finding is a property of the measurement (a control, a browser rounding quirk, a tolerance
    // the pixel grid cannot meet), not of a feature. It counts for no feature.
    if (entry !== undefined && entry.finding === null) continue
    const label = entry === undefined || entry.finding === null ? (entry === undefined ? 'unexpected difference' : entry.cause) : `finding ${entry.finding}`
    for (const key of blamedFeatures(entry?.finding ?? null, row.fixture)) {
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
  /** The known differences of the renderer the table is generated from. */
  known: Record<string, Known>
  /** Fixtures the browsers disagree on, per fixture name, at either pixel ratio. */
  browserExcluded: Set<string>
  /**
   * The web run of `nitro-strict-dom`'s web target (react-dom and StyleX, `parity web`): per fixture, whether its frames equal the
   * plain-DOM frames. The `web` column comes from here and from nowhere else. Absent: the column stays `planned` (or the previous one).
   */
  web?: { fixtures: Record<string, { ok: boolean }> }
  /** A previous generated file, for platforms that were not run. */
  previous?: SupportFile
  fixtures?: Fixture[]
}

export function buildSupport(input: SupportInput): SupportFile {
  const fixtures = input.fixtures ?? allFixtures
  const tallies: Partial<Record<Platform, Map<FeatureKey, Tally>>> = {}
  for (const platform of ['ios', 'android'] as const) {
    const rows = input.rows[platform]
    if (rows !== undefined) tallies[platform] = tallyPlatform(rows, input.known)
  }
  // Per feature: how many fixtures speak for it, and how many of those differ in the web run.
  const webTally = new Map<FeatureKey, { total: number; failing: number }>()
  for (const fixture of fixtures) {
    const result = input.web?.fixtures[fixture.name]
    for (const key of featuresOf(fixture)) {
      const entry = webTally.get(key) ?? { total: 0, failing: 0 }
      entry.total++
      if (result !== undefined && !result.ok) entry.failing++
      webTally.set(key, entry)
    }
  }
  const entries: Record<string, SupportEntry> = {}
  for (const key of [...webTally.keys()].sort()) {
    const notes: string[] = []
    // The `web` column is the web output of `nitro-strict-dom` (react-dom, StyleX), compared with plain DOM: only `parity web` can
    // say it. Without a web run it stays `planned`, or what the file had.
    const entry: SupportEntry = { web: 'planned', ios: 'planned', android: 'planned', spec: layoutSpec }
    const web = webTally.get(key)
    if (input.web !== undefined && web !== undefined) {
      entry.web = web.failing > 0 ? 'partial' : 'supported'
      if (web.failing > 0) notes.push(`web: ${web.failing} fixture${web.failing === 1 ? '' : 's'} differ from plain DOM`)
    } else if (input.previous?.entries[key] !== undefined) entry.web = input.previous.entries[key].web
    // Where Chromium and WebKit disagree is listed in the report's Excluded section, not in support.json.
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
 * What the harness wrote into `support.json` the last time the `support` step ran, so the next run can tell a status it wrote
 * (and may rewrite, up or down) from one a person recorded by hand (which only a deliberate `--raise <key>` replaces).
 * Lives next to the harness, in `support.written.json`.
 */
export type WrittenFile = {
  version: 1
  entries: Record<string, { ios?: SupportStatus; android?: SupportStatus; web?: SupportStatus; /** The note the harness appended, so a rerun replaces it. */ note?: string }>
}

export const emptyWritten = (): WrittenFile => ({ version: 1, entries: {} })

export type MergeOptions = {
  /** Keys for which a generated status replaces a status recorded by hand, also when it is better (after a deliberate fix). */
  raise?: string[]
  written?: WrittenFile
}

export type MergeResult = { support: SupportFile; written: WrittenFile; changed: string[] }

/**
 * Merges generated statuses into a `support.json` written by milestone 01 (or an older generated file). Run only by the `support`
 * step, after a passing run.
 * - A key only one file has is kept as it is (a new generated key is added).
 * - Per platform, `planned` in the generated file means "not measured here" and never overwrites. The old `unsupported` stays
 *   (the compiler rejects it; nothing here can see that).
 * - A status the harness wrote last time (it equals the one in `written`) is the harness's own: the new generated status replaces it, better
 *   or worse, so a `partial` from an earlier bad run does not stick after a clean run.
 * - A status recorded by hand is only ever lowered: the worse of the two wins, so a caveat written by hand (`partial`, with its note)
 *   is not erased by fixtures that happen not to cover it. `raise: [key]` lets the generated status replace it for that key only.
 * - The old `spec` stays. A note the harness wrote last time is replaced by the new one, never appended to it; notes written
 *   by hand stay.
 */
export function mergeSupport(existing: SupportFile, generated: SupportFile, options: MergeOptions = {}): MergeResult {
  if (existing.version !== 1) throw new Error(`Cannot merge into support.json version ${String(existing.version)}`)
  const raise = new Set(options.raise ?? [])
  const written: WrittenFile = (JSON.parse(JSON.stringify(options.written ?? emptyWritten())) as WrittenFile)
  const entries: Record<string, SupportEntry> = { ...existing.entries }
  const changed: string[] = []
  for (const key of raise) if (existing.entries[key] === undefined && generated.entries[key] === undefined) throw new Error(`--raise ${key}: no such key in support.json or in the generated file`)
  for (const [key, next] of Object.entries(generated.entries)) {
    const old = existing.entries[key]
    const mine = written.entries[key] ?? {}
    if (old === undefined) {
      entries[key] = next
      written.entries[key] = { ...Object.fromEntries((['web', 'ios', 'android'] as const).filter((platform) => next[platform] !== 'planned').map((platform) => [platform, next[platform]])), ...(next.notes === undefined ? {} : { note: next.notes }) }
      changed.push(key)
      continue
    }
    const merged: SupportEntry = { web: old.web, ios: old.ios, android: old.android, spec: old.spec }
    const wrote: NonNullable<WrittenFile['entries'][string]> = { ...mine }
    for (const platform of ['web', 'ios', 'android'] as const) {
      const before = old[platform]
      const after = next[platform]
      if (after === 'planned' || before === 'unsupported') continue
      const ownStatus = mine[platform] === before
      const replaces = before === 'planned' || ownStatus || raise.has(key)
      if (replaces) merged[platform] = after
      else merged[platform] = rank[after] < rank[before] ? after : before
      // The harness owns a status it replaced or lowered. A status recorded by hand that happens to equal the generated one stays the person's.
      if (replaces || rank[after] < rank[before]) wrote[platform] = after
      else delete wrote[platform]
    }
    // The old note minus the one the harness wrote, plus the new harness note.
    let kept = old.notes ?? ''
    if (mine.note !== undefined) kept = kept.replace(mine.note, '').replace(/\s{2,}/g, ' ').trim()
    const notes = [kept, next.notes ?? ''].filter((note) => note !== '')
    if (notes.length > 0) merged.notes = notes.join(' ')
    if (next.notes !== undefined) wrote.note = next.notes
    else delete wrote.note
    entries[key] = merged
    if (Object.keys(wrote).length > 0) written.entries[key] = wrote
    else delete written.entries[key]
    if (JSON.stringify(merged) !== JSON.stringify(old)) changed.push(key)
  }
  return { support: { version: 1, entries: entries }, written: written, changed: changed }
}
