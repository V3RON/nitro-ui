import type { Known } from '../expectations'
import type { Fixture } from '../fixture'

/**
 * Assigns a finding number of spec 07 ("Differs from CSS or is missing") to a fixture that differs from the browser. Only used
 * when `expectations.json` is first seeded or when a new difference is accepted with `report --update-expectations`; after that
 * `expectations.json` is the record and this table is not consulted. Rules are by group and fixture name, in order; the first
 * match wins. The assignment follows the cause lists of spike 01 ("Findings" and "Follow-up after review").
 */
type Cause = Pick<Known, 'finding' | 'cause'>
type Rule = { test: (fixture: Fixture) => boolean; known: Cause }

const group = (...names: string[]) => (fixture: Fixture) => names.includes(fixture.group)
const name = (pattern: RegExp) => (fixture: Fixture) => pattern.test(fixture.name)

const rules: Rule[] = [
  { test: (fixture) => fixture.webResetWithoutMinSize === true, known: { finding: null, cause: 'web-only control: the browser without the reset differs by design' } },
  { test: group('finding-3', 'v2-finding-3'), known: { finding: 3, cause: 'justify-content space-* with negative free space' } },
  { test: name(/^v2-wrap\/wrap-space-(around|evenly)-overflowing-line$/), known: { finding: 3, cause: 'justify-content space-* with negative free space on a wrapped line' } },
  { test: group('finding-4'), known: { finding: 4, cause: 'shrink weighted by the border-box base size' } },
  { test: group('finding-11', 'v2-finding-11'), known: { finding: 11, cause: 'percent size or min/max resolved late or not at all' } },
  { test: group('finding-14'), known: { finding: 14, cause: 'aspect-ratio wins over stretch, or collapses to zero' } },
  { test: name(/^v3-text\/absolute-container-wide-children/), known: { finding: 20, cause: 'absolute container shrinks to fit below the minimum content width of unshrinkable children' } },
  { test: group('v3-text'), known: { finding: 20, cause: 'auto main size capped at the parent (text); on Android also text measurement that rounds to the pixel grid, 0.2 to 2.3 px' } },
  { test: name(/^v3-minmax\/(scroll-child-min-over-max|row-item-min-over-max|column-item-min-over-max|percent-min-over-max)/), known: { finding: 17, cause: 'min greater than max applies max' } },
  { test: name(/^v3-absolute\/auto-margin/), known: { finding: 18, cause: 'auto margins on an absolute child are ignored' } },
  { test: name(/^v3-absolute\/static-position/), known: { finding: 19, cause: 'static position of an absolute child ignores parent padding' } },
  { test: group('v3-shrink'), known: { finding: 4, cause: 'shrink weighted by the border-box base size' } },
  { test: name(/^v2-minmax\/min-greater-than-max/), known: { finding: 17, cause: 'min greater than max applies max' } },
  { test: name(/^v2-absolute\/auto-margin/), known: { finding: 18, cause: 'auto margins on an absolute child are ignored' } },
  { test: name(/^v2-absolute\/static-position/), known: { finding: 19, cause: 'static position of an absolute child ignores parent padding' } },
  { test: group('f20-column', 'f20-row', 'f20-cross', 'f20-overflow', 'f20-root'), known: { finding: 20, cause: 'auto main size capped at the parent' } },
  { test: name(/^v2-autosize\/wrap-row-auto-width/), known: { finding: 20, cause: 'auto-width wrapping container capped at the parent' } },
  { test: name(/^v2-nested\/auto-item-/), known: { finding: 20, cause: 'auto-size item capped at the parent' } },
  { test: group('rounding', 'v2-fractional', 'v2-tolerance'), known: { finding: 21, cause: 'iOS snaps frames to whole points' } },
]

export function findingOf(fixture: Fixture): Pick<Known, 'finding' | 'cause'> {
  for (const rule of rules) if (rule.test(fixture)) return { finding: rule.known.finding, cause: rule.known.cause }
  return { finding: null, cause: 'unclassified' }
}
