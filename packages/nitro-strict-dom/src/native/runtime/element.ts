import type { NLNodeRef } from 'nitro-ui-layout'
import type { ViewRef } from 'nitro-ui-renderer'
import { getRootInherited, type Inherited, type Scope } from './scope'
import type { Resolved, StyleInput } from './style'

/** The native view behind an element. */
export type DomView = ViewRef & { domElement?: DomElement }

let nextElementId = 1

/**
 * The retained record of one host instance (spec 04, "Element records"). Its shape is fixed so
 * property access stays monomorphic. It is what a ref receives. Fields marked "runtime" belong to
 * the runtime and are not API.
 */
export class DomElement {
  readonly view: DomView
  /** Cached: `getViewLayoutNode` calls native each time. */
  readonly layoutNode: NLNodeRef
  /** The tag: an index into `ELEMENT_TABLE`. */
  readonly tag: number
  /** What React passed in `style`. */
  declared: StyleInput = null
  /** The values last written to native: a style shared by every element with the same rules and state, or this element's own. Null until the first flush. */
  resolved: Resolved | null = null
  /** The union of the flags of the rules in `declared`, plus the runtime's own bits, once resolved. */
  flags = 0
  /** `STATE_*` bits: hover, active, focus, focus-visible, disabled. */
  state = 0
  /** The state bits the element's variants read, from the last flush. */
  stateMask = 0
  /** The variable scope: shared with the parent unless a theme is applied here; null when no theme is above. */
  scope: Scope | null = null
  /** Inherited values: shared with the parent unless this element sets an inherited property. */
  inherited: Inherited = getRootInherited()
  /** Event handlers (milestone 10). Null when the element has none. */
  listeners: object | null = null
  readonly id: number

  //#region tree (runtime)
  /** The nearest DOM ancestor, once known. */
  parent: DomElement | null = null
  firstChild: DomElement | null = null
  lastChild: DomElement | null = null
  previous: DomElement | null = null
  next: DomElement | null = null
  /** The parent instance is a foreign view and the DOM ancestor has not been looked up (or is not final). */
  parentPending = false
  /** The foreign parent while `parentPending`: where the lookup starts. */
  foreignParent: object | null = null
  /** The tree the element is in reaches the root of a React container, so it is inserted: its context is final. */
  final = false
  //#endregion

  //#region flush (runtime)
  /** Resolved at least once: its inherited values and scope are final for its current parent. Before that it passes its parent's through. */
  contextReady = false
  /** On the dirty list, or parked on the retry list. */
  dirty = false
  /** On the retry list: its tree is not inserted yet, so it is not resolved. */
  parked = false
  /** Flushes the element waited on the retry list for its tree to be inserted. */
  retries = 0
  /**
   * The element, or one below it, was resolved because it waited too long, without the context its
   * ancestors give it. When its tree turns up after all, it is resolved again (`reviveExpired`).
   */
  expired = false
  /** The rules or the theme of the last flush gave the element its own inherited values or scope. */
  ownInherited = false
  ownScope = false
  //#endregion

  //#region liveness (runtime)
  /** True from creation until React asks `needsMounted`: a style set after that comes from a commit, so the element is committed. */
  rendering = true
  /** `deleted` was called. */
  deleted = false
  /** Registered in the environment registry (media queries, viewport units, `rem`). */
  registered = false
  /** Why the element is hidden: bit 1 React (Activity, Suspense), bit 2 `display: none`. */
  hiddenBy = 0
  //#endregion

  constructor(view: DomView, layoutNode: NLNodeRef, tag: number) {
    this.view = view
    this.layoutNode = layoutNode
    this.tag = tag
    this.id = nextElementId++
  }
}
