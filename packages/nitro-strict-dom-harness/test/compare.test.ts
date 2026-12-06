import { describe, expect, test } from 'bun:test'
import { boundaryBand, compareFrames, judge, type ReferenceFixture } from '../src/compare'
import type { Frames } from '../src/fixture'

const frames = (width: number): Frames => ({ a: { x: 0, y: 0, width: width, height: 10 } })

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

describe('judge', () => {
  const reference: ReferenceFixture = { chromium: frames(100), webkit: frames(100), browserMaxDelta: 0 }

  test('must match both browsers', () => {
    expect(judge('x', reference, frames(100), 0.5).outcome).toBe('match')
    expect(judge('x', { ...reference, webkit: frames(101) }, frames(100), 0.5).outcome).toBe('diff')
  })

  test('browsers that disagree exclude the fixture instead of failing it', () => {
    expect(judge('x', { chromium: frames(100), webkit: frames(120), browserMaxDelta: 20 }, frames(100), 0.5).outcome).toBe('excluded')
  })

  test('no frames is missing, not a pass', () => {
    expect(judge('x', reference, undefined, 0.5).outcome).toBe('missing')
  })
})
