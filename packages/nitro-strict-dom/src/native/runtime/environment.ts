import { MediaFeature, MediaOp, type MediaAlternative, type MediaQuery, type MediaTerm } from '../../shared/format'

/**
 * What media queries, viewport units and `rem` read. One environment for the process: the window
 * the DOM layer renders into. Several windows are not told apart yet (spec 04, open question to
 * milestone 11).
 */
export const environment = {
  /** Root size in points. 0 until the first root reports one. */
  width: 0,
  height: 0,
  /** 0 light, 1 dark. */
  colorScheme: 0,
  /** 0 no-preference, 1 reduce. */
  reducedMotion: 0,
  /** `(hover)`: 0 none, 1 hover. */
  hover: 0,
  /** `(pointer)`: 0 none, 1 coarse, 2 fine. */
  pointer: 1,
  /** The OS font scale: `1rem` is `16 * fontScale` points. */
  fontScale: 1,
}

function compare(op: number, actual: number, wanted: number): boolean {
  switch (op) {
    case MediaOp.Eq:
      return actual === wanted
    case MediaOp.Min:
    case MediaOp.Ge:
      return actual >= wanted
    case MediaOp.Max:
    case MediaOp.Le:
      return actual <= wanted
    case MediaOp.Lt:
      return actual < wanted
    case MediaOp.Gt:
      return actual > wanted
    default:
      return false
  }
}

function matchesTerm(term: MediaTerm): boolean {
  switch (term.feature) {
    case MediaFeature.Width:
      return compare(term.op, environment.width, term.value)
    case MediaFeature.Height:
      return compare(term.op, environment.height, term.value)
    case MediaFeature.AspectRatio:
      return environment.height === 0 ? false : compare(term.op, environment.width / environment.height, term.value)
    case MediaFeature.Orientation:
      // portrait when the height is at least the width
      return (environment.height >= environment.width ? 0 : 1) === term.value
    case MediaFeature.PrefersColorScheme:
      return environment.colorScheme === term.value
    case MediaFeature.PrefersReducedMotion:
      return environment.reducedMotion === term.value
    case MediaFeature.Hover:
      return term.value === 0 ? environment.hover === 0 : environment.hover === 1
    case MediaFeature.Pointer:
      return environment.pointer === term.value
    default:
      return false
  }
}

function matchesAlternative(alternative: MediaAlternative): boolean {
  let all = true
  for (const term of alternative.terms) {
    if (!matchesTerm(term)) {
      all = false
      break
    }
  }
  return alternative.not ? !all : all
}

/** Whether a query matches now. Alternatives are joined by "or", the terms of one by "and". */
export function matchesQuery(query: MediaQuery): boolean {
  for (const alternative of query.alternatives) {
    if (matchesAlternative(alternative)) return true
  }
  return false
}
