import type { Frames, Rect } from './fixture'

export type FrameDiff = {
  id: string
  expected: Rect | null
  actual: Rect | null
  /** actual minus expected. Null when one side has no frame. */
  delta: Rect | null
  /** Largest absolute difference over x, y, width and height. Infinity when one side has no frame. */
  max: number
}

export type Comparison = {
  /** True when every element is within tolerance. The limit is inclusive: a difference of exactly the tolerance passes. */
  ok: boolean
  /** Largest difference over every element, even those within tolerance. */
  maxDelta: number
  /**
   * True when some number sits within {@link boundaryBand} of the tolerance, on either side. Whether such a fixture passes
   * depends on rounding in the last digits, so reports list them. In spike 01, 46 iOS fixtures sat exactly on 0.500.
   */
  boundary: boolean
  /** Every element beyond tolerance, not only the first. */
  diffs: FrameDiff[]
}

export const boundaryBand = 0.001
/** Slack for the inclusive limit, so 0.5 computed as 0.5000000000000001 still passes. */
const epsilon = 1e-9

const keys = ['x', 'y', 'width', 'height'] as const

/**
 * Compares two frame sets. An element is a difference when any of its four numbers differs by more than `tolerance`.
 * A missing element on either side is a difference with `max` of Infinity.
 */
export function compareFrames(expected: Frames, actual: Frames, tolerance: number): Comparison {
  const ids = new Set([...Object.keys(expected), ...Object.keys(actual)])
  const diffs: FrameDiff[] = []
  let maxDelta = 0
  let boundary = false
  for (const id of ids) {
    const e = expected[id] ?? null
    const a = actual[id] ?? null
    if (e === null || a === null) {
      diffs.push({ id: id, expected: e, actual: a, delta: null, max: Infinity })
      maxDelta = Infinity
      continue
    }
    const delta = { x: a.x - e.x, y: a.y - e.y, width: a.width - e.width, height: a.height - e.height }
    const max = Math.max(...keys.map((key) => Math.abs(delta[key])))
    maxDelta = Math.max(maxDelta, max)
    if (Math.abs(max - tolerance) <= Math.min(boundaryBand, tolerance * 0.1)) boundary = true
    if (max > tolerance + epsilon) diffs.push({ id: id, expected: e, actual: a, delta: delta, max: max })
  }
  return { ok: diffs.length === 0, maxDelta: maxDelta, boundary: boundary, diffs: diffs }
}

function rect(value: Rect | null): string {
  if (value === null) return '(none)'
  const n = (v: number) => String(Math.round(v * 1000) / 1000)
  return `x ${n(value.x)} y ${n(value.y)} w ${n(value.width)} h ${n(value.height)}`
}

/** One line per differing element, naming the element and both rectangles. */
export function formatDiffs(label: string, comparison: Comparison): string {
  return comparison.diffs
    .map((diff) => `${label} ${diff.id}: expected [${rect(diff.expected)}] actual [${rect(diff.actual)}] max delta ${Math.round(diff.max * 1000) / 1000}`)
    .join('\n')
}

/** What the browser runner stores per fixture and device pixel ratio. */
export type ReferenceFixture = {
  chromium: Frames
  webkit: Frames
  /** Largest difference between the two browsers over all elements. */
  browserMaxDelta: number
}

/** Browsers that differ by more than this cannot both be matched by one device frame within the strictest tolerance. */
export const browserDisagreement = 0.5

export type Outcome = 'match' | 'diff' | 'excluded' | 'missing'

export type FixtureResult = {
  name: string
  outcome: Outcome
  /** Largest difference to either browser. */
  maxDelta: number
  boundary: boolean
  /** Which browsers the frames differ from, by tolerance. */
  chromium: Comparison | null
  webkit: Comparison | null
}

/**
 * Judges one device (or any other renderer's) frame set against the browser frames. The frames must be within tolerance of
 * both browsers. A fixture where the browsers differ from each other by more than {@link browserDisagreement} is `excluded`:
 * it is not a valid parity test and stays out of every count.
 */
export function judge(name: string, reference: ReferenceFixture | undefined, frames: Frames | undefined, tolerance: number): FixtureResult {
  if (reference === undefined || frames === undefined) return { name: name, outcome: 'missing', maxDelta: NaN, boundary: false, chromium: null, webkit: null }
  if (reference.browserMaxDelta > browserDisagreement) return { name: name, outcome: 'excluded', maxDelta: NaN, boundary: false, chromium: null, webkit: null }
  const chromium = compareFrames(reference.chromium, frames, tolerance)
  const webkit = compareFrames(reference.webkit, frames, tolerance)
  return {
    name: name,
    outcome: chromium.ok && webkit.ok ? 'match' : 'diff',
    maxDelta: Math.max(chromium.maxDelta, webkit.maxDelta),
    boundary: chromium.boundary || webkit.boundary,
    chromium: chromium,
    webkit: webkit,
  }
}
