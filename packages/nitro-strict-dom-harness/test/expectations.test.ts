import { describe, expect, test } from 'bun:test'
import { compareEnvelope, judge, type ReferenceFixture } from '../src/compare'
import { allowedChange, checkExclusions, emptyExpectations, exclusionCap, verdictOf, type Known } from '../src/expectations'
import type { Frames } from '../src/fixture'

const frame = (width: number, x = 0): Frames[string] => ({ x: x, y: 0, width: width, height: 10 })
const reference: ReferenceFixture = { chromium: { root: frame(100), a: frame(40), b: frame(40, 40) }, webkit: { root: frame(100), a: frame(40), b: frame(40, 40) }, browserMaxDelta: 0 }
// The recorded difference: node `b` is 30 px narrower than the browsers' 40 px (delta -30 on width).
const known: Record<string, Known> = { f: { finding: 4, cause: 'x', diffs: { ios: { b: { x: 0, y: 0, width: -30, height: 0 } } } } }
const run = (frames: Frames, platform: 'ios' | 'android' = 'ios') => verdictOf(known, platform, judge('f', reference, frames, 1), 1)
const same: Frames = { root: frame(100), a: frame(40), b: frame(10, 40) }

describe('verdictOf: a known difference is not a blanket waiver', () => {
  test('an unlisted fixture is expected to match', () => {
    const match = judge('g', reference, reference.chromium, 1)
    expect(verdictOf({}, 'ios', match, 1).verdict).toBe('pass')
    expect(verdictOf({}, 'ios', judge('g', reference, same, 1), 1).verdict).toBe('regression')
  })

  test('the recorded node differing by the recorded amount is known', () => {
    expect(run(same).verdict).toBe('known')
  })

  test('a recorded amount may move by max(1 px, 10%)', () => {
    expect(allowedChange(0.2)).toBe(1)
    expect(allowedChange(-30)).toBe(3)
    expect(run({ ...same, b: frame(12.9, 40) }).verdict).toBe('known')
    expect(run({ ...same, b: frame(13.5, 40) }).verdict).toBe('fixed')
  })

  test('a recorded node back within the tolerance on the other side of the browsers is fixed, not a regression', () => {
    // Android: -60 recorded, +0.1 now. The sign changed because of pixel rounding, the node matches.
    expect(run({ ...same, b: frame(40.1, 40) }).verdict).toBe('fixed')
  })

  test('another node differing fails, whatever the recorded node does', () => {
    const verdict = run({ ...same, a: frame(40, 5) })
    expect(verdict.verdict).toBe('regression')
    expect(verdict.reasons.join(' ')).toContain('a: differs by 5')
  })

  test('the recorded node growing beyond the allowed change fails', () => {
    const verdict = run({ ...same, b: frame(0, 40) })
    expect(verdict.verdict).toBe('regression')
    expect(verdict.reasons.join(' ')).toContain('b.width: recorded -30, now -40')
  })

  test('every number shifted by 300 px fails: the nodes that did not differ now do', () => {
    const shifted = Object.fromEntries(Object.entries(same).map(([id, rect]) => [id, { ...rect, x: rect.x + 300 }])) as Frames
    expect(run(shifted).verdict).toBe('regression')
  })

  test('a node that lost its frame, or has a zero size, fails', () => {
    expect(run({ root: frame(100) }).verdict).toBe('regression')
    const zero = Object.fromEntries(Object.keys(same).map((id) => [id, { x: 0, y: 0, width: 0, height: 0 }])) as Frames
    expect(run(zero).verdict).toBe('regression')
  })

  test('matching the browsers is a fix, as is moving toward them by more than the allowed change', () => {
    expect(run(reference.chromium).verdict).toBe('fixed')
    expect(run({ ...same, b: frame(30, 40) }).verdict).toBe('fixed')
  })

  test('a known difference on one platform does not excuse the other', () => {
    expect(run(same, 'android').verdict).toBe('regression')
  })

  test('excluded and missing stay apart from regressions and fixes', () => {
    const excluded = judge('f', { ...reference, webkit: { ...reference.webkit, a: frame(70) } }, same, 1)
    expect(verdictOf(known, 'ios', excluded, 1).verdict).toBe('excluded')
    expect(verdictOf(known, 'ios', judge('f', reference, undefined, 1), 1).verdict).toBe('missing')
  })

  test('a recorded node whose frame is not in the comparison is a regression', () => {
    const comparison = compareEnvelope({ root: frame(100) }, { root: frame(100) }, { root: frame(100) }, 1)
    expect(verdictOf(known, 'ios', { name: 'f', outcome: 'match', maxDelta: 0, boundary: false, comparison: comparison }, 1).verdict).toBe('regression')
  })
})

describe('exclusions are pinned and capped', () => {
  const expectations = { ...emptyExpectations(), excluded: { '3': ['a', 'b'] } }

  test('a pinned exclusion passes, an unpinned one fails, a stale pin fails', () => {
    expect(checkExclusions(expectations, { '3': ['a', 'b'] }, 481)).toEqual([])
    expect(checkExclusions(expectations, { '3': ['a', 'b', 'c'] }, 481).join(' ')).toContain('c is excluded at 3x')
    expect(checkExclusions(expectations, { '3': ['a'] }, 481).join(' ')).toContain('b is pinned as excluded')
    expect(checkExclusions(expectations, { '2.625': ['a'] }, 481).join(' ')).toContain('a is excluded at 2.625x')
  })

  test('at most 2% of the fixtures may be excluded, even when every one is pinned', () => {
    expect(exclusionCap(481)).toBe(9)
    const names = Array.from({ length: 10 }, (_, index) => `n${index}`)
    const errors = checkExclusions({ ...emptyExpectations(), excluded: { '3': names } }, { '3': names }, 481)
    expect(errors.join(' ')).toContain('10 fixtures are excluded at 3x; at most 9')
    expect(checkExclusions({ ...emptyExpectations(), excluded: { '3': names.slice(0, 9) } }, { '3': names.slice(0, 9) }, 481)).toEqual([])
  })
})
