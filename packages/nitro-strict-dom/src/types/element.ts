/**
 * The instance API of spec 17: what a ref gives you. A DOM element satisfies these interfaces
 * structurally on the web (`test/types/dom/` proves it), and the native element record implements
 * them on its prototype.
 *
 * The tree accessors return `StrictBaseElement`, the members a DOM `Element` has, because that is
 * what the DOM returns from `children`, `firstElementChild` and the like. `StrictElement` adds
 * the `HTMLElement` members (geometry offsets, focus, dataset).
 */

export interface StrictRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export interface StrictScrollToOptions {
  top?: number
  left?: number
  behavior?: 'auto' | 'instant' | 'smooth'
}

export interface StrictScrollIntoViewOptions {
  block?: 'start' | 'center' | 'end' | 'nearest'
  inline?: 'start' | 'center' | 'end' | 'nearest'
  behavior?: 'auto' | 'instant' | 'smooth'
}

export interface StrictAddEventListenerOptions {
  capture?: boolean
  once?: boolean
  passive?: boolean
  signal?: AbortSignal
}

/**
 * Anything with a `type` can be dispatched. The listener parameter is `never` so that a listener
 * written for a DOM event and one written for a strict event both type-check; annotate the
 * parameter in your listener.
 */
export type StrictEventListener = ((event: never) => void) | { handleEvent(event: never): void }

export interface StrictMediaQueryList {
  readonly matches: boolean
  readonly media: string
}

export interface StrictWindow {
  readonly innerWidth: number
  readonly innerHeight: number
  readonly devicePixelRatio: number
  matchMedia(query: string): StrictMediaQueryList
  requestAnimationFrame(callback: (time: number) => void): number
}

/**
 * What `getRootNode()` returns: the per-window root on native, the `document` on the web. The
 * members after `nodeType` are present on both, and optional here so that the DOM's `Node`
 * satisfies the interface.
 */
export interface StrictRootNode {
  readonly nodeType: number
  readonly activeElement?: StrictBaseElement | null
  getElementById?(id: string): StrictBaseElement | null
  readonly defaultView?: StrictWindow | null
}

/** What `parentNode` returns: the parent element, or on the web possibly the document. */
export interface StrictNode {
  readonly nodeType: number
  readonly nodeName: string
}

/** The members of a DOM `Element`. */
export interface StrictBaseElement {
  readonly id: string
  readonly tagName: string
  readonly nodeName: string
  readonly nodeType: number

  readonly parentElement: StrictBaseElement | null
  readonly parentNode: StrictNode | null
  readonly children: ArrayLike<StrictBaseElement>
  readonly childElementCount: number
  readonly firstElementChild: StrictBaseElement | null
  readonly lastElementChild: StrictBaseElement | null
  readonly nextElementSibling: StrictBaseElement | null
  readonly previousElementSibling: StrictBaseElement | null
  contains(other: StrictNode | null): boolean
  readonly isConnected: boolean
  getRootNode(options?: unknown): StrictRootNode
  compareDocumentPosition(other: StrictNode): number
  readonly textContent: string | null

  getBoundingClientRect(): StrictRect
  /** One rectangle per line for a run inside a paragraph (spec 17). */
  getClientRects(): ArrayLike<StrictRect>
  readonly clientWidth: number
  readonly clientHeight: number
  readonly clientTop: number
  readonly clientLeft: number

  scrollTop: number
  scrollLeft: number
  readonly scrollWidth: number
  readonly scrollHeight: number
  scrollTo(options?: StrictScrollToOptions): void
  scrollTo(x: number, y: number): void
  scrollBy(options?: StrictScrollToOptions): void
  scrollBy(x: number, y: number): void
  scrollIntoView(arg?: boolean | StrictScrollIntoViewOptions): void

  addEventListener(type: string, listener: StrictEventListener, options?: boolean | StrictAddEventListenerOptions): void
  removeEventListener(type: string, listener: StrictEventListener, options?: boolean | StrictAddEventListenerOptions): void
  dispatchEvent(event: { readonly type: string }): boolean
  setPointerCapture(pointerId: number): void
  releasePointerCapture(pointerId: number): void
  hasPointerCapture(pointerId: number): boolean
}

/** The ref type of every element. */
export interface StrictElement extends StrictBaseElement {
  readonly dataset: Readonly<Record<string, string | undefined>>
  readonly offsetWidth: number
  readonly offsetHeight: number
  readonly offsetTop: number
  readonly offsetLeft: number
  readonly offsetParent: StrictBaseElement | null
  focus(options?: { preventScroll?: boolean }): void
  blur(): void
}

/** The ref of `html.input`. */
export interface StrictInputElement extends StrictElement {
  value: string
  readonly selectionStart: number | null
  readonly selectionEnd: number | null
  disabled: boolean
  select(): void
  setSelectionRange(start: number | null, end: number | null, direction?: 'forward' | 'backward' | 'none'): void
}

/** The ref of `html.textarea`. */
export interface StrictTextAreaElement extends StrictElement {
  value: string
  readonly selectionStart: number
  readonly selectionEnd: number
  disabled: boolean
  select(): void
  setSelectionRange(start: number | null, end: number | null, direction?: 'forward' | 'backward' | 'none'): void
}

/** The ref of `html.img`. */
export interface StrictImageElement extends StrictElement {
  readonly complete: boolean
  readonly naturalWidth: number
  readonly naturalHeight: number
  readonly currentSrc: string
  decode(): Promise<void>
}
