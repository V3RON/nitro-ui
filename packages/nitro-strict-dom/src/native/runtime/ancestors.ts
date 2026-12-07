import type { ReactRootMarks } from 'nitro-ui-renderer'
import type { DomElement, DomView } from './element'

/**
 * Finding an element's nearest DOM ancestor, and keeping the elements below one in a list, so
 * that inherited values and variable scopes can reach descendants (spec 04, "Interop with
 * NitroUI components").
 */

type AnyView = DomView & ReactRootMarks & { domAncestor?: DomElement | null }

/** The result of looking up the ancestor of an element whose parent is a foreign view. */
export const LOOKUP_UNKNOWN = 0
export const LOOKUP_ROOT = 1
export const LOOKUP_FOUND = 2

export const lookups = { walks: 0 }

/**
 * The nearest DOM element at or above a foreign view, `null` when the walk reaches the marked root
 * view of a React container (there is none, for sure), `undefined` when it ends anywhere else: at
 * the top of a subtree that React has not inserted yet (it attaches new subtrees bottom-up in the
 * render phase), or at a view that native code attached without naming an owner. Only the first
 * two are cached, on the foreign view, so siblings under it pay nothing.
 *
 * `View.parent` is the parent that JavaScript set. A view that native code attached, a List cell,
 * has none, and the walk continues with the owner that the cell's container names.
 *
 * Not handled: a foreign view that native code moves under another parent keeps its cached
 * answer. React never moves an instance to another parent.
 */
function ancestorOfView(view: AnyView): DomElement | null | undefined {
  const cached = view.domAncestor
  if (cached !== undefined) return cached
  lookups.walks += 1
  let current: AnyView = view
  let found: DomElement | null = null
  while (true) {
    const candidate = current.domElement
    if (candidate !== undefined) {
      found = candidate
      break
    }
    const known = current.domAncestor
    if (known !== undefined) {
      found = known
      break
    }
    const next = (current.parent as AnyView | undefined) ?? (current.portalOwner as AnyView | undefined)
    if (next === undefined) {
      if (current.isReactRoot !== true) return undefined
      break
    }
    current = next
  }
  view.domAncestor = found
  return found
}

/**
 * What a lookup that finds the ancestor of an element resolved by expiry does with it: the flush
 * sets it (it owns the dirty list, and imports this module).
 */
export const expiry: { revive: (element: DomElement) => void } = { revive: () => {} }

/** Appends `child` to the children of `parent`. */
export function linkChild(parent: DomElement, child: DomElement): void {
  child.parent = parent
  const last = parent.lastChild
  child.previous = last
  child.next = null
  if (last === null) parent.firstChild = child
  else last.next = child
  parent.lastChild = child
}

/** Removes `child` from the children of its parent. */
export function unlinkChild(child: DomElement): void {
  const parent = child.parent
  if (parent === null) return
  const previous = child.previous
  const next = child.next
  if (previous === null) parent.firstChild = next
  else previous.next = next
  if (next === null) parent.lastChild = previous
  else next.previous = previous
  child.parent = null
  child.previous = null
  child.next = null
}

/**
 * Completes the lookup of an element whose parent is a foreign view. On `LOOKUP_FOUND` the element
 * has its DOM parent and is linked into its children. On `LOOKUP_ROOT` it is a top-level element
 * of a React container and its context is final. On `LOOKUP_UNKNOWN` nothing changes.
 */
export function lookupParent(element: DomElement): number {
  const start = element.foreignParent as AnyView | null
  if (start === null) return LOOKUP_UNKNOWN
  const found = ancestorOfView(start)
  if (found === undefined) return LOOKUP_UNKNOWN
  element.parentPending = false
  element.foreignParent = null
  // Before `final` is set: reviving clears it.
  if (element.expired) expiry.revive(element)
  if (found === null) {
    element.final = true
    return LOOKUP_ROOT
  }
  linkChild(found, element)
  return LOOKUP_FOUND
}

/** The nearest DOM ancestor, or null when there is none or it is not known yet. */
export function parentOf(element: DomElement): DomElement | null {
  if (element.parentPending) lookupParent(element)
  return element.parent
}

/**
 * Whether the tree the element is in is inserted: following parents leads to an element that sits
 * in the root view of a React container. An element that is not final is not resolved (spec 04,
 * open question 5): its context is not known yet. A final answer is kept on the elements.
 */
export function isFinal(element: DomElement): boolean {
  let current = element
  while (!current.final) {
    if (current.parentPending && lookupParent(current) === LOOKUP_UNKNOWN) return false
    if (current.final) break
    const parent = current.parent
    if (parent === null) return false
    current = parent
  }
  for (let walker: DomElement | null = element; walker !== null && !walker.final; walker = walker.parent) walker.final = true
  return true
}
