import type { Frames, Rect } from './fixture'

export const frameKeys = ['x', 'y', 'width', 'height'] as const

/**
 * Why a frame cannot be compared, or null when it is a rectangle of four finite numbers. A missing key, a string, `null`, `NaN`
 * and an infinity are all invalid: with `NaN > tolerance` being false, such a frame would otherwise pass.
 */
export function invalidFrame(frame: unknown): string | null {
  if (typeof frame !== 'object' || frame === null) return `not an object (${String(frame)})`
  const record = frame as Record<string, unknown>
  for (const key of frameKeys) {
    const value = record[key]
    if (typeof value !== 'number') return `${key} is ${value === undefined ? 'missing' : `not a number (${JSON.stringify(value)})`}`
    if (!Number.isFinite(value)) return `${key} is ${String(value)}`
  }
  return null
}

export type FrameDiff = {
  id: string
  /** The lowest and the highest value each number may have: the interval between the two references (one reference: a point). Null when a side has no frame. */
  low: Rect | null
  high: Rect | null
  actual: Rect | null
  /** Signed distance of each number of `actual` beyond the interval: 0 inside it, negative below, positive above. Null when a frame is missing or invalid. */
  delta: Rect | null
  /** Largest absolute `delta`. Infinity when a frame is missing or invalid. */
  max: number
  /** Set when a frame is missing, or has a number that is missing or not finite. */
  invalid?: string
}

export type Comparison = {
  /** True when every element is within tolerance of the interval. The limit is inclusive: a difference of exactly the tolerance passes. */
  ok: boolean
  /** Largest difference over every element, even those within tolerance. Infinity when a frame is missing or invalid. */
  maxDelta: number
  /**
   * True when some number sits within {@link boundaryBand} of the tolerance, on either side. Whether such a fixture passes
   * depends on rounding in the last digits, so reports list them. In spike 01, 46 iOS fixtures sat exactly on 0.500.
   */
  boundary: boolean
  /** Every element beyond tolerance, not only the first. */
  diffs: FrameDiff[]
  /** Every element, within tolerance or not, by id. A recorded known difference is checked against these. */
  nodes: Record<string, FrameDiff>
}

export const boundaryBand = 0.001
/** Slack for the inclusive limit, so 0.5 computed as 0.5000000000000001 still passes. */
const epsilon = 1e-9

const emptyIds = '(no frames)'

function distanceBeyond(value: number, low: number, high: number): number {
  if (value < low) return value - low
  if (value > high) return value - high
  return 0
}

/**
 * Compares a frame set with the interval spanned by two reference frame sets (the browser envelope: each number of a device
 * frame must lie within `tolerance` of the interval between Chromium and WebKit, which is the web's own spread). An element is a
 * difference when any of its four numbers is further than `tolerance` from the interval. A missing element on any side, and
 * an element whose numbers are missing or not finite on any side, is a difference with `max` of Infinity.
 */
export function compareEnvelope(first: Frames, second: Frames, actual: Frames, tolerance: number): Comparison {
  const ids = new Set([...Object.keys(first), ...Object.keys(second), ...Object.keys(actual)])
  const nodes: Record<string, FrameDiff> = {}
  const diffs: FrameDiff[] = []
  let maxDelta = 0
  let boundary = false
  if (ids.size === 0) {
    const diff: FrameDiff = { id: emptyIds, low: null, high: null, actual: null, delta: null, max: Infinity, invalid: 'no frames at all' }
    return { ok: false, maxDelta: Infinity, boundary: false, diffs: [diff], nodes: { [emptyIds]: diff } }
  }
  for (const id of ids) {
    const f = first[id]
    const s = second[id]
    const a = actual[id]
    const problem = f === undefined || s === undefined || a === undefined ? `no frame in ${[f === undefined ? 'the first reference' : '', s === undefined ? 'the second reference' : '', a === undefined ? 'the measurement' : ''].filter(Boolean).join(', ')}` : (invalidFrame(f) ?? invalidFrame(s) ?? invalidFrame(a))
    if (problem !== null || f === undefined || s === undefined || a === undefined) {
      const diff: FrameDiff = { id: id, low: null, high: null, actual: a !== undefined && invalidFrame(a) === null ? a : null, delta: null, max: Infinity, invalid: problem ?? 'invalid' }
      nodes[id] = diff
      diffs.push(diff)
      maxDelta = Infinity
      continue
    }
    const low = { x: Math.min(f.x, s.x), y: Math.min(f.y, s.y), width: Math.min(f.width, s.width), height: Math.min(f.height, s.height) }
    const high = { x: Math.max(f.x, s.x), y: Math.max(f.y, s.y), width: Math.max(f.width, s.width), height: Math.max(f.height, s.height) }
    const delta = { x: distanceBeyond(a.x, low.x, high.x), y: distanceBeyond(a.y, low.y, high.y), width: distanceBeyond(a.width, low.width, high.width), height: distanceBeyond(a.height, low.height, high.height) }
    const max = Math.max(...frameKeys.map((key) => Math.abs(delta[key])))
    const diff: FrameDiff = { id: id, low: low, high: high, actual: { x: a.x, y: a.y, width: a.width, height: a.height }, delta: delta, max: max }
    nodes[id] = diff
    maxDelta = Math.max(maxDelta, max)
    if (Math.abs(max - tolerance) <= Math.min(boundaryBand, tolerance * 0.1)) boundary = true
    if (max > tolerance + epsilon) diffs.push(diff)
  }
  return { ok: diffs.length === 0, maxDelta: maxDelta, boundary: boundary, diffs: diffs, nodes: nodes }
}

/** Compares a frame set with one reference: the interval is a point. Rejects frames with a missing or non-finite number. */
export function compareFrames(expected: Frames, actual: Frames, tolerance: number): Comparison {
  return compareEnvelope(expected, expected, actual, tolerance)
}

function range(low: number, high: number): string {
  const n = (v: number) => String(Math.round(v * 1000) / 1000)
  return low === high ? n(low) : `${n(low)}..${n(high)}`
}

function rect(low: Rect | null, high: Rect | null): string {
  if (low === null || high === null) return '(none)'
  return `x ${range(low.x, high.x)} y ${range(low.y, high.y)} w ${range(low.width, high.width)} h ${range(low.height, high.height)}`
}

function actualRect(value: Rect | null): string {
  return value === null ? '(none)' : rect(value, value)
}

/** One line per differing element, naming the element, the allowed interval and the measured rectangle. */
export function formatDiffs(label: string, comparison: Comparison): string {
  return comparison.diffs
    .map((diff) => (diff.invalid === undefined ? `${label} ${diff.id}: browsers [${rect(diff.low, diff.high)}] actual [${actualRect(diff.actual)}] max delta ${Math.round(diff.max * 1000) / 1000}` : `${label} ${diff.id}: ${diff.invalid}`))
    .join('\n')
}

/** What the browser runner stores per fixture and device pixel ratio. */
export type ReferenceFixture = {
  chromium: Frames
  webkit: Frames
  /** Largest difference between the two browsers over all elements. Recomputed when judging; this stored number is for people reading the file. */
  browserMaxDelta: number
}

/** Browsers that differ by more than this are not a valid parity target: the fixture is excluded (and has to be pinned, see `expectations.ts`). */
export const browserDisagreement = 0.5

/** The largest difference between the two browsers over every element, computed from the frames and not read from the file. Infinity when a frame is invalid. */
export function browserSpread(reference: ReferenceFixture): number {
  return compareFrames(reference.chromium, reference.webkit, 0).maxDelta
}

export type Outcome = 'match' | 'diff' | 'excluded' | 'missing'

export type FixtureResult = {
  name: string
  outcome: Outcome
  /** Largest difference beyond the browser envelope. NaN when the fixture was excluded or missing. */
  maxDelta: number
  boundary: boolean
  /** The comparison with the browser envelope. Null when excluded or missing. */
  comparison: Comparison | null
  /** Why frames are `missing`: no frames came back, or one has a number that is missing or not finite. */
  reason?: string
}

/**
 * Judges one device (or any other renderer's) frame set against the browser frames. Each number must be within tolerance of
 * the interval between Chromium and WebKit. A fixture where the browsers differ from each other by more than
 * {@link browserDisagreement} is `excluded`; the caller checks that the exclusion is pinned and counts them (`checkExclusions`).
 * Frames with a missing or non-finite number are `missing`, also for an excluded fixture.
 */
export function judge(name: string, reference: ReferenceFixture | undefined, frames: Frames | undefined, tolerance: number): FixtureResult {
  const missing = (reason: string): FixtureResult => ({ name: name, outcome: 'missing', maxDelta: NaN, boundary: false, comparison: null, reason: reason })
  if (reference === undefined) return missing('no browser frames')
  for (const [browser, set] of [['chromium', reference.chromium], ['webkit', reference.webkit]] as const) {
    for (const [id, frame] of Object.entries(set)) {
      const problem = invalidFrame(frame)
      if (problem !== null) throw new Error(`The committed ${browser} frames of ${name} are invalid at ${id}: ${problem}. Regenerate them with \`bun run parity browser\`.`)
    }
  }
  if (frames === undefined || Object.keys(frames).length === 0) return missing('no frames came back')
  for (const [id, frame] of Object.entries(frames)) {
    const problem = invalidFrame(frame)
    if (problem !== null) return missing(`${id}: ${problem}`)
  }
  if (browserSpread(reference) > browserDisagreement) return { name: name, outcome: 'excluded', maxDelta: NaN, boundary: false, comparison: null }
  const comparison = compareEnvelope(reference.chromium, reference.webkit, frames, tolerance)
  return { name: name, outcome: comparison.ok ? 'match' : 'diff', maxDelta: comparison.maxDelta, boundary: comparison.boundary, comparison: comparison }
}
