import { describe, expect, test } from 'bun:test'
import { boundaryBand, compareEnvelope, compareFrames, invalidFrame, judge, type ReferenceFixture } from '../src/compare'
import type { Frames } from '../src/fixture'

const frames = (width: number): Frames => ({ a: { x: 0, y: 0, width: width, height: 10 } })
const raw = (value: unknown) => ({ a: value }) as unknown as Frames

describe('compareFrames', () => {
  test('a difference of exactly the tolerance passes and is flagged as a boundary result', () => {
    const result = compareFrames(frames(100), frames(100.5), 0.5)
    expect(result.ok).toBe(true)
    expect(result.boundary).toBe(true)
  })

  test('rounding noise in the last digits does not flip the verdict', () => {
    expect(compareFrames(frames(100), frames(100.5000000000001), 0.5).ok).toBe(true)
    expect(compareFrames(frames(100), frames(100.502), 0.5).ok).toBe(false)
  })

  test('a result within the band of the tolerance on the failing side is a boundary result too', () => {
    const result = compareFrames(frames(100), frames(100 + 0.5 + boundaryBand / 2), 0.5)
    expect(result.boundary).toBe(true)
  })

  test('iOS tolerance of 1 px accepts whole-point snapping and rejects a real difference', () => {
    expect(compareFrames(frames(83.656), frames(84), 1).ok).toBe(true)
    expect(compareFrames(frames(100), frames(108), 1).ok).toBe(false)
  })

  test('a missing element is a difference', () => {
    const result = compareFrames({ a: { x: 0, y: 0, width: 1, height: 10 }, b: { x: 0, y: 0, width: 1, height: 1 } }, frames(1), 0.5)
    expect(result.ok).toBe(false)
    expect(result.diffs.map((diff) => diff.id)).toEqual(['b'])
  })
})

describe('frames that are not rectangles of finite numbers are rejected, not passed', () => {
  // `NaN > tolerance` is false, so a comparator that only asks "is it beyond tolerance" passes every one of these.
  const bad: [string, unknown][] = [
    ['NaN in width', { x: 0, y: 0, width: NaN, height: 10 }],
    ['NaN in every number', { x: NaN, y: NaN, width: NaN, height: NaN }],
    ['an empty object, which is what a frame of undefineds serialises to', {}],
    ['null', null],
    ['a missing y', { x: 0, width: 100, height: 10 }],
    ['an infinity', { x: 0, y: 0, width: Infinity, height: 10 }],
    ['a number as a string', { x: 0, y: 0, width: '100', height: 10 }],
    ['a number serialised as null by JSON', { x: 0, y: 0, width: null, height: 10 }],
  ]
  for (const [label, frame] of bad) {
    test(label, () => {
      expect(invalidFrame(frame)).not.toBeNull()
      const asActual = compareFrames(frames(100), raw(frame), 0.5)
      expect(asActual.ok).toBe(false)
      expect(asActual.maxDelta).toBe(Infinity)
      expect(asActual.diffs[0]!.invalid).toBeString()
      // The reference side is checked too: a corrupt committed frame cannot make everything pass.
      expect(compareFrames(raw(frame), frames(100), 0.5).ok).toBe(false)
      expect(compareEnvelope(frames(100), raw(frame), frames(100), 0.5).ok).toBe(false)
    })
  }

  test('a frame set that is empty on both sides is not a pass', () => {
    expect(compareFrames({}, {}, 0.5).ok).toBe(false)
  })

  test('an actual set of {} frames fails every node', () => {
    const many: Frames = { a: { x: 0, y: 0, width: 1, height: 1 }, b: { x: 0, y: 0, width: 1, height: 1 }, c: { x: 0, y: 0, width: 1, height: 1 } }
    const empties = Object.fromEntries(Object.keys(many).map((id) => [id, {}])) as unknown as Frames
    expect(compareFrames(many, empties, 0.5).diffs.length).toBe(3)
  })

  test('judge reports such frames as missing, also for a fixture whose browsers disagree', () => {
    const agree: ReferenceFixture = { chromium: frames(100), webkit: frames(100), browserMaxDelta: 0 }
    const disagree: ReferenceFixture = { chromium: frames(100), webkit: frames(140), browserMaxDelta: 40 }
    for (const reference of [agree, disagree]) {
      expect(judge('x', reference, raw({ x: 0, y: 0, width: NaN, height: 10 }), 0.5).outcome).toBe('missing')
      expect(judge('x', reference, raw({}), 0.5).outcome).toBe('missing')
      expect(judge('x', reference, {}, 0.5).outcome).toBe('missing')
    }
  })

  test('a corrupt committed browser frame is an error, not an exclusion', () => {
    expect(() => judge('x', { chromium: raw({}), webkit: frames(100), browserMaxDelta: 0 }, frames(100), 0.5)).toThrow(/invalid/)
  })
})

describe('the browser envelope', () => {
  const split: ReferenceFixture = { chromium: frames(109.5), webkit: frames(109.84), browserMaxDelta: 0.34 }

  test('a device between the browsers, or on either side within tolerance of the interval, matches', () => {
    expect(judge('x', split, frames(109.6), 0.5).outcome).toBe('match')
    // Percent-chain on Android: the device sat on Chromium's side at 109.33. It is 0.17 from the interval, not 0.5 from WebKit.
    expect(judge('x', split, frames(109.33), 0.5).outcome).toBe('match')
    expect(judge('x', split, frames(110.3), 0.5).outcome).toBe('match')
  })

  test('beyond tolerance of the interval is a difference, whichever side', () => {
    expect(judge('x', split, frames(108.9), 0.5).outcome).toBe('diff')
    expect(judge('x', split, frames(110.4), 0.5).outcome).toBe('diff')
  })

  test('the signed distance beyond the interval is what is recorded', () => {
    const result = compareEnvelope(split.chromium, split.webkit, frames(110.84), 0.5)
    expect(result.nodes.a!.delta).toEqual({ x: 0, y: 0, width: 1, height: 0 })
    expect(compareEnvelope(split.chromium, split.webkit, frames(100), 0.5).nodes.a!.delta!.width).toBeCloseTo(-9.5, 9)
  })
})

describe('judge', () => {
  const reference: ReferenceFixture = { chromium: frames(100), webkit: frames(100), browserMaxDelta: 0 }

  test('must match the browsers', () => {
    expect(judge('x', reference, frames(100), 0.5).outcome).toBe('match')
    expect(judge('x', reference, frames(101), 0.5).outcome).toBe('diff')
  })

  test('browsers that disagree exclude the fixture instead of failing it, and the spread is computed, not read from the file', () => {
    expect(judge('x', { chromium: frames(100), webkit: frames(120), browserMaxDelta: 0 }, frames(100), 0.5).outcome).toBe('excluded')
  })

  test('no frames is missing, not a pass', () => {
    expect(judge('x', reference, undefined, 0.5).outcome).toBe('missing')
  })
})
