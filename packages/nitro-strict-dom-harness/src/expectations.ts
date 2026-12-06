import type { Fixture, Platform } from './fixture'
import type { FixtureResult } from './compare'

/**
 * A recorded, expected difference from the browser. `finding` is the number in the table of spec 07, "Differs from CSS or is
 * missing". It is null for a difference that is by design (a web-only control) or not yet explained.
 */
export type Known = {
  finding: number | null
  /** Short label of the cause, for example `negative free space in space-around`. */
  cause: string
  /** Platforms where the difference is expected. Absent means both. A platform not listed is expected to match. */
  platforms?: Platform[]
}

export type Expectations = {
  version: 1
  /** Fixture name to its known difference. A fixture not listed is expected to match on every platform. */
  known: Record<string, Known>
}

export type Verdict =
  /** Expected to match and does. */
  | 'pass'
  /** Expected to differ and does. */
  | 'known'
  /** Expected to match and differs. This fails the run. */
  | 'regression'
  /** Expected to differ and matches: the engine or the renderer got better. Reported apart; update the expectations. */
  | 'fixed'
  | 'excluded'
  /** No frames came back for the fixture. Fails the run. */
  | 'missing'

export function isKnown(expectations: Expectations, name: string, platform: Platform): Known | undefined {
  const known = expectations.known[name]
  if (known === undefined) return undefined
  return known.platforms === undefined || known.platforms.includes(platform) ? known : undefined
}

export function verdictOf(expectations: Expectations, platform: Platform, result: FixtureResult): Verdict {
  if (result.outcome === 'excluded') return 'excluded'
  if (result.outcome === 'missing') return 'missing'
  const known = isKnown(expectations, result.name, platform) !== undefined
  if (result.outcome === 'match') return known ? 'fixed' : 'pass'
  return known ? 'known' : 'regression'
}

/** One fixture judged on one platform. */
export type FixtureRow = {
  fixture: Fixture
  platform: Platform
  result: FixtureResult
  verdict: Verdict
  /** Reads until the frames settled on device. */
  polls?: number
}
