import { frameKeys, type Comparison, type FixtureResult } from './compare'
import type { Fixture, Platform, Rect } from './fixture'

/**
 * A recorded, expected difference from the browser. `finding` is the number in the table of spec 07, "Differs from CSS or is
 * missing". It is null for a difference that is by design (a web-only control) or not yet explained.
 */
export type Known = {
  finding: number | null
  /** Short label of the cause, for example `negative free space in space-around`. */
  cause: string
  /**
   * Per platform where the difference is expected, and per node that differs: the signed distance of each of its four numbers
   * from the browser envelope (the interval between Chromium and WebKit), in CSS px. A platform not listed is expected to match.
   * The record is what keeps a known difference from being a blanket waiver: a node that is not listed must match, and a listed
   * node must stay within {@link allowedChange} of what is recorded.
   */
  diffs: Partial<Record<Platform, Record<string, Rect>>>
}

/** What is expected of one renderer. `View` and `html.*` are judged side by side and differ in what they get wrong. */
export type RendererExpectations = {
  /** Fixture name to its known difference. A fixture not listed is expected to match on every platform. */
  known: Record<string, Known>
}

export type Expectations = {
  version: 2
  /**
   * Fixtures the browsers disagree on (by more than 0.5 px), per browser pixel ratio. A fixture the browser runner excludes
   * and that is not listed here fails the run, and so does a listed one that is no longer excluded. At most 2% of the
   * fixtures may be excluded ({@link exclusionCap}).
   */
  excluded: Record<string, string[]>
  renderers: Record<string, RendererExpectations>
}

/** The most fixtures that may be excluded, as a fraction of all fixtures. */
export const maxExcludedFraction = 0.02

export function exclusionCap(fixtureCount: number): number {
  return Math.floor(fixtureCount * maxExcludedFraction)
}

export function emptyExpectations(): Expectations {
  return { version: 2, excluded: {}, renderers: {} }
}

export function knownFor(expectations: Expectations, renderer: string): Record<string, Known> {
  return expectations.renderers[renderer]?.known ?? {}
}

export function platformsOf(known: Known): Platform[] {
  return (['ios', 'android'] as const).filter((platform) => known.diffs[platform] !== undefined)
}

export type Verdict =
  /** Expected to match and does. */
  | 'pass'
  /** Expected to differ, differs in the recorded nodes and by the recorded amounts. */
  | 'known'
  /** Expected to match and differs, or expected to differ and differs elsewhere or by another amount. This fails the run. */
  | 'regression'
  /** Expected to differ and no longer does, wholly or in some recorded node. Reported apart; fails under `--strict`. Update the expectations. */
  | 'fixed'
  | 'excluded'
  /** No usable frames came back for the fixture. Fails the run. */
  | 'missing'

/** The known difference of a fixture on a platform, or undefined when it is expected to match there. */
export function isKnown(known: Record<string, Known>, name: string, platform: Platform): Known | undefined {
  const entry = known[name]
  return entry?.diffs[platform] === undefined ? undefined : entry
}

/** How far a recorded number may move: the larger of 1 px and 10% of the recorded distance. */
export function allowedChange(recorded: number): number {
  return Math.max(1, Math.abs(recorded) * 0.1)
}

export type KnownCheck = {
  /** Reasons the run must fail: a node that differs and was not recorded, or a recorded node that moved or grew. */
  worse: string[]
  /** Recorded nodes that moved toward the browsers by more than the allowed change. */
  better: string[]
}

const round = (value: number) => Math.round(value * 1000) / 1000

/** Compares what a device measured with the recorded known difference of the fixture on this platform. */
export function checkKnown(recorded: Record<string, Rect>, comparison: Comparison, tolerance: number): KnownCheck {
  const worse: string[] = []
  const better: string[] = []
  for (const [id, node] of Object.entries(comparison.nodes)) {
    const before = recorded[id]
    if (node.delta === null) {
      worse.push(`${id}: ${node.invalid ?? 'no frame'}`)
      continue
    }
    if (before === undefined) {
      if (node.max > tolerance + 1e-9) worse.push(`${id}: differs by ${round(node.max)} px and is not recorded as differing`)
      continue
    }
    for (const key of frameKeys) {
      const was = before[key]
      const now = node.delta[key]
      if (Math.abs(now - was) <= allowedChange(was)) continue
      // Closer to the browsers on the same side, or all the way back within the tolerance of them (a difference of rounding noise
      // can sit on the other side of the browsers' envelope: -60 recorded, +0.1 now on Android): an improvement. Anything else is a change.
      if (Math.abs(now) <= tolerance + 1e-9 || (Math.abs(now) < Math.abs(was) && now * was >= 0)) better.push(`${id}.${key}: ${round(was)} is now ${round(now)}`)
      else worse.push(`${id}.${key}: recorded ${round(was)}, now ${round(now)}`)
    }
  }
  for (const id of Object.keys(recorded)) if (comparison.nodes[id] === undefined) worse.push(`${id}: recorded, but no frame came back`)
  return { worse: worse, better: better }
}

export type Judged = { verdict: Verdict; reasons: string[] }

export function verdictOf(known: Record<string, Known>, platform: Platform, result: FixtureResult, tolerance: number): Judged {
  if (result.outcome === 'excluded') return { verdict: 'excluded', reasons: [] }
  if (result.outcome === 'missing') return { verdict: 'missing', reasons: result.reason === undefined ? [] : [result.reason] }
  const comparison = result.comparison!
  const entry = isKnown(known, result.name, platform)
  if (entry === undefined) return { verdict: result.outcome === 'match' ? 'pass' : 'regression', reasons: [] }
  const check = checkKnown(entry.diffs[platform]!, comparison, tolerance)
  if (check.worse.length > 0) return { verdict: 'regression', reasons: check.worse.map((reason) => `known difference changed: ${reason}`) }
  if (result.outcome === 'match' || check.better.length > 0) return { verdict: 'fixed', reasons: check.better }
  return { verdict: 'known', reasons: [] }
}

/** One fixture judged on one platform by one renderer. */
export type FixtureRow = {
  fixture: Fixture
  platform: Platform
  renderer: string
  result: FixtureResult
  verdict: Verdict
  /** Why: the changes that make a known difference a regression or a fix. */
  reasons: string[]
  /** The tolerance used. */
  tolerance: number
  /** Reads until the frames settled on device. */
  polls?: number
}

export type ExclusionCheck = { errors: string[] }

/**
 * An exclusion is not a way to make a fixture pass, so it has to be pinned: every fixture the browser runner excluded must be
 * listed in `expectations.json` for that pixel ratio, a listed one that is no longer excluded must be removed, and at most
 * 2% of the fixtures may be excluded.
 */
export function checkExclusions(expectations: Expectations, excludedByDpr: Record<string, string[]>, fixtureCount: number): string[] {
  const errors: string[] = []
  const cap = exclusionCap(fixtureCount)
  for (const [dpr, names] of Object.entries(excludedByDpr)) {
    const pinned = new Set(expectations.excluded[dpr] ?? [])
    for (const name of names) if (!pinned.has(name)) errors.push(`${name} is excluded at ${dpr}x (the browsers disagree) and is not listed in expectations.json "excluded"["${dpr}"]`)
    for (const name of pinned) if (!names.includes(name)) errors.push(`${name} is pinned as excluded at ${dpr}x but the browsers no longer disagree on it: remove it from expectations.json`)
    if (names.length > cap) errors.push(`${names.length} fixtures are excluded at ${dpr}x; at most ${cap} (2% of ${fixtureCount}) may be`)
  }
  return errors
}
