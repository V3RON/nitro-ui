import { requestLayoutOfAllRoots } from 'nitro-ui-renderer'
import {
  FLAG_HAS_EM,
  FLAG_HAS_LOGICAL,
  FLAG_HAS_MEDIA,
  FLAG_HAS_PSEUDO,
  FLAG_HAS_REM,
  FLAG_HAS_TEXT,
  FLAG_HAS_VARS,
  FLAG_HAS_VIEWPORT_UNITS,
} from '../../shared/format'
import { writeResolved } from './apply'
import { expiry, isFinal, parentOf } from './ancestors'
import type { DomElement } from './element'
import { environment } from './environment'
import { getRootInherited, inheritedChange, InheritedChange, resetRootInherited, scopeFor } from './scope'
import {
  cachedDiff,
  computeInherited,
  context,
  diffResolved,
  mergedFor,
  resolveEntries,
  stats,
  type Resolved,
} from './style'
import { FLAG_USES_CURRENT_COLOR } from './tables'
import { tagRuleOf } from './tags'

//#region dirty list

const dirtyList: DomElement[] = []
/** Elements whose tree is not inserted yet. They wait here, and `flushDirty` looks at them again at the start of every flush. */
const retryList: DomElement[] = []
/**
 * How many flushes an element waits for its tree to be inserted before it is resolved with the
 * context it has. A render React discards never inserts its elements and tells nobody, so
 * something has to end the wait. The count grows with every flush, of any root, so a tree that is
 * inserted later than this is possible: such an element is marked `expired` and resolved again when
 * its tree is inserted.
 */
export const MAX_RETRIES = 16
let isFlushScheduled = false

/** Number of elements waiting for a flush, on either list. For tests that check nothing is left behind. */
export function pendingCount(): number {
  return dirtyList.length + retryList.length
}

export function retryCount(): number {
  return retryList.length
}

/** What the elements waiting on either list look like, for a test that finds some left behind. Development use. */
export function describePending(): string[] {
  const describe = (element: DomElement, list: string) => `${list} #${element.id} tag ${element.tag} final=${String(element.final)} parent=${element.parent === null ? 'none' : `#${element.parent.id}`} pending=${String(element.parentPending)} parked=${String(element.parked)} retries=${element.retries} deleted=${String(element.deleted)}`
  return [...dirtyList.map((element) => describe(element, 'dirty')), ...retryList.map((element) => describe(element, 'retry'))]
}

/**
 * Marks an element for the next flush. O(1). Elements that React creates are marked at creation,
 * in the render phase, so the list can hold elements of renders that are never committed. They are
 * not resolved until their tree is inserted ("final"), and are let go of after `MAX_RETRIES`.
 */
export function markDirty(element: DomElement): void {
  if (element.dirty) return
  element.dirty = true
  dirtyList.push(element)
}

/**
 * Ids of flushed elements in the order they were resolved, since the last reset. Development
 * only, for the test of the order.
 */
export const flushOrder: number[] | null = __DEV__ ? [] : null

export function resetFlushOrder(): void {
  if (flushOrder !== null) flushOrder.length = 0
}

//#endregion

//#region flush

/** The rule flags that make an element depend on what changed in its inherited values. */
function dependents(change: number): number {
  let flags = 0
  // A variable's value can be `em`, `rem` or `currentcolor`, which the rules that use it cannot know.
  if ((change & InheritedChange.FontSize) !== 0) flags |= FLAG_HAS_EM | FLAG_HAS_VARS
  if ((change & InheritedChange.Color) !== 0) flags |= FLAG_USES_CURRENT_COLOR | FLAG_HAS_VARS
  if ((change & InheritedChange.Direction) !== 0) flags |= FLAG_HAS_LOGICAL
  if ((change & InheritedChange.Other) !== 0) flags |= FLAG_HAS_TEXT
  return flags
}

/**
 * An element's inherited values or scope changed: its descendants take the new ones, and those
 * whose rules depend on what changed are marked dirty (an `em` when the font size changed, a
 * variable when the scope did, `currentcolor` when the colour did). A descendant that sets
 * inherited values or a theme of its own is marked dirty and not entered: its own flush computes
 * what it passes on. One that is dirty already resolves from its parent anyway.
 */
function propagate(parent: DomElement, dependentFlags: number): void {
  for (let child = parent.firstChild; child !== null; child = child.next) {
    if (child.dirty || child.deleted) continue
    if (child.ownInherited || child.ownScope) {
      markDirty(child)
      continue
    }
    child.inherited = parent.inherited
    child.scope = parent.scope
    if ((child.flags & dependentFlags) !== 0) markDirty(child)
    propagate(child, dependentFlags)
  }
}

function park(element: DomElement): void {
  if (element.parked) return
  element.parked = true
  element.retries = 0
  retryList.push(element)
}

/**
 * The tree of an element that was resolved by expiry turned up: it and everything below it takes
 * its context again. They are not final until the walk up finds the root, as for a new tree.
 */
export function reviveExpired(element: DomElement): void {
  element.expired = false
  element.final = false
  element.contextReady = false
  element.retries = 0
  markDirty(element)
  for (let child = element.firstChild; child !== null; child = child.next) reviveExpired(child)
}
expiry.revive = reviveExpired

/** Takes the parked elements whose trees are inserted back onto the dirty list; the ones that waited too long are resolved as they are. */
function processRetries(): void {
  let kept = 0
  const count = retryList.length
  for (let index = 0; index < count; index++) {
    const element = retryList[index]
    if (element === undefined) continue
    if (element.deleted) {
      element.parked = false
      element.dirty = false
      continue
    }
    if (isFinal(element) || ++element.retries > MAX_RETRIES) {
      element.parked = false
      // Still marked dirty: it goes onto the dirty list as it is.
      dirtyList.push(element)
      continue
    }
    retryList[kept++] = element
  }
  retryList.length = kept
}

/**
 * Resolves one element: its inherited values and scope from its parent's, its merged style, the
 * values for its state, and writes what changed to native. Returns whether a layout slot was
 * written.
 *
 * Parents first, as inherited values and variable scopes require: before an element is resolved,
 * its nearest DOM ancestor is resolved if it is dirty too. The dirty list is in no useful order (at
 * mount React creates children before parents; state bits arrive in any order), and this costs one
 * pointer read and one flag read per element when the parent is a DOM element.
 */
function flushElement(element: DomElement): boolean {
  let layoutChanged = false
  const parent = parentOf(element)
  if (parent !== null && parent.dirty && !parent.parked) layoutChanged = flushElement(parent)
  if (!element.final && !isFinal(element)) {
    // Not inserted: nothing to inherit from yet, and writes to a view that may never be shown.
    if (element.retries > MAX_RETRIES) {
      element.final = true
      // The elements above hear of it too: it is the top of an inserted subtree that is attached
      // anywhere again, and it may have nothing of its own to resolve.
      for (let above: DomElement | null = element; above !== null && !above.expired; above = above.parent) above.expired = true
    } else {
      park(element)
      return layoutChanged
    }
  }
  element.dirty = false
  if (flushOrder !== null) flushOrder.push(element.id)

  const merged = mergedFor(element.declared, tagRuleOf(element.tag))
  element.flags = merged.flags
  element.stateMask = merged.stateMask
  const state = element.state & merged.stateMask

  // An element that has not been resolved has no rules (it was never marked dirty) and passes its
  // parent's context through: look above it.
  let source = parent
  while (source !== null && !source.contextReady) source = parentOf(source)
  const parentInherited = source === null ? getRootInherited() : source.inherited
  const previousInherited = element.inherited
  const previousScope = element.scope
  element.contextReady = true
  let scope = source === null ? null : source.scope
  if (merged.themes !== null) {
    scope = scopeFor(scope, merged.themes)
    element.ownScope = true
  } else {
    element.ownScope = false
  }
  context.scope = scope
  const inherited = computeInherited(merged, state, parentInherited)
  element.ownInherited = inherited !== parentInherited
  element.inherited = inherited
  element.scope = scope

  let resolved: Resolved
  if (merged.shared) {
    resolved = merged.resolveShared(state)
  } else if (merged.colorOnly) {
    // `context.color` is the element's computed colour, set by `computeInherited`.
    resolved = merged.resolveForColor(state, context.color)
  } else {
    context.rtl = inherited.direction === 1
    resolved = resolveEntries(merged, state, true)
  }
  const previous = element.resolved
  if (resolved !== previous) {
    element.resolved = resolved
    const operations = previous === null ? resolved : previous.shared && resolved.shared ? cachedDiff(previous, resolved) : diffResolved(previous, resolved)
    if (operations.slots.length > 0) {
      writeResolved(element, operations, resolved)
      // After the writes, never before: on Android `afterUpdate` updates clipping from the corner
      // radius. Layout slots are C calls and need none. The renderer leaves it to the flush for
      // this type, so a style-less element mounts with no call at all.
      if (operations.paint) element.view.afterUpdate()
      if (operations.layout) layoutChanged = true
    }
  }

  if (inherited !== previousInherited || scope !== previousScope) {
    let flags = inherited !== previousInherited ? dependents(inheritedChange(previousInherited, inherited)) : 0
    if (scope !== previousScope) flags |= FLAG_HAS_VARS
    if (flags !== 0 || element.firstChild !== null) propagate(element, flags)
  }
  return layoutChanged
}

/**
 * Resolves every dirty element and writes what changed. Returns whether a layout slot was written.
 * Runs at the end of every commit, before layout (it is a pre-layout callback of the renderer), and
 * after a change that React does not see (`flushNow`).
 */
export function flushDirty(): boolean {
  if (retryList.length > 0) processRetries()
  if (dirtyList.length === 0) return false
  stats.flushes += 1
  let layoutChanged = false
  // The list can grow while it is walked: a parent's flush marks the descendants that depend on it.
  for (let index = 0; index < dirtyList.length; index++) {
    const element = dirtyList[index]
    if (element === undefined || !element.dirty || element.parked) continue
    if (element.deleted) {
      element.dirty = false
      continue
    }
    stats.elementsFlushed += 1
    if (flushElement(element)) layoutChanged = true
  }
  dirtyList.length = 0
  return layoutChanged
}

/** Flushes now, outside a React commit, and asks for a layout pass if a layout slot changed. */
export function flushNow(): void {
  isFlushScheduled = false
  if (flushDirty()) requestLayoutOfAllRoots()
}

export function scheduleFlush(): void {
  if (isFlushScheduled) return
  isFlushScheduled = true
  queueMicrotask(() => {
    if (isFlushScheduled) flushNow()
  })
}

/** Empties the dirty and retry lists and the environment registry. For tests: a test that ends with elements still pending would hand them to the next one. */
export function resetFlushState(): void {
  for (const element of dirtyList) element.dirty = false
  for (const element of retryList) {
    element.dirty = false
    element.parked = false
  }
  dirtyList.length = 0
  retryList.length = 0
  isFlushScheduled = false
  for (const element of environmentUsers) element.registered = false
  environmentUsers.clear()
}

//#endregion

//#region state bits and the environment

/**
 * Sets or clears state bits (`STATE_*`) on an element. Does not involve React: an element whose
 * rules have a variant for one of the bits is resolved again in a microtask, or sooner by
 * {@linkcode flushNow}. The dispatcher (10) and the focus manager (14) call this.
 */
export function setElementState(element: DomElement, bits: number, on: boolean): void {
  const next = on ? element.state | bits : element.state & ~bits
  if (next === element.state) return
  const changed = next ^ element.state
  element.state = next
  if ((element.flags & FLAG_HAS_PSEUDO) === 0 || (changed & element.stateMask) === 0) return
  markDirty(element)
  scheduleFlush()
}

/** Elements that read the environment (media queries, variables, viewport units, `rem`) and are live. */
const environmentUsers = new Set<DomElement>()
export const ENVIRONMENT_FLAGS = FLAG_HAS_MEDIA | FLAG_HAS_VARS | FLAG_HAS_VIEWPORT_UNITS | FLAG_HAS_REM

export function registerEnvironmentUser(element: DomElement): void {
  if (element.registered) return
  element.registered = true
  environmentUsers.add(element)
}

export function unregisterEnvironmentUser(element: DomElement): void {
  if (!element.registered) return
  element.registered = false
  environmentUsers.delete(element)
}

/** Number of live elements registered for environment changes. For tests that check nothing leaks. */
export function environmentUserCount(): number {
  return environmentUsers.size
}

function environmentChanged(flags: number): void {
  let any = false
  for (const element of environmentUsers) {
    if ((element.flags & flags) !== 0 && !element.deleted) {
      markDirty(element)
      any = true
    }
  }
  if (any) scheduleFlush()
}

/** The root size changed (rotation, resize, the window). Elements with viewport units and size queries are resolved again. */
export function setViewportSize(width: number, height: number): void {
  if (environment.width === width && environment.height === height) return
  environment.width = width
  environment.height = height
  environmentChanged(FLAG_HAS_VIEWPORT_UNITS | FLAG_HAS_MEDIA | FLAG_HAS_VARS)
}

/** The colour scheme changed: 0 light, 1 dark. Every element that reads a media query or a variable is resolved again, and writes nothing unless a value changed. */
export function setColorScheme(scheme: 0 | 1): void {
  if (environment.colorScheme === scheme) return
  environment.colorScheme = scheme
  environmentChanged(FLAG_HAS_MEDIA | FLAG_HAS_VARS)
}

export function setReducedMotion(reduce: 0 | 1): void {
  if (environment.reducedMotion === reduce) return
  environment.reducedMotion = reduce
  environmentChanged(FLAG_HAS_MEDIA | FLAG_HAS_VARS)
}

/** The OS font scale changed. `rem` is resolved again where it is used. The root font size of elements that already exist keeps the old scale. */
export function setFontScale(scale: number): void {
  if (environment.fontScale === scale) return
  environment.fontScale = scale
  resetRootInherited()
  // Variables too: their values can be `rem` or `em`.
  environmentChanged(FLAG_HAS_REM | FLAG_HAS_EM | FLAG_HAS_VARS)
}

//#endregion

