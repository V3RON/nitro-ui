/**
 * `nitro-strict-dom/runtime`: the native runtime's internals, for tests, the device harness and the
 * milestones that plug into it (events 10, text 09, scrolling 16). Not public API.
 */
export { boxHostTypes, liveElements, type DomBoxProps } from './host'
export { DomElement, type DomView } from './element'
export {
  describePending,
  environmentUserCount,
  flushDirty,
  flushNow,
  flushOrder,
  markDirty,
  pendingCount,
  resetFlushState,
  resetFlushOrder,
  retryCount,
  setColorScheme,
  setElementState,
  setFontScale,
  setReducedMotion,
  setViewportSize,
  MAX_RETRIES,
} from './flush'
export { environment, matchesQuery } from './environment'
export { Inherited, Scope, getRootInherited, scopeFor } from './scope'
export {
  EMPTY_RESOLVED,
  Resolved,
  buildMerged,
  canonical,
  declaredFlags,
  diffResolved,
  mergedFor,
  resetMergeCache,
  resolveEntries,
  resetStats,
  sameStyle,
  stats,
  type Merged,
  type StyleInput,
} from './style'
export { lookups, parentOf, isFinal } from './ancestors'
export { tagRuleOf } from './tags'
export { HIDDEN_BY_DISPLAY, HIDDEN_BY_REACT } from './apply'
